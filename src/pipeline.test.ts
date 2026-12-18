import { assert, test } from 'orca/testing'
import { DEFAULT_PIPELINE, MANDATORY_INVARIANTS, orderPipeline, pipelineDiff, pipelineRevision, previewPipeline, sha256Hex, STAGE_REGISTRY, STAGE_TYPES, validatePipeline, validatePreviewInputs } from './pipeline'

const copy = () => JSON.parse(JSON.stringify(DEFAULT_PIPELINE)) as typeof DEFAULT_PIPELINE

test('bundled full-parity pipeline validates and previews modeled stages deterministically', () => {
  const validated = validatePipeline(DEFAULT_PIPELINE)
  assert.equal(validated.ok, true)
  if (!validated.ok) return
  const first = previewPipeline(validated.pipeline)
  assert.deepEqual(first, previewPipeline(validated.pipeline))
  assert.equal(first.executableWork, 0)
  assert.equal(first.steps.length, DEFAULT_PIPELINE.nodes.length)
  assert.deepEqual([...new Set(DEFAULT_PIPELINE.nodes.map(node => node.type))].sort(), [...STAGE_TYPES].sort())
  assert.ok(first.steps.every(step => step.state === 'modeled' || step.state === 'optional'))
  assert.equal(first.steps.find(step => step.id === 'ready-gate')?.gate, 'human')
  assert.equal(STAGE_REGISTRY['reviewers'].optionalByDefault, false)
  assert.equal(STAGE_REGISTRY['nightly-checks'].optionalByDefault, true)
  assert.equal(Object.keys(STAGE_REGISTRY).length, STAGE_TYPES.length)
  assert.equal(first.steps.find(step => step.id === 'planning')?.evaluation, 'awaiting-input')
  const skipped = previewPipeline(validated.pipeline, { 'shadow.required': false })
  assert.equal(skipped.steps.find(step => step.id === 'shadow-review')?.state, 'skipped')
  const direct = previewPipeline(validated.pipeline, { 'task.track': 'direct' })
  assert.equal(direct.steps.find(step => step.id === 'direct-track')?.state, 'modeled')
  assert.equal(direct.steps.find(step => step.id === 'planning')?.state, 'skipped')
  assert.equal(direct.steps.find(step => step.id === 'explore')?.state, 'skipped')
  assert.deepEqual(orderPipeline(validated.pipeline).map(n => n.id), orderPipeline(validated.pipeline).map(n => n.id))
})

test('rejects attempts to remove, weaken or add safety policy', () => {
  for (const mutate of [
    (p: any) => { p.invariants.pop() },
    (p: any) => { p.invariants[0] = 'optional-identity' },
    (p: any) => { p.invariants.reverse() },
    (p: any) => { p.allowAutoMerge = true },
    (p: any) => { p.nodes = p.nodes.filter((n: any) => n.type !== 'qa') },
    (p: any) => { p.nodes = p.nodes.filter((n: any) => n.type !== 'security') },
    (p: any) => { p.nodes.find((n: any) => n.type === 'ready-gate').enabled = false },
    (p: any) => { p.nodes.find((n: any) => n.type === 'merge-policy').options.manualGate = false },
  ]) {
    const p = copy(); mutate(p)
    const result = validatePipeline(p)
    assert.equal(result.ok, false)
  }
})

test('rejects unknown stages, malformed conditions, cycles, and incomplete references', () => {
  const unknown = copy(); (unknown.nodes[0] as any).type = 'run-shell'
  assert.equal(validatePipeline(unknown).ok, false)
  const reviewerBypass = copy(); reviewerBypass.nodes.find(n => n.type === 'reviewers')!.options!.reviewerComposition = ['reviewer-1']
  assert.equal(validatePipeline(reviewerBypass).ok, false)
  const condition = copy(); (condition.nodes.find(n => n.id === 'shadow-review') as any).condition = { field: 'secret.value', op: 'eval', value: 'x', expression: 'arbitrary()' }
  assert.equal(validatePipeline(condition).ok, false)
  const cycle = copy(); cycle.nodes.find(n => n.id === 'intake')!.dependsOn = ['archive']
  assert.equal(validatePipeline(cycle).ok, false)
  const missing = copy(); missing.nodes.find(n => n.id === 'build')!.dependsOn = ['missing-stage']
  assert.equal(validatePipeline(missing).ok, false)
  const unresolvedPrompt = copy(); unresolvedPrompt.nodes.find(n => n.id === 'build')!.options!.promptRefs = ['factory/does-not-exist']
  assert.equal(validatePipeline(unresolvedPrompt).ok, false)
  const duplicateRef = copy(); duplicateRef.nodes.find(n => n.id === 'doctor')!.dependsOn = ['onboarding', 'onboarding']
  assert.equal(validatePipeline(duplicateRef).ok, false)
})

test('bounds preview inputs and evaluates declared conditions without external lookups', () => {
  assert.equal(validatePreviewInputs({ 'task.track': 'plan' }).ok, true)
  assert.equal(validatePreviewInputs({ 'task.track': 'unknown' }).ok, false)
  assert.equal(validatePreviewInputs({ 'task.track': 'direct', arbitrary: true }).ok, false)
  assert.throws(() => previewPipeline(DEFAULT_PIPELINE, { 'qa.passed': 'yes' } as any))
})

test('bounds stage options, rejects unknown fields, and computes canonical revisions and diffs', () => {
  const candidate = copy(); candidate.nodes.find(n => n.id === 'build')!.options = { retries: 9 }
  assert.equal(validatePipeline(candidate).ok, false)
  const oversized = copy()
  oversized.nodes.forEach((node, i) => { node.options = { promptRefs: Array.from({ length: 12 }, (_, j) => `${'a'.repeat(90)}${i}-${j}`) } })
  assert.equal(validatePipeline(oversized).ok, false)
  const after = copy(); after.nodes[0].enabled = false
  assert.notEqual(pipelineRevision(copy()), pipelineRevision(after))
  assert.ok(pipelineDiff(copy(), after).some(change => change.startsWith('~ onboarding')))
  assert.deepEqual(copy().invariants, [...MANDATORY_INVARIANTS])
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
