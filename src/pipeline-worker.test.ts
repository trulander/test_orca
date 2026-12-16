import { assert, test } from 'orca/testing'
import { DEFAULT_PIPELINE, pipelineRevision } from './pipeline'
import { loadPipeline, type JsonValue, type PipelineStorage } from './pipeline-store'
import { pipelineAction } from './pipeline-worker'

class Store implements PipelineStorage {
  data = new Map<string, JsonValue>()
  async get(key: string): Promise<JsonValue | null> { return this.data.get(key) ?? null }
  async set(key: string, value: JsonValue): Promise<void> { this.data.set(key, value) }
  async delete(key: string): Promise<void> { this.data.delete(key) }
  async keys(): Promise<string[]> { return [...this.data.keys()] }
}

test('pipeline protocol validates, previews, diffs, saves by revision, and rejects malformed or stale requests', async () => {
  const store = new Store()
  const before = await loadPipeline(store)
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  const validation = await pipelineAction(store, 'factory.pipeline.validate', { version: 1, candidate }) as { ok: boolean }
  assert.equal(validation.ok, true)
  const preview = await pipelineAction(store, 'factory.pipeline.preview', { version: 1, candidate }) as { executableWork: number }
  assert.equal(preview.executableWork, 0)
  const diff = await pipelineAction(store, 'factory.pipeline.diff', { version: 1, candidate }) as { items: string[] }
  assert.ok(diff.items.length > 0)
  const saved = await pipelineAction(store, 'factory.pipeline.save', { version: 1, candidate, expectedRevision: before.revision }) as { revision: string }
  assert.equal(saved.revision, pipelineRevision(candidate))
  await assert.rejects(pipelineAction(store, 'factory.pipeline.save', { version: 1, candidate, expectedRevision: before.revision }), /Revision conflict/)
  await assert.rejects(pipelineAction(store, 'factory.pipeline.load', { version: 2 }), /version 1/)
  await assert.rejects(pipelineAction(store, 'factory.pipeline.validate', { version: 1, candidate, execute: true }), /Malformed validate/)
  assert.equal((await loadPipeline(store)).revision, saved.revision)
})

test('project identity is not part of the installation pipeline protocol and no stage execution is exposed', async () => {
  const store = new Store()
  const load = await pipelineAction(store, 'factory.pipeline.load', { version: 1 }) as { revision: string }
  assert.equal(load.revision, pipelineRevision(DEFAULT_PIPELINE))
  assert.ok(!JSON.stringify(load).includes('projectId'))
  await assert.rejects(pipelineAction(store, 'factory.pipeline.execute', { version: 1 }), /Unknown pipeline operation/)
})

test('concurrent saves using one expected revision admit one activation and reject the stale writer', async () => {
  const store = new Store()
  const before = await loadPipeline(store)
  const a = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  const b = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  a.nodes[0].enabled = false
  b.nodes[1].enabled = false
  const results = await Promise.allSettled([
    pipelineAction(store, 'factory.pipeline.save', { version: 1, candidate: a, expectedRevision: before.revision }),
    pipelineAction(store, 'factory.pipeline.save', { version: 1, candidate: b, expectedRevision: before.revision }),
  ])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  const rejected = results.find(result => result.status === 'rejected')
  assert.ok(rejected && rejected.status === 'rejected' && String(rejected.reason).includes('Revision conflict'))
  assert.equal((await loadPipeline(store)).revision === pipelineRevision(a) || (await loadPipeline(store)).revision === pipelineRevision(b), true)
})
