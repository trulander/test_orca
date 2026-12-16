# TEST-7 implementation and verification

## Implemented boundary

The v1 pipeline editor is declarative only. It validates the bundled full-parity DAG, previews stable ordering, branch conditions and human gates, and reports zero executable work. The panel supports JSON paste/import, validation, versioned save, revision/diff display and user-triggered JSON export. Canonical active state and immutable SHA-256 snapshots use per-installation Orca `storage:own`. Storage writes are bounded and serialized; failures are read back or reconciled where possible, and a conflicting active pointer attempts to restore the previous revision.

Validation requires the canonical invariant list, required reviewer/security/evidence/ready/merge stages, and unconditional security/ready/merge human gates. Unknown stage/fields, malformed or unbounded conditions/options, missing or duplicate references, cycles and oversized input are rejected. The editor supports direct/plan/explore track simulation and bounded preview inputs without live service queries.

## Checks

All checks below passed for this change:

- `orca-ide plugin validate . --json`
- `npm_config_cache=/tmp/test7-npm-cache npm exec --yes --package=typescript -- tsc -p . --noEmit`
- `orca-ide plugin test . --json` — 29 passed, 0 failed.
- `orca-ide plugin check . --json` — two panel scenarios rendered, zero warnings.
- `git diff --check`

`orca-ide --version` reports 1.4.309; `orca --version` reports 1.4.310. This packaging/version distinction matches the existing TEST-6 verification note. The repository has no separate production build target; Orca's plugin check validates and renders the worker/panel sources. There was no live save-dialog interaction: `files.saveAs` saved/cancelled/rejected outcomes are covered with the Orca test host. The opt-in disposable Beads integration was not enabled. No pipeline stage was executed and no Beads, agent or GitHub mutation was made.
