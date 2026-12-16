# TEST-13 integration evidence

- Base: `2f3b4603863add8666b36c17077bcba66ab6cc22` (TEST-12 `0e773f8` plus TEST-7 candidate `573808a`); task branch fast-forwarded from TEST-12.
- Route: global Orca Factory panel `factory`, visible `Pipeline` control opens view ID `factory.pipeline`. The view is available without focus/registration; pipeline worker inputs contain no project identity.
- Controls: Back to Factory dashboard; Pipeline JSON edit/paste; modeled-only status; simulation inputs; deterministic preview steps; diff; active and candidate revisions; Validate and save revision; Import pasted JSON snapshot; Export active JSON snapshot. Export uses `files.saveAs` only from the button action and keeps `.orca/factory.pipeline.json` as a suggested exchange filename.
- `orca-ide` CLI: 1.4.309. Required floor is >=1.4.310. Connected Orca runtime was not verified in this worktree.
- `orca-ide plugin validate . --json`: PASS before integration verification; plugin manifest valid.
- `orca-ide plugin test . --json`: PASS, 45 tests including protocol validation, stale revision conflict, malformed request, no execution, project-independent protocol and editor route reachability.
- `orca-ide plugin check . --json`: PASS. `factory` panel rendered for `fresh` and `counted`; each tree includes visible `Pipeline` control. `editors: []` because this is an in-panel view, not a custom editor contribution. The route click and visible editor controls are asserted by `src/panel.test.tsx`.
- TypeScript: generated local typings with `orca-ide plugin types .`. A separate `npx tsc --noEmit` attempt FAILED because the repository has no package manifest/local TypeScript executable and npm tried to write its cache under a read-only path. Orca `plugin check` is the available type/static check, but exact-floor TypeScript evidence remains outstanding.
- Actual live Orca panel QA, connected runtime version, and `files.saveAs` dialog interaction remain for QA; no stage execution or external mutation was performed.
