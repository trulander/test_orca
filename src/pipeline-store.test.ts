import { assert, test } from 'orca/testing'
import { DEFAULT_PIPELINE, pipelineRevision } from './pipeline'
import { getPipelineRevision, loadPipeline, savePipeline, type JsonValue, type PipelineStorage } from './pipeline-store'

class MemoryStore implements PipelineStorage {
  data = new Map<string, JsonValue>()
  failSet = false
  failSetAt: number | null = null
  setCalls = 0
  failAfterWriteAt: number | null = null
  corruptNextPointer = false
  failRead = false
  async get(key: string): Promise<JsonValue | null> { if (this.failRead) throw new Error('storage unavailable'); return this.data.get(key) ?? null }
  async set(key: string, value: JsonValue): Promise<void> {
    this.setCalls++
    if (this.failSet || this.failSetAt === this.setCalls) { this.failSet = false; throw new Error('quota or write failure') }
    this.data.set(key, JSON.parse(JSON.stringify(value)) as JsonValue)
    if (key === 'factory.pipeline.active.v1' && this.corruptNextPointer) {
      this.corruptNextPointer = false
      this.data.set(key, { version: 1, revision: 'conflicting-revision' })
    }
    if (this.failAfterWriteAt === this.setCalls) { this.failAfterWriteAt = null; throw new Error('write acknowledgement lost') }
  }
  async delete(key: string): Promise<void> { this.data.delete(key); this.failRead = false }
  async keys(): Promise<string[]> { return [...this.data.keys()] }
}

test('loads bundled default, saves immutable snapshots, and activates a versioned revision', async () => {
  const store = new MemoryStore()
  const first = await loadPipeline(store)
  assert.equal(first.source, 'default')
  assert.equal(first.revision, pipelineRevision(DEFAULT_PIPELINE))
  const defaultSnapshot = await getPipelineRevision(store, first.revision)
  defaultSnapshot.nodes.pop()
  assert.equal(DEFAULT_PIPELINE.nodes.length, 41)
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  const saved = await savePipeline(store, candidate)
  assert.equal(saved.source, 'stored')
  assert.equal((await loadPipeline(store)).revision, saved.revision)
  const snapshot = store.data.get(`factory.pipeline.snapshot.${saved.revision}`)
  const forged = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>
  forged.pipeline = DEFAULT_PIPELINE
  store.data.set(`factory.pipeline.snapshot.${saved.revision}`, forged as JsonValue)
  const recovered = await loadPipeline(store)
  assert.equal(recovered.source, 'default')
  assert.equal(recovered.revision, pipelineRevision(DEFAULT_PIPELINE))
  assert.match(recovered.warning ?? '', /recovered/)
})

test('invalid edits and failed writes preserve the prior active revision', async () => {
  const store = new MemoryStore()
  const prior = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  prior.nodes[0].enabled = false
  const old = await savePipeline(store, prior)
  await assert.rejects(savePipeline(store, { ...DEFAULT_PIPELINE, invariants: [] }))
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[1].enabled = false
  store.failSetAt = store.setCalls + 2
  await assert.rejects(savePipeline(store, candidate))
  assert.equal((await loadPipeline(store)).revision, old.revision)
})

test('reconciles a lost write acknowledgement by read-back without retrying', async () => {
  const store = new MemoryStore()
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  store.failAfterWriteAt = store.setCalls + 2
  const saved = await savePipeline(store, candidate)
  assert.equal(saved.revision, pipelineRevision(candidate))
  assert.equal(store.setCalls, 2)
  assert.equal((await loadPipeline(store)).revision, saved.revision)
})

test('restores the prior active revision after a conflicting pointer read-back', async () => {
  const store = new MemoryStore()
  const prior = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  prior.nodes[0].enabled = false
  const saved = await savePipeline(store, prior)
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[1].enabled = false
  store.corruptNextPointer = true
  await assert.rejects(savePipeline(store, candidate), /prior revision .* was restored/)
  assert.equal((await loadPipeline(store)).revision, saved.revision)
})

test('reports unreadable/corrupt storage explicitly and does not treat it as an empty default', async () => {
  const store = new MemoryStore()
  store.data.set('factory.pipeline.active.v1', { version: 1, revision: 'missing' })
  await assert.rejects(loadPipeline(store))
  store.failRead = true
  await assert.rejects(loadPipeline(store))
})

test('recovers the bundled default when a first-save snapshot is damaged', async () => {
  const store = new MemoryStore()
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  const saved = await savePipeline(store, candidate)
  const pointer = store.data.get('factory.pipeline.active.v1') as Record<string, JsonValue>
  store.data.set(`factory.pipeline.snapshot.${saved.revision}`, null)
  assert.equal(pointer.previousRevision, pipelineRevision(DEFAULT_PIPELINE))
  const recovered = await loadPipeline(store)
  assert.equal(recovered.revision, pipelineRevision(DEFAULT_PIPELINE))
  assert.equal(recovered.source, 'default')
})

test('rejects storage key-budget exhaustion before activating a candidate', async () => {
  const store = new MemoryStore()
  for (let i = 0; i < 1024; i++) store.data.set(`foreign.${i}`, null)
  const candidate = JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE
  candidate.nodes[0].enabled = false
  await assert.rejects(savePipeline(store, candidate), /key budget/)
  assert.equal(store.data.has('factory.pipeline.active.v1'), false)
})
