import type { OrcaWorkerApi } from 'orca/worker'
import { AdapterError, BeadsAdapter, BdBoundary } from './beads'
import type { FailureCode, ProjectIdentity, Reply } from './model'
import { loadPipeline, savePipeline } from './pipeline-store'

type WorkerInputs = {
  'factory.project.resolve': { version: 1; path: string }
  'factory.issues.list': { version: 1; project: ProjectIdentity }
  'factory.issue.get': { version: 1; project: ProjectIdentity; issueId: string }
  'factory.issue.comments': { version: 1; project: ProjectIdentity; issueId: string }
  'factory.issue.status': { version: 1; project: ProjectIdentity; issueId: string; expectedStatus: string; status: string }
  'factory.issue.comment': { version: 1; project: ProjectIdentity; issueId: string; text: string }
  'factory.issue.dependency': { version: 1; project: ProjectIdentity; issueId: string; blockerId: string }
  'factory.issue.label': { version: 1; project: ProjectIdentity; issueId: string; label: string }
  'factory.pipeline.load': { version: 1 }
  'factory.pipeline.save': { version: 1; pipeline: unknown }
}
type WorkerPanelApi = { handle<K extends keyof WorkerInputs>(name: K, handler: (input: WorkerInputs[K]) => unknown): unknown }

const adapter = new BeadsAdapter(new BdBoundary())
const failure = (error: unknown): { code: FailureCode; message: string } => error instanceof AdapterError
  ? { code: error.code, message: error.message }
  : { code: 'unavailable', message: error instanceof Error ? error.message : 'Unexpected Beads adapter failure' }
const reply = async <T>(action: () => Promise<T>): Promise<Reply<T>> => {
  try { return { version: 1, ok: true, value: await action() } }
  catch (error) { return { version: 1, ok: false, error: failure(error) } }
}
const validVersion = (input: unknown): input is { version: 1 } => Boolean(input && typeof input === 'object' && (input as { version?: unknown }).version === 1)
const validProject = (input: unknown): input is { version: 1; project: ProjectIdentity } => validVersion(input) && 'project' in input
const validIssue = (input: unknown): input is { version: 1; project: ProjectIdentity; issueId: string } => validProject(input) && 'issueId' in input && typeof input.issueId === 'string'

export default function activate(orca: OrcaWorkerApi): void {
  const panels = orca.panels as unknown as WorkerPanelApi
  const pipelineStorage = orca.storage
  panels.handle('factory.project.resolve', async (input) => {
    if (!validVersion(input) || typeof (input as { path?: unknown }).path !== 'string') return { version: 1, ok: false, error: { code: 'invalid', message: 'Protocol version 1 and an absolute project path are required' } }
    return reply(() => adapter.resolve((input as { path: string }).path))
  })
  panels.handle('factory.issues.list', async (input) => validProject(input) ? reply(() => adapter.list(input.project)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned project request' } })
  panels.handle('factory.issue.get', async (input) => validIssue(input) ? reply(() => adapter.get(input.project, input.issueId)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned issue request' } })
  panels.handle('factory.issue.comments', async (input) => validIssue(input) ? reply(() => adapter.comments(input.project, input.issueId)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned comments request' } })
  panels.handle('factory.issue.status', async (input) => {
    if (!validIssue(input) || typeof (input as { expectedStatus?: unknown }).expectedStatus !== 'string' || typeof (input as { status?: unknown }).status !== 'string') return { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned status request' } }
    const value = input as typeof input & { expectedStatus: string; status: string }
    return reply(() => adapter.status(value.project, value.issueId, value.expectedStatus, value.status))
  })
  panels.handle('factory.issue.comment', async (input) => validIssue(input) && typeof (input as { text?: unknown }).text === 'string' ? reply(() => adapter.comment(input.project, input.issueId, (input as { text: string }).text)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned comment request' } })
  panels.handle('factory.issue.dependency', async (input) => validIssue(input) && typeof (input as { blockerId?: unknown }).blockerId === 'string' ? reply(() => adapter.dependency(input.project, input.issueId, (input as { blockerId: string }).blockerId)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned dependency request' } })
  panels.handle('factory.issue.label', async (input) => validIssue(input) && typeof (input as { label?: unknown }).label === 'string' ? reply(() => adapter.label(input.project, input.issueId, (input as { label: string }).label)) : { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed versioned label request' } })
  panels.handle('factory.pipeline.load', async (input) => {
    if (!validVersion(input) || Object.keys(input as object).length !== 1) return { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed pipeline load request' } }
    try { return { version: 1, ok: true, value: await loadPipeline(pipelineStorage) } }
    catch (error) { return { version: 1, ok: false, error: { code: 'unavailable', message: error instanceof Error ? error.message : 'Pipeline storage failed' } } }
  })
  panels.handle('factory.pipeline.save', async (input) => {
    if (!validVersion(input) || !('pipeline' in input) || Object.keys(input as object).length !== 2) return { version: 1, ok: false, error: { code: 'invalid', message: 'Malformed pipeline save request' } }
    try { return { version: 1, ok: true, value: await savePipeline(pipelineStorage, input.pipeline) } }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Pipeline storage failed'
      return { version: 1, ok: false, error: { code: message.startsWith('pipeline storage: $') ? 'invalid' : 'unavailable', message } }
    }
  })
}
