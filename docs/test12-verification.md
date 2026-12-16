# TEST-12 workspace dashboard verification

## Orca floor contract

- Product support floor: Orca `>=1.4.310` (Constitution §6).
- Installed `orca-ide` CLI: `1.4.309` (`orca-ide --version`).
- Connected Orca runtime: `1.4.310` (`orca status --json`, `runtime.appVersion`).
- Host API contract documented by the [Orca v1.4.310 Host API reference](https://github.com/stablyai/orca/blob/v1.4.310/docs/reference/plugin-host-api.md): Host API `1.10`; `workspace.readContext` since API `1.0` returns `{workspaceId?, branch, displayName, terminals}` or null; `workspace.list` since API `1.3` returns workspace `id`, `projectId?`, `path`, and `hostId?`; both require `workspace:read`. The reference documents `project.list` since API `1.7`; TEST-12 does not call it.
- `workspace:read` is declared in the candidate `orca-plugin.json` alongside `storage:own`. The ordinary Orca approval flow was not granted for this changed candidate during this implementation turn. No live workspace Host API call, live panel load, or user-consent bypass was attempted. Live consent smoke remains unchecked and must occur after the owner approves the candidate.
- CLI generated typing is treated as version-skewed. Workspace host calls are isolated behind a narrow typed boundary in `src/worker.ts` and shape/failure behavior is exercised by fake host contract tests in `src/workspace.test.ts`.

## Automated checks

- `orca-ide plugin validate . --json`: passed; manifest valid and `workspace:read` plus `storage:own` declared.
- `orca-ide plugin test . --json`: passed, 22 tests. New fake-host coverage includes focus/no-focus, explicit registration, duplicate/stale identity, missing/denied/unavailable workspace access, remote-host refusal, storage bounds and proof that a remote path is not passed to the Beads resolver.
- `orca-ide plugin check . --json`: passed; both panel scenarios rendered with no panel warnings. The stand-in host has no live Orca workspace API, so its initial displayed state is the expected workspace-access failure.
- `npm_config_cache=/tmp/test12-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`: passed.
- `git diff --check`: passed.
- No standalone build script exists in this scaffold; `orca-ide plugin check` validates and renders/transpiles the panel through Orca's plugin toolchain. No disposable Beads write was performed by TEST-12; inherited TEST-6/TEST-8 evidence remains in its verification notes. No owner `.beads` writes were made.
