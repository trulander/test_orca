import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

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
