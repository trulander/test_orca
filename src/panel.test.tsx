import { assert, mockHost, mount, test } from 'orca/testing'
import type { Dashboard, Reply } from './model'
import * as panel from './panel'
import { DEFAULT_PIPELINE, pipelineRevision } from './pipeline'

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

test('global Pipeline control opens the installation editor even with no selected project', async () => {
  let loadCalls = 0
  let saveCalls = 0
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  const savedRevision = pipelineRevision(candidate)
  const host = mockHost({ requests: {
    'factory.dashboard': () => emptyDashboard,
    'factory.pipeline.load': () => { loadCalls++; return { version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' } } },
    'factory.pipeline.save': () => { saveCalls++; return { version: 1, ok: true, value: { pipeline: candidate, revision: savedRevision, source: 'stored' } } },
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Pipeline' })
  await view.settled()
  assert.equal(loadCalls, 1)
  assert.ok(view.find({ text: /Active revision: sha256-/ }))
  assert.ok(view.find({ text: 'Validate and save revision' }))
  assert.ok(view.find({ text: 'Import pasted JSON snapshot' }))
  assert.ok(view.find({ text: /executable work: 0/ }))
  assert.ok(view.find({ text: 'Back to Factory dashboard' }))
  await view.type({ label: 'Pipeline JSON · paste to import or edit' }, JSON.stringify(candidate), { replace: true })
  await view.press({ text: 'Validate and save revision' })
  assert.equal(saveCalls, 1)
  assert.ok(view.find({ text: new RegExp(`Active revision: ${savedRevision}`) }))
  assert.ok(view.find({ text: new RegExp(`Saved revision ${savedRevision}`) }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('export active snapshot uses user-triggered files.saveAs with the convention filename and reports saved, cancelled and unavailable results', async () => {
  const mountWith = async (results?: Record<string, unknown>) => {
    const host = mockHost({ requests: {
      'factory.dashboard': () => emptyDashboard,
      'factory.pipeline.load': () => ({ version: 1, ok: true, value: { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' } }),
    }, results })
    const view = await mount(panel, { host })
    await view.press({ text: 'Pipeline' })
    await view.settled()
    await view.press({ text: 'Export active JSON snapshot' })
    await view.settled()
    return { host, view }
  }
  {
    const { host, view } = await mountWith({ 'files.saveAs': { status: 'saved' } })
    const saves = host.calls.filter(call => call.method === 'files.saveAs')
    assert.equal(saves.length, 1)
    assert.deepEqual(saves[0].params, { suggestedName: '.orca/factory.pipeline.json', mimeType: 'application/json', data: JSON.stringify(DEFAULT_PIPELINE, null, 2) })
    assert.ok(view.find({ text: new RegExp(`Exported active revision ${pipelineRevision(DEFAULT_PIPELINE)}`) }))
    assert.deepEqual(view.errors, [])
    await view.unmount()
  }
  {
    const { host, view } = await mountWith({ 'files.saveAs': { status: 'cancelled' } })
    assert.equal(host.calls.filter(call => call.method === 'files.saveAs').length, 1)
    assert.ok(view.find({ text: 'Export cancelled; no file was saved.' }))
    await view.unmount()
  }
  {
    const { host, view } = await mountWith({ 'files.saveAs': () => { throw new Error('not permitted') } })
    assert.equal(host.calls.filter(call => call.method === 'files.saveAs').length, 1)
    assert.ok(view.find({ text: /Export failed: not permitted/ }))
    await view.unmount()
  }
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

test('clears loaded issues on focus loss and sends no further issue-list request', async () => {
  const project = { projectId: 'orca-project-1', hostId: 'local', workspacePath: '/repo', beads: { path: '/repo', projectId: 'beads-1', hostId: 'worker', fingerprint: 'fingerprint' }, registeredAt: 'now' }
  let dashboard: Reply<Dashboard> = { version: 1, ok: true, value: { state: 'ready', focused: { projectId: project.projectId, hostId: 'local', name: 'repo' }, projects: [project], message: 'repo ready' } }
  let issueListCalls = 0
  const host = mockHost({ requests: {
    'factory.dashboard': () => dashboard,
    'factory.issues.list': () => {
      issueListCalls++
      return { version: 1, ok: true, value: [{ id: 'ORCATST-abc', title: 'A task', status: 'open', type: 'task', labels: [], revision: '1', dependencies: [] }] }
    },
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Refresh dashboard' })
  assert.equal(issueListCalls, 1)
  assert.ok(view.find({ text: /ORCATST-abc/ }))

  dashboard = { version: 1, ok: true, value: { state: 'no_focus', projects: [project], message: 'No Orca workspace is focused.' } }
  await view.emit('workspace.changed', { context: null })
  await view.settled()
  assert.equal(issueListCalls, 1)
  assert.equal(view.find({ text: /ORCATST-abc/ }), null)
  assert.equal(view.find({ text: /Start \(Beads status\)/ }), null)
  assert.equal(view.find({ text: /Selected · orca-project-1/ }), null)
  for (const state of ['stale', 'ambiguous', 'permission', 'unavailable', 'unsupported', 'unsupported_remote'] as const) {
    dashboard = { version: 1, ok: true, value: { state, focused: { projectId: project.projectId, hostId: state === 'unsupported_remote' ? 'ssh:host' : 'local', name: 'repo' }, projects: [project], message: `${state} focus` } }
    await view.emit('workspace.changed', { context: { workspaceId: 'workspace-1', branch: 'main', displayName: 'repo', terminals: [] } })
    await view.settled()
    assert.equal(issueListCalls, 1)
    assert.equal(view.find({ text: /ORCATST-abc/ }), null)
    assert.equal(view.find({ text: /Start \(Beads status\)/ }), null)
    assert.equal(view.find({ text: /Selected · orca-project-1/ }), null)
  }
  await view.unmount()
})

test('clears loaded issues when focus moves to an unregistered project', async () => {
  const project = { projectId: 'orca-project-1', hostId: 'local', workspacePath: '/repo', beads: { path: '/repo', projectId: 'beads-1', hostId: 'worker', fingerprint: 'fingerprint' }, registeredAt: 'now' }
  let dashboard: Reply<Dashboard> = { version: 1, ok: true, value: { state: 'ready', focused: { projectId: project.projectId, hostId: 'local', name: 'repo' }, projects: [project], message: 'repo ready' } }
  let issueListCalls = 0
  const host = mockHost({ requests: {
    'factory.dashboard': () => dashboard,
    'factory.issues.list': () => {
      issueListCalls++
      return { version: 1, ok: true, value: [{ id: 'ORCATST-abc', title: 'A task', status: 'open', type: 'task', labels: [], revision: '1', dependencies: [] }] }
    },
  } })
  const view = await mount(panel, { host })
  await view.press({ text: 'Refresh dashboard' })
  assert.equal(issueListCalls, 1)
  assert.ok(view.find({ text: /ORCATST-abc/ }))

  dashboard = { version: 1, ok: true, value: { state: 'unregistered', focused: { projectId: 'other-project', hostId: 'local', name: 'other' }, projects: [project], message: 'Focused project is not registered.' } }
  await view.emit('workspace.changed', { context: { workspaceId: 'other-workspace', branch: 'main', displayName: 'other', terminals: [] } })
  await view.settled()
  assert.equal(issueListCalls, 1)
  assert.equal(view.find({ text: /ORCATST-abc/ }), null)
  assert.equal(view.find({ text: /Start \(Beads status\)/ }), null)
  assert.equal(view.find({ text: /Selected · orca-project-1/ }), null)
  await view.unmount()
})
