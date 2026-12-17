import { assert, mount, test } from 'orca/testing'
import { DEFAULT_PIPELINE, pipelineRevision } from './pipeline'
import { PipelineEditor, type PipelineEditorActions } from './pipeline-editor'

test('renders a modeled-only preview and keeps invalid JSON visible without saving', async () => {
  let saves = 0
  const actions: PipelineEditorActions = {
    async save(candidate) { saves++; return { pipeline: candidate as typeof DEFAULT_PIPELINE, revision: 'sha256-test' } },
    async import(candidate) { return { pipeline: candidate as typeof DEFAULT_PIPELINE, revision: 'sha256-test' } },
    async exportSnapshot() { return 'cancelled' },
  }
  const view = await mount(() => <PipelineEditor activePipeline={DEFAULT_PIPELINE} activeRevision={pipelineRevision(DEFAULT_PIPELINE)} actions={actions} />)
  assert.ok(view.find({ text: /executable work: 0/ }))
  assert.ok(view.find({ text: /mandatory human gate/ }))
  await view.type({ label: 'Pipeline JSON · paste to import or edit' }, '{ invalid json', { replace: true })
  assert.ok(view.find({ text: /Invalid JSON/ }))
  assert.equal(saves, 0)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('saves a valid edited revision and reports the persistence result', async () => {
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  let savedRevision = ''
  const actions: PipelineEditorActions = {
    async save(value) { savedRevision = pipelineRevision(value as typeof DEFAULT_PIPELINE); return { pipeline: value as typeof DEFAULT_PIPELINE, revision: savedRevision } },
    async import(value) { return { pipeline: value as typeof DEFAULT_PIPELINE, revision: pipelineRevision(value as typeof DEFAULT_PIPELINE) } },
    async exportSnapshot() { return 'saved' },
  }
  const view = await mount(() => <PipelineEditor activePipeline={DEFAULT_PIPELINE} activeRevision={pipelineRevision(DEFAULT_PIPELINE)} actions={actions} />)
  await view.type({ label: 'Pipeline JSON · paste to import or edit' }, JSON.stringify(candidate), { replace: true })
  assert.ok(view.find({ text: /Candidate revision: sha256-/ }))
  await view.press({ text: 'Validate and save revision' })
  assert.equal(savedRevision, pipelineRevision(candidate))
  assert.ok(view.find({ text: /Saved revision sha256-/ }))
  await view.unmount()
})

test('simulates a bounded task-track branch and reports failed persistence', async () => {
  const actions: PipelineEditorActions = {
    async save() { throw new Error('storage unavailable') },
    async import() { throw new Error('storage unavailable') },
    async exportSnapshot() { return 'cancelled' },
  }
  const revision = pipelineRevision(DEFAULT_PIPELINE)
  const view = await mount(() => <PipelineEditor activePipeline={DEFAULT_PIPELINE} activeRevision={revision} actions={actions} />)
  await view.select({ label: 'Task track' }, 'direct')
  const tree = JSON.stringify(view.tree())
  assert.match(tree, /planning.*skipped.*not-matched/s)
  assert.match(tree, /direct-track.*modeled.*matched/s)
  await view.press({ text: 'Validate and save revision' })
  assert.ok(view.find({ text: new RegExp(`Save failed; active revision remains ${revision}: storage unavailable`) }))
  await view.press({ text: 'Export active JSON snapshot' })
  assert.ok(view.find({ text: 'Export cancelled; no file was saved.' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
