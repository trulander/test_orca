# Factory pipeline authoring (v1)

The pipeline is a versioned declarative JSON DAG stored in Orca plugin-private `storage:own` for one installation. `.orca/factory.pipeline.json` is a suggested import/export artifact name only: the plugin never reads or writes a project file. Installations do not synchronize automatically.

TEST-7 supplies the project-independent `PipelineEditor` component and pipeline domain/store modules. TEST-13 integrates it into the global dashboard as the `factory.pipeline` route: additive version-1 worker requests over `storage:own` whose typed envelope failure codes distinguish invalid input (`invalid`), missing revisions (`not_found`), stale saves/imports (`conflict`) and storage outages/budget exhaustion (`unavailable`). The mounting integration supplies the typed save and export callbacks.

The editor accepts JSON text, validates it before save, and displays validation errors, deterministic DAG order, condition state, manual gates, a revision hash and a stage-level diff. Every stage is labeled modeled, optional or skipped; executable work is always zero. Preview reads only the bounded inputs passed to the evaluator and never queries project, Beads, providers or GitHub. Export is a user-triggered callback to Orca `files.saveAs`; cancellation and rejection are not success. Import is JSON pasted into the editor and validated before activation.

## Schema

```json
{
  "schemaVersion": 1,
  "invariants": [
    "project-host-identity", "fresh-beads-status-dependencies", "idempotent-dispatch",
    "unknown-outcome-no-auto-resend", "independent-reviewers", "exact-pr-head-sha",
    "complete-evidence", "mandatory-security-review-human-gates", "capability-ceilings",
    "typed-github-actions", "explicit-mutation-policy"
  ],
  "nodes": [{
    "id": "qa",
    "type": "qa",
    "dependsOn": ["build"],
    "optional": false,
    "enabled": true,
    "condition": { "field": "checks.passed", "op": "equals", "value": true },
    "options": {
      "roles": ["qa"],
      "reviewerComposition": ["reviewer-1", "reviewer-2"],
      "promptRefs": ["factory/qa"],
      "threshold": 1,
      "retries": 1,
      "timeoutSeconds": 1800,
      "manualGate": false
    }
  }]
}
```

Objects are closed and unknown fields are rejected. Canonical JSON is limited to 16 KiB; the graph has 1–64 uniquely identified nodes, each with at most 32 unique dependencies. Dependencies must resolve and form an acyclic graph. Topological preview uses a stable alphabetical tie-break among ready nodes.

The registry includes: onboarding, doctor, init-specs, reconcile, lead-coordination, intake, planning, planning-ready, direct-track, role-setup, seat-presets, agent-retry-recovery, explore, workspace-isolation, design-review, design-questions, design-resolution, build, qa, holdout-scenarios, visual-proof, draft-pr, ci-checks, reviewers, security, shadow-review, rafter-scan, risk-assessment, evidence, ready-gate, merge-policy, outcomes, ci-revert-signals, run-ledger, recurring-findings, nightly-checks, lessons, health, cleanup, archive and retention.

Bounds are at most 8 roles, 4 reviewer roles and 12 prompt-reference identifiers; threshold 0–100; retries 0–3; timeout 1–86,400 seconds. Prompt references must resolve to one of the registered identifiers `factory/intake`, `factory/planning`, `factory/explore`, `factory/design-review`, `factory/build`, `factory/qa`, `factory/holdout-scenarios`, `factory/reviewer`, `factory/security` or `factory/shadow-review`. They are identifiers, never prompt bodies or code. Conditions are one comparison (no nesting) over `task.track`, `risk.level`, `qa.passed`, `checks.passed`, `shadow.required` or `rafter.available`, with `equals` or `not-equals`. Tracks are `direct`, `plan` or `explore`; risk levels are `low`, `medium`, `high` or `critical`; remaining fields are booleans. Preview inputs reject unknown fields or wrong types. Missing inputs leave the condition visible as awaiting input.

## Safety and persistence

The invariant list must exactly match the code-owned canonical list and order. QA, reviewers, security, evidence, ready and merge-policy stages are mandatory, enabled, unconditional and non-optional; security, ready and merge-policy require human gates, and reviewer composition must include Reviewer 1 and Reviewer 2. No JSON field can grant capabilities or make modeled stages executable.

Active configuration records and immutable snapshots use `storage:own`. Snapshot keys include a SHA-256 canonical revision; the active pointer retains the prior revision for recovery, including the bundled default. Loading corrupt or unavailable storage fails visibly rather than returning an empty/default success. Writes validate first, verify the snapshot and read back the active pointer. Storage is per-key: no transaction, compare-and-swap or atomic multi-key guarantee is assumed. Factory limits are 5 MiB total, 1024 keys, 256 KiB per record and 4 MiB active; these are protective application budgets, not Orca quota promises.

## Revision, preview and editor boundary
The global Orca Factory panel exposes this editor through its Pipeline control (`factory.pipeline`). Its worker protocol is version 1 and installation-scoped; changing focused or selected projects does not select pipeline state. Issue status controls remain on the dashboard and use separate Beads requests. The editor's preview has zero executable work.

Revision IDs use SHA-256 over canonical JSON (object keys sorted; array order retained). `getPipelineRevision` retrieves stored snapshots and the bundled default for later run pinning. Diff reports added, removed and changed nodes. The editor action interface accepts a validated candidate for save and JSON for export; a mounting integration owns Orca storage and save-dialog calls. On invalid JSON or a rejected save, the editor keeps its draft and reports the failure while the active revision remains unchanged.
