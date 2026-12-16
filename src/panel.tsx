import { atom, Button, Heading, Input, plugin, read, set, Stack, Text } from 'orca'
import type { Issue, ProjectIdentity, Reply } from './model'

const path = atom('project-path', '', { persist: 'plugin' })
const project = atom<ProjectIdentity | null>(null)
const issues = atom<Issue[]>([])
const message = atom('Choose the Beads project directory on this Orca host.')
const busy = atom(false)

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
  </Stack>
}
