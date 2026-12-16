import { atom, Button, Heading, Select, Stack, Text, Textarea, read, set } from 'orca'
import { canonicalJson, pipelineDiff, pipelineRevision, previewPipeline, validatePipeline, type ConditionField, type Pipeline } from './pipeline'

export type PipelineEditorActions = {
  save(candidate: unknown): Promise<{ pipeline: Pipeline; revision: string }>
  import(candidate: unknown): Promise<{ pipeline: Pipeline; revision: string }>
  exportSnapshot(json: string): Promise<'saved' | 'cancelled'>
}

export type PipelineEditorProps = {
  activePipeline: Pipeline
  activeRevision: string
  actions: PipelineEditorActions
}

const uninitialized = '\u0000factory-pipeline-editor-draft'
const draftText = atom('factory-pipeline-editor-draft-v1', uninitialized)
const previewValues = atom('factory-pipeline-editor-preview-v1', {} as Partial<Record<ConditionField, string | boolean>>)
const message = atom('factory-pipeline-editor-message-v1', 'Pipeline stages are modeled only; executable work is 0.')
const busy = atom('factory-pipeline-editor-busy-v1', false)

export function PipelineEditor({ activePipeline, activeRevision, actions }: PipelineEditorProps) {
  const storedDraft = read(draftText)
  const text = storedDraft === uninitialized ? JSON.stringify(activePipeline, null, 2) : storedDraft
  let parsed: unknown
  let parseError: string | null = null
  try { parsed = JSON.parse(text) } catch (error) { parseError = `Invalid JSON: ${error instanceof Error ? error.message : String(error)}` }
  const checked = parseError ? null : validatePipeline(parsed)
  const pipeline = checked?.ok ? checked.pipeline : null
  const valid = pipeline !== null
  const diff = pipeline ? pipelineDiff(activePipeline, pipeline) : []
  const preview = pipeline ? previewPipeline(pipeline, read(previewValues)) : null

  async function save(): Promise<void> {
    if (!pipeline) return
    set(busy, true)
    set(message, 'Saving validated revision…')
    try {
      const saved = await actions.save(pipeline)
      set(message, `Saved revision ${saved.revision}. ${pipelineDiff(activePipeline, saved.pipeline).length} diff item(s).`)
    } catch (error) {
      set(message, `Save failed; active revision remains ${activeRevision}: ${error instanceof Error ? error.message : String(error)}`)
    } finally { set(busy, false) }
  }

  async function importSnapshot(): Promise<void> {
    if (!pipeline) return
    set(busy, true)
    set(message, 'Validating and importing pasted snapshot…')
    try {
      const imported = await actions.import(pipeline)
      set(message, `Imported revision ${imported.revision}.`)
    } catch (error) {
      set(message, `Import failed; active revision remains ${activeRevision}: ${error instanceof Error ? error.message : String(error)}`)
    } finally { set(busy, false) }
  }

  async function exportActive(): Promise<void> {
    try {
      const result = await actions.exportSnapshot(JSON.stringify(activePipeline, null, 2))
      set(message, result === 'saved' ? `Exported active revision ${activeRevision}.` : 'Export cancelled; no file was saved.')
    } catch (error) { set(message, `Export failed: ${error instanceof Error ? error.message : String(error)}`) }
  }

  function setPreview(field: ConditionField, raw: string): void {
    const next = { ...read(previewValues) }
    if (raw === 'unset') delete next[field]
    else if (['task.track', 'risk.level'].includes(field)) next[field] = raw
    else next[field] = raw === 'true'
    set(previewValues, next)
  }

  const unset = [{ value: 'unset', label: 'No input' }]
  const boolOptions = [...unset, { value: 'true', label: 'true' }, { value: 'false', label: 'false' }]

  return <Stack gap="md">
    <Heading>Factory pipeline</Heading>
    <Text>Installation scoped declarative configuration · Active revision: {activeRevision}</Text>
    <Text>Every stage is modeled; executable work: 0. Preview evaluates only the supplied JSON conditions and performs no external work.</Text>
    <Textarea label="Pipeline JSON · paste to import or edit" value={text} rows={18} maxLength={16 * 1024} invalid={!valid} onChange={(value) => set(draftText, value)} />
    {parseError && <Text tone="danger">{parseError}</Text>}
    {checked && !checked.ok && checked.errors.map((error, index) => <Text key={`${error.path}-${index}`} tone="danger">{error.path}: {error.message}</Text>)}
    {valid && preview && <Stack gap="xs">
      <Text>Preview · {preview.steps.length} modeled stages · executable work: {preview.executableWork}</Text>
      <Text>Simulation inputs (local only)</Text>
      <Select label="Task track" value={String(read(previewValues)['task.track'] ?? 'unset')} options={[...unset, ...['direct', 'plan', 'explore'].map(value => ({ value, label: value }))]} onChange={value => setPreview('task.track', value)} />
      <Select label="Risk level" value={String(read(previewValues)['risk.level'] ?? 'unset')} options={[...unset, ...['low', 'medium', 'high', 'critical'].map(value => ({ value, label: value }))]} onChange={value => setPreview('risk.level', value)} />
      <Select label="QA passed" value={String(read(previewValues)['qa.passed'] ?? 'unset')} options={boolOptions} onChange={value => setPreview('qa.passed', value)} />
      <Select label="Checks passed" value={String(read(previewValues)['checks.passed'] ?? 'unset')} options={boolOptions} onChange={value => setPreview('checks.passed', value)} />
      <Select label="Shadow required" value={String(read(previewValues)['shadow.required'] ?? 'unset')} options={boolOptions} onChange={value => setPreview('shadow.required', value)} />
      <Select label="Rafter available" value={String(read(previewValues)['rafter.available'] ?? 'unset')} options={boolOptions} onChange={value => setPreview('rafter.available', value)} />
      {preview.steps.map(step => <Text key={step.id}>{step.id} ({step.type}) · {step.state}{step.evaluation ? ` · condition ${step.evaluation}` : ''}{step.gate ? ' · mandatory human gate' : ''}</Text>)}
      <Text>Diff from active revision · {diff.length} item(s)</Text>
      {diff.slice(0, 20).map((item, index) => <Text key={`${index}-${item}`}>{item}</Text>)}
      {diff.length > 20 && <Text>Additional diff items omitted from preview.</Text>}
      <Text>Candidate revision: {pipelineRevision(pipeline)}</Text>
      <Text>Canonical configuration: {canonicalJson(pipeline).length} characters.</Text>
    </Stack>}
    <Button disabled={!valid || read(busy)} onPress={save}>Validate and save revision</Button>
    <Button disabled={!valid || read(busy)} onPress={importSnapshot}>Import pasted JSON snapshot</Button>
    <Button onPress={exportActive}>Export active JSON snapshot</Button>
    <Text>{read(message)}</Text>
  </Stack>
}
