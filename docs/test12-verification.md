# TEST-12 workspace dashboard verification

## Orca floor contract

- Product support floor: Orca `>=1.4.310` (Constitution §6).
- Installed `orca-ide` CLI: `1.4.309` (`orca-ide --version`).
- Connected Orca runtime: `1.4.310` (`orca status --json`, `runtime.appVersion`).
- Host API contract documented by the [Orca v1.4.310 Host API reference](https://github.com/stablyai/orca/blob/v1.4.310/docs/reference/plugin-host-api.md): Host API `1.10`; `workspace.readContext` since API `1.0` returns `{workspaceId?, branch, displayName, terminals}` or null; `workspace.list` since API `1.3` returns workspace `id`, `projectId?`, `path`, and `hostId?`; both require `workspace:read`. The reference documents `project.list` since API `1.7`; TEST-12 does not call it.
- `workspace:read` is declared in the candidate `orca-plugin.json` alongside `storage:own`. The previous candidate fingerprint was approved and loaded; its read-only `factory.dashboard` request failed before workspace API calls because of the storage adapter bug described below. This fix changes the candidate fingerprint, so its consent and live smoke remain unchecked pending ordinary owner approval. No approval bypass was attempted.
- `orca-ide plugin types . --json` was run against CLI 1.4.309; the generated `orca` host declarations in this checkout include both `workspace.readContext` and `workspace.list`. This does not reproduce the omission recorded in the earlier planning investigation. The worker still isolates calls behind a narrow local type that permits only these two methods, and does not rely on `project.list`.
- Fake host contract behavior and failure cases are exercised by `src/workspace.test.ts`.

## Live dashboard failure diagnosis

The Lead's approved-candidate read-only `factory.dashboard` request returned `unavailable: Workspace identity could not be verified`. Isolating composition against the generated Orca 1.4.309 worker contract found the cause: `storage.get(key)` returns `JsonValue | null` directly, but the worker adapter read `(await storage.get(key)).value`. For the empty registry this dereferenced `null` before either workspace API was called, so the catch-all dashboard branch masked a storage adapter contract error as an identity error. The adapter now passes Orca's storage value through directly. `src/workspace.test.ts` reproduces the contract with raw Orca storage values and verifies dashboard composition reaches `ready`; live confirmation still requires approval of the revised plugin fingerprint. No `--approve` load or live request was made for the revised candidate.

## Automated checks

- `orca-ide plugin validate . --json`: passed; manifest valid and `workspace:read` plus `storage:own` declared.
- `orca-ide plugin test . --json`: passed, 22 tests. New fake-host coverage includes focus/no-focus, explicit registration, duplicate/stale identity, missing/denied/unavailable workspace access, remote-host refusal, storage bounds and proof that a remote path is not passed to the Beads resolver.
- `orca-ide plugin check . --json`: passed; both panel scenarios rendered with no panel warnings. The stand-in host has no live Orca workspace API, so its initial displayed state is the expected workspace-access failure.
- `npm_config_cache=/tmp/test12-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`: passed.
- `git diff --check`: passed.
- After the storage adapter fix, `orca-ide plugin test . --json`: passed, 23/23; `orca-ide plugin validate . --json`, `orca-ide plugin check . --json`, and TypeScript `tsc -p . --noEmit` passed again.
- No standalone build script exists in this scaffold; `orca-ide plugin check` validates and renders/transpiles the panel through Orca's plugin toolchain. No disposable Beads write was performed by TEST-12; inherited TEST-6/TEST-8 evidence remains in its verification notes. No owner `.beads` writes were made.

## QA regression fix

QA found that the panel retained its previously selected registration after focus changed, and the worker resolver checked only registration/workspace-list membership. The panel now clears the active selection and issue list before each dashboard refresh, only loads issues for a ready focused dashboard, hides issue actions outside ready state, and disables project selection while focus is not ready. `workspace.changed` is declared in the manifest and subscribed during panel setup so transitions trigger that clearing path. The worker also requires a stable focused workspace with a unique, locally registered identity and a current matching Beads identity before resolving any selected registration for issue operations; no-focus, unregistered, ambiguous, stale, denied, unavailable, and remote focus fails before issue resolution.

Regression evidence: `src/panel.test.tsx` loads an issue, emits focus-change events into no-focus, unregistered, stale, ambiguous, permission-denied, unavailable, unsupported, and remote states, and verifies the issue-list handler remains at one initial call while the issue and status action disappear. `src/workspace.test.ts` verifies no Beads resolution occurs for a previously selected registration when focus is absent or unregistered. After the fix, `orca-ide plugin test . --json` passed 26/26, `orca-ide plugin validate . --json` passed, `orca-ide plugin check . --json` passed, TypeScript passed, and `git diff --check` passed. No owner `.beads` data was written.
