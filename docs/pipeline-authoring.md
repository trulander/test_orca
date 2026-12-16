# Factory pipeline authoring (v1)

The Orca Factory panel edits a versioned JSON DAG. The bundled default contains the full modeled workflow. Preview only orders and evaluates declarative stage conditions; there is no stage execution, task mutation, agent dispatch or GitHub action in this milestone.

## Storage and sharing

The active pipeline and immutable revision snapshots are stored per Orca plugin installation through `storage:own`. Each installation has its own active state. Use **Export JSON snapshot** to open Orca's save dialog, then manually transfer the file and paste its JSON into another installation to import. `.orca/factory.pipeline.json` is the suggested exchange filename; the plugin never reads or writes that project path. Cancellation and failures are reported and do not count as a successful export.

Candidates are fully validated before saving. Invalid JSON, schema errors, an invalid graph or failed storage leaves the previous active revision in place. The panel shows a stable SHA-256 revision identifier and a stage-level diff after a successful change. The snapshot is written and read back before the active revision pointer is changed; the pointer is then verified. Rejected writes with an unknown outcome are read back and are never blindly retried.

## Schema

Top-level shape:

```json
{
  "schemaVersion": 1,
  "invariants": [
    "project-host-identity", "fresh-beads-status-dependencies", "idempotent-dispatch",
    "unknown-outcome-no-auto-resend", "independent-reviewers", "exact-pr-head-sha",
    "complete-evidence", "mandatory-security-review-human-gates", "capability-ceilings",
    "typed-github-actions", "explicit-mutation-policy"
  ],
  "nodes": [
    {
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
    }
  ]
}
```

All objects are closed: unknown fields are rejected. Canonical JSON is limited to 16 KiB to match the panel editor's bounded input. Node IDs use lowercase letters, digits and hyphens (up to 48 characters); node count is 1–64; each node has at most 32 unique dependencies. Dependencies must resolve and form an acyclic graph. Preview uses a deterministic alphabetical tie-break among nodes that are ready at the same time.

Built-in stage types are `onboarding`, `doctor`, `init-specs`, `reconcile`, `lead-coordination`, `intake`, `planning`, `planning-ready`, `direct-track`, `role-setup`, `seat-presets`, `agent-retry-recovery`, `explore`, `workspace-isolation`, `design-review`, `design-questions`, `design-resolution`, `build`, `qa`, `holdout-scenarios`, `visual-proof`, `draft-pr`, `ci-checks`, `reviewers`, `security`, `shadow-review`, `rafter-scan`, `risk-assessment`, `evidence`, `ready-gate`, `merge-policy`, `outcomes`, `ci-revert-signals`, `run-ledger`, `recurring-findings`, `nightly-checks`, `lessons`, `health`, `cleanup`, `archive` and `retention`. Each stage is declarative and modeled only.

Options are bounded: at most 8 roles, 4 reviewer roles and 12 prompt-reference IDs; threshold 0–100; retries 0–3; timeout 1–86,400 seconds. Prompt references are identifiers, not file contents or executable code. Conditions are a single comparison with one of `task.track`, `risk.level`, `qa.passed`, `checks.passed`, `shadow.required` or `rafter.available`; operators are `equals` and `not-equals`. Tracks accept `direct`, `plan` or `explore`; boolean fields accept booleans, and `risk.level` accepts `low`, `medium`, `high` or `critical`. The panel's simulation inputs evaluate these fields without querying live services. There is no expression language, nesting, code evaluation or user-defined operator.

## Safety invariants

The `invariants` list must exactly match the canonical list and order shipped in the plugin. Pipeline JSON cannot alter policy. Reviewer, Security, evidence, ready and merge-policy stages are mandatory. Security, ready and merge-policy remain enabled, non-optional and unconditional, and each retains its human gate. The worker validates these requirements as well as the graph before persistence. Identity, fresh Beads checks, idempotency and unknown-outcome handling, reviewer independence, exact PR head SHA, evidence completeness, capability ceilings, typed GitHub actions and explicit mutation policy remain code-owned requirements.

## Revision and preview behavior

Revision IDs use SHA-256 over canonical JSON (object keys sorted; arrays retain order). Snapshots are immutable and the active pointer records its previous revision for recovery. Preview reports each stage as modeled, optional or skipped; omitted preview inputs leave a conditional stage visible as modeled, and supplied inputs deterministically evaluate its condition. The preview always states `executable work: 0`.
