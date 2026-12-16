export const PIPELINE_SCHEMA_VERSION = 1 as const
export const MANDATORY_INVARIANTS = [
  'project-host-identity', 'fresh-beads-status-dependencies', 'idempotent-dispatch',
  'unknown-outcome-no-auto-resend', 'independent-reviewers', 'exact-pr-head-sha',
  'complete-evidence', 'mandatory-security-review-human-gates', 'capability-ceilings',
  'typed-github-actions', 'explicit-mutation-policy',
] as const

export const STAGE_TYPES = [
  'onboarding', 'doctor', 'init-specs', 'reconcile', 'lead-coordination', 'intake', 'planning',
  'planning-ready', 'direct-track', 'role-setup', 'seat-presets', 'agent-retry-recovery', 'explore', 'workspace-isolation', 'design-review',
  'design-questions', 'design-resolution', 'build', 'qa', 'holdout-scenarios', 'visual-proof',
  'draft-pr', 'ci-checks', 'reviewers', 'security', 'shadow-review', 'rafter-scan',
  'risk-assessment', 'evidence', 'ready-gate', 'merge-policy', 'outcomes', 'ci-revert-signals',
  'run-ledger', 'recurring-findings', 'nightly-checks', 'lessons', 'health', 'cleanup',
  'archive', 'retention',
] as const
export type StageType = typeof STAGE_TYPES[number]
export type PipelineNode = {
  id: string
  type: StageType
  dependsOn: string[]
  optional?: boolean
  enabled?: boolean
  condition?: Condition
  options?: StageOptions
}
export type Condition = { field: ConditionField; op: 'equals' | 'not-equals'; value: string | boolean }
export type ConditionField = 'task.track' | 'risk.level' | 'qa.passed' | 'checks.passed' | 'shadow.required' | 'rafter.available'
export type StageOptions = {
  roles?: string[]
  reviewerComposition?: ('reviewer-1' | 'reviewer-2' | 'security' | 'shadow')[]
  promptRefs?: string[]
  threshold?: number
  retries?: number
  timeoutSeconds?: number
  manualGate?: boolean
}
export type Pipeline = { schemaVersion: 1; nodes: PipelineNode[]; invariants: readonly string[] }
export type PipelineError = { path: string; message: string }
export type PipelinePreview = { executableWork: 0; steps: Array<{ id: string; type: StageType; state: 'modeled' | 'optional' | 'skipped'; condition?: string; evaluation?: 'matched' | 'not-matched' | 'awaiting-input'; gate?: 'human' }> }

export type StageDefinition = { label: string; category: 'setup' | 'coordination' | 'delivery' | 'assurance' | 'operations'; optionalByDefault: boolean }
const optionalStageTypes = new Set<StageType>(['explore', 'design-review', 'design-questions', 'design-resolution', 'holdout-scenarios', 'visual-proof', 'shadow-review', 'rafter-scan', 'nightly-checks'])
const categoryFor = (type: StageType): StageDefinition['category'] => {
  if (['onboarding', 'doctor', 'init-specs', 'reconcile'].includes(type)) return 'setup'
  if (['outcomes', 'ci-revert-signals', 'run-ledger', 'recurring-findings', 'nightly-checks', 'lessons', 'health', 'cleanup', 'archive', 'retention'].includes(type)) return 'operations'
  if (['qa', 'holdout-scenarios', 'visual-proof', 'ci-checks', 'reviewers', 'security', 'shadow-review', 'rafter-scan', 'risk-assessment', 'evidence', 'ready-gate', 'merge-policy'].includes(type)) return 'assurance'
  if (['build', 'draft-pr', 'workspace-isolation'].includes(type)) return 'delivery'
  return 'coordination'
}
export const STAGE_REGISTRY: Readonly<Record<StageType, StageDefinition>> = Object.fromEntries(
  STAGE_TYPES.map(type => [type, { label: type.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join(' '), category: categoryFor(type), optionalByDefault: optionalStageTypes.has(type) }]),
) as Record<StageType, StageDefinition>
export const PROMPT_REFERENCES = [
  'factory/intake', 'factory/planning', 'factory/explore', 'factory/design-review', 'factory/build',
  'factory/qa', 'factory/holdout-scenarios', 'factory/reviewer', 'factory/security', 'factory/shadow-review',
] as const

export const DEFAULT_PIPELINE: Pipeline = {
  schemaVersion: 1,
  invariants: [...MANDATORY_INVARIANTS],
  nodes: [
    { id: 'onboarding', type: 'onboarding', dependsOn: [] },
    { id: 'doctor', type: 'doctor', dependsOn: ['onboarding'] },
    { id: 'init-specs', type: 'init-specs', dependsOn: ['doctor'] },
    { id: 'reconcile', type: 'reconcile', dependsOn: ['doctor'] },
    { id: 'lead-coordination', type: 'lead-coordination', dependsOn: ['init-specs', 'reconcile'] },
    { id: 'intake', type: 'intake', dependsOn: ['lead-coordination'] },
    { id: 'planning', type: 'planning', dependsOn: ['intake'], condition: { field: 'task.track', op: 'equals', value: 'plan' }, options: { manualGate: true, promptRefs: ['factory/planning'] } },
    { id: 'planning-ready', type: 'planning-ready', dependsOn: ['planning'], condition: { field: 'task.track', op: 'equals', value: 'plan' }, options: { manualGate: true } },
    { id: 'direct-track', type: 'direct-track', dependsOn: ['intake'], condition: { field: 'task.track', op: 'equals', value: 'direct' } },
    { id: 'explore', type: 'explore', dependsOn: ['intake'], optional: true, condition: { field: 'task.track', op: 'equals', value: 'explore' }, options: { promptRefs: ['factory/explore'] } },
    { id: 'role-setup', type: 'role-setup', dependsOn: ['planning-ready', 'direct-track', 'explore'], options: { roles: ['lead', 'planner', 'builder', 'qa', 'reviewer', 'security'], retries: 1 } },
    { id: 'seat-presets', type: 'seat-presets', dependsOn: ['role-setup'] },
    { id: 'agent-retry-recovery', type: 'agent-retry-recovery', dependsOn: ['seat-presets'], options: { retries: 1, timeoutSeconds: 1800 } },
    { id: 'workspace-isolation', type: 'workspace-isolation', dependsOn: ['agent-retry-recovery'] },
    { id: 'design-review', type: 'design-review', dependsOn: ['explore', 'workspace-isolation'], optional: true, options: { promptRefs: ['factory/design-review'] } },
    { id: 'design-questions', type: 'design-questions', dependsOn: ['design-review'], optional: true },
    { id: 'design-resolution', type: 'design-resolution', dependsOn: ['design-questions'], optional: true },
    { id: 'build', type: 'build', dependsOn: ['design-resolution'], options: { retries: 1, timeoutSeconds: 3600, promptRefs: ['factory/build'] } },
    { id: 'qa', type: 'qa', dependsOn: ['build'], options: { retries: 1, timeoutSeconds: 1800, promptRefs: ['factory/qa'] } },
    { id: 'holdout-scenarios', type: 'holdout-scenarios', dependsOn: ['qa'], optional: true, options: { threshold: 1 } },
    { id: 'visual-proof', type: 'visual-proof', dependsOn: ['qa'], optional: true },
    { id: 'draft-pr', type: 'draft-pr', dependsOn: ['holdout-scenarios', 'visual-proof'], options: { manualGate: true } },
    { id: 'ci-checks', type: 'ci-checks', dependsOn: ['draft-pr'], options: { timeoutSeconds: 3600 } },
    { id: 'reviewers', type: 'reviewers', dependsOn: ['ci-checks'], options: { reviewerComposition: ['reviewer-1', 'reviewer-2'], promptRefs: ['factory/reviewer'] } },
    { id: 'security', type: 'security', dependsOn: ['ci-checks'], options: { manualGate: true, promptRefs: ['factory/security'] } },
    { id: 'shadow-review', type: 'shadow-review', dependsOn: ['reviewers'], optional: true, condition: { field: 'shadow.required', op: 'equals', value: true } },
    { id: 'rafter-scan', type: 'rafter-scan', dependsOn: ['ci-checks'], optional: true, condition: { field: 'rafter.available', op: 'equals', value: true } },
    { id: 'risk-assessment', type: 'risk-assessment', dependsOn: ['reviewers', 'security', 'shadow-review', 'rafter-scan'], options: { threshold: 2 } },
    { id: 'evidence', type: 'evidence', dependsOn: ['qa', 'reviewers', 'security', 'risk-assessment'] },
    { id: 'ready-gate', type: 'ready-gate', dependsOn: ['evidence'], options: { manualGate: true } },
    { id: 'merge-policy', type: 'merge-policy', dependsOn: ['ready-gate'], options: { manualGate: true } },
    { id: 'outcomes', type: 'outcomes', dependsOn: ['merge-policy'] },
    { id: 'ci-revert-signals', type: 'ci-revert-signals', dependsOn: ['outcomes'] },
    { id: 'run-ledger', type: 'run-ledger', dependsOn: ['outcomes'] },
    { id: 'recurring-findings', type: 'recurring-findings', dependsOn: ['run-ledger'] },
    { id: 'nightly-checks', type: 'nightly-checks', dependsOn: ['health'] , optional: true },
    { id: 'lessons', type: 'lessons', dependsOn: ['recurring-findings'] },
    { id: 'health', type: 'health', dependsOn: ['ci-revert-signals', 'run-ledger'] },
    { id: 'cleanup', type: 'cleanup', dependsOn: ['lessons', 'health'] },
    { id: 'archive', type: 'archive', dependsOn: ['cleanup'] },
    { id: 'retention', type: 'retention', dependsOn: ['archive'] },
  ],
}

const mandatoryStageTypes: readonly StageType[] = ['qa', 'reviewers', 'security', 'evidence', 'ready-gate', 'merge-policy']
const mandatoryManualGates: readonly StageType[] = ['security', 'ready-gate', 'merge-policy']

const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const known = (value: unknown, allowed: readonly string[]) => typeof value === 'string' && allowed.includes(value)
const safeId = /^[a-z][a-z0-9-]{0,47}$/
const promptRef = /^[a-z0-9][a-z0-9/_-]{0,95}$/
const optionKeys = ['roles', 'reviewerComposition', 'promptRefs', 'threshold', 'retries', 'timeoutSeconds', 'manualGate']
const conditionFields: readonly ConditionField[] = ['task.track', 'risk.level', 'qa.passed', 'checks.passed', 'shadow.required', 'rafter.available']

function checkOptions(value: unknown, path: string, errors: PipelineError[]): void {
  if (!object(value)) { errors.push({ path, message: 'must be an object' }); return }
  for (const key of Object.keys(value)) if (!optionKeys.includes(key)) errors.push({ path: `${path}.${key}`, message: 'unknown option' })
  const list = (key: string, max: number, pattern?: RegExp) => {
    const v = value[key]
    if (v === undefined) return
    if (!Array.isArray(v) || v.length > max || v.some(x => typeof x !== 'string' || x.length > 96 || (pattern && !pattern.test(x)))) errors.push({ path: `${path}.${key}`, message: `must be a list of at most ${max} valid strings` })
    else if (new Set(v).size !== v.length) errors.push({ path: `${path}.${key}`, message: 'entries must be unique' })
  }
  list('roles', 8, /^[a-z][a-z0-9-]{0,31}$/)
  list('promptRefs', 12, promptRef)
  const refs = value.promptRefs
  if (Array.isArray(refs)) refs.forEach((ref, index) => {
    if (typeof ref === 'string' && promptRef.test(ref) && !PROMPT_REFERENCES.includes(ref as typeof PROMPT_REFERENCES[number])) errors.push({ path: `${path}.promptRefs[${index}]`, message: `unresolved prompt reference: ${ref}` })
  })
  list('reviewerComposition', 4)
  const composition = value.reviewerComposition
  if (Array.isArray(composition) && composition.some(x => !known(x, ['reviewer-1', 'reviewer-2', 'security', 'shadow']))) errors.push({ path: `${path}.reviewerComposition`, message: 'contains an unsupported reviewer role' })
  for (const [key, min, max] of [['threshold', 0, 100], ['retries', 0, 3], ['timeoutSeconds', 1, 86400]] as const) {
    const v = value[key]
    if (v !== undefined && (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)) errors.push({ path: `${path}.${key}`, message: `must be an integer from ${min} to ${max}` })
  }
  if (value.manualGate !== undefined && typeof value.manualGate !== 'boolean') errors.push({ path: `${path}.manualGate`, message: 'must be a boolean' })
}

function checkCondition(value: unknown, path: string, errors: PipelineError[]): void {
  if (!object(value)) { errors.push({ path, message: 'must be a bounded condition object' }); return }
  if (Object.keys(value).some(k => !['field', 'op', 'value'].includes(k)) || Object.keys(value).length !== 3) errors.push({ path, message: 'condition must contain only field, op and value' })
  if (!known(value.field, conditionFields)) errors.push({ path: `${path}.field`, message: 'unknown condition field' })
  if (!known(value.op, ['equals', 'not-equals'])) errors.push({ path: `${path}.op`, message: 'unsupported condition operator' })
  if (!(typeof value.value === 'boolean' || (typeof value.value === 'string' && value.value.length <= 32))) errors.push({ path: `${path}.value`, message: 'must be a boolean or short string' })
  if (typeof value.field === 'string' && conditionFields.includes(value.field as ConditionField)) {
    const boolField = !['risk.level', 'task.track'].includes(value.field)
    if (boolField !== (typeof value.value === 'boolean')) errors.push({ path: `${path}.value`, message: boolField ? 'this condition requires a boolean' : 'risk.level requires a string' })
    if (value.field === 'risk.level' && !known(value.value, ['low', 'medium', 'high', 'critical'])) errors.push({ path: `${path}.value`, message: 'unsupported risk level' })
    if (value.field === 'task.track' && !known(value.value, ['direct', 'plan', 'explore'])) errors.push({ path: `${path}.value`, message: 'unsupported task track' })
  }
}

export function validatePipeline(input: unknown): { ok: true; pipeline: Pipeline } | { ok: false; errors: PipelineError[] } {
  const errors: PipelineError[] = []
  if (!object(input)) return { ok: false, errors: [{ path: '$', message: 'pipeline must be an object' }] }
  if (Object.keys(input).some(k => !['schemaVersion', 'nodes', 'invariants'].includes(k))) errors.push({ path: '$', message: 'unknown pipeline field; executable content and policy overrides are forbidden' })
  if (input.schemaVersion !== PIPELINE_SCHEMA_VERSION) errors.push({ path: '$.schemaVersion', message: 'unsupported schema version' })
  const invariantList = input.invariants
  if (!Array.isArray(invariantList) || invariantList.length !== MANDATORY_INVARIANTS.length || MANDATORY_INVARIANTS.some((v, i) => invariantList[i] !== v)) errors.push({ path: '$.invariants', message: 'mandatory safety invariants must be present unchanged and in canonical order' })
  if (!Array.isArray(input.nodes) || input.nodes.length < 1 || input.nodes.length > 64) return { ok: false, errors: [...errors, { path: '$.nodes', message: 'must contain 1 to 64 nodes' }] }
  const ids = new Set<string>()
  const nodes: PipelineNode[] = []
  input.nodes.forEach((item, index) => {
    const path = `$.nodes[${index}]`
    if (!object(item)) { errors.push({ path, message: 'must be an object' }); return }
    if (Object.keys(item).some(k => !['id', 'type', 'dependsOn', 'optional', 'enabled', 'condition', 'options'].includes(k))) errors.push({ path, message: 'unknown node field' })
    if (typeof item.id !== 'string' || !safeId.test(item.id)) errors.push({ path: `${path}.id`, message: 'must be a valid stage id' })
    else if (ids.has(item.id)) errors.push({ path: `${path}.id`, message: 'duplicate stage id' })
    else ids.add(item.id)
    if (!known(item.type, STAGE_TYPES)) errors.push({ path: `${path}.type`, message: 'unknown stage type' })
    if (!Array.isArray(item.dependsOn) || item.dependsOn.length > 32 || item.dependsOn.some(x => typeof x !== 'string' || !safeId.test(x))) errors.push({ path: `${path}.dependsOn`, message: 'must be a list of at most 32 stage ids' })
    else if (new Set(item.dependsOn).size !== item.dependsOn.length) errors.push({ path: `${path}.dependsOn`, message: 'dependencies must be unique' })
    for (const flag of ['optional', 'enabled'] as const) if (item[flag] !== undefined && typeof item[flag] !== 'boolean') errors.push({ path: `${path}.${flag}`, message: 'must be a boolean' })
    if (item.condition !== undefined) checkCondition(item.condition, `${path}.condition`, errors)
    if (item.options !== undefined) checkOptions(item.options, `${path}.options`, errors)
    if (typeof item.id === 'string' && safeId.test(item.id) && known(item.type, STAGE_TYPES) && Array.isArray(item.dependsOn)) nodes.push(item as unknown as PipelineNode)
  })
  for (const node of nodes) {
    if (node.dependsOn.includes(node.id)) errors.push({ path: `$.nodes.${node.id}.dependsOn`, message: 'a stage cannot depend on itself' })
    for (const dep of node.dependsOn) if (!ids.has(dep)) errors.push({ path: `$.nodes.${node.id}.dependsOn`, message: `missing stage reference: ${dep}` })
  }
  for (const type of mandatoryStageTypes) {
    const matches = nodes.filter(node => node.type === type)
    if (!matches.length) errors.push({ path: '$.nodes', message: `mandatory stage type is missing: ${type}` })
    for (const node of matches) {
      if (node.optional || node.enabled === false || node.condition) errors.push({ path: `$.nodes.${node.id}`, message: `mandatory stage ${type} cannot be optional, disabled or conditional` })
      if (mandatoryManualGates.includes(type) && node.options?.manualGate !== true) errors.push({ path: `$.nodes.${node.id}.options.manualGate`, message: `mandatory human gate ${type} cannot be disabled` })
      if (type === 'reviewers') {
        const composition = node.options?.reviewerComposition ?? []
        if (!composition.includes('reviewer-1') || !composition.includes('reviewer-2')) errors.push({ path: `$.nodes.${node.id}.options.reviewerComposition`, message: 'both independent reviewer roles are mandatory' })
      }
    }
  }
  if (nodes.length === input.nodes.length && hasCycle(nodes)) errors.push({ path: '$.nodes', message: 'dependency graph contains a cycle' })
  if (errors.length === 0 && new TextEncoder().encode(canonicalJson(input)).length > 16 * 1024) errors.push({ path: '$', message: 'canonical pipeline JSON exceeds the 16 KiB panel editing limit' })
  return errors.length ? { ok: false, errors } : { ok: true, pipeline: input as unknown as Pipeline }
}

function hasCycle(nodes: PipelineNode[]): boolean {
  const visiting = new Set<string>(), visited = new Set<string>(), byId = new Map(nodes.map(n => [n.id, n]))
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true
    if (visited.has(id)) return false
    visiting.add(id)
    for (const dep of byId.get(id)?.dependsOn ?? []) if (byId.has(dep) && visit(dep)) return true
    visiting.delete(id); visited.add(id); return false
  }
  return nodes.some(n => visit(n.id))
}

export function orderPipeline(pipeline: Pipeline): PipelineNode[] {
  const nodes = new Map(pipeline.nodes.map(n => [n.id, n]))
  const degree = new Map(pipeline.nodes.map(n => [n.id, n.dependsOn.length]))
  const outgoing = new Map<string, string[]>()
  for (const n of pipeline.nodes) for (const dep of n.dependsOn) outgoing.set(dep, [...(outgoing.get(dep) ?? []), n.id])
  const ready = [...pipeline.nodes.filter(n => degree.get(n.id) === 0).map(n => n.id)].sort()
  const result: PipelineNode[] = []
  while (ready.length) {
    const id = ready.shift()!
    result.push(nodes.get(id)!)
    for (const next of (outgoing.get(id) ?? []).sort()) {
      degree.set(next, degree.get(next)! - 1)
      if (degree.get(next) === 0) { ready.push(next); ready.sort() }
    }
  }
  return result
}

export function validatePreviewInputs(input: unknown): { ok: true; inputs: Partial<Record<ConditionField, string | boolean>> } | { ok: false; errors: PipelineError[] } {
  if (!object(input)) return { ok: false, errors: [{ path: '$.inputs', message: 'preview inputs must be an object' }] }
  const errors: PipelineError[] = []
  for (const field of Object.keys(input)) {
    if (!conditionFields.includes(field as ConditionField)) { errors.push({ path: `$.inputs.${field}`, message: 'unknown preview input' }); continue }
    const value = input[field]
    const expectsString = field === 'task.track' || field === 'risk.level'
    if (expectsString ? typeof value !== 'string' : typeof value !== 'boolean') errors.push({ path: `$.inputs.${field}`, message: 'preview input has the wrong value type' })
    else if (field === 'task.track' && !known(value, ['direct', 'plan', 'explore'])) errors.push({ path: `$.inputs.${field}`, message: 'unsupported task track' })
    else if (field === 'risk.level' && !known(value, ['low', 'medium', 'high', 'critical'])) errors.push({ path: `$.inputs.${field}`, message: 'unsupported risk level' })
  }
  return errors.length ? { ok: false, errors } : { ok: true, inputs: input as Partial<Record<ConditionField, string | boolean>> }
}

export function previewPipeline(pipeline: Pipeline, input: Partial<Record<ConditionField, string | boolean>> = {}): PipelinePreview {
  const checkedInputs = validatePreviewInputs(input)
  if (!checkedInputs.ok) throw new TypeError(checkedInputs.errors.map(error => `${error.path}: ${error.message}`).join('; '))
  const inputs = checkedInputs.inputs
  const steps = orderPipeline(pipeline).map(node => {
    const c = node.condition
    let state: PipelinePreview['steps'][number]['state'] = node.optional ? 'optional' : 'modeled'
    const evaluation: PipelinePreview['steps'][number]['evaluation'] = c ? inputs[c.field] === undefined ? 'awaiting-input' : ((c.op === 'equals') === (inputs[c.field] === c.value) ? 'matched' : 'not-matched') : undefined
    if (node.enabled === false || evaluation === 'not-matched') state = 'skipped'
    return { id: node.id, type: node.type, state, ...(c ? { condition: `${c.field} ${c.op} ${String(c.value)}`, evaluation } : {}), ...(node.options?.manualGate ? { gate: 'human' as const } : {}) }
  })
  return { executableWork: 0, steps }
}

export function pipelineRevision(pipeline: Pipeline): string {
  return `sha256-${sha256Hex(canonicalJson(pipeline))}`
}

const sha256Constants = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]
const rotateRight = (value: number, amount: number): number => (value >>> amount) | (value << (32 - amount))

export function sha256Hex(text: string): string {
  const source = new TextEncoder().encode(text)
  const paddedLength = Math.ceil((source.length + 9) / 64) * 64
  const data = new Uint8Array(paddedLength)
  data.set(source); data[source.length] = 0x80
  const view = new DataView(data.buffer)
  const bits = source.length * 8
  view.setUint32(paddedLength - 8, Math.floor(bits / 0x100000000))
  view.setUint32(paddedLength - 4, bits >>> 0)
  const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const words = new Uint32Array(64)
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 64; i++) {
      const x = words[i - 15], y = words[i - 2]
      const s0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3)
      const s1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10)
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = hash
    for (let i = 0; i < 64; i++) {
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const choice = (e & f) ^ (~e & g)
      const t1 = (h + s1 + choice + sha256Constants[i] + words[i]) >>> 0
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (s0 + majority) >>> 0
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    const round = [a, b, c, d, e, f, g, h]
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + round[i]) >>> 0
  }
  return hash.map(value => value.toString(16).padStart(8, '0')).join('')
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (object(value)) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}

export function pipelineDiff(before: Pipeline, after: Pipeline): string[] {
  const left = new Map(before.nodes.map(n => [n.id, canonicalJson(n)])), right = new Map(after.nodes.map(n => [n.id, canonicalJson(n)]))
  const changes: string[] = []
  for (const id of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    if (!left.has(id)) changes.push(`+ ${id}: ${right.get(id)}`)
    else if (!right.has(id)) changes.push(`- ${id}: ${left.get(id)}`)
    else if (left.get(id) !== right.get(id)) changes.push(`~ ${id}: ${left.get(id)} → ${right.get(id)}`)
  }
  return changes.length ? changes : ['No stage changes']
}
