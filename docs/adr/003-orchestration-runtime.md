# ADR-003: Orca native Orchestration required by default

- Status: Accepted (owner-approved in TEST-4)
- Context: Orca native Orchestration mutations require terminal identity; the plugin worker environment lacks `ORCA_TERMINAL_HANDLE`.
- Decision: Orchestration is enabled by default and required in the supported standard configuration. Support floor is Orca `>=1.4.310`. Plugin worker launches a dedicated Lead using `orca agent launch --surface terminal` with preserved `ORCA_USER_DATA_PATH`; that Lead performs native mutations in its own terminal context. Require CLI and ready runtime status. No text-injection fallback.
- Consequences: distinguish launch, delivery, settlement and outcome. Unknown outcomes require reconciliation and cannot be automatically resent. Verify every consumed API/CLI contract at the floor; if absent, increase floor with owner-visible ADR/doc update.
- Evidence: TEST-3 records live 1.4.310 CLI and official v1.4.311 source/docs; this floor is verified support baseline, not asserted upstream feature-introduction version.
