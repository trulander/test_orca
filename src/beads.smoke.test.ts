import { assert, test } from 'orca/testing'
import { BeadsAdapter, BdBoundary } from './beads'

test('disposable Beads integration smoke (opt in with TEST6_BEADS_PROJECT and TEST6_BEADS_ISSUE)', async () => {
  const env = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
  const projectPath = env.TEST6_BEADS_PROJECT
  const issueId = env.TEST6_BEADS_ISSUE
  if (!projectPath || !issueId) return

  const commands = new BdBoundary()
  const adapter = new BeadsAdapter(commands)
  const project = await adapter.resolve(projectPath)
  const before = await adapter.get(project, issueId)
  assert.equal(before.id, issueId)
  assert.ok((await adapter.list(project)).some((issue) => issue.id === issueId))
  assert.ok(Array.isArray(await adapter.comments(project, issueId)))

  const label = 'smoke:test6'
  let blockerId = ''
  let dependencyAdded = false
  let labelAdded = false
  const smokeComment = 'TEST-6 Beads adapter integration smoke'
  try {
    if (!(await adapter.comments(project, issueId)).some((comment) => comment.text === smokeComment)) await adapter.comment(project, issueId, smokeComment)
    await adapter.label(project, issueId, label)
    labelAdded = true
    await adapter.status(project, issueId, before.status, 'in_progress')
    const created = JSON.parse((await commands.run(['-C', project.path, 'create', '--title', 'TEST-6 temporary dependency smoke', '--type', 'task', '--json'], project.path)).stdout) as { id: string }
    blockerId = created.id
    await adapter.dependency(project, issueId, blockerId)
    dependencyAdded = true
    const linked = await adapter.get(project, issueId)
    assert.ok(linked.dependencies.some((dependency) => Boolean(dependency && typeof dependency === 'object' && (dependency as { id?: string }).id === blockerId)))
  } finally {
    if (blockerId) {
      if (dependencyAdded) await commands.run(['-C', project.path, 'dep', 'remove', issueId, blockerId], project.path)
      await commands.run(['-C', project.path, 'delete', blockerId, '--force'], project.path)
    }
    if (labelAdded) await commands.run(['-C', project.path, 'label', 'remove', issueId, label], project.path)
    const current = await adapter.get(project, issueId)
    if (current.status !== before.status) await adapter.status(project, issueId, current.status, before.status)
  }
})
