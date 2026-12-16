// Orca's generated author typings intentionally avoid a dependency on @types/node. These are
// the narrow Node built-ins used by the trusted worker, which Orca runs on its Node host.
declare module 'node:child_process' {
  export type ExecFileOptions = { cwd?: string; timeout?: number; maxBuffer?: number; windowsHide?: boolean }
  export type ExecFileCallback = (error: Error | null, stdout: string, stderr: string) => void
  export function execFile(file: string, args: string[], options: ExecFileOptions, callback: ExecFileCallback): unknown
}

declare module 'node:os' { export function hostname(): string }
declare module 'node:fs/promises' { export function realpath(path: string): Promise<string> }
