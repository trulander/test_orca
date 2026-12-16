export type ProjectIdentity = { path: string; projectId: string; hostId: string; fingerprint: string }
export type Issue = { id: string; title: string; status: string; type: string; labels: string[]; revision: string; dependencies: unknown[] }
export type FailureCode = 'invalid' | 'unavailable' | 'ambiguous' | 'host_mismatch' | 'unsupported' | 'permission' | 'conflict' | 'outcome_unknown' | 'not_found'
export type Reply<T> = { version: 1; ok: true; value: T } | { version: 1; ok: false; error: { code: FailureCode; message: string } }
