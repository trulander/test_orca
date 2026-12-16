import { canonicalJson, pipelineDiff, pipelineRevision, previewPipeline, validatePipeline } from './pipeline'
import type { ConditionField, Pipeline } from './pipeline'
import { getPipelineRevision, loadPipeline, savePipeline, type JsonValue, type PipelineStorage } from './pipeline-store'

export type PipelineRequest =
  | { version: 1; values?: Partial<Record<ConditionField, string | boolean>> }
  | { version: 1; candidate: unknown; values?: Partial<Record<ConditionField, string | boolean>> }
  | { version: 1; expectedRevision: string; candidate: unknown }
  | { version: 1; revision: string }

export interface PipelineStorageApi { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<unknown>; delete(key: string): Promise<unknown>; keys(): Promise<unknown> }
export function pipelineStorage(api: PipelineStorageApi): PipelineStorage {
  return {
    get: async key => { const value = await api.get(key); return value === null ? null : value as JsonValue },
    set: async (key, value) => { await api.set(key, value) },
    delete: async key => { await api.delete(key) },
    keys: async () => { const keys = await api.keys(); if (!Array.isArray(keys) || keys.some(k => typeof k !== 'string')) throw new Error('pipeline storage: malformed key list'); return keys as string[] },
  }
}
const object = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
const revision = (v: unknown): v is string => typeof v === 'string' && /^sha256-[a-f0-9]{64}$/.test(v)
const fail = (message: string) => { throw new Error(message) }
let expectedRevisionQueue: Promise<void> = Promise.resolve()
export async function pipelineAction(storage: PipelineStorage, name: string, input: unknown): Promise<unknown> {
  if (!object(input) || input.version !== 1) return fail('Malformed pipeline protocol: version 1 is required')
  const keys = Object.keys(input).sort().join(',')
  const current = await loadPipeline(storage)
  switch (name) {
    case 'factory.pipeline.load':
      if (keys !== 'version') return fail('Malformed load request')
      return current
    case 'factory.pipeline.validate': {
      if (keys !== 'candidate,version') return fail('Malformed validate request')
      return validatePipeline(input.candidate)
    }
    case 'factory.pipeline.preview': {
      if (!['candidate,version', 'candidate,values,version'].includes(keys)) return fail('Malformed preview request')
      const checked = validatePipeline(input.candidate); if (!checked.ok) return checked
      return previewPipeline(checked.pipeline, input.values as never)
    }
    case 'factory.pipeline.diff': {
      if (keys !== 'candidate,version') return fail('Malformed diff request')
      const checked = validatePipeline(input.candidate); if (!checked.ok) return checked
      return { revision: pipelineRevision(checked.pipeline), items: pipelineDiff(current.pipeline, checked.pipeline) }
    }
    case 'factory.pipeline.save':
    case 'factory.pipeline.import': {
      if (keys !== 'candidate,expectedRevision,version' || !revision(input.expectedRevision)) return fail('Malformed save/import request')
      const operation = expectedRevisionQueue.then(async () => {
        const latest = await loadPipeline(storage)
        if (latest.revision !== input.expectedRevision) return fail(`Revision conflict: expected ${input.expectedRevision}, active revision is ${latest.revision}`)
        return savePipeline(storage, input.candidate)
      })
      expectedRevisionQueue = operation.then(() => undefined, () => undefined)
      return operation
    }
    case 'factory.pipeline.revision': {
      if (keys !== 'revision,version' || !revision(input.revision)) return fail('Malformed revision request')
      return { revision: input.revision, pipeline: await getPipelineRevision(storage, input.revision) }
    }
    case 'factory.pipeline.revisions': {
      if (keys !== 'version') return fail('Malformed revisions request')
      const all = await storage.keys(); const revisions = new Set([pipelineRevision(current.pipeline)])
      for (const key of all.filter(k => k.startsWith('factory.pipeline.snapshot.'))) {
        const id = key.slice('factory.pipeline.snapshot.'.length)
        if (revision(id)) { try { await getPipelineRevision(storage, id); revisions.add(id) } catch { /* invalid snapshots are not listed */ } }
      }
      return [...revisions].sort()
    }
    default: return fail('Unknown pipeline operation')
  }
}
export const pipelineJson = (pipeline: Pipeline) => canonicalJson(pipeline)
