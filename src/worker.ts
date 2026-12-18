import type { OrcaWorkerApi } from 'orca/worker'
import { hostname } from 'node:os'
import { AdapterError, BeadsAdapter, BdBoundary } from './beads'
import type { FailureCode, Issue, OrcaProjectRef, Reply } from './model'
import { ownStorageBoundary, WorkspaceIdentityService } from './workspace'
import { pipelineAction, pipelineStorage, type PipelineStorageApi } from './pipeline-worker'
import { PipelineStoreError } from './pipeline-store'

type WorkerInputs = {
  'factory.dashboard': { version: 1 }
  'factory.project.connect': { version: 1 }
  'factory.issues.list': { version: 1; project: OrcaProjectRef }
  'factory.issue.get': { version: 1; project: OrcaProjectRef; issueId: string }
  'factory.issue.comments': { version: 1; project: OrcaProjectRef; issueId: string }
  'factory.issue.status': { version: 1; project: OrcaProjectRef; issueId: string; expectedStatus: string; status: string }
  'factory.issue.comment': { version: 1; project: OrcaProjectRef; issueId: string; text: string }
  'factory.issue.dependency': { version: 1; project: OrcaProjectRef; issueId: string; blockerId: string }
  'factory.issue.label': { version: 1; project: OrcaProjectRef; issueId: string; label: string }
}
type WorkerPanelApi = { handle<K extends keyof WorkerInputs>(name: K, handler: (input: WorkerInputs[K]) => unknown): unknown }
type NativeApi = {
  host: { has(name: string): boolean; call(name: string, params?: unknown): Promise<unknown> }
  storage: PipelineStorageApi
}

const adapter = new BeadsAdapter(new BdBoundary())
const failure = (error: unknown): { code: FailureCode; message: string } => error instanceof AdapterError
  ? { code: error.code, message: error.message }
  : { code: 'unavailable', message: error instanceof Error ? error.message : 'Unexpected Factory worker failure' }
const reply = async <T>(action: () => Promise<T>): Promise<Reply<T>> => {
  try { return { version: 1, ok: true, value: await action() } }
  catch (error) { return { version: 1, ok: false, error: failure(error) } }
}
const validVersion = (input: unknown): input is { version: 1 } => Boolean(input && typeof input === 'object' && (input as { version?: unknown }).version === 1)
const validProject = (input: unknown): input is { version: 1; project: OrcaProjectRef } => validVersion(input) && 'project' in input
const validIssue = (input: unknown): input is { version: 1; project: OrcaProjectRef; issueId: string } => validProject(input) && 'issueId' in input && typeof input.issueId === 'string'

export default function activate(orca: OrcaWorkerApi): void {
  const panels = orca.panels as unknown as WorkerPanelApi
  const native = orca as unknown as NativeApi
  const identity = new WorkspaceIdentityService(
    native.host,
    ownStorageBoundary(native.storage),
    adapter,
    hostname(),
  )
  for (const operation of ['load', 'validate', 'preview', 'diff', 'save', 'import', 'revision', 'revisions']) {
    const name = `factory.pipeline.${operation}`
    panels.handle(name as never, async (input: unknown) => {
      try { return { version: 1, ok: true, value: await pipelineAction(pipelineStorage(native.storage), name, input) } }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const code = error instanceof PipelineStoreError ? error.code
          : message.startsWith('Revision conflict:') ? 'conflict'
          : message.startsWith('Malformed') || message.startsWith('Unknown pipeline operation') ? 'invalid'
          : 'unavailable'
        return { version: 1, ok: false, error: { code, message } }
      }
    })
  }
  const resolve = async (ref: OrcaProjectRef) => {
    const registered = await identity.resolveRegistered(ref)
    return registered.beads
  }
  panels.handle('factory.dashboard', async (input) => validVersion(input) ? reply(() => identity.dashboard()) : { version: 1, ok: false, error: { code: 'invalid', message: 'Protocol version 1 is required' } })
  panels.handle('factory.project.connect', async (input) => validVersion(input) ? reply(() => identity.registerFocused()) : { version: 1, ok: false, error: { code: 'invalid', message: 'Protocol version 1 is required' } })
  panels.handle('factory.issues.list', async (input) => validProject(input) ? reply(async () => adapter.list(await resolve(input.project))) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed registered-project request' } })
  panels.handle('factory.issue.get', async (input) => validIssue(input) ? reply(async () => adapter.get(await resolve(input.project), input.issueId)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed issue request' } })
  panels.handle('factory.issue.comments', async (input) => validIssue(input) ? reply(async () => adapter.comments(await resolve(input.project), input.issueId)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed comments request' } })
  panels.handle('factory.issue.status', async (input) => {
    if (!validIssue(input) || typeof (input as { expectedStatus?: unknown }).expectedStatus !== 'string' || typeof (input as { status?: unknown }).status !== 'string') return { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed status request' } }
    const value = input as typeof input & { expectedStatus: string; status: string }
    return reply(async () => adapter.status(await resolve(value.project), value.issueId, value.expectedStatus, value.status))
  })
  panels.handle('factory.issue.comment', async (input) => validIssue(input) && typeof (input as { text?: unknown }).text === 'string' ? reply(async () => adapter.comment(await resolve(input.project), input.issueId, (input as { text: string }).text)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed comment request' } })
  panels.handle('factory.issue.dependency', async (input) => validIssue(input) && typeof (input as { blockerId?: unknown }).blockerId === 'string' ? reply(async () => adapter.dependency(await resolve(input.project), input.issueId, (input as { blockerId: string }).blockerId)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed dependency request' } })
  panels.handle('factory.issue.label', async (input) => validIssue(input) && typeof (input as { label?: unknown }).label === 'string' ? reply(async () => adapter.label(await resolve(input.project), input.issueId, (input as { label: string }).label)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed label request' } })
}
