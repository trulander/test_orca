import { canonicalJson, DEFAULT_PIPELINE, pipelineRevision, validatePipeline, type Pipeline } from './pipeline'

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
export interface PipelineStorage { get(key: string): Promise<JsonValue | null>; set(key: string, value: JsonValue): Promise<void>; delete(key: string): Promise<void>; keys(): Promise<string[]> }
export type ActivePipeline = { pipeline: Pipeline; revision: string; source: 'default' | 'stored'; warning?: string }
const ACTIVE_KEY = 'factory.pipeline.active.v1'
const SNAPSHOT_PREFIX = 'factory.pipeline.snapshot.'
const MAX_TOTAL = 5 * 1024 * 1024, MAX_RECORD = 256 * 1024, MAX_KEYS = 1024, MAX_ACTIVE = 4 * 1024 * 1024

function failure(message: string): Error { return new Error(`pipeline storage: ${message}`) }
function asObject(v: JsonValue | null): Record<string, JsonValue> | null { return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, JsonValue> : null }
function bytes(value: unknown): number { return new TextEncoder().encode(canonicalJson(value)).length }
function record(pipeline: Pipeline, revision: string): JsonValue { return { version: 1, revision, pipeline: pipeline as unknown as JsonValue } }

async function readSnapshot(storage: PipelineStorage, revision: string): Promise<Pipeline | null> {
  const value = asObject(await storage.get(`${SNAPSHOT_PREFIX}${revision}`))
  if (!value || value.version !== 1 || value.revision !== revision) return null
  const checked = validatePipeline(value.pipeline)
  return checked.ok && pipelineRevision(checked.pipeline) === revision ? checked.pipeline : null
}

export async function loadPipeline(storage: PipelineStorage): Promise<ActivePipeline> {
  const raw = await storage.get(ACTIVE_KEY)
  if (raw === null) return { pipeline: DEFAULT_PIPELINE, revision: pipelineRevision(DEFAULT_PIPELINE), source: 'default' }
  const active = asObject(raw)
  if (!active || active.version !== 1 || typeof active.revision !== 'string') throw failure('active revision record is corrupt; no configuration was activated')
  const pipeline = await readSnapshot(storage, active.revision)
  if (pipeline) return { pipeline, revision: active.revision, source: 'stored' }
  if (typeof active.previousRevision === 'string') {
    const previous = await readSnapshot(storage, active.previousRevision)
    if (previous) return { pipeline: previous, revision: active.previousRevision, source: 'stored', warning: 'Active revision was corrupt; recovered the previous valid revision.' }
  }
  throw failure('active and previous snapshots are invalid or missing; no configuration was activated')
}

async function restorePrevious(storage: PipelineStorage, previous: ActivePipeline): Promise<boolean> {
  try {
    if (previous.source === 'default') await storage.delete(ACTIVE_KEY)
    else await storage.set(ACTIVE_KEY, { version: 1, revision: previous.revision })
    const value = await storage.get(ACTIVE_KEY)
    return previous.source === 'default' ? value === null : asObject(value)?.revision === previous.revision
  } catch { return false }
}

let commitQueue: Promise<void> = Promise.resolve()

export function savePipeline(storage: PipelineStorage, candidate: unknown): Promise<ActivePipeline> {
  const pending = commitQueue.then(() => savePipelineOnce(storage, candidate))
  commitQueue = pending.then(() => undefined, () => undefined)
  return pending
}

async function savePipelineOnce(storage: PipelineStorage, candidate: unknown): Promise<ActivePipeline> {
  const checked = validatePipeline(candidate)
  if (!checked.ok) throw failure(checked.errors.map(e => `${e.path}: ${e.message}`).join('; '))
  const previous = await loadPipeline(storage)
  const pipeline = JSON.parse(canonicalJson(checked.pipeline)) as Pipeline
  const revision = pipelineRevision(pipeline)
  const snapshotKey = `${SNAPSHOT_PREFIX}${revision}`
  const serialized = record(pipeline, revision)
  if (bytes(serialized) > MAX_RECORD) throw failure('snapshot exceeds the per-record budget')
  const currentKeys = await storage.keys()
  const hasSnapshot = currentKeys.includes(snapshotKey)
  const hasPointer = currentKeys.includes(ACTIVE_KEY)
  const addedKeys = Number(!hasSnapshot) + Number(!hasPointer)
  if (currentKeys.length + addedKeys > MAX_KEYS) throw failure('storage key budget would be exceeded')
  const values = await Promise.all(currentKeys.map(async key => [key, await storage.get(key)] as const))
  const total = values.reduce((sum, [key, value]) => sum + (key === ACTIVE_KEY || key === snapshotKey ? 0 : bytes(value)), 0)
  const projected = total + bytes(serialized) + bytes({ version: 1, revision, previousRevision: previous.revision })
  if (projected > MAX_TOTAL || projected > MAX_ACTIVE) throw failure('storage budget would be exceeded')
  const existing = await storage.get(snapshotKey)
  if (existing !== null && canonicalJson(existing) !== canonicalJson(serialized)) throw failure('immutable snapshot key already contains different data')
  if (existing === null) await storage.set(snapshotKey, serialized)
  const savedSnapshot = await readSnapshot(storage, revision)
  if (!savedSnapshot) throw failure('snapshot write could not be verified; previous revision remains active')
  if (revision === previous.revision && previous.source === 'stored') return previous

  const pointer = { version: 1, revision, previousRevision: previous.revision }
  try { await storage.set(ACTIVE_KEY, pointer) }
  catch (error) {
    // A rejected write can have an unknown outcome. Read back before claiming failure.
    let observed: Record<string, JsonValue> | null = null
    try { observed = asObject(await storage.get(ACTIVE_KEY)) } catch { /* reported below */ }
    if (observed?.revision === revision && observed.previousRevision === previous.revision) return { pipeline: savedSnapshot, revision, source: 'stored' }
    if (observed?.revision === previous.revision) throw failure(`active pointer write failed and prior revision remains active: ${String(error)}`)
    const restored = await restorePrevious(storage, previous)
    throw failure(restored
      ? `active pointer write failed; prior revision ${previous.revision} was restored`
      : `active pointer write outcome is unknown; prior revision ${previous.revision} could not be verified`)
  }
  let verified: Record<string, JsonValue> | null = null
  try { verified = asObject(await storage.get(ACTIVE_KEY)) }
  catch {
    const restored = await restorePrevious(storage, previous)
    throw failure(restored
      ? `active pointer read-back failed; prior revision ${previous.revision} was restored`
      : `active pointer read-back failed; prior revision ${previous.revision} could not be verified`)
  }
  if (verified?.version !== 1 || verified.revision !== revision || verified.previousRevision !== previous.revision) {
    const restored = await restorePrevious(storage, previous)
    throw failure(restored
      ? `active pointer read-back did not match; prior revision ${previous.revision} was restored`
      : `active pointer read-back did not match; prior revision ${previous.revision} could not be verified`)
  }
  return { pipeline: savedSnapshot, revision, source: 'stored' }
}
