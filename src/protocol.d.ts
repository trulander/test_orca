import type { Dashboard, FactoryProject, Issue, OrcaProjectRef, Reply } from './model'
import type { Pipeline } from './pipeline'
export {}
declare module 'orca' {
  type FailureCode = 'invalid' | 'unavailable' | 'ambiguous' | 'host_mismatch' | 'unsupported' | 'permission' | 'conflict' | 'outcome_unknown' | 'not_found'
  type Result<T> = Reply<T> | { version: 1; ok: false; error: { code: FailureCode; message: string } }
  interface PluginRequests {
    'factory.pipeline.load': { input: { version: 1 }; output: Result<{ pipeline: Pipeline; revision: string; source: 'default' | 'stored'; warning?: string }> }
    'factory.pipeline.validate': { input: { version: 1; candidate: unknown }; output: Result<unknown> }
    'factory.pipeline.preview': { input: { version: 1; candidate: unknown; values?: Record<string, string | boolean> }; output: Result<unknown> }
    'factory.pipeline.diff': { input: { version: 1; candidate: unknown }; output: Result<{ revision: string; items: string[] }> }
    'factory.pipeline.save': { input: { version: 1; expectedRevision: string; candidate: unknown }; output: Result<{ pipeline: Pipeline; revision: string; source: 'default' | 'stored' }> }
    'factory.pipeline.import': { input: { version: 1; expectedRevision: string; candidate: unknown }; output: Result<{ pipeline: Pipeline; revision: string; source: 'default' | 'stored' }> }
    'factory.pipeline.revision': { input: { version: 1; revision: string }; output: Result<{ revision: string; pipeline: Pipeline }> }
    'factory.pipeline.revisions': { input: { version: 1 }; output: Result<string[]> }
    'factory.dashboard': { input: { version: 1 }; output: Result<Dashboard> }
    'factory.project.connect': { input: { version: 1 }; output: Result<FactoryProject> }
    'factory.issues.list': { input: { version: 1; project: OrcaProjectRef }; output: Result<Issue[]> }
    'factory.issue.get': { input: { version: 1; project: OrcaProjectRef; issueId: string }; output: Result<Issue> }
    'factory.issue.comments': { input: { version: 1; project: OrcaProjectRef; issueId: string }; output: Result<Array<{ id: string; author: string; text: string; createdAt: string }>> }
    'factory.issue.status': { input: { version: 1; project: OrcaProjectRef; issueId: string; expectedStatus: string; status: string }; output: Result<Issue> }
    'factory.issue.comment': { input: { version: 1; project: OrcaProjectRef; issueId: string; text: string }; output: Result<{ issueId: string; added: true }> }
    'factory.issue.dependency': { input: { version: 1; project: OrcaProjectRef; issueId: string; blockerId: string }; output: Result<{ issueId: string; blockerId: string; type: 'blocks' }> }
    'factory.issue.label': { input: { version: 1; project: OrcaProjectRef; issueId: string; label: string }; output: Result<{ issueId: string; label: string }> }
  }
}
