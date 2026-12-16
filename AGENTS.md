# Repository guidance

This repository implements an Orca-native Factory plugin. Before code changes, read `.specify/memory/constitution.md`, `docs/PRD.md`, `docs/architecture.md`, `docs/roadmap.md` and relevant `docs/adr/` decisions. The accepted implementation decomposition is TEST-3, comment `01M9YSG241R273EMG4JT80Q74X`; do not silently change scope or order.

## System boundaries
- Beads, accessed through the supported beads-orca/Beads interface, is canonical for task ID, status, comments and dependencies.
- Orca native Orchestration owns durable execution receipts. Factory plugin storage is only for versioned orchestration/review metadata, configuration, bounded records and aggregates; detailed history is retained for 30 days or 100 runs, whichever comes first, then compacted, with 14-day outcome signals and explicit export.
- Use native Orca plugin APIs and typed Orca/Beads/GitHub boundaries. No bb imports, APIs, CLI or Tasks state in production paths.
- Orca `>=1.4.310` is the support floor. Orchestration is enabled by default and required. Verify all used contracts at the floor; update ADR, architecture and support floor together if evidence requires a change.

## Safety rules
- Fail visibly and closed when Beads, runtime, host identity, credentials, storage or a required review/evidence gate is unavailable or ambiguous.
- Never send prompts to an existing session without an explicitly verified safe native contract. Unknown delivery is not success and is not automatically resent.
- Pin pipeline revision and PR head SHA to each run/review. Reject self-approval. Pipeline JSON is declarative and cannot execute arbitrary code or weaken mandatory invariants.
- No credentials in pipeline or repository config. No automatic push, merge, issue close or foreign-worktree deletion outside a specifically approved policy.
- Preserve user data on migration; backup before state migration and provide explicit recovery/export behavior.

## Change and verification rules
- Keep PRD, architecture, roadmap, ADRs and code consistent. Update the relevant living specs in the same change when behavior or contracts change. Constitution changes need owner approval.
- Add unit and boundary contract evidence for changed behavior. For runtime, Beads, storage or GitHub changes, cover relevant unavailable, stale, conflicting and ambiguous outcomes. Release evidence requirements are in the Constitution and PRD.
- Preserve all license files, notices and attribution for adapted code/assets and review new dependencies before adding them.
- PRs remain drafts until required QA, review and security gates pass. Never waive a security finding or fabricate evidence.
