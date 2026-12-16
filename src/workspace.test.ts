import { assert, test } from 'orca/testing'
import { AdapterError } from './beads'
import type { FactoryProject, ProjectIdentity } from './model'
import { ownStorageBoundary, REGISTRY_KEY, WorkspaceIdentityService, type FocusContext, type OwnStorage, type WorkspaceHost, type WorkspaceRow } from './workspace'

const beadsIdentity: ProjectIdentity = { path: '/repo', projectId: 'beads-1', hostId: 'worker-host', fingerprint: 'worker-host:beads-1:/repo' }
const localRow: WorkspaceRow = { id: 'workspace-1', kind: 'worktree', name: 'repo', projectId: 'orca-project-1', path: '/repo', hostId: 'local' }
const focus: FocusContext = { workspaceId: 'workspace-1', branch: 'main', displayName: 'repo', terminals: [] }

class FakeStorage implements OwnStorage {
  value: unknown = null
  writes = 0
  async get(key: string): Promise<unknown> { assert.equal(key, REGISTRY_KEY); return this.value }
  async set(key: string, value: unknown): Promise<unknown> { assert.equal(key, REGISTRY_KEY); this.value = value; this.writes++; return { ok: true } }
}
class FakeHost implements WorkspaceHost {
  focus: unknown = focus
  rows: unknown = [localRow]
  denied = false
  unavailable = false
  callFailure = false
  has(name: string): boolean { return !this.unavailable && (name === 'workspace.readContext' || name === 'workspace.list') }
  async call(name: string): Promise<unknown> {
    if (this.denied) throw new Error('permission denied')
    if (this.callFailure) throw new Error('host API unavailable')
    return name === 'workspace.readContext' ? this.focus : { workspaces: this.rows, truncated: false }
  }
}
const service = (host: FakeHost, storage = new FakeStorage(), beads = { resolve: async () => beadsIdentity }) => ({ identity: new WorkspaceIdentityService(host, storage, beads, 'worker-host'), storage })
const registration: FactoryProject = { projectId: 'orca-project-1', hostId: 'local', workspacePath: '/repo', beads: beadsIdentity, registeredAt: '2026-12-16T00:00:00.000Z' }

test('registers a focused local Orca project in bounded metadata and follows its exact identity', async () => {
  const host = new FakeHost()
  const { identity, storage } = service(host)
  const result = await identity.registerFocused()
  assert.equal(result.projectId, 'orca-project-1')
  assert.equal(storage.writes, 1)
  assert.deepEqual(await identity.dashboard(), { state: 'ready', focused: { projectId: 'orca-project-1', hostId: 'local', name: 'repo' }, projects: [result], message: 'repo · Beads project beads-1' })
  assert.equal(JSON.stringify(storage.value).includes('issue'), false)
})

test('uses Orca storage values directly and does not expect a value envelope', async () => {
  const raw: OwnStorage = {
    get: async (key) => { assert.equal(key, REGISTRY_KEY); return { version: 1, projects: [registration] } },
    set: async () => undefined,
  }
  const host = new FakeHost()
  const beads = { resolve: async () => beadsIdentity }
  const identity = new WorkspaceIdentityService(host, ownStorageBoundary(raw), beads, 'worker-host')
  const dashboard = await identity.dashboard()
  assert.equal(dashboard.state, 'ready')
  assert.equal(dashboard.projects.length, 1)
})

test('reports no focus and follows focus changes without matching display names', async () => {
  const host = new FakeHost()
  const { identity, storage } = service(host)
  storage.value = { version: 1, projects: [registration] }
  host.focus = null
  assert.equal((await identity.dashboard()).state, 'no_focus')
  host.focus = { ...focus, workspaceId: 'workspace-other', displayName: 'repo' }
  assert.equal((await identity.dashboard()).state, 'stale')
  host.focus = { ...focus, workspaceId: undefined }
  assert.equal((await identity.dashboard()).state, 'stale')
})

test('rejects duplicate and stale registry identities before reads', async () => {
  const host = new FakeHost()
  const { identity, storage } = service(host)
  storage.value = { version: 1, projects: [registration, registration] }
  assert.equal((await identity.dashboard()).state, 'ambiguous')
  storage.value = { version: 1, projects: [registration] }
  host.rows = [{ ...localRow, path: '/moved' }]
  assert.equal((await identity.dashboard()).state, 'stale')
  await assert.rejects(identity.resolveRegistered(registration), (error: unknown) => error instanceof AdapterError && error.code === 'conflict')
})

test('does not resolve Beads for a previously selected registration without a valid registered focus', async () => {
  const host = new FakeHost()
  const { storage } = service(host)
  storage.value = { version: 1, projects: [registration] }
  let beadsResolutions = 0
  const identity = service(host, storage, { resolve: async () => { beadsResolutions++; return beadsIdentity } }).identity

  host.focus = null
  await assert.rejects(identity.resolveRegistered(registration), (error: unknown) => error instanceof AdapterError && error.code === 'not_found')
  assert.equal(beadsResolutions, 0)

  host.focus = { ...focus, workspaceId: 'workspace-other' }
  host.rows = [localRow, { ...localRow, id: 'workspace-other', name: 'unregistered', projectId: 'other-project', path: '/other' }]
  await assert.rejects(identity.resolveRegistered(registration), (error: unknown) => error instanceof AdapterError && error.code === 'not_found')
  assert.equal(beadsResolutions, 0)
})

test('surfaces missing and denied workspace capability explicitly', async () => {
  const host = new FakeHost()
  const { identity } = service(host)
  host.unavailable = true
  assert.equal((await identity.dashboard()).state, 'unsupported')
  host.unavailable = false
  host.callFailure = true
  assert.equal((await identity.dashboard()).state, 'unavailable')
  host.callFailure = false
  host.denied = true
  assert.equal((await identity.dashboard()).state, 'permission')
  await assert.rejects(identity.registerFocused(), (error: unknown) => error instanceof AdapterError && error.code === 'permission')
})

test('refuses remote registration and refuses local Beads identity on a mismatched worker host', async () => {
  const host = new FakeHost()
  const { identity, storage } = service(host)
  host.rows = [{ ...localRow, hostId: 'ssh:builder' }]
  assert.equal((await identity.dashboard()).state, 'unsupported_remote')
  await assert.rejects(identity.registerFocused(), (error: unknown) => error instanceof AdapterError && error.code === 'unsupported')
  assert.equal(storage.writes, 0)
  let remotePathResolved = false
  const remoteRegistration: FactoryProject = { ...registration, hostId: 'ssh:builder', workspacePath: '/remote/repo' }
  host.rows = [{ ...localRow, hostId: 'ssh:builder', path: '/remote/repo' }]
  const stored = new FakeStorage()
  stored.value = { version: 1, projects: [remoteRegistration] }
  const guardedStored = service(host, stored, { resolve: async () => { remotePathResolved = true; return beadsIdentity } }).identity
  await assert.rejects(guardedStored.resolveRegistered({ projectId: remoteRegistration.projectId, hostId: remoteRegistration.hostId }), (error: unknown) => error instanceof AdapterError && error.code === 'unsupported')
  assert.equal(remotePathResolved, false)
  host.rows = [localRow]
  const otherHost = service(host, new FakeStorage(), { resolve: async () => ({ ...beadsIdentity, hostId: 'other-host' }) }).identity
  await assert.rejects(otherHost.registerFocused(), (error: unknown) => error instanceof AdapterError && error.code === 'host_mismatch')
})

test('rejects malformed or over-limit registry state', async () => {
  const host = new FakeHost()
  const { identity, storage } = service(host)
  storage.value = { version: 1, projects: Array.from({ length: 65 }, (_, n) => ({ ...registration, projectId: `project-${n}` })) }
  assert.equal((await identity.dashboard()).state, 'unavailable')
})
