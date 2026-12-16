import { AdapterError } from './beads'
import type { Dashboard, FactoryProject, OrcaProjectRef, ProjectIdentity } from './model'

export const REGISTRY_KEY = 'factory.workspace-registry.v1'
export const MAX_PROJECTS = 64
const MAX_REGISTRY_BYTES = 256 * 1024

export type FocusContext = { workspaceId?: string; branch: string; displayName: string; terminals: Array<{ id: string; title?: string }> } | null
export type WorkspaceRow = { id: string; kind: 'worktree' | 'folder'; name: string; projectId?: string | null; path: string; hostId: string | null }
export type WorkspaceHost = { has(name: string): boolean; call(name: string, params?: unknown): Promise<unknown> }
export type OwnStorage = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<unknown> }
/** Orca's storage.get returns the stored JSON value directly (or null), not a `{ value }` envelope. */
export function ownStorageBoundary(storage: OwnStorage): OwnStorage {
  return { get: (key) => storage.get(key), set: (key, value) => storage.set(key, value) }
}
export type BeadsResolver = { resolve(path: unknown): Promise<ProjectIdentity> }

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AdapterError('unavailable', 'Orca returned malformed workspace data')
  return value as Record<string, unknown>
}
function validBeads(value: unknown): value is ProjectIdentity {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return ['path', 'projectId', 'hostId', 'fingerprint'].every((key) => typeof item[key] === 'string' && Boolean(item[key]))
}
function decodeRegistry(value: unknown): FactoryProject[] {
  if (value === null || value === undefined) return []
  const envelope = record(value)
  if (envelope.version !== 1 || !Array.isArray(envelope.projects) || envelope.projects.length > MAX_PROJECTS) throw new AdapterError('unavailable', 'Factory workspace registry is corrupt or exceeds its project limit')
  const projects = envelope.projects.map((item): FactoryProject => {
    const row = record(item)
    if (typeof row.projectId !== 'string' || !row.projectId || typeof row.hostId !== 'string' || !row.hostId || typeof row.workspacePath !== 'string' || !row.workspacePath || !validBeads(row.beads) || typeof row.registeredAt !== 'string') throw new AdapterError('unavailable', 'Factory workspace registry contains an invalid project identity')
    return { projectId: row.projectId, hostId: row.hostId, workspacePath: row.workspacePath, beads: row.beads, registeredAt: row.registeredAt }
  })
  const keys = projects.map((p) => `${p.projectId}\0${p.hostId}`)
  if (new Set(keys).size !== keys.length) throw new AdapterError('ambiguous', 'Factory workspace registry contains duplicate Orca project and host identities')
  if (new TextEncoder().encode(JSON.stringify(envelope)).byteLength > MAX_REGISTRY_BYTES) throw new AdapterError('unavailable', 'Factory workspace registry exceeds its storage budget')
  return projects
}

export class WorkspaceIdentityService {
  constructor(private readonly host: WorkspaceHost, private readonly storage: OwnStorage, private readonly beads: BeadsResolver, private readonly localHostId: string) {}

  private async hostCall(name: 'workspace.readContext' | 'workspace.list'): Promise<unknown> {
    if (!this.host.has(name)) throw new AdapterError('unsupported', `Orca host does not provide ${name}`)
    try { return await this.host.call(name, name === 'workspace.list' ? {} : undefined) }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/denied|permission|consent|not approved/i.test(message)) throw new AdapterError('permission', 'Orca workspace:read permission was denied or is unavailable')
      throw new AdapterError('unavailable', `Orca ${name} could not be read`)
    }
  }

  private async focusRows(): Promise<{ focus: FocusContext; rows: WorkspaceRow[] }> {
    const [focusValue, listValue] = await Promise.all([this.hostCall('workspace.readContext'), this.hostCall('workspace.list')])
    const focus = focusValue as FocusContext
    if (focus !== null && (!focus || typeof focus !== 'object' || (focus.workspaceId !== undefined && typeof focus.workspaceId !== 'string'))) throw new AdapterError('unavailable', 'Orca returned malformed focused workspace context')
    const result = record(listValue)
    if (!Array.isArray(result.workspaces) || result.truncated === true) throw new AdapterError('ambiguous', 'Orca workspace list is malformed or truncated')
    return { focus, rows: result.workspaces as WorkspaceRow[] }
  }

  async dashboard(): Promise<Dashboard> {
    let projects: FactoryProject[] = []
    try {
      projects = decodeRegistry(await this.storage.get(REGISTRY_KEY))
      const { focus, rows } = await this.focusRows()
      if (!focus) return { state: 'no_focus', projects, message: 'No Orca workspace is focused. Focus a registered workspace or open a local project to connect it.' }
      if (!focus.workspaceId) return { state: 'stale', projects, message: 'Focused workspace has no stable workspace ID; project identity cannot be verified.' }
      const matches = rows.filter((row) => row.id === focus.workspaceId)
      if (matches.length !== 1) return { state: matches.length ? 'ambiguous' : 'stale', projects, message: matches.length ? 'Focused workspace ID is ambiguous in Orca workspace.list.' : 'Focused workspace is missing from Orca workspace.list.' }
      const row = matches[0]
      if (!row.projectId || !row.hostId || !row.path) return { state: 'stale', projects, message: 'Focused workspace is missing stable project, host, or path identity.' }
      const focused = { projectId: row.projectId, hostId: row.hostId, name: row.name }
      if (row.hostId !== 'local') return { state: 'unsupported_remote', focused, projects, message: 'This project is on a remote Orca host. Factory Beads access is supported only on the local Orca host.' }
      const matchesProject = projects.filter((item) => item.projectId === row.projectId && item.hostId === row.hostId)
      if (matchesProject.length > 1) return { state: 'ambiguous', focused, projects, message: 'More than one Factory registration matches this Orca project and host.' }
      if (!matchesProject.length) return { state: 'unregistered', focused, projects, message: 'This focused local Orca project is not Factory-enabled. Connect it to register its Beads identity.' }
      if (matchesProject[0].workspacePath !== row.path) return { state: 'stale', focused, projects, message: 'The focused project path changed since registration. Reconnect it to validate its Beads identity.' }
      const beadsNow = await this.beads.resolve(row.path)
      if (beadsNow.projectId !== matchesProject[0].beads.projectId || beadsNow.fingerprint !== matchesProject[0].beads.fingerprint) return { state: 'stale', focused, projects, message: 'Beads project identity changed since registration. Reconnect before reading issues.' }
      return { state: 'ready', focused, projects, message: `${row.name} · Beads project ${beadsNow.projectId}` }
    } catch (error) {
      const failure = error instanceof AdapterError ? error : new AdapterError('unavailable', 'Workspace identity could not be verified')
      const state = failure.code === 'permission' ? 'permission' : failure.code === 'unsupported' ? 'unsupported' : failure.code === 'ambiguous' ? 'ambiguous' : failure.code === 'conflict' ? 'stale' : 'unavailable'
      return { state, projects, message: `${failure.code}: ${failure.message}` }
    }
  }

  async registerFocused(): Promise<FactoryProject> {
    const { focus, rows } = await this.focusRows()
    if (!focus?.workspaceId) throw new AdapterError('not_found', 'Focus a supported Orca workspace before connecting a Factory project')
    const matching = rows.filter((row) => row.id === focus.workspaceId)
    if (matching.length !== 1) throw new AdapterError(matching.length ? 'ambiguous' : 'not_found', 'Focused workspace identity could not be resolved uniquely')
    const row = matching[0]
    if (!row.projectId || !row.hostId || !row.path) throw new AdapterError('ambiguous', 'Focused workspace lacks stable project, host, or path identity')
    if (row.hostId !== 'local') throw new AdapterError('unsupported', 'Remote Orca workspaces cannot connect to local Beads')
    const beads = await this.beads.resolve(row.path)
    if (beads.hostId !== this.localHostId) throw new AdapterError('host_mismatch', 'Beads project and Orca worker do not share the verified local host')
    const projects = decodeRegistry(await this.storage.get(REGISTRY_KEY))
    const keyMatch = projects.filter((p) => p.projectId === row.projectId && p.hostId === row.hostId)
    if (keyMatch.length > 1) throw new AdapterError('ambiguous', 'Duplicate Factory registration exists for this Orca project and host')
    const project: FactoryProject = { projectId: row.projectId, hostId: row.hostId, workspacePath: row.path, beads, registeredAt: new Date().toISOString() }
    const next = [...projects.filter((p) => !(p.projectId === row.projectId && p.hostId === row.hostId)), project]
    if (next.length > MAX_PROJECTS) throw new AdapterError('unavailable', `Factory supports at most ${MAX_PROJECTS} registered projects`)
    const envelope = { version: 1, projects: next }
    if (new TextEncoder().encode(JSON.stringify(envelope)).byteLength > MAX_REGISTRY_BYTES) throw new AdapterError('unavailable', 'Factory workspace registry storage budget would be exceeded')
    await this.storage.set(REGISTRY_KEY, envelope)
    return project
  }

  async resolveRegistered(ref: OrcaProjectRef): Promise<FactoryProject> {
    if (!ref || typeof ref.projectId !== 'string' || typeof ref.hostId !== 'string') throw new AdapterError('invalid', 'A registered Orca project and host identity is required')
    const projects = decodeRegistry(await this.storage.get(REGISTRY_KEY))
    const registered = projects.filter((p) => p.projectId === ref.projectId && p.hostId === ref.hostId)
    if (registered.length !== 1) throw new AdapterError(registered.length ? 'ambiguous' : 'not_found', 'Selected Orca project is not uniquely registered')
    const { focus, rows } = await this.focusRows()
    if (!focus) throw new AdapterError('not_found', 'No Orca workspace is focused; Beads access is paused')
    if (!focus.workspaceId) throw new AdapterError('conflict', 'Focused Orca workspace has no stable identity; Beads access is paused')
    const focusedRows = rows.filter((row) => row.id === focus.workspaceId)
    if (focusedRows.length !== 1) throw new AdapterError(focusedRows.length ? 'ambiguous' : 'conflict', 'Focused Orca workspace is missing or ambiguous; Beads access is paused')
    const focused = focusedRows[0]
    if (!focused.projectId || !focused.hostId || !focused.path) throw new AdapterError('conflict', 'Focused Orca workspace identity is incomplete; Beads access is paused')
    if (focused.hostId !== 'local') throw new AdapterError('unsupported', 'Remote Orca workspaces cannot use local Beads')
    const focusedRegistration = projects.filter((p) => p.projectId === focused.projectId && p.hostId === focused.hostId)
    if (focusedRegistration.length > 1) throw new AdapterError('ambiguous', 'Focused Orca project has duplicate Factory registrations')
    if (!focusedRegistration.length) throw new AdapterError('not_found', 'Focused Orca project is not Factory-enabled; Beads access is paused')
    if (focusedRegistration[0].workspacePath !== focused.path) throw new AdapterError('conflict', 'Focused Orca project path changed since registration; Beads access is paused')
    const focusedBeads = await this.beads.resolve(focused.path)
    if (focusedBeads.hostId !== this.localHostId || focusedBeads.projectId !== focusedRegistration[0].beads.projectId || focusedBeads.fingerprint !== focusedRegistration[0].beads.fingerprint) throw new AdapterError('conflict', 'Focused Beads project identity is stale or belongs to another host; Beads access is paused')
    const matches = rows.filter((row) => row.projectId === ref.projectId && row.hostId === ref.hostId && row.path === registered[0].workspacePath)
    if (matches.length !== 1) throw new AdapterError(matches.length ? 'ambiguous' : 'conflict', 'Registered Orca project is stale or ambiguous in the current workspace list')
    if (matches[0].hostId !== 'local') throw new AdapterError('unsupported', 'Remote Orca workspaces cannot use local Beads')
    const beads = sameProject(focusedRegistration[0], registered[0]) ? focusedBeads : await this.beads.resolve(matches[0].path)
    if (beads.hostId !== this.localHostId || beads.projectId !== registered[0].beads.projectId || beads.fingerprint !== registered[0].beads.fingerprint) throw new AdapterError('conflict', 'Registered Beads project identity is stale or belongs to another host')
    return registered[0]
  }
}

function sameProject(a: FactoryProject, b: FactoryProject): boolean {
  return a.projectId === b.projectId && a.hostId === b.hostId && a.workspacePath === b.workspacePath
}
