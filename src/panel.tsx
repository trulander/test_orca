import { atom, Button, Code, files, Heading, Input, plugin, read, Select, set, Stack, Text, Textarea } from 'orca'
import type { Issue, ProjectIdentity, Reply } from './model'
import { DEFAULT_PIPELINE, pipelineDiff, pipelineRevision, previewPipeline, validatePipeline, type ConditionField, type Pipeline } from './pipeline'

const path = atom('project-path', '', { persist: 'plugin' })
const project = atom<ProjectIdentity | null>(null)
const issues = atom<Issue[]>([])
const message = atom('Choose the Beads project directory on this Orca host.')
const busy = atom(false)
const pipeline = atom<Pipeline | null>(null)
const pipelineText = atom('pipeline-json', JSON.stringify(DEFAULT_PIPELINE, null, 2))
const pipelineInfo = atom('Load the active pipeline to begin editing.')
const pipelineDiffText = atom<string[]>([])
const previewInputs = atom<Partial<Record<ConditionField, string | boolean>>>({})

function setPreviewInput(field: ConditionField, value: string): void {
  const next = { ...read(previewInputs) }
  if (value === 'unspecified') delete next[field]
  else next[field] = value === 'true' ? true : value === 'false' ? false : value
  set(previewInputs, next)
}

async function loadPipeline(): Promise<void> {
  set(pipelineInfo, 'Loading saved pipeline…')
  try {
    const result = await plugin.request('factory.pipeline.load', { version: 1 })
    if (!result.ok) { set(pipelineInfo, `${result.error.code}: ${result.error.message}`); return }
    set(pipeline, result.value.pipeline)
    set(pipelineText, JSON.stringify(result.value.pipeline, null, 2))
    set(pipelineInfo, `${result.value.source === 'default' ? 'Bundled default' : 'Saved revision'} · ${result.value.revision}${result.value.warning ? ` · ${result.value.warning}` : ''}`)
  } catch (error) { set(pipelineInfo, `unavailable: ${String(error)}`) }
}

async function savePipeline(): Promise<void> {
  let parsed: unknown
  try { parsed = JSON.parse(read(pipelineText)) }
  catch (error) { set(pipelineInfo, `invalid JSON: ${String(error)}`); return }
  const checked = validatePipeline(parsed)
  if (!checked.ok) { set(pipelineInfo, `invalid pipeline: ${checked.errors.map(e => `${e.path}: ${e.message}`).join('; ')}`); return }
  const before = read(pipeline) ?? DEFAULT_PIPELINE
  set(pipelineInfo, 'Validating and saving revision…')
  try {
    const result = await plugin.request('factory.pipeline.save', { version: 1, pipeline: checked.pipeline })
    if (!result.ok) { set(pipelineInfo, `${result.error.code}: ${result.error.message}`); return }
    set(pipeline, result.value.pipeline)
    set(pipelineText, JSON.stringify(result.value.pipeline, null, 2))
    set(pipelineDiffText, pipelineDiff(before, result.value.pipeline))
    set(pipelineInfo, `Saved revision ${result.value.revision}`)
  } catch (error) { set(pipelineInfo, `unavailable: ${String(error)}`) }
}

async function exportPipeline(): Promise<void> {
  const current = read(pipeline)
  if (!current) { set(pipelineInfo, 'Load the active pipeline before exporting.'); return }
  try {
    const result = await files.saveAs({ suggestedName: '.orca/factory.pipeline.json', mimeType: 'application/json', data: `${JSON.stringify(current, null, 2)}\n` })
    set(pipelineInfo, result.status === 'saved' ? `Exported ${pipelineRevision(current)}; transfer/import is manual and installation-local.` : 'Export cancelled; no file was saved.')
  } catch (error) { set(pipelineInfo, `export failed: ${String(error)}`) }
}

function candidatePreview(): string {
  try {
    const checked = validatePipeline(JSON.parse(read(pipelineText)))
    if (!checked.ok) return `Invalid: ${checked.errors.map(e => `${e.path} ${e.message}`).join('; ')}`
    const preview = previewPipeline(checked.pipeline, read(previewInputs))
    return preview.steps.map(step => `${step.id} · ${step.type} · ${step.state}${step.gate ? ` · ${step.gate} gate` : ''}${step.condition ? ` · if ${step.condition}` : ''}`).join('\n')
  } catch { return 'Enter valid JSON to preview this pipeline.' }
}

async function resolveProject(): Promise<void> {
  set(busy, true)
  set(message, 'Resolving Beads project…')
  try {
    const result = await plugin.request('factory.project.resolve', { version: 1, path: read(path).trim() })
    if (!result.ok) { set(project, null); set(issues, []); set(message, `${result.error.code}: ${result.error.message}`); return }
    set(project, result.value)
    await refresh(result.value)
  } catch (error) { set(project, null); set(issues, []); set(message, `unavailable: ${String(error)}`) }
  finally { set(busy, false) }
}

async function refresh(identity = read(project)): Promise<void> {
  if (!identity) { set(issues, []); return }
  const result = await plugin.request('factory.issues.list', { version: 1, project: identity })
  if (!result.ok) { set(issues, []); set(message, `${result.error.code}: ${result.error.message}`); return }
  set(issues, result.value)
  set(message, `${result.value.length} issues · ${identity.projectId} · ${identity.hostId}`)
}

async function changeStatus(issue: Issue): Promise<void> {
  const next = issue.status === 'open' ? 'in_progress' : 'open'
  const identity = read(project)
  if (!identity) return
  set(busy, true)
  try {
    const result: Reply<Issue> = await plugin.request('factory.issue.status', { version: 1, project: identity, issueId: issue.id, expectedStatus: issue.status, status: next })
    if (!result.ok) { set(message, `${result.error.code}: ${result.error.message}`); return }
    await refresh(identity)
  } catch (error) { set(message, `unavailable: ${String(error)}`) }
  finally { set(busy, false) }
}

export default function Panel() {
  const identity = read(project)
  return <Stack gap="md">
    <Heading>Orca Factory · Beads</Heading>
    <Text>Beads remains the task source of truth. Select its project directory on this host.</Text>
    <Input label="Beads project directory" value={read(path)} onChange={(value) => set(path, value)} placeholder="/absolute/path/to/project" />
    <Button disabled={read(busy)} onPress={resolveProject}>{read(busy) ? 'Working…' : 'Connect and refresh'}</Button>
    <Text>{read(message)}</Text>
    {identity && <Stack gap="sm">{read(issues).map((issue) => <Stack key={issue.id} gap="xs">
      <Heading>{issue.id} · {issue.title}</Heading>
      <Text>{issue.status} · {issue.type} · labels: {issue.labels.join(', ') || 'none'}</Text>
      <Button disabled={read(busy)} onPress={() => changeStatus(issue)}>{issue.status === 'open' ? 'Start' : 'Reopen'}</Button>
    </Stack>)}</Stack>}
    <Heading level={2}>Declarative Factory pipeline</Heading>
    <Text>Stages below are modeled only. This editor performs no task execution, agent dispatch, Beads mutation or GitHub action. Pipeline state is private to this Orca installation; export and import transfer JSON manually.</Text>
    <Button onPress={loadPipeline}>Load active pipeline</Button>
    <Textarea label="Versioned pipeline JSON" rows={12} maxLength={16 * 1024} value={read(pipelineText)} onChange={(value) => set(pipelineText, value)} />
    <Heading level={3}>Simulation inputs</Heading>
    <Select label="Preview task track" value={String(read(previewInputs)['task.track'] ?? 'unspecified')} onChange={(value) => setPreviewInput('task.track', value)} options={[{ value: 'unspecified', label: 'Unspecified' }, { value: 'direct', label: 'Direct' }, { value: 'plan', label: 'Plan' }, { value: 'explore', label: 'Explore' }]} />
    <Select label="QA passed" value={String(read(previewInputs)['qa.passed'] ?? 'unspecified')} onChange={(value) => setPreviewInput('qa.passed', value)} options={[{ value: 'unspecified', label: 'Unspecified' }, { value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
    <Select label="Checks passed" value={String(read(previewInputs)['checks.passed'] ?? 'unspecified')} onChange={(value) => setPreviewInput('checks.passed', value)} options={[{ value: 'unspecified', label: 'Unspecified' }, { value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
    <Select label="Shadow review required" value={String(read(previewInputs)['shadow.required'] ?? 'unspecified')} onChange={(value) => setPreviewInput('shadow.required', value)} options={[{ value: 'unspecified', label: 'Unspecified' }, { value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
    <Select label="Rafter available" value={String(read(previewInputs)['rafter.available'] ?? 'unspecified')} onChange={(value) => setPreviewInput('rafter.available', value)} options={[{ value: 'unspecified', label: 'Unspecified' }, { value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
    <Select label="Risk level" value={String(read(previewInputs)['risk.level'] ?? 'unspecified')} onChange={(value) => setPreviewInput('risk.level', value)} options={[{ value: 'unspecified', label: 'Unspecified' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'critical', label: 'Critical' }]} />
    <Stack gap="sm">
      <Button onPress={savePipeline}>Validate and save revision</Button>
      <Button onPress={exportPipeline}>Export JSON snapshot</Button>
    </Stack>
    <Text>{read(pipelineInfo)}</Text>
    <Text>Deterministic preview · executable work: 0</Text>
    <Code block>{candidatePreview()}</Code>
    {read(pipelineDiffText).map((line, index) => <Text key={`${index}-${line}`}>{line}</Text>)}
  </Stack>
}
