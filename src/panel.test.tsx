import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

const emptyDashboard = { version: 1 as const, ok: true as const, value: { state: 'no_focus' as const, projects: [], message: 'No Orca workspace is focused.' } }

test('renders one global dashboard and explicit no-focus state', async () => {
  const host = mockHost({ requests: { 'factory.dashboard': () => emptyDashboard } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Refresh dashboard' })
  assert.ok(view.find({ text: 'Orca Factory' }))
  assert.ok(view.find({ text: /No Orca workspace is focused/ }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('shows registered-project selector and issues for a focused registered project', async () => {
  const project = { projectId: 'orca-project-1', hostId: 'local', workspacePath: '/repo', beads: { path: '/repo', projectId: 'beads-1', hostId: 'worker', fingerprint: 'fingerprint' }, registeredAt: 'now' }
  const host = mockHost({ requests: {
    'factory.dashboard': () => ({ version: 1, ok: true, value: { state: 'ready', focused: { projectId: project.projectId, hostId: 'local', name: 'repo' }, projects: [project], message: 'repo · Beads project beads-1' } }),
    'factory.issues.list': () => ({ version: 1, ok: true, value: [{ id: 'ORCATST-abc', title: 'A task', status: 'open', type: 'task', labels: [], revision: '1', dependencies: [] }] }),
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Refresh dashboard' })
  assert.ok(view.find({ text: /Selected · orca-project-1/ }))
  assert.equal(view.find({ text: /ORCATST-abc/ })?.text, 'ORCATST-abc · A task')
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('shows explicit capability and remote host failures without a manual path control', async () => {
  const host = mockHost({ requests: { 'factory.dashboard': () => ({ version: 1, ok: true, value: { state: 'unsupported_remote', focused: { projectId: 'p', hostId: 'ssh:h', name: 'remote' }, projects: [], message: 'Remote Orca host is unsupported' } }) } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Refresh dashboard' })
  assert.ok(view.find({ text: /Remote project access is unavailable/ }))
  assert.equal(view.find({ text: /project directory/ }), null)
  await view.unmount()
})
