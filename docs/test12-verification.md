# TEST-12 workspace dashboard verification

## Orca floor contract

- Product support floor: Orca `>=1.4.310` (Constitution §6).
- Installed `orca-ide` CLI: `1.4.309` (`orca-ide --version`).
- Connected Orca runtime: `1.4.310` (`orca status --json`, `runtime.appVersion`).
- Host API contract documented by the [Orca v1.4.310 Host API reference](https://github.com/stablyai/orca/blob/v1.4.310/docs/reference/plugin-host-api.md): Host API `1.10`; `workspace.readContext` since API `1.0` returns `{workspaceId?, branch, displayName, terminals}` or null; `workspace.list` since API `1.3` returns workspace `id`, `projectId?`, `path`, and `hostId?`; both require `workspace:read`. The reference documents `project.list` since API `1.7`; TEST-12 does not call it.
- `workspace:read` is declared in the final `orca-plugin.json` alongside `storage:own`. On final reviewed code revision `a094499`, `orca-ide plugin dev load <builder-worktree> --json` reported `approval: already-approved` and `needsReconsent: false`, with the same `storage:own` and `workspace:read` grants. This confirms ordinary consent covered the exact reviewed revision; no approval bypass was used.
- `orca-ide plugin types . --json` was run against CLI 1.4.309; the generated `orca` host declarations in this checkout include both `workspace.readContext` and `workspace.list`. This does not reproduce the omission recorded in the earlier planning investigation. The worker still isolates calls behind a narrow local type that permits only these two methods, and does not rely on `project.list`.
- Fake host contract behavior and failure cases are exercised by `src/workspace.test.ts`.

## Live dashboard failure diagnosis

Historical failure on the earlier approved candidate: the read-only `factory.dashboard` request returned `unavailable: Workspace identity could not be verified`. Isolating composition against the generated Orca 1.4.309 worker contract found the cause: `storage.get(key)` returns `JsonValue | null` directly, but the worker adapter read `(await storage.get(key)).value`. For an empty registry this dereferenced `null` before either workspace API was called, and the catch-all dashboard branch masked the storage contract failure as an identity error. Commit `83888fd` fixed the adapter and added a regression test. This historical failure was superseded by the successful exact-revision smoke below.

Final-revision live smoke (Lead, 2026-12-16 12:48 UTC): on code revision `a094499`, the read-only command `orca-ide plugin dev request local.factory factory.dashboard --data "{\"version\":1}" --json` returned `requestOk=true`, `dashboardOk=true`, `state=unregistered`, `focusedHost=local`, and `registeredCount=0`, with the expected “not Factory-enabled” message. The successful unregistered state confirms the focused workspace was read and mapped on the Orca 1.4.310 runtime; no registration was created and no Beads issue request or mutation occurred. No owner `.beads` data was written. This exact revision was already loaded and verified, so the documentation-only correction does not repeat the live smoke.

## Automated checks

- `orca-ide plugin validate . --json`: passed; manifest valid and `workspace:read` plus `storage:own` declared.
- Earlier implementation checkpoint: `orca-ide plugin test . --json` passed, 22 tests. Fake-host coverage included focus/no-focus, explicit registration, duplicate/stale identity, missing/denied/unavailable workspace access, remote-host refusal, storage bounds and proof that a remote path is not passed to the Beads resolver.
- `orca-ide plugin check . --json`: passed; both panel scenarios rendered with no panel warnings. The stand-in host has no live Orca workspace API, so its initial displayed state is the expected workspace-access failure.
- `npm_config_cache=/tmp/test12-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`: passed.
- `git diff --check`: passed.
- After the storage adapter fix, `orca-ide plugin test . --json` passed 23/23; validation, panel check and TypeScript passed again.
- No standalone build script exists in this scaffold; `orca-ide plugin check` validates and renders/transpiles the panel through Orca's plugin toolchain. No disposable Beads write was performed by TEST-12; inherited TEST-6/TEST-8 evidence remains in its verification notes. No owner `.beads` writes were made.

## QA regression fix

QA found that the panel retained its previously selected registration after focus changed, and the worker resolver checked only registration/workspace-list membership. The panel now clears the active selection and issue list before each dashboard refresh, only loads issues for a ready focused dashboard, hides issue actions outside ready state, and disables project selection while focus is not ready. `workspace.changed` is declared in the manifest and subscribed during panel setup so transitions trigger that clearing path. The worker also requires a stable focused workspace with a unique, locally registered identity and a current matching Beads identity before resolving any selected registration for issue operations; no-focus, unregistered, ambiguous, stale, denied, unavailable, and remote focus fails before issue resolution.

Regression evidence: `src/panel.test.tsx` loads an issue, emits focus-change events into no-focus, unregistered, stale, ambiguous, permission-denied, unavailable, unsupported, and remote states, and verifies the issue-list handler remains at one initial call while the issue and status action disappear. `src/workspace.test.ts` verifies no Beads resolution occurs for a previously selected registration when focus is absent or unregistered. On revision `a094499`, `orca-ide plugin test . --json` passed 26/26, `orca-ide plugin validate . --json` passed, `orca-ide plugin check . --json` passed, TypeScript passed, and `git diff --check` passed. No owner `.beads` data was written.
