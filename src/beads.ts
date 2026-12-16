import { execFile as nodeExecFile } from 'node:child_process'
import { hostname } from 'node:os'
import { realpath } from 'node:fs/promises'
import type { FailureCode, Issue, ProjectIdentity } from './model'

const ID = /^[A-Z][A-Z0-9]*-[a-z0-9]+$/
const LABEL = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/
const STATUSES = new Set(['open', 'in_progress', 'blocked', 'closed'])

export class AdapterError extends Error {
  constructor(readonly code: FailureCode, message: string) { super(message) }
}

export interface CommandBoundary {
  run(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }>
}

export class BdBoundary implements CommandBoundary {
  async run(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }> {
    try {
      return await new Promise((resolve, reject) => {
        nodeExecFile('bd', args, { cwd, timeout: 20_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
          if (error) {
            const failure = error as Error & { code?: string | number; stdout?: string; stderr?: string }
            failure.stdout = stdout
            failure.stderr = stderr
            reject(failure)
          } else resolve({ stdout, stderr })
        })
      })
    } catch (error) {
      const e = error as { code?: string | number; stdout?: string; stderr?: string; message?: string }
      const message = `${e.stderr ?? ''} ${e.message ?? ''}`.trim()
      const mutating = ['update', 'comment', 'link', 'label'].includes(args[2] ?? '')
      const code: FailureCode = e.code === 'ENOENT' ? 'unavailable'
        : e.code === 'ETIMEDOUT' && mutating ? 'outcome_unknown'
        : e.code === 'EACCES' || /permission|forbidden|access denied/i.test(message) ? 'permission'
        : /not found|does not exist/i.test(message) ? 'not_found'
        : /revision|if-status|conflict|changed/i.test(message) || e.code === 13 ? 'conflict'
        : 'unavailable'
      throw new AdapterError(code, message || 'Beads command failed')
    }
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AdapterError('unavailable', 'Beads returned invalid JSON')
  return value as Record<string, unknown>
}

function parseJson<T>(stdout: string): T {
  try { return JSON.parse(stdout) as T } catch { throw new AdapterError('unavailable', 'Beads returned malformed JSON') }
}

function records<T>(value: unknown): T[] {
  if (!Array.isArray(value)) throw new AdapterError('unavailable', 'Beads returned an unexpected issue list')
  return value as T[]
}

function normalizeIssue(value: unknown): Issue {
  const issue = object(value)
  if (typeof issue.id !== 'string' || !ID.test(issue.id)) throw new AdapterError('unavailable', 'Beads issue has no canonical ID')
  return {
    id: issue.id,
    title: typeof issue.title === 'string' ? issue.title : '',
    status: typeof issue.status === 'string' ? issue.status : '',
    type: typeof issue.issue_type === 'string' ? issue.issue_type : '',
    labels: Array.isArray(issue.labels) && issue.labels.every((label) => typeof label === 'string') ? issue.labels : [],
    revision: typeof issue.revision === 'string' ? issue.revision : '',
    dependencies: Array.isArray(issue.dependencies) ? issue.dependencies : [],
  }
}

function issueEnvelope(value: unknown): Issue {
  // bd show --json is a one-element array in the supported 1.3 contract.
  return normalizeIssue(records(value)[0])
}

export class BeadsAdapter {
  constructor(private readonly commands: CommandBoundary, private readonly localHost = hostname(), private readonly canonicalPath: (path: string) => Promise<string> = realpath) {}

  async resolve(path: unknown): Promise<ProjectIdentity> {
    if (typeof path !== 'string' || !path.startsWith('/') || path.includes('\0')) throw new AdapterError('invalid', 'Choose an absolute local Beads project directory')
    let canonical: string
    try { canonical = await this.canonicalPath(path) } catch (error) {
      const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined
      throw new AdapterError(code === 'EACCES' ? 'permission' : code === 'ENOENT' ? 'not_found' : 'unavailable', 'The selected Beads project directory is unavailable')
    }
    const context = object(parseJson((await this.commands.run(['-C', canonical, 'context', '--json'])).stdout))
    if (context.repo_root !== canonical) {
      throw new AdapterError('ambiguous', 'Beads resolved a different repository root than the selected directory')
    }
    if (typeof context.project_id !== 'string' || !context.project_id || context.repo_root !== canonical || typeof context.beads_dir !== 'string') {
      throw new AdapterError('ambiguous', 'Beads project identity is incomplete or does not match the selected directory')
    }
    let actualBeadsDir: string
    let expectedBeadsDir: string
    try {
      actualBeadsDir = await this.canonicalPath(context.beads_dir)
      expectedBeadsDir = await this.canonicalPath(`${canonical}/.beads`)
    } catch { throw new AdapterError('unavailable', 'The selected project Beads database directory is unavailable') }
    if (actualBeadsDir !== expectedBeadsDir) throw new AdapterError('ambiguous', 'Beads selected a database outside the explicitly selected project')
    const hostId = this.localHost
    return { path: canonical, projectId: context.project_id, hostId, fingerprint: `${hostId}:${context.project_id}:${canonical}` }
  }

  private async check(project: unknown): Promise<ProjectIdentity> {
    const p = object(project)
    if (typeof p.path !== 'string' || typeof p.projectId !== 'string' || typeof p.hostId !== 'string' || typeof p.fingerprint !== 'string') throw new AdapterError('invalid', 'A resolved Beads project identity is required')
    if (p.hostId !== this.localHost) throw new AdapterError('host_mismatch', 'This Beads project belongs to another execution host')
    const current = await this.resolve(p.path)
    if (current.projectId !== p.projectId || current.fingerprint !== p.fingerprint) throw new AdapterError('conflict', 'Beads project identity changed; resolve it again')
    return current
  }

  private async show(project: ProjectIdentity, id: string): Promise<Issue> {
    if (!ID.test(id)) throw new AdapterError('invalid', 'Issue ID is not a canonical Beads ID')
    const issue = issueEnvelope(parseJson((await this.commands.run(['-C', project.path, 'show', id, '--json'])).stdout))
    if (issue.id !== id) throw new AdapterError('ambiguous', 'Beads returned a different issue identity than requested')
    return issue
  }

  async list(projectValue: unknown): Promise<Issue[]> {
    const project = await this.check(projectValue)
    const values = records(parseJson((await this.commands.run(['-C', project.path, 'list', '--all', '--flat', '--json', '--limit', '500'])).stdout))
    if (values.length >= 500) throw new AdapterError('ambiguous', 'Beads returned the 500 issue limit; narrow the project or paginate before treating this as a complete board')
    return values.map(normalizeIssue)
  }

  async get(projectValue: unknown, id: string): Promise<Issue> { return this.show(await this.check(projectValue), id) }

  async comments(projectValue: unknown, id: string): Promise<Array<{ id: string; author: string; text: string; createdAt: string }>> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    const values = records(parseJson((await this.commands.run(['-C', project.path, 'comments', id, '--json'])).stdout))
    return values.map((value) => {
      const item = object(value)
      if (typeof item.id !== 'string' || typeof item.text !== 'string' || typeof item.created_at !== 'string') throw new AdapterError('unavailable', 'Beads returned an invalid comment record')
      return { id: item.id, author: typeof item.author === 'string' ? item.author : '', text: item.text, createdAt: item.created_at }
    })
  }

  async status(projectValue: unknown, id: string, expected: string, next: string): Promise<Issue> {
    const project = await this.check(projectValue)
    if (!STATUSES.has(expected) || !STATUSES.has(next)) throw new AdapterError('unsupported', 'Status must be one of open, in_progress, blocked, or closed')
    const before = await this.show(project, id)
    if (before.status !== expected) throw new AdapterError('conflict', `Issue status changed from the expected ${expected} to ${before.status}`)
    try {
      await this.commands.run(['-C', project.path, 'update', id, '--status', next, '--if-status', expected, '--json'])
    } catch (error) {
      if (error instanceof AdapterError) throw error
      throw new AdapterError('unavailable', 'Status update outcome is unknown; refresh before any retry')
    }
    return this.show(project, id)
  }

  async comment(projectValue: unknown, id: string, text: string): Promise<{ issueId: string; added: true }> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    if (typeof text !== 'string' || !text.trim() || text.length > 16_000) throw new AdapterError('invalid', 'Comment must contain 1–16000 characters')
    await this.commands.run(['-C', project.path, 'comment', id, text])
    return { issueId: id, added: true }
  }

  async dependency(projectValue: unknown, id: string, blockerId: string): Promise<{ issueId: string; blockerId: string; type: 'blocks' }> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    await this.show(project, blockerId)
    await this.commands.run(['-C', project.path, 'link', id, blockerId, '--type', 'blocks'])
    return { issueId: id, blockerId, type: 'blocks' }
  }

  async label(projectValue: unknown, id: string, label: string): Promise<{ issueId: string; label: string }> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    if (!LABEL.test(label)) throw new AdapterError('unsupported', 'Unsupported Beads label format')
    await this.commands.run(['-C', project.path, 'label', 'add', id, label])
    return { issueId: id, label }
  }
}
