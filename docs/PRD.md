# Product requirements: Orca Factory

## Goal and users
Provide Orca teams with the full current bb Factory workflow in a native Orca plugin, with Beads as the task system. The target repository is Greenfield. The plugin supports teams coordinating agents, reviews and releases through Orca.

## V1 scope
Full parity: onboarding/doctor/init-specs/reconcile; Lead coordination and direct/plan/explore; roles, seats, presets and agent retry/recovery; planning READY gate; isolated workspaces; design review/questions/resolution; QA, holdout scenarios, visual proof and evidence coverage; draft PR creation; automated independent Reviewer 1/2 and Security reviews, SHA-bound re-review, optional shadow/Rafter; risk and merge policy; outcomes, CI/revert signals, health, run ledger, recurring findings, nightly checks, lessons, cleanup and archive/retention.

The editable declarative JSON DAG pipeline is required in v1: typed built-in stages; order and stage fields; roles/reviewer composition; prompt references; bounded condition expressions; optional stage enablement; thresholds; bounded retry/timeouts; manual gates; schema versioning, DAG validation, cycle/unknown-reference detection, diff/preview/simulation and per-run revision pinning. Its canonical, versioned configuration is stored per Orca plugin installation using `storage:own`; installations do not share or check in this state automatically. The TEST-7-owned editor view accepts validated JSON for edits/import and exposes deterministic modeled-only preview, diff and revision. TEST-11 owns mounting it in the global dashboard. Users can explicitly export a JSON snapshot through Orca `files.saveAs`; `.orca/factory.pipeline.json` is the suggested export/import artifact filename only, never a live project config. No direct Node filesystem access or undocumented project-file APIs are used. Users must manually transfer exports to share configuration or restore it on another installation. Export cancellation is not success and rejected export calls are visible failures; invalid edits and failed/ambiguous persistence preserve the last-good/default configuration. Mandatory safety invariants cannot be disabled.

## System contracts
- Beads is canonical for issue ID, status, comments and dependencies; no parallel Factory task store.
- Beads CLI calls run with the selected project as both the explicit `-C` target and child process working directory. Worker failures distinguish executable, permission, timeout, command exit and malformed/ambiguous project responses without returning raw CLI output.
- Orca native Orchestration is enabled by default and required. Product support floor: Orca `>=1.4.310`; exact-floor manifest, host and CLI contracts remain implementation/release verification gates.
- Orca Orchestration mutation requires terminal identity. Plugin worker launches a dedicated Lead using `orca agent launch --surface terminal`; the Lead's terminal context mutates Runs/Tasks/Dispatch. Unknown delivery is surfaced and never auto-resent.
- Factory plugin storage (`storage:own`) contains installation-local versioned pipeline configuration and bounded orchestration/review metadata: detailed local history for 30 days or 100 runs (whichever comes first), compact aggregates thereafter, 14-day outcome signals and explicit user-triggered JSON export. The 5 MiB, 1024-key, 256 KiB record and 4 MiB active-budget values are Factory-enforced protective limits, not Orca-guaranteed quotas. Host storage may fail below those limits; failure must be visible and preserve the last-good/default state.
- GitHub work runs on an identified execution host with `gh` and approved credentials; pipeline files contain no credentials.

## Safety and user trust
Show readiness, delivery, settlement and outcome as distinct states. Fail closed on stale Beads state, host/project mismatch, missing runtime/CLI/auth, unknown mutation outcome, failed checks, stale SHA or incomplete evidence. Reviews are independent and bound to exact head SHA. No unconditional auto-merge, arbitrary code stages, hidden permission escalation, full private prompt retention or false green status.

## Later / not v1
Visual drag/drop DAG editor; custom executable stage API or third-party stage packages; marketplace; advanced loops/parallel fan-out; remote shared policy service; advanced analytics. Out of scope: upstream Orca/Beads changes, arbitrary shell/JS in JSON, second task DB, unsafe existing-session prompt send, unconditional auto-merge and cross-host `.beads` copying.

## Success and release evidence
The acceptance criteria in TEST-3 READY comment `01M9YSG241R273EMG4JT80Q74X` are normative, especially its full parity inventory and test scenarios. Release requires unit/contract tests, Orca minimum-version validation/smoke, disposable Beads integration, and approved test-repo/runtime end-to-end agent and PR flows. Migration, retention, export, recovery and failure evidence is required. See `docs/architecture.md`, `docs/roadmap.md` and ADRs for boundaries and sequencing.
