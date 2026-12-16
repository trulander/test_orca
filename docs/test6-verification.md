# TEST-6 implementation and verification evidence

## Contracts inspected

- Orca version distinction: the `orca-ide` CLI reports 1.4.309, while the connected installed Orca runtime reports appVersion 1.4.310. The runtime is the support-floor target for the live load below. The generated manifest v2 worker-panel template provides `plugin.request`, `orca.panels.handle`, panel posts and the declared `storage:own` capability. This implementation uses typed `plugin.request`/`orca.panels.handle` messages and the `storage:own` grant. No Orca SDK or build dependency was added.
- Beads CLI: `bd version` reported 1.3.2. `bd context --json`, `bd list --all --flat --json`, `bd show --json`, `bd comments <id> --json`, `bd update --if-status`, `bd comment`, `bd label add`, and `bd link --type blocks` were verified against that CLI.
- Beads identity is pinned to the canonical project directory, project UUID, `.beads` directory and local hostname. The adapter fails closed if the `bd context` repository root or database directory does not match the explicitly selected project.

## Local checks

- `orca-ide plugin validate . --json`: passed; manifest v2 valid, minimum `>=1.4.310`, only `storage:own` declared.
- `orca-ide plugin test . --json`: passed, 12 tests. Fakes cover identity changes, redirects, malformed required fields, invalid label/dependency shapes, host mismatch, missing `bd`, unsupported status, status preconditions, comments, dependencies, labels, unknown outcomes, visible UI failures and truncated board refusal.
- `npm_config_cache=/tmp/test6-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`: passed. TypeScript was used from a temporary npm cache; no package dependency was added to the repository.
- `orca-ide plugin check . --json`: passed; panel rendered for both scenarios with no warnings.
- No production build step is needed: Orca 1.4.310 transpiles the TypeScript/components panel at load, as documented by its worker-panel scaffold.

## Disposable Beads smoke

The opt-in adapter integration test ran as:

```sh
TEST6_BEADS_PROJECT=/tmp/test-orca-beads-test6 TEST6_BEADS_ISSUE=ORCATST-joj orca-ide plugin test . --json
```

The original 10-test suite passed, including the actual adapter against Beads 1.3.2. The current 12-test suite also passed with the opt-in integration test enabled. It resolved the disposable project's UUID and path; listed/read the canonical issue; read comments; appended a smoke comment; conditionally changed status and restored it; added and verified a dependency; and added then removed a smoke label. The temporary dependency issue was deleted and the dependency removed. The probe remains `open`; Beads retains its `started_at` timestamp from the temporary `in_progress` transition. The probe contains five smoke comments (one initial CLI check and four integration-run comments); the opt-in test now avoids appending another identical comment on reruns. No shared repository `.beads` database was used.

Reviewer 2's malformed-record finding was addressed with explicit mapping validation and a regression test. Beads 1.3 omits empty relation fields and list revisions, so list summaries are validated then hydrated from `bd show --json`; detail records require a revision. Present labels and dependency arrays are fully shape-checked, and required IDs/title/status/type are validated before a record is returned.

## Installed runtime load

Lead verified the installed runtime on 2026-12-16: `orca-ide status --json` reported `app.running: true`, `runtime.state: ready`, and runtime `appVersion: 1.4.310`. `orca-ide plugin dev load <Builder worktree> --json` first returned `approval_required` for the declared `trusted-worker`, `storage:own`, and Orca Factory panel grants. Following the owner-approved capability set, the Lead approved fingerprint `ap1-0db7a23fa51073f876860c9cf66cf0a7`; retry returned `ok: true`, `pluginKey: local.factory`, `isDev: true`, `needsReconsent: false`. `orca-ide plugin list --json` confirmed the development plugin was registered. The live load succeeded against Orca runtime 1.4.310. The CLI/runtime version distinction above is recorded; the CLI binary reports 1.4.309 while the connected application runtime reports 1.4.310.

## Scope and provenance

The installed MIT-licensed beads-orca plugin was inspected for identity and explicit project resolution behavior. This change does not copy its implementation or assets and adds no dependency. The implementation has no production-path references to `bb`, its SDK, CLI or Tasks state. Type updates are deliberately unsupported because Beads 1.3.2 has no matching conditional type precondition; native issue types are exposed read-only. Non-status write concurrency is not claimed because the CLI has no general revision-CAS precondition.
