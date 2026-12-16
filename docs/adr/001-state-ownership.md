# ADR-001: Beads task truth, Orca receipts, bounded Factory metadata

- Status: Accepted (owner-approved in TEST-4)
- Context: bb Tasks state and Factory storage cannot be carried into Orca as-is. Existing beads-orca is the task UX and Beads adapter.
- Decision: Beads is canonical for task identity/status/comments/dependencies. Orca native Orchestration owns Run/Task/Dispatch execution receipts. Orca plugin-owned storage is limited to Factory orchestration/review metadata, configuration and aggregates. Never create a parallel task DB or copy `.beads` across worktrees.
- Consequences: Every workflow refers to a Beads ID and reconciles state at boundaries. Plugin state has versioning, 5 MiB/1024-key maximum, 256 KiB record ceiling, 4 MiB active budget, 30-day/100-run detailed retention (whichever comes first), compaction thereafter, 14-day outcome signals and explicit export and backup-first migration. Beads outage is a blocking error.
- Evidence: TEST-3 READY comment `01M9YSG241R273EMG4JT80Q74X`; inspected beads-orca revision `e3a963d` per that investigation.
