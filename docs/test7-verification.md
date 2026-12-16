# TEST-7 implementation and verification

Verification date: 2026-12-16. Installed Orca runtime: 1.4.310. `orca-ide --version`: 1.4.309. Runtime status was ready at 1.4.310; the CLI/runtime packaging distinction is recorded here rather than treated as a runtime-floor failure.

## Implemented boundary

The pipeline domain contains the v1 schema, registered stage catalog, 41-stage full-parity default, strict safety/reference/condition validation, stable DAG ordering, deterministic branch simulation, SHA-256 revisions, diff and immutable snapshots. Installation-local persistence uses the native `storage:own`-shaped adapter contract, enforces the documented Factory budgets, verifies writes/read-back and recovers the previous revision or bundled default when available. The independent `PipelineEditor` accepts pasted JSON, shows errors, branch/gate preview and diff, and exposes typed save/export callbacks. No project-file access or TEST-11 shell integration is included. The editor is not mounted in the global dashboard until TEST-11 supplies its owner-controlled integration.

## Checks

- `orca-ide plugin validate . --json`: passed; manifest v2 valid, `>=1.4.310`, only `storage:own` declared.
- `orca-ide plugin test . --json`: passed, 30 tests (30 passed, 0 failed). Coverage includes default/registry, attempted invariant bypass, reviewer composition, unknown stage, malformed conditions, cycles, missing stage/prompt references, bounded preview inputs, stable order/revisions/diff, storage recovery/immutability/key limits, editor validation/save errors/branch simulation/export cancellation.
- `npm_config_cache=/tmp/test7-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`: passed.
- `orca-ide plugin check . --json`: passed; existing Beads panel rendered in two scenarios with no warnings. This check does not mount the TEST-7 editor component; that component is rendered by its dedicated Orca test.
- Orca's plugin authoring reference documents source loading without a separate build step. No standalone build command or project build target exists; plugin check and TypeScript validation are the applicable checks.
- `git diff --check`: passed.

No stage was executed and no Beads, agent, GitHub, project-file or Orchestration mutation was made. The opt-in disposable Beads integration was not enabled. No live `files.saveAs` dialog was invoked; editor tests cover validated-save success, storage rejection and export cancellation. The typed export boundary also supports a saved result, but a live save-dialog interaction remains unverified.

## Remaining dependency

TEST-11 owns `src/panel.tsx`, `src/worker.ts`, `src/protocol.d.ts`, global dashboard mounting, project/workspace selection and the shared dispatcher. Those files are unchanged. Global dashboard acceptance and a live Orca save-dialog interaction remain pending that integration/verification.
