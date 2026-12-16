import { assert, mountWorker, test } from 'orca/testing'
import { AdapterError, BeadsAdapter, BdBoundary, type CommandBoundary } from './beads'
import * as worker from './worker'

const issue = { id: 'ORCATST-joj', title: 'Probe', status: 'open', issue_type: 'task', labels: ['ready'], revision: 'r1', dependencies: [] }

class FakeBd implements CommandBoundary {
  calls: string[][] = []
  cwdCalls: Array<string | undefined> = []
  fail: Error | null = null
  record: unknown = issue
  listRecord: unknown = issue
  async run(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }> {
    this.calls.push(args)
    this.cwdCalls.push(cwd)
    if (this.fail) throw this.fail
    const command = args[2]
    if (command === 'context') return { stdout: JSON.stringify({ project_id: 'project-1', repo_root: '/tmp', beads_dir: '/tmp/.beads', is_redirected: false }), stderr: '' }
    if (command === 'list') return { stdout: JSON.stringify([this.listRecord]), stderr: '' }
    if (command === 'show') return { stdout: JSON.stringify([{ ...this.record as object, id: args[3] }]), stderr: '' }
    if (command === 'comments') return { stdout: JSON.stringify([{ id: 'comment-1', author: 'tester', text: 'hello', created_at: '2026-01-01T00:00:00Z' }]), stderr: '' }
    return { stdout: '{}', stderr: '' }
  }
}

test('resolves explicit project identity and returns canonical task mappings', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  assert.equal(project.projectId, 'project-1')
  assert.equal(project.hostId, 'test-host')
  assert.equal((await adapter.list(project))[0].id, 'ORCATST-joj')
  assert.equal((await adapter.comments(project, 'ORCATST-joj'))[0].text, 'hello')
  assert.ok(bd.calls.every((args) => args[0] === '-C' && args[1] === '/tmp'))
  assert.ok(bd.cwdCalls.every((cwd) => cwd === '/tmp'))
})

test('reports bounded actionable process errors without exposing CLI output', async () => {
  const invoke = (code: string | number) => new BdBoundary((_file, _args, _options, callback) => {
    const error = Object.assign(new Error('private diagnostic payload'), { code })
    callback(error, 'private stdout payload', 'private stderr payload')
  })
  for (const [code, expectedCode, phrase] of [
    ['ENOENT', 'unavailable', 'not available to the Orca worker'],
    ['EACCES', 'permission', 'cannot execute Beads CLI'],
    [1, 'unavailable', 'exited with code 1'],
  ] as const) {
    await assert.rejects(invoke(code).run(['-C', '/tmp', 'context', '--json']), (error: unknown) => {
      assert.ok(error instanceof AdapterError)
      assert.equal(error.code, expectedCode)
      assert.ok(error.message.includes(phrase))
      assert.ok(!error.message.includes('private'))
      return true
    })
  }
})

test('resolves redirected Beads identity when selected root and database match', async () => {
  const bd = new FakeBd()
  bd.run = async () => ({ stdout: JSON.stringify({ project_id: 'project-1', repo_root: '/tmp', beads_dir: '/tmp/.beads', is_redirected: true }), stderr: '' })
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  assert.equal((await adapter.resolve('/tmp')).projectId, 'project-1')
})

test('rejects malformed Beads records instead of normalizing them to empty values', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  const malformed: unknown[] = [
    { ...issue, title: undefined },
    { ...issue, status: 17 },
    { ...issue, issue_type: '' },
    { ...issue, labels: 'ready' },
    { ...issue, labels: ['ready', null] },
    { ...issue, dependencies: {} },
    { ...issue, dependencies: [{ id: 'ORCATST-blk' }] },
  ]
  for (const record of malformed) {
    bd.listRecord = record
    await assert.rejects(adapter.list(project), (error: unknown) => error instanceof AdapterError && error.code === 'unavailable')
  }
})

test('maps populated labels and dependency records only after validating their fields', async () => {
  const bd = new FakeBd()
  bd.listRecord = { ...issue, labels: undefined, dependencies: undefined, revision: undefined }
  bd.record = {
    ...issue,
    labels: ['ready'],
    dependencies: [{ id: 'ORCATST-blk', title: 'Blocker', status: 'open', issue_type: 'task', dependency_type: 'blocks' }],
  }
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  const result = (await adapter.list(project))[0]
  assert.deepEqual(result.labels, ['ready'])
  assert.equal(result.revision, 'r1')
  assert.deepEqual(result.dependencies, [{ id: 'ORCATST-blk', title: 'Blocker', status: 'open', type: 'task', dependencyType: 'blocks' }])
})

test('refuses a workspace whose project identity changed', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  bd.run = async (args) => {
    if (args[2] === 'context') return { stdout: JSON.stringify({ project_id: 'other-project', repo_root: '/tmp', beads_dir: '/tmp/.beads' }), stderr: '' }
    return { stdout: JSON.stringify([issue]), stderr: '' }
  }
  await assert.rejects(adapter.list(project), (error: unknown) => error instanceof AdapterError && error.code === 'conflict')
})

test('rejects Beads redirects to a different repository or database directory', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  bd.run = async () => ({ stdout: JSON.stringify({ project_id: 'project-1', repo_root: '/other', beads_dir: '/other/.beads' }), stderr: '' })
  await assert.rejects(adapter.resolve('/tmp'), (error: unknown) => error instanceof AdapterError && error.code === 'ambiguous')
  bd.run = async (args) => args[2] === 'context'
    ? { stdout: JSON.stringify({ project_id: 'project-1', repo_root: '/tmp', beads_dir: '/other/.beads' }), stderr: '' }
    : { stdout: JSON.stringify([issue]), stderr: '' }
  await assert.rejects(adapter.resolve('/tmp'), (error: unknown) => error instanceof AdapterError && error.code === 'ambiguous')
})

test('rejects malformed context JSON and incomplete project identity', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  bd.run = async () => ({ stdout: '{"project_id":', stderr: '' })
  await assert.rejects(adapter.resolve('/tmp'), (error: unknown) => error instanceof AdapterError && error.message === 'Beads returned malformed JSON')
  bd.run = async () => ({ stdout: JSON.stringify({ project_id: 'project-1', repo_root: '/tmp' }), stderr: '' })
  await assert.rejects(adapter.resolve('/tmp'), (error: unknown) => error instanceof AdapterError && error.code === 'ambiguous')
})

test('rejects host mismatch, unsupported status, malformed issue IDs, and missing bd distinctly', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'local-host', async (path) => path)
  await assert.rejects(adapter.get({ path: '/tmp', projectId: 'project-1', hostId: 'remote-host', fingerprint: 'remote' }, 'ORCATST-joj'), (error: unknown) => error instanceof AdapterError && error.code === 'host_mismatch')
  const project = await adapter.resolve('/tmp')
  await assert.rejects(adapter.status(project, 'ORCATST-joj', 'new', 'closed'), (error: unknown) => error instanceof AdapterError && error.code === 'unsupported')
  await assert.rejects(adapter.get(project, 'bad-id'), (error: unknown) => error instanceof AdapterError && error.code === 'invalid')
  bd.fail = new AdapterError('unavailable', 'bd executable missing')
  await assert.rejects(adapter.list(project), (error: unknown) => error instanceof AdapterError && error.code === 'unavailable')
})

test('status updates use Beads conditional status guard and dependency/comment/label mutations are explicit', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  await adapter.status(project, 'ORCATST-joj', 'open', 'in_progress')
  assert.ok(bd.calls.some((args) => args.includes('--if-status') && args.includes('open')))
  await adapter.comment(project, 'ORCATST-joj', 'smoke comment')
  await adapter.dependency(project, 'ORCATST-joj', 'ORCATST-abc')
  await adapter.label(project, 'ORCATST-joj', 'smoke:test6')
  assert.ok(bd.calls.some((args) => args[2] === 'comment'))
  assert.ok(bd.calls.some((args) => args[2] === 'link' && args.includes('--type') && args.includes('blocks')))
  assert.ok(bd.calls.some((args) => args[2] === 'label' && args[3] === 'add'))
})

test('preserves unavailable and conditional conflict outcomes on status writes', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  bd.fail = new AdapterError('unavailable', 'bd executable missing')
  await assert.rejects(adapter.status(project, 'ORCATST-joj', 'open', 'closed'), (error: unknown) => error instanceof AdapterError && error.code === 'unavailable')
  bd.fail = new AdapterError('conflict', 'if-status precondition failed')
  await assert.rejects(adapter.status(project, 'ORCATST-joj', 'open', 'closed'), (error: unknown) => error instanceof AdapterError && error.code === 'conflict')
  bd.fail = new AdapterError('outcome_unknown', 'write timed out')
  await assert.rejects(adapter.comment(project, 'ORCATST-joj', 'do not retry automatically'), (error: unknown) => error instanceof AdapterError && error.code === 'outcome_unknown')
})

test('fails closed rather than returning a truncated board at the CLI result limit', async () => {
  const bd = new FakeBd()
  const adapter = new BeadsAdapter(bd, 'test-host', async (path) => path)
  const project = await adapter.resolve('/tmp')
  bd.run = async (args) => args[2] === 'context'
    ? { stdout: JSON.stringify({ project_id: 'project-1', repo_root: '/tmp', beads_dir: '/tmp/.beads' }), stderr: '' }
    : { stdout: JSON.stringify(Array.from({ length: 500 }, (_, n) => ({ ...issue, id: `ORCATST-${n.toString(36)}` }))), stderr: '' }
  await assert.rejects(adapter.list(project), (error: unknown) => error instanceof AdapterError && error.code === 'ambiguous')
})

test('pipeline worker loads default, saves a revision, and rejects bypass attempts', async () => {
  const instance = await mountWorker(worker)
  const loaded = await instance.request('factory.pipeline.load', { version: 1 })
  assert.equal(loaded.ok, true)
  if (!loaded.ok) return
  assert.equal(loaded.value.source, 'default')
  const candidate = JSON.parse(JSON.stringify(loaded.value.pipeline))
  candidate.nodes[0].enabled = false
  const saved = await instance.request('factory.pipeline.save', { version: 1, pipeline: candidate })
  assert.equal(saved.ok, true)
  const bypass = await instance.request('factory.pipeline.save', { version: 1, pipeline: { ...candidate, invariants: [] } })
  assert.equal(bypass.ok, false)
  assert.equal((await instance.request('factory.pipeline.load', { version: 1 })).ok, true)
  assert.ok(instance.host.calls.length > 0)
  assert.ok(instance.host.calls.every(call => call.method.startsWith('storage.')))
})
