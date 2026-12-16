# TEST-6 implementation and verification evidence

## Contracts inspected

- Orca CLI: `orca-ide --version` reported 1.4.310. The generated manifest v2 worker-panel template validates at that floor and provides `plugin.request`, `orca.panels.handle`, panel posts and the declared `storage:own` capability. This implementation uses typed `plugin.request`/`orca.panels.handle` messages and the `storage:own` grant. No Orca SDK or build dependency was added.
- Beads CLI: `bd version` reported 1.3.2. `bd context --json`, `bd list --all --flat --json`, `bd show --json`, `bd comments <id> --json`, `bd update --if-status`, `bd comment`, `bd label add`, and `bd link --type blocks` were verified against that CLI.
- Beads identity is pinned to the canonical project directory, project UUID, `.beads` directory and local hostname. The adapter fails closed if the `bd context` repository root or database directory does not match the explicitly selected project.

## Local checks

- `orca-ide plugin validate . --json`: passed; manifest v2 valid, minimum `>=1.4.310`, only `storage:own` declared.
- `orca-ide plugin test . --json`: passed, 10 tests. Fakes cover identity changes, redirects, malformed IDs, host mismatch, missing `bd`, unsupported status, status preconditions, comments, dependencies, labels, unknown outcomes, visible UI failures and truncated board refusal.
- `npm_config_cache=/tmp/test6-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`: passed. TypeScript was used from a temporary npm cache; no package dependency was added to the repository.
- `orca-ide plugin check . --json`: passed; panel rendered for both scenarios with no warnings.
- No production build step is needed: Orca 1.4.310 transpiles the TypeScript/components panel at load, as documented by its worker-panel scaffold.

## Disposable Beads smoke

The opt-in adapter integration test ran as:

```sh
TEST6_BEADS_PROJECT=/tmp/test-orca-beads-test6 TEST6_BEADS_ISSUE=ORCATST-joj orca-ide plugin test . --json
```

All 10 tests passed, including the actual adapter against Beads 1.3.2. It resolved the disposable project's UUID and path; listed/read the canonical issue; read comments; appended a smoke comment; conditionally changed status and restored it; added and verified a dependency; and added then removed a smoke label. The temporary dependency issue was deleted and the dependency removed. The probe remains `open`; Beads retains its `started_at` timestamp from the temporary `in_progress` transition. The probe contains five smoke comments (one initial CLI check and four integration-run comments); the opt-in test now avoids appending another identical comment on reruns. No shared repository `.beads` database was used.

## Installed runtime load limitation

`orca-ide status --json` reported `app.running: false` and `runtime.state: not_running`. `orca-ide plugin dev load . --json` returned `runtime_unavailable` because Orca runtime metadata was unavailable. `orca-ide open --json` timed out waiting for a desktop window. A headless `orca-ide serve --json` attempt reported that this profile has SSH targets which the Electron serve runtime cannot serve; it was stopped. No plugin code was loaded into the installed Orca app. Manifest/API-floor validation, plugin tests and panel renderer checks passed on Orca 1.4.310, but the acceptance criterion requiring a live installed-runtime load remains unverified pending a usable local Orca desktop/runtime.

## Scope and provenance

The installed MIT-licensed beads-orca plugin was inspected for identity and explicit project resolution behavior. This change does not copy its implementation or assets and adds no dependency. The implementation has no production-path references to `bb`, its SDK, CLI or Tasks state. Type updates are deliberately unsupported because Beads 1.3.2 has no matching conditional type precondition; native issue types are exposed read-only. Non-status write concurrency is not claimed because the CLI has no general revision-CAS precondition.
