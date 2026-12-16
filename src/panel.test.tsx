import { assert, hostError, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { DEFAULT_PIPELINE, pipelineRevision } from './pipeline'

test('keeps Beads failures visible instead of rendering an empty board as success', async () => {
  const host = mockHost({ requests: {
    'factory.project.resolve': () => ({ version: 1, ok: false, error: { code: 'unavailable', message: 'bd missing' } })
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Connect and refresh' })
  assert.ok(view.find({ text: /unavailable: bd missing/ }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('renders returned issues from the trusted worker', async () => {
  const identity = { path: '/tmp/project', projectId: 'project-1', hostId: 'host-1', fingerprint: 'host-1:project-1:/tmp/project' }
  const host = mockHost({ requests: {
    'factory.project.resolve': () => ({ version: 1, ok: true, value: identity }),
    'factory.issues.list': () => ({ version: 1, ok: true, value: [{ id: 'ORCATST-abc', title: 'A task', status: 'open', type: 'task', labels: [], revision: '1', dependencies: [] }] })
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Connect and refresh' })
  assert.ok(view.find({ text: /project-1/ }))
  assert.equal(view.find({ text: /ORCATST-abc/ })?.text, 'ORCATST-abc · A task')
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('pipeline editor previews modeled stages and reports a cancelled export visibly', async () => {
  const host = mockHost({
    requests: {
      'factory.pipeline.load': () => ({ version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' } }),
    },
    results: { 'files.saveAs': { status: 'cancelled' } },
  })
  const view = await mount(panel, { host })
  await view.press({ text: 'Load active pipeline' })
  assert.ok(view.find({ text: /executable work: 0/ }))
  assert.ok(view.find({ text: /intake · intake · modeled/ }))
  await view.select({ label: 'Preview task track' }, 'direct')
  assert.ok(view.find({ text: /direct-track · direct-track · modeled/ }))
  assert.ok(view.find({ text: /planning · planning · skipped/ }))
  await view.press({ text: 'Export JSON snapshot' })
  assert.ok(view.find({ text: /Export cancelled; no file was saved/ }))
  assert.equal(host.callsOf('files.saveAs').length, 1)
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('pipeline export reports a rejected save dialog visibly', async () => {
  const host = mockHost({
    requests: { 'factory.pipeline.load': () => ({ version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' } }) },
    results: { 'files.saveAs': () => { throw hostError('unavailable', 'save dialog unavailable') } },
  })
  const view = await mount(panel, { host })
  await view.press({ text: 'Load active pipeline' })
  await view.press({ text: 'Export JSON snapshot' })
  assert.ok(view.find({ text: /export failed:.*save dialog unavailable/ }))
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('invalid pasted pipeline fails visibly without a save request', async () => {
  const host = mockHost({ requests: {
    'factory.pipeline.load': () => ({ version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' } }),
    'factory.pipeline.save': () => ({ version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'stored' } }),
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Load active pipeline' })
  await view.type({ label: 'Versioned pipeline JSON' }, '{bad json', { replace: true })
  await view.press({ text: 'Validate and save revision' })
  assert.ok(view.find({ text: /invalid JSON/ }))
  assert.equal(host.callsOf('factory.pipeline.save').length, 0)
  await view.unmount()
})

test('valid pipeline edit saves a revision and shows its stage diff', async () => {
  const changed = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  changed.nodes[0].enabled = false
  const host = mockHost({ requests: {
    'factory.pipeline.load': () => ({ version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' } }),
    'factory.pipeline.save': () => ({ version: 1, ok: true, value: { pipeline: changed, revision: pipelineRevision(changed), source: 'stored' } }),
  }, results: { 'files.saveAs': { status: 'saved' } } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Load active pipeline' })
  await view.type({ label: 'Versioned pipeline JSON' }, JSON.stringify(changed), { replace: true })
  await view.press({ text: 'Validate and save revision' })
  assert.ok(view.find({ text: new RegExp(`Saved revision ${pipelineRevision(changed)}`) }))
  assert.ok(view.find({ text: /~ onboarding:/ }))
  await view.press({ text: 'Export JSON snapshot' })
  assert.ok(view.find({ text: /Exported sha256-/ }))
  const exported = host.callsOf('files.saveAs')[0] as { suggestedName: string; data: string }
  assert.equal(exported.suggestedName, '.orca/factory.pipeline.json')
  assert.ok(exported.data.includes('"schemaVersion": 1'))
  await view.unmount()
})
