export type ProjectIdentity = { path: string; projectId: string; hostId: string; fingerprint: string }
export type FactoryProject = { projectId: string; hostId: string; workspacePath: string; beads: ProjectIdentity; registeredAt: string }
export type Dashboard = { state: 'ready' | 'no_focus' | 'unregistered' | 'unsupported_remote' | 'unsupported' | 'stale' | 'ambiguous' | 'unavailable' | 'permission'; focused?: { projectId: string; hostId: string; name: string }; projects: FactoryProject[]; message: string }
export type OrcaProjectRef = Pick<FactoryProject, 'projectId' | 'hostId'>
export type IssueDependency = { id: string; title: string; status: string; type: string; dependencyType: string }
export type Issue = { id: string; title: string; status: string; type: string; labels: string[]; revision: string; dependencies: IssueDependency[] }
export type FailureCode = 'invalid' | 'unavailable' | 'ambiguous' | 'host_mismatch' | 'unsupported' | 'permission' | 'conflict' | 'outcome_unknown' | 'not_found'
export type Reply<T> = { version: 1; ok: true; value: T } | { version: 1; ok: false; error: { code: FailureCode; message: string } }
