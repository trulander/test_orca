import { atom, Button, Heading, host, on, plugin, read, set, Stack, Text } from 'orca'
import type { PanelContext } from 'orca'
import type { Dashboard, FactoryProject, Issue, OrcaProjectRef, Reply } from './model'
import { PipelineEditor } from './pipeline-editor'
import type { Pipeline } from './pipeline'

const dashboard = atom<Dashboard>({ state: 'unavailable', projects: [], message: 'Checking focused Orca workspace…' })
const selected = atom<OrcaProjectRef | null>(null)
const issues = atom<Issue[]>([])
const busy = atom(false)
const message = atom('')
const view = atom<'dashboard' | 'pipeline'>('dashboard')
const pipelineState = atom<{ pipeline: Pipeline; revision: string } | null>(null)
const pipelineMessage = atom('')
let generation = 0
const refOf = (project: FactoryProject): OrcaProjectRef => ({ projectId: project.projectId, hostId: project.hostId })
const sameRef = (a: OrcaProjectRef | null, b: OrcaProjectRef): boolean => Boolean(a && a.projectId === b.projectId && a.hostId === b.hostId)

async function refreshDashboard(): Promise<void> {
  const requestGeneration = ++generation
  set(selected, null)
  set(issues, [])
  set(message, '')
  set(busy, true)
  try {
    const result: Reply<Dashboard> = await plugin.request('factory.dashboard', { version: 1 })
    if (requestGeneration !== generation) return
    if (!result.ok) {
      set(dashboard, { state: result.error.code === 'permission' ? 'permission' : result.error.code === 'unsupported' ? 'unsupported' : 'unavailable', projects: [], message: `${result.error.code}: ${result.error.message}` })
      set(message, result.error.message)
      set(busy, false)
      return
    }
    set(dashboard, result.value)
    if (result.value.state === 'ready' && result.value.focused) {
      const focused = result.value.projects.find((project) => project.projectId === result.value.focused?.projectId && project.hostId === result.value.focused.hostId)
      if (focused) {
        set(selected, refOf(focused))
        await loadIssues(refOf(focused))
        return
      }
    }
    set(message, result.value.message)
    set(busy, false)
  } catch (error) {
    if (requestGeneration !== generation) return
    set(dashboard, { state: 'unavailable', projects: [], message: `unavailable: ${String(error)}` })
    set(message, `unavailable: ${String(error)}`)
    set(busy, false)
  }
}

async function openPipeline(): Promise<void> {
  set(view, 'pipeline')
  try {
    const result = await plugin.request('factory.pipeline.load', { version: 1 })
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    set(pipelineState, { pipeline: result.value.pipeline, revision: result.value.revision })
    set(pipelineMessage, result.value.warning ?? '')
  } catch (error) { set(pipelineMessage, `Pipeline unavailable: ${String(error)}`) }
}

async function loadIssues(project: OrcaProjectRef): Promise<void> {
  const requestGeneration = ++generation
  set(busy, true)
  try {
    const result = await plugin.request('factory.issues.list', { version: 1, project })
    if (requestGeneration !== generation || !sameRef(read(selected), project)) return
    if (!result.ok) { set(issues, []); set(message, `${result.error.code}: ${result.error.message}`); set(busy, false); return }
    set(issues, result.value)
    set(message, `${result.value.length} issues · ${project.projectId}`)
    set(busy, false)
  } catch (error) {
    if (requestGeneration === generation) { set(issues, []); set(message, `unavailable: ${String(error)}`); set(busy, false) }
  }
}

async function choose(project: FactoryProject): Promise<void> {
  if (read(dashboard).state !== 'ready') return
  const ref = refOf(project)
  set(selected, ref)
  set(issues, [])
  await loadIssues(ref)
}

async function connectFocused(): Promise<void> {
  ++generation
  set(selected, null)
  set(issues, [])
  set(busy, true)
  set(message, 'Validating focused Orca project and Beads identity…')
  try {
    const result = await plugin.request('factory.project.connect', { version: 1 })
    if (!result.ok) { set(message, `${result.error.code}: ${result.error.message}`); return }
    set(selected, refOf(result.value))
    await refreshDashboard()
  } catch (error) { set(message, `unavailable: ${String(error)}`) }
  finally { set(busy, false) }
}

async function changeStatus(issue: Issue): Promise<void> {
  if (read(dashboard).state !== 'ready') return
  const project = read(selected)
  if (!project) return
  set(busy, true)
  try {
    const next = issue.status === 'open' ? 'in_progress' : 'open'
    const result: Reply<Issue> = await plugin.request('factory.issue.status', { version: 1, project, issueId: issue.id, expectedStatus: issue.status, status: next })
    if (!result.ok) { set(message, `${result.error.code}: ${result.error.message}`); return }
    await loadIssues(project)
  } catch (error) { set(message, `unavailable: ${String(error)}`) }
  finally { set(busy, false) }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(on('workspace.changed', () => { void refreshDashboard() }))
}

export default function Panel() {
  if (read(view) === 'pipeline') {
    const state = read(pipelineState)
    return <Stack gap="md">
      <Button onPress={() => set(view, 'dashboard')}>Back to Factory dashboard</Button>
      {state ? <PipelineEditor activePipeline={state.pipeline} activeRevision={state.revision} actions={{
        save: async candidate => persistPipeline('factory.pipeline.save', candidate),
        import: async candidate => persistPipeline('factory.pipeline.import', candidate),
        exportSnapshot: async json => {
          if (!host.has('files.saveAs')) throw new Error('Orca does not provide files.saveAs')
          const result = await host.call('files.saveAs', { suggestedName: '.orca/factory.pipeline.json', mimeType: 'application/json', data: json })
          return result.status
        },
      }} /> : <Text>{read(pipelineMessage) || 'Loading installation pipeline…'}</Text>}
      {read(pipelineMessage) && state && <Text tone="danger">{read(pipelineMessage)}</Text>}
    </Stack>
  }
  const currentDashboard = read(dashboard)
  const current = read(selected)
  const currentProject = currentDashboard.state === 'ready' && current && currentDashboard.projects.find((project) => sameRef(current, project))
  return <Stack gap="md">
    <Heading>Orca Factory</Heading>
    <Button onPress={() => { void openPipeline() }}>Pipeline</Button>
    <Text>One Factory dashboard for registered projects. Beads remains the source of truth for issues.</Text>
    <Button disabled={read(busy)} onPress={() => { void refreshDashboard() }}>Refresh dashboard</Button>
    <Heading>Factory projects</Heading>
    {currentDashboard.projects.length === 0 && <Text>No Factory projects are registered on this Orca installation.</Text>}
    <Stack gap="xs">{currentDashboard.projects.map((project) => <Button key={`${project.projectId}:${project.hostId}`} disabled={read(busy) || currentDashboard.state !== 'ready'} onPress={() => choose(project)}>{sameRef(current, project) ? 'Selected · ' : ''}{project.projectId} · {project.hostId}</Button>)}</Stack>
    <Text>{currentDashboard.message}</Text>
    {(currentDashboard.state === 'unregistered' || (currentDashboard.state === 'stale' && currentDashboard.focused?.hostId === 'local')) && <Button disabled={read(busy)} onPress={connectFocused}>Connect focused local project</Button>}
    {currentDashboard.state === 'no_focus' && <Text>Focus an Orca workspace to follow it or connect a local project.</Text>}
    {currentDashboard.state === 'unsupported_remote' && <Text>Remote project access is unavailable. Local Beads will not be run against a remote path.</Text>}
    {(currentDashboard.state === 'permission' || currentDashboard.state === 'unavailable') && <Text>Workspace access could not be verified. Grant workspace:read permission or retry after Orca recovers.</Text>}
    {currentDashboard.state === 'unsupported' && <Text>This Orca runtime does not provide the required workspace identity APIs. Upgrade to Orca 1.4.310 or newer.</Text>}
    {currentProject && <>
      <Heading>{currentProject.projectId} · Beads issues</Heading>
      <Text>{read(message)}</Text>
      {read(issues).map((issue) => <Stack key={issue.id} gap="xs">
        <Heading>{issue.id} · {issue.title}</Heading>
        <Text>{issue.status} · {issue.type} · labels: {issue.labels.join(', ') || 'none'}</Text>
        <Button disabled={read(busy)} onPress={() => changeStatus(issue)}>{issue.status === 'open' ? 'Start (Beads status)' : 'Reopen (Beads status)'}</Button>
      </Stack>)}
    </>}
  </Stack>
}

async function persistPipeline(operation: 'factory.pipeline.save' | 'factory.pipeline.import', candidate: unknown): Promise<{ pipeline: Pipeline; revision: string }> {
          const current = read(pipelineState)
          if (!current) throw new Error('Active pipeline is unavailable')
          const result = await plugin.request(operation, { version: 1, expectedRevision: current.revision, candidate })
          if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
          set(pipelineState, { pipeline: result.value.pipeline, revision: result.value.revision })
          return { pipeline: result.value.pipeline, revision: result.value.revision }
}
