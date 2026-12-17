# TEST-13 verification record

Status of the TEST-13 PR #9 candidate head `0046725` and its reviewer-fix commits: all acceptance criteria verified; QA verdict PASS was recorded on the task with owner live confirmation of the actual panel; reviewer findings were closed by the follow-up commits (boundary coverage, typed failure-code classification, evidence-doc updates).

## Route and controls

- Route: global Orca Factory panel `factory`; visible `Pipeline` control opens view ID `factory.pipeline`. The view is available with no focus and no registered/selected project; pipeline worker inputs carry no project/workspace identity and pipeline state stays installation-local in `storage:own`.
- Controls: Back to Factory dashboard; Pipeline JSON edit/paste; modeled-only status label; simulation inputs; deterministic preview steps; diff; active and candidate revisions; Validate and save revision; Import pasted JSON snapshot; Export active JSON snapshot. Export calls `files.saveAs` only from the button action and keeps `.orca/factory.pipeline.json` as a suggested exchange filename.
- Live view (owner-confirmed, read-only, recorded 2026-12-17): the dashboard navigates Back to Factory dashboard → Factory pipeline; editor header shows "Active revision: `sha256-4508e76e4316a138a4039c3b4bad6bf18d76a71dd0d5f434c599c910c252b5b8`", schemaVersion 1, all 11 safety invariants, 41 modeled stages, "Every stage is modeled; executable work: 0"; Preview shows "41 modeled stages · executable work: 0" with simulation inputs and modeled/optional/condition/human-gate markers; Diff shows "1 item(s) · No stage changes"; candidate revision and "Canonical configuration: 4656 characters"; export/validate/import actions present. The revision hash, node/invariant counts, preview and diff were recomputed from `src/pipeline.ts` by QA and match exactly.

## Versions (recorded separately)

- Installed CLI `orca-ide --version`: 1.4.309 (below floor; not used for acceptance evidence).
- Verified floor CLI 1.4.310: `/tmp/testorca-orcaide-1.4.310/root/opt/Orca/resources/bin/orca-ide` (SHA-256 `15bb08cd96d0833697d865d4ed02ca0d1165d0fd393bda7b31c3034d9994071f` verified against release metadata). All acceptance commands below were run with it.
- Connected runtime `orca-ide status --json`: `state=ready`, `reachable=true`, `appVersion=1.4.312`, runtimeId `4d453ec9-2a96-42b1-9a67-4aee3599d26b` (>= 1.4.310 floor satisfied).

## Commands and results

- `orca-ide plugin validate . --json` (floor CLI): `ok: true`, manifest valid, no errors.
- `orca-ide plugin test . --json` (floor CLI): `ok: true`, code 0, 8 test files, 50/50 tests pass. Coverage includes: global route reachable with no selected project and no focus; load/validate/preview/diff/save/revision/revisions/import worker boundaries; valid save and revision display; invalid JSON preservation; stale `expectedRevision` conflict on save and import; concurrent saves admitting one activation; malformed protocol (version 2, extra `execute` field, unknown operation, malformed revision id); typed failure-code classification (invalid candidate → `invalid`, missing revision → `not_found`, storage outage → `unavailable`, conflict → `conflict`); storage-failure envelopes; project-selection independence; export via `files.saveAs` (saved/cancelled/failure outcomes and the `.orca/factory.pipeline.json` payload); no stage execution and no external mutation.
- `orca-ide plugin check . --json` (floor CLI): `ok: true`; `factory` panel rendered for `fresh` and `counted` scenarios, each with a visible `Pipeline` button in the dashboard tree. `editors: []` is expected for an in-panel view and is not used as evidence; the route click and visible editor controls are asserted by `src/panel.test.tsx`.
- TypeScript: `orca-ide plugin types .` generated local typings; `npm_config_cache=/tmp/test13-npm-cache npx --yes --package typescript tsc --noEmit` exits 0 with no diagnostics.
- `git diff --check`: clean.

## Failure-code classification

`src/pipeline-store.ts` throws a typed `PipelineStoreError` carrying `FailureCode`; `src/worker.ts` maps it to the envelope: candidate-validation failures → `invalid`, well-formed-but-missing revision → `not_found`, stale save/import → `conflict`, protocol-shape violations → `invalid`, and storage outages, budget exhaustion and corrupt active state → `unavailable`. A unit test in `src/pipeline-store.test.ts` and worker-boundary tests in `src/pipeline-worker.test.ts` assert the codes.

## No-execution and no-external-mutation boundary

Pipeline modules contain no `eval`/`new Function`/`child_process`/filesystem/network usage (grep-clean); `factory.pipeline.execute` is not registered and unknown operations are rejected; handlers never reference Beads/GitHub/agents/Orca Orchestration or `OrcaProjectRef`; persistence is `storage:own` only. Export is a user-triggered `files.saveAs` with a constant suggested filename; live save/export was not performed during read-only QA (the save journey is covered by the test suite).
