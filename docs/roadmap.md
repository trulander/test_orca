# Roadmap

This sequence follows TEST-3 READY comment `01M9YSG241R273EMG4JT80Q74X`. Each milestone depends on the contracts established by the prior one; update the relevant living documents when implementation evidence changes a contract.

## Milestone 1 — Greenfield baseline (before product code)
Materialize the owner-approved `AGENTS.md`, Constitution, PRD, architecture and ADR-001..004. The `.orca/factory.pipeline.json` convention is retained only as an export/import artifact filename; canonical pipeline state is per-installation `storage:own`.

## Milestone 2 — native plugin and Beads adapter
Implement the Orca manifest v2 plugin skeleton and typed worker/panel boundary with least-privilege grants. Connect Beads identity, status, comments, dependencies and mappings while preserving the existing board and issue identities. Add explicit unavailable, ambiguous and conflict behavior. The foundation and adapter are implemented in TEST-6; manifest, worker transport, panel renderer and live development plugin load were verified against Orca runtime 1.4.310, with fake contract tests and disposable Beads operation smoke passing. The Orca CLI reports 1.4.309 while its connected runtime reports 1.4.310; this CLI/runtime packaging mismatch is recorded in `docs/test6-verification.md`. Raise the floor through an ADR if a required contract is absent.

TEST-8 follow-up: Beads CLI child processes use the selected project as both `-C` and `cwd`. This fixed installed Orca worker context resolution, where the inherited worker directory caused `bd context --json` to exit 1. Regression and live evidence are in `docs/test8-verification.md`.

## Milestone 2a — global workspace-bound dashboard (TEST-12)
The Factory panel is one global dashboard with an in-dashboard selector of explicitly registered projects. Focus comes only from `workspace.readContext` and is resolved only by matching `workspaceId` in `workspace.list`; project identity is `(projectId, hostId)`, never display name or path. `workspace:read` is required. Versioned registry metadata lives in bounded `storage:own`, contains no issue copies, and is validated against live Orca and Beads identities before reads. Explicit registration is limited to local workspaces whose worker and Beads host match. No-focus, unregistered, stale, ambiguous, denied/unavailable API and remote states fail closed. This milestone adds no workflow execution and does not mount the TEST-7 editor; TEST-13 owns that later panel mount. Exact-floor contract and live-consent limitations are in `docs/test12-verification.md`.

## Milestone 3 — pipeline schema and editor, before orchestration
TEST-13 adds the editor route to the global Factory dashboard as `factory.pipeline`; the panel, worker and protocol (TEST-12-owned) carry only the narrow additive navigation/request hooks. Pipeline requests and state remain installation-scoped and independent of project focus. See `docs/test13-verification.md` for integration and CLI evidence.
Implement the versioned declarative JSON schema, complete default full-parity DAG, built-in typed stages, bounded conditions, editor view, validation, diff/preview/simulation, revision pinning and invariant enforcement. TEST-7 owns the editor view, schema and storage boundary; the TEST-13 integrated seam owns the global dashboard mount, superseding the earlier TEST-11 mounting ownership (TEST-11's plan `01M9Z9JSH87K9ADRK96RW4V730` remains the preserved accepted decomposition). Canonical configuration is per-installation in `storage:own`. Users edit and validate JSON in the view, can paste JSON for validated import, and can explicitly export a snapshot through user-triggered `files.saveAs`. `.orca/factory.pipeline.json` is an artifact filename only and is never automatically read or written as project configuration. Installations do not synchronize or check in pipeline state; sharing or recovery on another installation requires manual transfer and import. No direct Node filesystem access or undocumented project-file API is allowed. Arbitrary executable stages are prohibited. **Precondition (met):** TEST-10's separate owner-approved Constitution §§4–5 update landed before TEST-7 implementation; this milestone preserves the accepted TEST-3 order. The integrated editor route is reachable from the dashboard and verified against the QA-approved candidate (`docs/test13-verification.md`).

## Milestone 4 — bounded persistence and migration
Implement versioned `storage:own` records and Factory-enforced protective limits of 5 MiB/1024 keys, 256 KiB per record and 4 MiB active budget; Orca does not guarantee those quotas. Add recoverable migration, last-good/default preservation, 30-day/100-run detailed retention (whichever comes first), compact aggregates, 14-day outcome signals, explicit `files.saveAs` JSON export, validated paste import and visible storage/cancellation/failure handling. Orca storage is per-key and does not promise transactions or multi-key atomicity; recovery must not claim such guarantees.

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
