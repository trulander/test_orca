# ADR-002: Editable declarative JSON DAG in v1

- Status: Accepted (owner-approved in TEST-4)
- Context: Full Factory parity needs configurable workflow while safety invariants must not be user-configurable away.
- Decision: V1 uses versioned declarative JSON over registered typed built-in stages and bounded expression conditions. Include edit, validate, diff/preview/simulation, revision pinning and last-good/default recovery. Never evaluate arbitrary shell/JavaScript. Visual editor and custom executable stages are later enhancements.
- Non-bypassable invariants: identity and fresh Beads checks; idempotent dispatch/no resend on unknown; reviewer independence; exact SHA and evidence coverage; mandatory security/review/human gates; no permission escalation; typed GitHub actions and explicit mutation policy.
- Configuration path: `.orca/factory.pipeline.json` (owner-approved). The path does not change declarative/security constraints.
- Evidence: TEST-3 READY comment `01M9YSG241R273EMG4JT80Q74X`.
