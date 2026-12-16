import { execFile as nodeExecFile } from 'node:child_process'
import { hostname } from 'node:os'
import { realpath } from 'node:fs/promises'
import type { FailureCode, Issue, IssueDependency, ProjectIdentity } from './model'

const ID = /^[A-Z][A-Z0-9]*-[a-z0-9]+$/
const LABEL = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/
const STATUSES = new Set(['open', 'in_progress', 'blocked', 'closed'])

export class AdapterError extends Error {
  constructor(readonly code: FailureCode, message: string) { super(message) }
}

export interface CommandBoundary {
  run(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }>
}

function safeCliFailure(stderr: string, code: number): string {
  const output = stderr.toLowerCase()
  if (/permission denied|access denied|operation not permitted/.test(output)) return 'Beads CLI could not access a required file or directory; check permissions for the project and its .beads directory.'
  if (/not a git repository|no git repository|repository root/.test(output)) return 'Beads CLI could not identify the selected Git repository; choose its repository root.'
  if (/database.*(not found|unavailable|open|connect)|dolt.*(not found|unavailable|open|connect)/.test(output)) return 'Beads CLI could not open its project database; check the project database configuration and availability.'
  if (/redirect|redirected/.test(output)) return 'Beads CLI could not resolve the project redirect; check the selected project and redirect configuration.'
  if (/config(uration)?.*(invalid|error|not found)|invalid.*config/.test(output)) return 'Beads CLI rejected its project configuration; check the project configuration.'
  if (/unknown flag|flag provided but not defined|unknown command/.test(output)) return 'Beads CLI rejected the requested context command; verify the installed CLI version.'
  return `Beads CLI exited with code ${code}; its diagnostic did not match a recognized safe cause. Check the CLI and project configuration, then reconnect.`
}

export class BdBoundary implements CommandBoundary {
  constructor(private readonly execFile = nodeExecFile) {}

  async run(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }> {
    try {
      return await new Promise((resolve, reject) => {
        this.execFile('bd', args, { cwd, timeout: 20_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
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
      // execFile errors carry the reliable process-start/exit facts in `code`.
      // CLI output is untrusted (and may contain issue text or credentials), so
      // only use it for classification and never include it in a user reply.
      const diagnostic = `${e.stderr ?? ''} ${e.message ?? ''}`
      const mutating = ['update', 'comment', 'link', 'label'].includes(args[2] ?? '')
      if (e.code === 'ENOENT') throw new AdapterError('unavailable', 'Beads CLI `bd` is not available to the Orca worker. Install it for this host and ensure its executable directory is on the Orca process PATH, then reconnect.')
      if (e.code === 'EACCES') throw new AdapterError('permission', 'The Orca worker cannot execute Beads CLI `bd`. Check executable permissions and access to the executable directory.')
      const code: FailureCode = e.code === 'ETIMEDOUT' && mutating ? 'outcome_unknown'
        : /permission|forbidden|access denied/i.test(diagnostic) ? 'permission'
        : /revision|if-status|conflict|changed/i.test(diagnostic) || e.code === 13 ? 'conflict'
        : 'unavailable'
      if (typeof e.code === 'number') throw new AdapterError(code, safeCliFailure(e.stderr ?? '', e.code))
      if (e.code === 'ETIMEDOUT') throw new AdapterError(mutating ? 'outcome_unknown' : 'unavailable', mutating ? 'Beads command timed out; its write outcome is unknown. Refresh before retrying.' : 'Beads CLI timed out while reading project context; check the CLI and project availability.')
      throw new AdapterError(code, 'Beads command could not be completed. Check the CLI and project availability, then reconnect.')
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

function requiredString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key]
  if (typeof value !== 'string' || !value.trim()) {
    throw new AdapterError('unavailable', `Beads ${context} is missing a valid ${key} field`)
  }
  return value
}

function normalizeDependency(value: unknown, issueId: string): IssueDependency {
  const dependency = object(value)
  const id = requiredString(dependency, 'id', `dependency for ${issueId}`)
  if (!ID.test(id)) throw new AdapterError('unavailable', `Beads dependency for ${issueId} has a non-canonical issue ID`)
  return {
    id,
    title: requiredString(dependency, 'title', `dependency ${id}`),
    status: requiredString(dependency, 'status', `dependency ${id}`),
    type: requiredString(dependency, 'issue_type', `dependency ${id}`),
    dependencyType: requiredString(dependency, 'dependency_type', `dependency ${id}`),
  }
}

type ValidIssueRecord = { id: string; title: string; status: string; type: string; labels: string[]; revision?: string; dependencies: IssueDependency[] }

function validateIssueRecord(value: unknown): ValidIssueRecord {
  const issue = object(value)
  const id = requiredString(issue, 'id', 'issue')
  if (!ID.test(id)) throw new AdapterError('unavailable', 'Beads issue has a non-canonical ID')
  const rawLabels = issue.labels
  // Beads 1.3 omits labels/dependencies when the corresponding relation set is empty.
  // If present, both fields must match their documented JSON shape exactly.
  if (rawLabels !== undefined && (!Array.isArray(rawLabels) || !rawLabels.every((label) => typeof label === 'string' && label.trim().length > 0 && label.length <= 256 && !/[\u0000-\u001f\u007f]/u.test(label)))) {
    throw new AdapterError('unavailable', `Beads issue ${id} has malformed labels`)
  }
  const rawDependencies = issue.dependencies
  if (rawDependencies !== undefined && !Array.isArray(rawDependencies)) {
    throw new AdapterError('unavailable', `Beads issue ${id} has malformed dependencies`)
  }
  const revision = issue.revision
  if (revision !== undefined && (typeof revision !== 'string' || !revision.trim())) {
    throw new AdapterError('unavailable', `Beads issue ${id} has a malformed revision`)
  }
  return {
    id,
    title: requiredString(issue, 'title', `issue ${id}`),
    status: requiredString(issue, 'status', `issue ${id}`),
    type: requiredString(issue, 'issue_type', `issue ${id}`),
    labels: rawLabels === undefined ? [] : rawLabels,
    ...(typeof revision === 'string' ? { revision } : {}),
    dependencies: rawDependencies === undefined ? [] : rawDependencies.map((dependency) => normalizeDependency(dependency, id)),
  }
}

function normalizeIssue(value: unknown): Issue {
  const validated = validateIssueRecord(value)
  if (!validated.revision) throw new AdapterError('unavailable', `Beads issue ${validated.id} is missing a valid revision field`)
  return { ...validated, revision: validated.revision }
}

function issueEnvelope(value: unknown): Issue {
  // bd show --json is a one-element array in the supported 1.3 contract.
  return normalizeIssue(records(value)[0])
}

async function mapBounded<T, U>(values: T[], concurrency: number, map: (value: T) => Promise<U>): Promise<U[]> {
  const results = new Array<U>(values.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (true) {
      const index = next++
      if (index >= values.length) return
      results[index] = await map(values[index])
    }
  }))
  return results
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
    // Pin both process cwd and Beads' explicit -C to the selected project. A
    // trusted worker may start in a host-owned runtime directory with different
    // traversal/redirect semantics than an interactive shell.
    const context = object(parseJson((await this.commands.run(['-C', canonical, 'context', '--json'], canonical)).stdout))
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
    const issue = issueEnvelope(parseJson((await this.commands.run(['-C', project.path, 'show', id, '--json'], project.path)).stdout))
    if (issue.id !== id) throw new AdapterError('ambiguous', 'Beads returned a different issue identity than requested')
    return issue
  }

  async list(projectValue: unknown): Promise<Issue[]> {
    const project = await this.check(projectValue)
    const values = records(parseJson((await this.commands.run(['-C', project.path, 'list', '--all', '--flat', '--json', '--limit', '500'], project.path)).stdout))
    if (values.length >= 500) throw new AdapterError('ambiguous', 'Beads returned the 500 issue limit; narrow the project or paginate before treating this as a complete board')
    const rows = values.map((value) => validateIssueRecord(value))
    // bd list omits revision and empty relation fields; show is the authoritative detail record.
    // Hydrate each row so relation arrays are validated rather than inferred from list omissions.
    return mapBounded(rows, 8, (row) => this.show(project, row.id))
  }

  async get(projectValue: unknown, id: string): Promise<Issue> { return this.show(await this.check(projectValue), id) }

  async comments(projectValue: unknown, id: string): Promise<Array<{ id: string; author: string; text: string; createdAt: string }>> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    const values = records(parseJson((await this.commands.run(['-C', project.path, 'comments', id, '--json'], project.path)).stdout))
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
      await this.commands.run(['-C', project.path, 'update', id, '--status', next, '--if-status', expected, '--json'], project.path)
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
    await this.commands.run(['-C', project.path, 'comment', id, text], project.path)
    return { issueId: id, added: true }
  }

  async dependency(projectValue: unknown, id: string, blockerId: string): Promise<{ issueId: string; blockerId: string; type: 'blocks' }> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    await this.show(project, blockerId)
    await this.commands.run(['-C', project.path, 'link', id, blockerId, '--type', 'blocks'], project.path)
    return { issueId: id, blockerId, type: 'blocks' }
  }

  async label(projectValue: unknown, id: string, label: string): Promise<{ issueId: string; label: string }> {
    const project = await this.check(projectValue)
    await this.show(project, id)
    if (!LABEL.test(label)) throw new AdapterError('unsupported', 'Unsupported Beads label format')
    await this.commands.run(['-C', project.path, 'label', 'add', id, label], project.path)
    return { issueId: id, label }
  }
}
