# TEST-8: Beads CLI from the installed Orca worker

Date: 2026-12-16. Installed Orca runtime: 1.4.310 (the local `orca-ide` CLI reports 1.4.309). Beads CLI: 1.3.2 (`9b65b9e19`).

## Diagnosis and fix

The shell successfully ran `bd -C <project> context --json`, while the trusted worker exited with code 1 for both the owner project and `/tmp/test-orca-beads-test6`. A temporary worker-side diagnostic confirmed the same effective UID (1000), hostname (`alex-21q4`), Beads CLI version (1.3.2), an executable `bd` on the worker PATH, and no common `BEADS_DIR`, `BEADS_DB`, `BEADS_DATABASE`, `BEADS_HOME`, `BEADS_CONFIG` or `BEADS_ACTOR` overrides. It returned only safe presence/location facts and was removed after diagnosis.

The only execution difference changed for the successful A/B reproduction was the child process working directory. With the inherited worker directory, the same `bd -C <project> context --json` exited 1; setting `execFile`'s `cwd` to the selected project made it succeed in the installed runtime for both projects. The adapter now pins both `-C` and `cwd` to the canonical selected project for all CLI operations.

The boundary maps missing executable, execution permission, timeout, numeric CLI exit, and malformed/ambiguous identity into distinct safe errors. It classifies only fixed known-safe stderr patterns and never returns raw stdout/stderr. A numeric command failure with an unrecognized diagnostic reports the exit code and directs the user to check CLI/project configuration.

## Verification

- `orca-ide plugin dev request local.factory factory.project.resolve` on installed Orca runtime 1.4.310 succeeded for `/home/alex/orca/projects/orca-fabric`: project ID `0e0f4778-3178-4416-9243-063384813846`, canonical root and `.beads` identity accepted. Read-only context/resolution only; no issue, database, or remote writes.
- The same installed-runtime request succeeded for `/tmp/test-orca-beads-test6`: project ID `18d917df-7bca-418f-9477-ae2200de10da`.
- `TEST6_BEADS_PROJECT=/tmp/test-orca-beads-test6 TEST6_BEADS_ISSUE=ORCATST-joj orca-ide plugin test .`: 15 tests passed, including disposable integration operations and cleanup.
- Unit tests cover `ENOENT`, `EACCES`, nonzero exit with secret-like output suppression, malformed context JSON, incomplete/redirected identity, redirect identity success, and explicit project `cwd`.
- No owner-project writes or changes to other issues/remotes were made.
