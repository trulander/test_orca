import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import { DEFAULT_PIPELINE, pipelineRevision } from './pipeline'
import { loadPipeline, type JsonValue, type PipelineStorage } from './pipeline-store'
import { pipelineAction } from './pipeline-worker'
import * as worker from './worker'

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

const clone = () => JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE

const sha = (byte: string) => `sha256-${byte.repeat(64)}`

test('revision get and revisions list cover the default, stored and corrupt snapshots', async () => {
  const store = new Store()
  const before = await loadPipeline(store)
  const defaultRevision = pipelineRevision(DEFAULT_PIPELINE)
  const got = await pipelineAction(store, 'factory.pipeline.revision', { version: 1, revision: defaultRevision }) as { revision: string; pipeline: { schemaVersion: number } }
  assert.equal(got.revision, defaultRevision)
  assert.equal(got.pipeline.schemaVersion, 1)
  // The freshly installed list is the bundled default; it is fetched on demand by the revision op.
  assert.deepEqual(await pipelineAction(store, 'factory.pipeline.revisions', { version: 1 }), [defaultRevision])

  const candidate = clone()
  candidate.nodes[0].enabled = false
  const saved = await pipelineAction(store, 'factory.pipeline.save', { version: 1, candidate, expectedRevision: before.revision }) as { revision: string }
  const stored = await pipelineAction(store, 'factory.pipeline.revision', { version: 1, revision: saved.revision }) as { pipeline: { nodes: Array<{ enabled: boolean }> } }
  assert.equal(stored.pipeline.nodes[0].enabled, false)
  // The listing is the active revision plus stored snapshots; the bundled default is not stored.
  assert.deepEqual(await pipelineAction(store, 'factory.pipeline.revisions', { version: 1 }), [saved.revision])

  const corrupt = sha('c')
  store.data.set(`factory.pipeline.snapshot.${corrupt}`, { version: 1, revision: corrupt, pipeline: { not: 'a pipeline' } })
  const listed = await pipelineAction(store, 'factory.pipeline.revisions', { version: 1 }) as string[]
  assert.ok(!listed.includes(corrupt), 'corrupt snapshots are skipped, not listed')
  assert.deepEqual(listed, [saved.revision])

  await assert.rejects(pipelineAction(store, 'factory.pipeline.revision', { version: 1, revision: corrupt }), /missing or invalid/)
  await assert.rejects(pipelineAction(store, 'factory.pipeline.revision', { version: 1, revision: 'not-a-hash' }), /Malformed revision request/)
})

test('import activates a validated candidate and rejects stale or malformed expected revisions', async () => {
  const store = new Store()
  const before = await loadPipeline(store)
  const candidate = clone()
  candidate.nodes[1].enabled = false
  const imported = await pipelineAction(store, 'factory.pipeline.import', { version: 1, candidate, expectedRevision: before.revision }) as { revision: string }
  assert.equal(imported.revision, pipelineRevision(candidate))
  assert.equal((await loadPipeline(store)).revision, imported.revision)
  await assert.rejects(pipelineAction(store, 'factory.pipeline.import', { version: 1, candidate, expectedRevision: before.revision }), /Revision conflict/)
  await assert.rejects(pipelineAction(store, 'factory.pipeline.import', { version: 1, candidate, expectedRevision: sha('a') }), /Revision conflict/)
  await assert.rejects(pipelineAction(store, 'factory.pipeline.import', { version: 1, candidate, expectedRevision: 'nope' }), /Malformed save\/import/)
})

test('worker envelope classifies pipeline failures with typed codes across the real handler boundary', async () => {
  const mounted = await mountWorker({ default: worker.default }, {})
  const invalid = await mounted.request('factory.pipeline.save', { version: 1, expectedRevision: pipelineRevision(DEFAULT_PIPELINE), candidate: { ...DEFAULT_PIPELINE, invariants: [] } }) as { ok: false; error: { code: string } }
  assert.equal(invalid.ok, false)
  assert.equal(invalid.error.code, 'invalid')
  const malformed = await mounted.request('factory.pipeline.validate' as never, { version: 1, candidate: 'x', execute: true } as never) as { ok: false; error: { code: string } }
  assert.equal(malformed.error.code, 'invalid')
  const conflict = await mounted.request('factory.pipeline.save', { version: 1, expectedRevision: sha('a'), candidate: DEFAULT_PIPELINE }) as { ok: false; error: { code: string } }
  assert.equal(conflict.error.code, 'conflict')
  const missing = await mounted.request('factory.pipeline.revision', { version: 1, revision: sha('f') }) as { ok: false; error: { code: string; message: string } }
  assert.equal(missing.error.code, 'not_found')
  assert.match(missing.error.message, /missing or invalid/)
  await mounted.deactivate()
})

test('worker envelope reports storage outages as unavailable rather than invalid input', async () => {
  let calls = 0
  const host = mockHost({ results: {
    'storage.get': () => { calls++; throw hostError('timeout', 'storage unavailable') },
  } })
  const mounted = await mountWorker({ default: worker.default }, { host })
  const load = await mounted.request('factory.pipeline.load', { version: 1 }) as { ok: false; error: { code: string } }
  assert.equal(load.ok, false)
  assert.equal(load.error.code, 'unavailable')
  assert.ok(calls >= 1)
  await mounted.deactivate()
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
