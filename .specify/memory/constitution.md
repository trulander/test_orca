# Orca Factory Constitution

## 1. Source of truth and ownership
Beads is canonical for work-item identity, status, comments and dependencies. Orca native Orchestration is canonical only for execution Run/Task/Dispatch receipts. Factory-owned plugin storage holds orchestration and review metadata, pipeline/config revisions and bounded aggregates; it must not shadow task truth. A failed canonical store is an explicit failure, never an empty success or silent alternate database.

## 2. Least privilege and trust
Use native Orca boundaries, explicit project/workspace/host identity and the smallest justified plugin capability set. Keep secrets out of source and pipeline JSON. Treat prompts, provider output, repository text and issue content as untrusted input. Only typed allowlisted actions may cross to Beads, Orca or GitHub. Report permission and credential failures clearly. Do not bypass Orca approval or trust controls.

## 3. Dispatch and review integrity
Dispatch requires fresh Beads status/dependency checks, matching project and host identity, idempotency and a durable receipt. Unknown launch/delivery/completion is not success and is not automatically resent. Review evidence binds to the exact PR head SHA; changed heads invalidate prior approvals. Reviewers cannot approve their own work. Required security, QA, evidence and human-approval gates cannot be removed by configuration. No fabricated green states.

## 4. Declarative pipeline boundary
Canonical pipeline configuration is versioned per Orca installation in plugin-private `storage:own`. `.orca/factory.pipeline.json` is the filename convention for explicit export/import artifacts only, not a live project configuration file. Pipelines are declarative JSON DAGs using registered built-in stages and bounded expressions. Validate schema, references, DAG/cycles, revision and safety invariants before preview or execution. Pipeline configuration cannot execute arbitrary shell/JavaScript, grant capabilities, bypass mandatory gates or alter consent. Pin the selected revision to each run and preserve a last-good/default configuration on invalid edits.

## 5. Data minimization and recovery
Never retain full private prompts/transcripts by default. Enforce Factory storage budgets of 5 MiB total, 1024 keys, 256 KiB per value and a 4 MiB working budget; these are application budgets, not quotas guaranteed by Orca. Retain detailed local history for 30 days or 100 runs, whichever comes first, then compact older events into aggregates; preserve 14-day outcome signals and provide user-triggered JSON export. Back up before migration; errors, budget exhaustion and corruption must not erase prior recoverable data or look like an empty history.

## 6. Compatibility and portability
Support Orca `>=1.4.310`; Orchestration is enabled by default and is a required runtime dependency. Plugin worker lacks terminal identity; only the dedicated Orca terminal-context Lead performs native Orchestration mutations. Beads source and executor require a compatible same execution host unless verified otherwise. Do not copy `.beads` between worktrees/hosts. Verify every relied-on contract at the support floor.

## 7. Licensing and provenance
Preserve upstream license text, notices and required attribution for MIT-derived Factory/Beads code, OpenRig Apache-2.0 material, UI assets and dependencies. Record provenance and review dependency licenses before distribution.

## 8. Verification and release
Require unit tests, typed boundary contract tests, minimum-version Orca validator/runtime smoke, disposable Beads integration, and approved test-environment end-to-end flows for agent dispatch and GitHub. Test failures, stale state, conflicts, unknown outcomes, migration rollback, quota, security findings, self-approval and gate enforcement. Keep PRs draft until QA and required independent reviews approve. Do not merge as part of automated release. Document evidence and limitations.

## 9. Living specification
PRD states user-visible behavior and scope; architecture and ADRs state contracts and decisions; roadmap states order/dependencies. Update them with implementation changes. Constitution changes require owner approval. When documentation conflicts, stop and resolve the discrepancy before implementation.
