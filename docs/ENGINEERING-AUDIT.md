# Engineering Audit — 0.79.0

## Delivery

Version: **0.79.0** / Host: **DSH 0.2.2-rc.5**

An independent three-part review of the current plugin found and fixed:
project-scoped model-card deletion, reports not usable by the user, global model settings that were hard to discover, task cancellation which only changed UI state, pasted text destroyed on re-analysis, bibliography numbering that could not match the prose, PDF temporary-file leakage, and unreachable experiment/knowledge UI.

The installed plugin was reloaded from this directory without deleting user data or altering git history. The existing working tree contains multiple accumulated user/previous-session modifications; this audit did not erase them or pretend they were absent.

## Main changes

1. **Isolation**: model card merge/delete, report lookup, evidence assignment and figure operations validate their current project. Model-selected IDs cannot delete another project's cards. Reanalysis preserves pasted full text.
2. **Cancellation**: task-scoped controllers reach the actual LLM streams and self-review/reviewer calls. Cancelled runs never become fallback articles, unavailable reviews, or `needs_human` completions.
3. **Reachable product paths**: `实验建议`, `知识库`, full research pipeline, scanning controls and their real running/needs_human states are now reachable in the panel.
4. **Global model settings**: provider/model/effort at panel top applies to analysis, writing and review; saving does not remount the form or clear the confirmation. Real availability errors are visible.
5. **Evidence/citations**: experiment-card numeric values are restored into evidence rows. Bibliography follows the cited mapping; out-of-range citation numbers block QA. Model-proposed local paths cannot become arbitrary embedded files.
6. **Exports/performance**: PDF temporary directories have `finally` cleanup; assets have total timeout, bounded streamed reads and content validation; caching includes image references; PDFs removed with their report. Wiki index uses source/task/evidence maps rather than nested filtering.
7. **Honest state**: temporary readiness failures may retry; unavailable evidence/writer stages are distinguishable from completed work; discovery error counts/names are rendered.
8. **UI**: model and task state text, tabs keyboard navigation, accessible progress, global settings Save action, warning token correction, reduced-motion support and sync-scope notice.

## Test results

All nine scripts executed by the lead agent pass:

- `scripts/integrity-test.mjs`
- `scripts/selftest.mjs`
- `scripts/settings-test.mjs`
- `scripts/review-gate-test.mjs`
- `scripts/gate-edge-test.mjs`
- `scripts/review-flow-test.mjs`
- `scripts/review-loop-limit-test.mjs`
- `scripts/reasoning-effort-test.mjs`
- `scripts/reviewer-failure-test.mjs`
- `scripts/make-market-index.mjs --stdout` also succeeds without modifying the market index.

Run them with:

```powershell
node scripts/selftest.mjs
node scripts/integrity-test.mjs
...
```

The test for reviewer transport escalation observed `[32000,48000]` output budgets, the happy-path rebuttal→accept loop, unavailable reviewers staying `needs_human` with null scores, actual max-16 rounds in the QA team's own tests, and actual PDF compilation/caching with Tectonic.

Independent reviewers:
- backend/security reviewer
- independent UI/UX expert reviewer
- QA engineer using isolated mocks/DSH host contracts

The independent QA team's earlier red cases (incorrect mock ledger and missing citations in a fixture) were resolved *without weakening the gate*. The fixture now makes the resolution only after the draft contains the change and fixes the actual reference map.

## Runtime checks

- `plugin_manager install_bundle` installs and enables **0.79.0**.
- `Slots.listSubTree(main)` contains the live `sci-sideband` occupant.
- The current Host tool directory lists all 9 `sci_*` tools after installation.
- A real PDF produced and reread by the regression suite validates file cache behavior.
- `git diff --check` passes.

## Known limits — do not call these passed

- This session has no browser-control tool. There is no actual browser screenshot, click sequence, mobile/viewport rendering, light/dark-theme reading, console-error capture or keyboard walkthrough. `main` occupancy and syntactic/UI review are not equivalent to full visual verification.
- Real paid/provider LLM completion, reasoning settings, timeout semantics and actual six-provider network availability/rate limiting have not been tested with live credentials/requests.
- The independent QA session once instantiated `apply()` without an explicit isolated dataDir, which could have scheduled default-store migration and wiki rebuild. No comparison, backup, repair or mutation of the real library was carried out afterwards, and later probes used isolated dirs. There is no verified byte-for-byte pre-audit snapshot of production state.
- Some model request timeouts, native image access and remote source HTML behavior remain network-dependent. Host `ctx.web.fetch` is still used for paper content; restricted binary image fetching is separate and should be moved to a host/per-provider fetch abstraction in a future work-offering.
- Persistent single-file JSON uses a per-process queue, with full-data deep clone/write per action. Content/progress should eventually be split into small blobs + metadata to support thousands of documents more efficiently.
- `tools.execute` timeout contracts are still not universally passed through discovery/web source fetching (host exposes cooperative abort via `exec.signal`). Report path cancellation is implemented; background literature discovery needs separate abort decorrelation and time limits.
- LaTeX math is trusted as LaTeX math, not a safe input language. Closed environment/trusted user content is required; untrusted model math should not be compiled blindly.
- Model assessment remains assessment, not experimental validation, human peer review, or actual PDF layout acceptance.

## Next engineering iteration

1. Cooperative timeout/cancel for all tools, discovery, web source fetch and binary fetch.
2. Restrict TeX math to supported safe fragments and/or remove executable constructs; document compile trust assumptions.
3. Split bodies from metadata/progress to reduce large-store I/O.
4. Use a real browser connection when available for visual/keyboard/performance acceptance, then run bounded live discovery/LLM verification with owner-selected data.
5. Localize remaining hardcoded report/settings/status messages and add UI component tests once stable component names/properties are exposed.

## Score

This is not a paper-review gate score.

| Dimension | Weight | Audit assessment |
|---|---:|---:|
| Requirement completion | 20% | 18/20 |
| Correctness | 20% | 18/20 |
| Architecture/code quality | 15% | 12/15 |
| Test/stability | 15% | 13/15 |
| Product/visual quality | 15% | 11/15 (no screenshot validation) |
| UX | 10% | 8/10 |
| Documentation/maintainability | 5% | 4/5 |
| **Total** | **100%** | **84/100** |

Core features and major defects have been fixed and regression-tested, but the audit does not declare a 90+ product-grade acceptance until browser UI and live integrations are actually exercised.
