# Roadmap

This sequence follows TEST-3 READY comment `01M9YSG241R273EMG4JT80Q74X`. Each milestone depends on the contracts established by the prior one; update the relevant living documents when implementation evidence changes a contract.

## Milestone 1 — Greenfield baseline (before product code)
Materialize the owner-approved `AGENTS.md`, Constitution, PRD, architecture and ADR-001..004. The approved pipeline path is `.orca/factory.pipeline.json`.

## Milestone 2 — native plugin and Beads adapter
Implement the Orca manifest v2 plugin skeleton and typed worker/panel boundary with least-privilege grants. Connect Beads identity, status, comments, dependencies and mappings while preserving the existing board and issue identities. Add explicit unavailable, ambiguous and conflict behavior. The foundation and adapter are implemented in TEST-6; manifest, worker transport, panel renderer and live development plugin load were verified against Orca runtime 1.4.310, with fake contract tests and disposable Beads operation smoke passing. The Orca CLI reports 1.4.309 while its connected runtime reports 1.4.310; this CLI/runtime packaging mismatch is recorded in `docs/test6-verification.md`. Raise the floor through an ADR if a required contract is absent.

TEST-8 follow-up: Beads CLI child processes use the selected project as both `-C` and `cwd`. This fixed installed Orca worker context resolution, where the inherited worker directory caused `bd context --json` to exit 1. Regression and live evidence are in `docs/test8-verification.md`.

## Milestone 3 — pipeline schema and editor, before orchestration
Implement the versioned declarative JSON schema, complete default full-parity DAG, built-in typed stages, bounded conditions, editor/form, validation, diff/preview/simulation, revision pinning and invariant enforcement. Arbitrary executable stages are prohibited.

## Milestone 4 — bounded persistence and migration
Implement versioned `storage:own` records, the 5 MiB/1024-key limit, 256 KiB record ceiling and 4 MiB working budget. Add backup-first migration, 30-day/100-run detailed retention (whichever comes first), compact aggregates, 14-day outcome signals, explicit JSON export and quota/corruption recovery.

## Milestone 5 — core orchestration, roles and isolated workspaces
Implement Lead coordination, roles/presets, direct/plan/explore tracks, READY planning gate, native isolated workspaces, terminal identity, receipts, idempotency, recovery and Beads updates. Verify launch, delivery, host identity and ambiguous-outcome handling before downstream automation.

## Milestone 6 — QA, design, evidence and scenarios
Implement design review/questions/resolution, QA, holdout scenarios, visual proof, per-file evidence and coverage gates against pinned pipeline revisions and PR heads.

## Milestone 7 — GitHub draft PR and review automation
Implement draft PR creation, checks, independent Reviewer 1/2 and Security rounds, SHA invalidation and re-review, optional Rafter/shadow, risk and allowed ready/merge policy. Credentials remain on the identified execution host; failures block readiness.

## Milestone 8 — operational parity
Implement outcomes, CI/revert signals, health, role/model ledger, recurring findings, nightly checks, lessons, cleanup and archive/retention behavior.

## Milestone 9 — hardening and release evidence
Verify cross-host and failure behavior, migration/upgrade/rollback, and the full acceptance evidence against the installed Orca runtime and approved test environments. This includes minimum-version validation and integration checks at the selected floor. These contracts and checks are verification gates; this documentation task does not claim they have been run. Complete README, permissions/trust, pipeline authoring, storage/recovery, troubleshooting, license notices and release documentation.

## Later, explicitly deferred
Visual drag/drop DAG, custom executable-stage API/third-party stages, marketplace, loops/fan-out beyond built-in DAG, shared remote policy service and advanced analytics. Revisit via owner-approved ADR and threat/capability review; no deferred feature is required for v1.
