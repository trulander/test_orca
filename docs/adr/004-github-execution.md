# ADR-004: GitHub operations are host-bound and SHA-gated

- Status: Accepted (owner-approved in TEST-4)
- Context: Orca plugin worker runs on desktop; checkout and GitHub credentials may be on a local or remote execution host. The plan found no direct Orca GitHub host API to rely on.
- Decision: Use a typed allowlisted `gh`/remote adapter on the explicit execution host with checkout and approved credentials. No secrets in pipeline files. Automate draft PR and independent review/security lifecycle. Bind reviews/checks to current head SHA; invalidate approvals on change. Require explicit policy/human gate for merge; no unconditional auto-merge.
- Consequences: Missing CLI/auth, host mismatch, stale SHA, rate limit, failed checks or ambiguous mutation block readiness. Test mutations only in approved test repository/runtime.
- Evidence: TEST-3 READY comment `01M9YSG241R273EMG4JT80Q74X`; implementation must verify live host/CLI contracts before release.
