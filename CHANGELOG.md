# Changelog

## 0.80.1 — 2026-12-08

- Fixed the actual `pipeline.ingest` `evidenceReview` scope error and covered its model-unavailable stop state.
- Reduced the explicit overview response from about 18.5 MB to about 65 KB on a copy of the real 40.7 MB store. Detailed legacy full-state/report calls are unchanged, and all review rounds are retained.
- Persist task-progress updates using task-level snapshots with restart recovery and subsequent full-commit merging, instead of repeatedly rewriting all raw papers and report histories for small status changes.
- Mark reading levels from real content retrieval and analysis: abstract analysis is not silently called full-text critical analysis.
- Reported source findings are explicitly labeled as literature-derived rather than locally observed experiments.
- Linked cancellation through the Report Abort mechanism and reader workers; verified no cancellation changes into a completion or fallback manuscript.
- Added bounded citation backtracking and resuming the same Research Job with retained source bodies/and correct job idempotency.
- Fixed content export to respect an explicitly selected reportId, preserved legacy citation text in BibTeX, verified real DOCX title/body/reference structure using python-docx, and made capability timeout handling independent of provider AbortSignal support.
- Clarified that Host `web.fetch` supplies HTML/Text rather than generic PDF bytes; unread sources remain explicitly marked as such.

## 0.80.0 — 2026-12-08

- Introduced one-click Research Jobs: domain + research questions enter a complete automatic discover → analyze → writer → independent review → quality-audit loop.
- Retained the original writer/reviewer prompts, three-role independent review and revision handling; do not replace them with a makeshift single-agent review.
- Kept existing projects and report viewer while removing the experiment/knowledge tab navigation.
- Added durable research planning, question coverage hints, reading-level labels, quality gates, idempotent job lookup, abort/err termination and resumable artifact state.
- Added actual Markdown, LaTeX/PDF, DOCX, BibTeX, paper registry, classification, claim-evidence and three-reviewer/meta reports, saved under `research_jobs/<id>`.
- Fixed real-host tool JSON transport by normalizing `undefined` values at the common boundary; clarified Crossref retrieval/read states so metadata records are not mislabeled as full-text reads.
- Reduced needless repeated provider capability lookups, bounded their wait and recorded only compact operational progress during review stages. No forced full-data deletion or template overwrite.
- Automated artifact export after all substantive quality conditions pass; incomplete papers, incomplete coverage, insufficient evidence and unavailable reviewers remain `needs_human` rather than false completion.

## 0.79.1 — 2026-12-07

- Fixed `Minified React error #310` on the research-sideband mount. `refreshModel` now executes in the same hook position on initial loading, request failure and successful renders, instead of after the early returns.
- This is a client lifecycle fix only; research data and workflow rules are unchanged.

## 0.79.0 — 2026-12-07

Engineering audit by three independent reviewers, with fixes and regression coverage.

- **Domain isolation.** Model card merges/deletes, report selection, evidence source assignment and figure operations are confined to the current project; cross-task resources can no longer be accidentally modified.
- **Cancellation is real.** Task-scoped AbortControllers propagate from `report.cancel` through the model stream and self-review/reviewer chain. Cancellation is never converted into a fallback report or a fake reviewer abstention and the terminal state stays `cancelled`.
- **Reachable workflow.** Experiment suggestions, knowledge cards, full research pipeline, retrieval depth/similarity controls and their running/failed status are visible in the sidebar.
- **Global settings UX.** Settings are not bound to a project. Provider/model/effort are selectable, availability errors are shown, saving keeps the form mounted and refreshes the actual model badge.
- **Evidence and citations.** Experiment-card metrics are recovered into data rows; bibliography citation numbering follows the prose and stray citation indices block QA. Reanalysis preserves pasted full text.
- **Robust exports.** LaTeX failure paths clean temporary files, image URLs are restricted and validated before embedding, download limits are checked while reading, PDF cache includes image references, and report-specific PDFs are removed with the report.
- **Honest failure state.** Pipeline evidence/writer unavailability is `needs_human`; initialization can retry after temporary storage failure; model list is concurrent and errors are surfaced.
- **Performance and UI correctness.** Wiki index generation no longer filters every evidence row for every source, dynamic status uses proper count formatting, tabs have keyboard navigation and progress is accessible, theme warning token and reduced-motion behavior corrected.
- Added `scripts/integrity-test.mjs` and extended transport, acknowledgement, cancel, citation, settings, regression and reviewer tests.

## 0.78.0 — 2026-12-07

Fixes the reported "评审不可用 · Reviewer unavailable: 模型没有返回正文
（finish=max-tokens，推理 51538 字，输出上限 18000）" failure, and the same failure
in Self-Review, the single-reviewer audit, and the knowledge-review router.

A reasoning model spends output tokens on hidden reasoning before it writes any answer.
The plugin's budgets assumed the opposite: the reviewer was capped at 18000 output
tokens, Self-Review at 6000, and the reviewer calls hard-coded `reasoningEffort: 'off'`.
When the gateway ignored or could not honour `off`, 50k+ characters of reasoning
consumed the whole budget, `finish` came back `max-tokens`, no JSON was ever emitted,
and the transport fact was recorded as an unavailable reviewer.

- **Reviewer budget raised and escalated.** `REVIEWER_MAX_TOKENS` 18000 → 32000, ceiling
  32000 → 96000; the existing ×1.5 escalation ladder now runs 32000 → 48000 → 72000
  instead of stopping at 32000.
- **Self-Review budget.** 6000 → 24000 output tokens, timeout 120s → 180s.
- **Reasoning effort for reviewers/Self-Review.** They now prefer the cheapest declared
  level (`off`) instead of inheriting a route's expensive default, and a user-chosen
  level in 「设置 → 模型」 overrides that. The route's declared levels are still
  negotiated, and an unsupported level is retried without an explicit effort.
- **`llmComplete` retries an exhausted output budget.** A `max-tokens` reply with no
  text is retried with a doubled budget (up to 96000) before it becomes an error;
  reviewer calls opt out (`retryMaxTokens: false`) because they own the ×1.5 ladder.
- **Diagnostics.** The reviewer panel still reports `maxTokens`, `promptChars`, and the
  finish reason, so a future budget problem is visible instead of silently abstaining.
- `scripts/reviewer-failure-test.mjs` ceiling assertion updated to 96000.

## 0.77.2 — 2026-12-04

Fixes from the eighth end-to-end run: an unavailable review panel was downgraded
back into a `rebuttal` loop, `gate.counts.needsHuman` could never be anything but
zero, and a PDF export could report success with no bytes in it.

- **H1 (P0) — `needs_human` is terminal; a dead panel no longer spins.**
  `#runReport` read the gate correctly (`arbitrateReviews` already returns
  `needs_human` when all three reviewers abstain) and then overwrote it: the
  self-review branch rewrote the decision to `rebuttal` whenever self-review was
  not ready and `selfReview.mode === 'model'`. A round in which every reviewer
  call aborted therefore ran four full rounds — 24 reviewer calls and 4 wasted
  writer rewrites — before the stagnation detector happened to stop it.
  - Every later override branch now guards on `arbitration.decision !==
    'needs_human'`: self-review-not-ready, format-QA blocking, Point-by-Point
    coverage, stagnation, and the round limit. A verdict of `reject` and an
    `accept` still behave exactly as before.
  - A round whose panel cannot answer is now terminated immediately after
    `#saveGeneration` and before `#setReportRun({ stage: 'synthesis-…' })`, so the
    round stays in `generationHistory` but no `synthesizeRevisionPlan` call and no
    writer rewrite follow. The condition is `reviewerUnavailable.length >= 2`
    (the F8 rule) or every review being `abstain`.
  - The terminal message reuses `reviewerUnavailableMessage()`
    (`评审模型不可用，不是论文被拒：…`), never the "fundamental defect" wording that
    belongs to `reject`.
  - `reviewerUnavailable` is now also derived from the review rows when
    `#collectReviews` returns an empty list, so the panel always names the
    unavailable reviewers the message talks about.
- **H2 (P2) — `gate.counts.needsHuman` reports the real number.**
  It was computed from `rows`, which has already filtered every `abstain` out, so it
  was structurally always 0. It now counts `allRows`; `accept` / `rebuttal` /
  `reject` still describe only the reviewers that actually voted.
- **H3 (P2) — `report.pdf` always carries a verifiable byte count.**
  The export returned only `pdfBase64`, so a caller measuring `bytes` saw 0 even on a
  successful compile. `getReportPdf` now returns `bytes` on both the fresh and the
  cached path, and an empty cached file is treated as a cache miss instead of a
  0-byte success. `compileLatexPdf` throws on a zero-length PDF rather than
  returning it.
  - `scripts/reviewer-failure-test.mjs` now asserts the H1 / H1b / H2 / H3 cases:
    an unavailable panel stops in one round with zero writer rewrites (with
    self-review failing and with self-review passing), `counts.needsHuman` is 3 for a
    full abstain panel and 1 for a single abstain, and `report.pdf` reports a byte
    count matching the decoded base64 length (skipped when no LaTeX engine is
    installed).

## 0.77.1 — 2026-12-03

Follow-up to 0.77.0, from the tester's re-run: one legacy reviewer path still
shipped the whole manuscript, and one summary message claimed a reviewer call
that never happened.

- **G1 (P1) — the legacy single-reviewer audit is slimmed too.**
  `reviewWriterDraft` (used by the pipeline's `writer-review` stage and by
  `report.review`) was still sending `report.markdown` and the full
  `report.references` — measured at 676,086 characters on a real fallback report,
  worse than the three-reviewer path before 0.77.0.
  - It now builds its payload through the shared `buildReviewerPayload` /
    `fitReviewerPrompt`, so it obeys the same 60,000-character request ceiling and
    the same `latex → references → timeline → suggestions` trim order.
  - `markdown` is the rendered whole article and can be hundreds of KB on its own;
    it is now capped at `REVIEWER_MARKDOWN_LIMIT` (8,000 characters) with a
    `markdownChars` total, and the cut is announced to the reviewer.
  - `timeoutMs: 120000` → `reviewerTimeoutMs()` (300s default, same env override
    and 60s–900s clamp as the three-reviewer path).
  - `maxTokens: 5000` now retries on `max-tokens` / timeout through the same
    `escalatedTokens` ladder (5000 → 7500, capped at 32000) instead of failing on
    the first reply.
- **G2 (P2) — "not attempted" is no longer reported as "failed to return".**
  - `#collectReviews` now also returns `reviewerNotAttempted`, and `#runReport`
    stores it on the arbitration, `reviewPanel` and `reportRun`.
  - `reviewerUnavailableMessage(indices, reason, notAttempted)` renders the two
    cases separately: `Reviewer #1、#2 未能返回评审结果（…）；Reviewer #3 未调用。`
    Previously all three were described as having failed to return a result, which
    was untrue for the skipped one.

## 0.77.0 — 2026-12-03

Fixes the "every reviewer abstains / `overall 0`" failure. Three separate defects
fed it: the reviewer request carried the whole manuscript (up to 700k characters
per call), a timeout or an exhausted output budget was recorded as an academic
abstain instead of a retryable transport failure, and a single abstaining
reviewer froze the whole run while the UI rendered it as a zero score.

- **F6 (P0) — reviewer request slimming.**
  - `reviewWriterDraftAs` no longer sends `report.latex`. It sends
    `latexSummary = { chars, figures, tables, citations, referenceCount,
    compileStatus, firstChars }`, with `firstChars` limited to 2000 characters.
    The `latex` dimension is now scored from that summary plus the formulas and
    cross-references visible in the body.
  - `references` is capped at 40 rows plus a `referenceCount`; the rest is
    described rather than dropped silently.
  - `sections` / `timeline` / `suggestions` are still sent in full.
  - The whole prompt is capped at `REVIEWER_PROMPT_LIMIT` (60,000 characters).
    Over budget, the payload is trimmed in the documented order
    `latex → references → timeline → suggestions`, and the prompt states
    「以下内容因长度被截断，请基于可见部分评审并指出缺失」 with one line per
    elision. A proportional-truncation last resort keeps every heading.
  - `llmComplete` now returns `promptChars` (and `maxTokens`); reviewer results
    carry `promptChars`, `payloadChars`, `truncated` for diagnosis.
- **F7 (P0) — `max-tokens` and timeouts are retryable, not verdicts.**
  - `streamOnce` tags a timeout / abort / empty / `max-tokens` reply as a
    retryable transport failure (`error.retryable`, `error.transport`) instead of
    throwing an untagged error.
  - `reviewWriterDraftAs` retries up to 3 times. `max-tokens` raises `maxTokens`
    ×1.5 (18000 → 27000, capped at 32000) first and slims the payload on the next
    failure; a timeout slims the payload immediately, since size is the cause.
    A retry that would not change the request shape is skipped.
  - Reviewer timeout is now `300000` by default and configurable through
    `DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS`, clamped to 60,000–900,000 ms.
- **F8 (P1) — one failed reviewer no longer freezes the paper.**
  - `#collectReviews` returns `{ reviews, reviewerUnavailable, unavailableReason }`.
    An unavailable reviewer is recorded with `scores: null`, `decision: 'abstain'`
    and `reviewerError: true` — never six zeroed dimensions.
  - The per-reviewer retry budget lives in `reviewWriterDraftAs` (3 attempts);
    `#collectReviews` no longer wraps it in a second 2-attempt loop.
  - With 2 reviewers already unavailable the third is not called at all, so a
    broken provider no longer costs three full timeouts per round.
  - `#runReport` copies `reviewerUnavailable` / `unavailableReason` onto the
    arbitration result, `reviewPanel` and `reportRun`, and the run message reads
    「评审模型不可用，不是论文被拒：Reviewer #… 未能返回评审结果（原因）」.
- **F9 (P1) — UI separates "reviewer unavailable" from "paper rejected".**
  - `ReviewRound` renders an abstaining / errored reviewer as a single red
    「评审不可用 · <原因>」 row: no `overall 0`, no six zeroed dimensions, no
    final recommendation.
  - The round `avg` is recomputed from the non-abstaining reviewers
    (`roundAverage`), so a failed reviewer no longer drags it to `avg 0`.
  - A `needs_human` run with `reviewerUnavailable` shows a top banner
    「评审模型不可用，未对论文作出评价。请检查模型设置后重试」 plus the failed
    reviewer numbers and a 「重新生成」 button, both on the run and on the report.
- **F10 — `scripts/reviewer-failure-test.mjs`.** Covers the payload cap against a
  300k-character latex, `max-tokens` → retry → no abstain, one permanently
  failing reviewer, all three failing (never `accept`), the untouched happy path,
  and the timeout default/override/clamp.

## 0.76.0 — 2026-12-02

- Refreshed the header model badge immediately after global settings are saved.
- Added the global settings backend test (`scripts/settings-test.mjs`).

## 0.75.0 — 2026-12-02

- Moved project settings out of the per-project settings tab into plugin-global Settings, reachable from the panel header even when no project exists.
- Added global model settings: provider, model, and reasoning effort, using host model discovery; the selected route is honored by all analysis/writing/review calls.
- Global channel/automation settings are now defaults for new projects and are synchronized to existing projects.
- Kept compatibility with project-level fields and the host fallback model route.

## 0.74.0 — 2026-12-02

Repairs the historical data that 0.73 could not reach: reports written **before**
0.73 are still stored as evidence-assembly drafts carrying a three-reviewer
`reject`, because that is what the old code did to them.

- **F5 (P1) — startup reconciliation of legacy fallback reports.**
  - New `#reconcileLegacyFallbackReports` runs from `ResearchLab.ready()`, next to
    `#revokeInvalidAcceptedReports` and **before** it, so a misleading legacy
    verdict is neutralised before the acceptance-revocation pass looks at it.
  - It targets reports where `mode === 'fallback'` **and** (any reviewer report
    exists **or** a stored decision is one of `accept` / `reject` / `rebuttal`) —
    i.e. exactly the drafts that claim a verdict they cannot have earned.
  - For each one it writes the same neutral panel that 0.73 stores for new
    fallback drafts: `modelUnavailable: true`, `decision`/`finalDecision` =
    `needs_human`, empty `reviews`, `feedbackLedger` and `selfReview`, and the
    message `历史证据拼装稿：模型不可用，未经过评审。`.
    `generation.decision` becomes `needs_human`, `generation.reviews` and
    `generationHistory` are emptied. `note`, the manuscript body and
    `unreviewed` keep their original values, so the true cause stays readable
    and `report.repair` / download / re-generate still work.
  - The owning task's `reportRun` is moved to `needs_human` /
    `writer-unavailable` with `modelUnavailable: true` and no reviewer reports,
    but only when it points at that report and is not currently `running`.
  - The pass is idempotent: it only matches reports that still claim a verdict,
    so repeated startups change nothing. `mode: 'model'` reports are never
    touched, so a legitimately accepted report keeps `accept` and its reviews.
  - Summarised the shared "writer unavailable" shape into `modelUnavailablePanel`,
    `fallbackReason` and `writerUnavailableMessage`, now used by both
    `#stopForWriterUnavailable` and this migration.
- **F5 tests.** `scripts/reasoning-effort-test.mjs` now also builds a legacy
  `fallback + reject + 3 reviews` report and asserts that a fresh instance turns
  it into `needs_human` + `modelUnavailable: true` + 0 reviews + 0 history and
  a `writer-unavailable` run, that the original `note` and `unreviewed` survive,
  that a second startup produces an identical result, and that a genuinely
  accepted `mode: 'model'` report keeps `accept` and its three reviews.

## 0.73.0 — 2026-12-02

Fixes the reported "does not support reasoning effort / UNSUPPORTED_REASONING_EFFORT"
failure and the more serious consequence it exposed: an evidence-assembly draft
was being sent through Self-Review and the three-reviewer gate, so a paper no
model had written could be recorded as `accept`.

- **F1 (P1) — reasoning effort is negotiated, never assumed.**
  - `composeReport` / `composeSuggestions` no longer demand a fixed `low`.
    `llmComplete` now reads the route's declared levels through
    `llm.resolveModelInfo(provider, model)` → `reasoning.efforts` and picks the
    declared level closest to the caller's preference; when the route declares no
    levels (a custom gateway model) or cannot answer, the effort is omitted.
  - Mandatory fallback: an `UNSUPPORTED_REASONING_EFFORT` reply (or a message
    containing `does not support reasoning effort`) is retried **once** without
    any explicit effort. A reasoning-level mismatch can no longer turn into a
    fallback report; the original error is only surfaced when the retry fails too.
  - `llmComplete` now also returns the effort it actually used, and stream errors
    keep the host's failure `code`.
- **F2 (P1) — a fallback draft never enters review.**
  - `#runReport` checks `report.mode === 'fallback'` right after every
    `createReport` (initial draft and each revision round). It stops immediately
    with `status: 'needs_human'`, `stage: 'writer-unavailable'` and
    `message: "模型生成失败，未进入评审：<cause>"`.
  - `selfReviewDraft`, `#collectReviews` and `synthesizeRevisionPlan` are **not**
    called for such a draft, and no `accept`/`reject` verdict is recorded.
  - Fallback reports carry `reviewPanel.modelUnavailable = true` (created in
    `createReport`, so `report.compose` and the pipeline get it too); reviewed
    runs explicitly clear the marker.
  - Manual recovery is preserved: the report is still saved, so `report.repair`,
    download/PDF and re-generating all keep working.
- **F3 (P2) — the report page shows this is an assembly draft.**
  - The report list marks such rows with a red "模型不可用" chip plus a "未评审"
    chip and hides the generation/review panel for them.
  - The report detail shows a red "证据拼装稿 · 模型不可用" chip and an
    explanatory banner; no accept/reject verdict is presented.
  - A `writer-unavailable` run surfaces its message with a "生成报告" retry action.
- **F4 (P2) — regression tests.** Added `scripts/reasoning-effort-test.mjs`,
  covering: a route declaring only `off` still yields `mode: 'model'` for both
  `report.compose` and `suggestion.generate`; an unavailable writer ends in
  `needs_human` / `writer-unavailable` with zero reviewer calls, no self-review,
  no Handling Reviewer and `modelUnavailable: true`; a route declaring
  `off/low/high/max` still receives `low`; hosts without `resolveModelInfo` still
  work; and an `UNSUPPORTED_REASONING_EFFORT` reply is retried exactly once.
- Fixed a related latent bug: a reviewer reply with no usable per-item verdicts
  was treated as "all proposals rejected" (`REVIEW_REJECTED`), which aborted the
  whole suggestion run. It is now reported as an unavailable reviewer, so the
  proposals are kept instead of failing.

## 0.72.0 — 2026-12-01

- Applied the independent critic’s findings after end-to-end testing:
  - Bounded loop (8–16 rounds, default 16) + stagnation stop; cancellation preserved.
  - Reviewer failure → `needs_human`, never academic `reject`; two attempts per reviewer.
  - Self-Review failure is a hard stop; no QA-only fallback.
  - Gate blocks P0/P1 major concerns, non-accept recommendations, duplicate/missing reviewer IDs, and missing concern fields.
  - Point-by-point response must cover carried ledger issues.
  - `report.compose`/pipeline outputs marked `unreviewed`; tool list output schema allows arrays.
  - UI loop/reject semantics, 16-round text, final recommendation, and obsolete reviewer-4 text corrected.
  - Added `scripts/review-flow-test.mjs`, `gate-edge-test.mjs`; all pass.

## 0.71.0 — 2026-12-01

- Applied the independent review findings:
  - Bounded the revision loop (default 16 rounds, configurable 8–16) with stagnation detection and `needs_human` stop; cancellation stays `cancelled`.
  - Reviewer failures are now `abstain` + `reviewerError` → `needs_human`, not academic reject.
  - Self-Review fallback is a hard stop (`ready: false`), not an automatic pass.
  - Gate blocks any unresolved P0/P1 major concern, missing required concern fields, duplicate/missing reviewer IDs, and a reviewer recommendation of rebuttal even when scores pass.
  - Added point-by-point coverage checks against carried ledger issues.
  - `report.compose` and pipeline reports are marked `unreviewed`; tool output schemas accept arrays; UI text/loop semantics and final recommendation display corrected.
  - Added end-to-end `review-flow-test.mjs` and `gate-edge-test.mjs`.

## 0.70.0 — 2026-12-01

- Revision loop now continues until an explicit Accept or Reject (the round cap was removed); cancellation remains the manual stop.
- Writer self-review, three independent reviewer reports, programmatic 3-reviewer gate, point-by-point response, and re-review are all part of the main workflow.
- Old accepted reports are valid only if they pass the three-reviewer gate and QA; the obsolete editorial acceptance path is gone.

## 0.69.0 — 2026-12-01

- Finalized the three-reviewer academic quality gate; removed the obsolete editorial-acceptance method.
- Writer self-review runs before every reviewer round; rebuttal revisions require point-by-point responses checked by reviewers.
- Strict programmatic gate: all three reviewers must give all six dimensions ≥ 7 and Overall ≥ 8; unresolved P0 or a fundamental reject blocks acceptance. No averages are used for acceptance.
- Old accepted reports are revoked unless they satisfy the three-reviewer gate.

## 0.68.0 — 2026-12-01

- Completed the three-reviewer quality-control workflow: Writer self-review before submission, three independent role-specific reviewers, aggregator synthesis, programmatic gate, point-by-point revision response, and re-review.
- Strict gate is now all six dimensions ≥ 7 and overall ≥ 8 from all three reviewers, with no P0/major unresolved error and clean QA; low scores become rebuttal, not reject.
- Reviewer prompts no longer receive other reviewers’ scores/reviews; each report is stored independently.
- Added reviewer report fields for overall assessment, detailed scores, major/minor concerns, missing research opportunities, and final recommendation.
- Removed all editorial acceptance bypasses; old accept decisions that fail the three-reviewer gate are revoked.
- Added `scripts/review-gate-test.mjs`; acceptance, floor, independence, reject, P0, and re-review simulations pass.

## 0.67.0 — 2026-12-01

- Quality-control workflow: Writer self-review → three independent reviewers (Technical & Scientific Rigor; Research Innovation & Exploration; Presentation & Reproducibility) → programmatic gate → accept/rebuttal/reject.
- Reviewers no longer receive other reviewers' scores or reviews; each report is stored independently.
- Program gate: all three reviewers must give every six dimensions ≥ 7 and Overall ≥ 8; any P0/unresolved major error or fundamental reject blocks accept. Low scores are rebuttal, not automatic reject.
- Reviewer output now includes overall assessment, detailed six-dimension scores and reasons, major/minor concerns, missing opportunities, and final recommendation.
- Rebuttal requires writer point-by-point response (`revisionResponse`); reviewers see it but must verify against the manuscript.
- Removed editorial acceptance bypasses; old accept decisions failing the gate are revoked.
- Added `scripts/review-gate-test.mjs` with accept/rebuttal/reject/re-review simulations.

## 0.66.0 — 2026-12-01

- Added `academic-review-writing` as the writer’s primary review-architecture skill: one core question, explanatory taxonomy, historical evolution, critical comparison, evidence chain, research agenda, figures/tables, and five-pass QA.
- The skill is also loaded into Writer-Viewer so structural/argumentative quality is reviewed against the same standard.
- Managed overlap: `academic-review-writing` is primary; zLanqing writing remains the Chinese sentence-level drafting skill; synthesis/latex/humanizer remain scoped supplements.

## 0.65.0 — 2026-12-01

- Writer now must produce a substantive abstract thesis, not only “cannot determine / evidence insufficient”; when direct evidence is missing, it must state what the history does support (construct, corpus, measurement tradition, dominant path, or mechanism).
- Planner requires a substantive thesis plus a research lineage, and the writer must organize around that lineage.
- Reviewer `review` dimension and QA check whether the abstract states a real viewpoint.
- `academic-polish` flags abstracts that only report evidence gaps.

## 0.64.0 — 2026-12-01

- Revoked **all** old accepted reports that fail the new 7.5/7.5 gate, not only the latest report per task.
- Report acceptance now requires overall ≥ 7.5 and every dimension ≥ 7.5; a rebuttal round with 7.3/7.1/6.3 cannot be marked accept.
- Task state returns to `needs_human` with the exact failing score when an old acceptance is revoked.

## 0.63.0 — 2026-12-01

- Raised the acceptance floor: `overall ≥ 7.5` and **every** dimension ≥ 7.5; no editorial bypass below that.
- Reviewer decisions and editorial reconciliation now use the same 7.5/7.5 threshold.
- Existing `accept` reports below 7.5 are revoked on startup and returned to `rebuttal`/`needs_human`.
- Reports at 7.2–7.3 will no longer be accepted just because the format QA passes.

## 0.62.0 — 2026-11-30

- Report generation now performs an online source refresh when a project has fewer than 30 analyzed sources (or a stale small corpus): it queries the configured open providers, analyzes new records, and waits for the job before writing.
- Writer prompt now distinguishes “not verifiable in the provided/online evidence set” from “no evidence exists in the field”; corpus boundaries are no longer written as field-level absences.
- `academic-polish` and writer QA warn against corpus-boundary conclusions.

## 0.61.0 — 2026-11-30

- Added startup **revocation** of previously accepted reports that now fail topic QA or format QA, so old “材料能回答……” introductions cannot remain accepted.
- Writer QA blocks answer-sheet signposting ("答案是：", "会推翻本答案") and corpus meta-commentary at the start of the introduction.
- Writer plan now includes a research lineage (earliest framing → key advances → current technical paths) and requires progressive, non-signposting prose.

## 0.60.0 — 2026-11-30

- Startup reconciliation now revokes previously granted `accept` when the latest report fails QA or its project falls below the evidence-sufficiency threshold.
- Off-topic corpus openings (“材料能回答……”) and answer-sheet phrasing (“答案是：/会推翻本答案”) are blocking QA errors.
- Writer got an explicit research-lineage plan (earliest framing → key advances → current technical paths) and a plain, non-signposting prose rule.

## 0.59.0 — 2026-11-30

- Writer now anchors abstract/introduction in the project topic, not the source corpus; meta openings like “材料能回答的问题比……窄得多” are forbidden.
- Added QA blocking for an introduction that starts with “材料/语料/数据能回答……”.
- Writer-Viewer’s `writing` dimension checks topic anchoring; `academic-polish` skill flags corpus meta-commentary.
- Evidence limitations remain in Methods/Limitations/Conclusion, not the introduction.

## 0.58.0 — 2026-11-30

- Added a hard evidence gate: reports are not composed below 12 analyzed sources, 24 cards, 6 experiment cards, and 12 evidence rows.
- When the gate fails, the report run is marked `blocked`, the exact shortfall is shown in the Reports view, and discovery/analysis is started automatically to fetch more sources.
- Added a **补充后重新检查** action; `sci_report compose` is also blocked below the threshold.
- Selftests bypass the gate through an explicit test-only environment flag.

## 0.57.0 — 2026-11-30

- Added an evidence-sufficiency gate before report writing: at least 12 analyzed sources, 24 knowledge cards, 6 experiment cards, and 12 evidence rows.
- If the gate fails, no report is written; the task is marked `blocked` with exact counts, and a background discovery run is started automatically to fetch/analyze more sources.
- The Reports view shows the shortfall and a **补充后重新检查** button; `compose` also refuses to produce a report below the gate.
- Existing reports remain; only new composition is gated.

## 0.56.0 — 2026-11-30

- Added `academic-polish` skill (adapted from public paper-polish projects) to the writer and writer-reviewer stacks.
- Writer now avoids procedural openings such as “可核查证据目前不支持……能支持的只有两点”, list-like argument, nominalization stacks, and template connectives; it must lead with the answer and concrete evidence.
- Writer-Viewer’s `writing` dimension now explicitly checks natural academic prose, claim-first paragraphs, and these template artifacts.

## 0.55.0 — 2026-11-30

- Startup now reconciles the latest saved report per project: repairs labels/captions, runs QA, and applies editorial acceptance when QA is clean, no reject votes, overall ≥ 7, and every dimension ≥ 6.
- Existing 16-round reports that already meet the editorial gate are upgraded to `accept` on restart; no new 16-round run is required.
- Reviewer strict 8/7 remains visible as the top-conference score, while `editorialAccept` records the publication-readiness decision.

## 0.54.0 — 2026-11-30

- `report.repair` now also applies the editorial acceptance gate: if the repaired report has clean QA, no reject votes, overall ≥ 7, and every dimension ≥ 6, it is marked accepted and the task report run is closed as done.
- The strict reviewer 8/7 threshold remains for reviewers; editorial acceptance is recorded explicitly (`editorialAccept`).
- Existing 16-round reports can be repaired in place to receive the editorial decision without another full loop.

## 0.53.0 — 2026-11-30

- Added **editorial acceptance** for the stated goal (clear, defect-free known-interest review): when format QA passes, no reviewer votes reject, overall ≥ 7, and every dimension ≥ 6, the report is accepted even if the strict top-conference 8/7 threshold is not met.
- Reviewer scores remain unchanged; the editorial gate is recorded as `editorialAccept` and reviewers’ remaining comments are preserved as non-blocking notes.
- QA still blocks any report with duplicate labels, empty/uncited figures, table shape errors, or raw LaTeX.

## 0.52.0 — 2026-11-30

- PDF cache now keyed by a hash of the rendered LaTeX; old cached PDFs with the broken timeline are recompiled automatically.
- `report.repair` invalidates the PDF hash so the repaired report gets a fresh PDF.
- Timeline remains the new `longtable` layout in the appendix.

## 0.51.0 — 2026-11-30

- Replaced the absolute-coordinate TikZ timeline with a `longtable` timeline (year column + content), eliminating overlapping nodes and stray line artifacts.
- Appendix timeline now uses `\appendix` + `\section{Timeline of the Field}` and is safer to compile in the single-column article class.
- Timeline branches render as nested itemize blocks inside the table cells.

## 0.50.0 — 2026-11-27

- Fixed stale in-memory report locks: a failed/cancelled report run no longer leaves the project permanently stuck on “这个任务正在生成/评审报告”.
- Startup recovery and report-run state now distinguish running from interrupted/failed/cancelled.
- Report QA and `report.repair` remain available for cleaning old drafts.

## 0.49.0 — 2026-11-27

- Fixed repair QA ordering: cross-reference remapping could reintroduce `表表1/图图1`; sections are cleaned again after reference remapping.
- `report.repair` now regenerates markdown and QA, so an existing report can be repaired in place from the UI without a new 16-round run.
- Report QA blocks duplicate labels, uncited/empty figures, table shape errors, raw LaTeX in prose, and invalid cross-references.

## 0.48.0 — 2026-11-27

- Added deterministic report QA: duplicate cross-references, empty figures, uncited figures/tables, table shape errors, raw LaTeX in prose, and heading issues now block accept.
- Added `report.repair` and a **修复格式** button to repair existing reports without regenerating: strip repeated labels, renumber figures/tables, remap in-text refs, rebuild LaTeX/markdown and attach QA.
- Writer drafts are repaired and QA-checked before reviewers; QA errors are fed into the revision loop and cannot be accepted.
- New figure/table cross-references use `\ref`/`\label`; old reports can be repaired in place.

## 0.47.0 — 2026-11-27

- Fixed repeated cross-reference artifacts (`图图1`, `表表1`, `Table 表1`) in generated prose.
- Figure/table references now render as `\ref{fig:N}` / `\ref{tab:N}` with matching `\label`s instead of hardcoded numbers.
- Figure/table captions have leading labels stripped so the LaTeX caption does not duplicate its own number.
- Kept the 16-round loop and Handling Reviewer synthesis; old reports keep old formatting until regenerated.

## 0.46.0 — 2026-11-27

- Hardened `Store` writes on Windows: retry `EPERM/EBUSY/EACCES` rename collisions, then fall back to direct write, instead of crashing the sideband.
- Wrapped the exploration loop in a rejection handler so a disk/permission failure marks the job failed with a recoverable message rather than an unhandled rejection.
- Startup recovery resets stale Router/pipeline/report/job states; resume remains available via **继续探索**.

## 0.45.0 — 2026-11-27

- Fixed duplicated/misnumbered figure and table labels: titles/captions have repeated `图N/表N` prefixes stripped; figures/tables are sorted by section and renumbered sequentially; in-text references are remapped.
- Figure/table captions no longer concatenate an English source caption with a Chinese takeaway; prompts require one Chinese caption with source and missing-statistics note.
- Writer prompt now requires short declarative headings (4–12 Chinese characters), claim-first paragraphs (no “本文/本项目” opener), explicit section transitions, and direct answers rather than soft summary prose.
- Figure/table relevance remains topic-agnostic; labels are normalized per report.

## 0.44.0 — 2026-11-27

- Startup recovery now also resets a stale Router status (`evidence-review` / scanning) back to `idle`, so the Router does not look permanently busy after a crash.
- Exploration resume is exposed in both Overview and Content views.
- Stale pipeline/report/job states are marked interrupted instead of pretending to run forever.

## 0.43.0 — 2026-11-27

- Added **继续探索** to both the overview job banner and the content view, so an interrupted/failed analysis job can resume from unanalyzed sources.
- Added startup recovery for stale pipeline runs and exposed the interrupted state instead of leaving it running forever.
- Kept report-run recovery on startup; stale report runs become `interrupted` rather than blocking a new report.
- Added an explicit `explore.resume` RPC; it reuses completed analyses and only queues pending sources.

## 0.42.0 — 2026-11-27

- Added explicit recovery for interrupted exploration jobs: `explore.resume` + **继续探索** button in the content view.
- Added startup recovery for stale `pipeline` runs, in addition to stale `reportRun` and analysis jobs.
- Interrupted/failed jobs keep their progress and resume only unanalyzed sources; no duplicate work.
- State machine now marks stale running jobs/pipelines as interrupted on startup instead of leaving them permanently “running”.

## 0.41.0 — 2026-11-27

- Removed the early “no progress” break; revision now runs up to 16 rounds unless accept/tie.
- Handling Reviewer keeps a persistent resolved/carried/new ledger and adds an explicit “do not regress resolved” guard to every writer brief.
- Report loop UI now shows avg / figures / latex per round and an explicit Loop logic branch panel (accept, revise, 2+2 tie, 16-round limit).
- Diagnostics: recurring reviewer issues and writer regeneration can regress previously fixed items; the new guard and ledger make that visible.

## 0.40.0 — 2026-11-27

- Report revision limit raised from 8 to 16 rounds.
- Added a **Handling Reviewer** synthesis step after each non-accept round: it merges 4 Writer-Viewer reports into one revision brief, links every prior issue to resolved/carried, adds only new issues from the current round, and updates a persistent feedback ledger.
- Writer now receives the synthesized brief instead of raw concatenated reviews; resolved items are marked so they are not reopened.
- The Handling Reviewer is visible in the subagent call-flow diagram and prompt/context inspector.
- Report process UI shows carried/new/resolved items for each round.

## 0.39.0 — 2026-11-27

- Removed the topic-specific figure regex (`SDC|quantization|bit|fault`) from report composition; it was wrong for other research topics.
- Replaced it with a topic-agnostic gate: figures/tables must be cited in the manuscript text, otherwise they are dropped.
- All subagent system prompts are now generic and derive the research question from the task objective/focus; removed hardcoded SDC/quantization wording from Analysis, Evidence Reviewer, Planner, Writer, Writer-Viewer, and figure editor.
- Topic relevance remains a semantic decision made against the project question, not a hardcoded keyword list.

## 0.38.0 — 2026-11-27

- Fixed deterministic LaTeX defects that kept `latex` scores low: prose/table/figure citations now become `\cite{refN}`, `\bibitem` no longer repeats `[n]`, and table columns are no longer sliced to seven while rows have eight.
- Table captions are split into title + note; structured tables compile as `tabularx`.
- Report figure gate rejects generic quantization-error/decorative figures that do not mention SDC/fault/bit/flip/injection; writer prompt now forbids unreferenced figures/tables and unreferenced timelines.
- Goal-specific prompts for Analysis, Evidence Reviewer, Planner, Writer, and Writer-Viewer.

## 0.37.0 — 2026-11-26

- Rewrote Analysis, Evidence Reviewer, Report Planner, Writer, Writer-Viewer system prompts around the project goal: answer how quantization formats/bit widths change SDC sensitivity, with DIRECT vs ADJACENT evidence, comparability metadata, uncertainty, and conflicts.
- Added a structured `tables` report field so evidence comparisons render as real LaTeX/HTML tables instead of being smuggled into figure captions.
- Writer is now explicitly forbidden from empty figures, fake plots, table-in-figure, invented numbers, and merging different denominators/fault models.
- Writer-Viewer rubric is goal-aware and must not demand data absent from the corpus.
- Evidence editor prompt preserves real experimental figures and missing-data cards instead of deleting them.
- Agent blueprint inspector reflects the new prompts/contexts.

## 0.36.0 — 2026-11-26

- Fixed folded settings summaries: arrow, title/hint, and badge now align left with the title next to the arrow; badge stays right.
- Preserved the compact fold layout for sources, automation, and skills.

## 0.35.0 — 2026-11-26

- Fixed `current.skills.join is not a function` crash in the subagent prompt inspector: Evidence Reviewer now declares an array of skill IDs, and the UI normalizes legacy string values.
- Added a visible **发现** discovery bar with progress, summary, empty, and error states.
- Added a panel render error boundary so failures show a message and reload button instead of a blank page.

## 0.34.0 — 2026-11-26

- Source view now exposes a visible **发现** discovery bar and **引用深化** action; discovery errors/empty results are shown inline instead of leaving a blank view.
- Discovery guards against empty channel selection and shows progress immediately.
- Settings main view uses foldable sections; subagent flow nodes are clickable for system prompt/context.
- Evidence Reviewer is a distinct stage with prompt/context inspector.

## 0.33.0 — 2026-11-26

- Subagent flow nodes are clickable and show each role's exact system prompt, context list, skills, output, and temperature.
- Added `agents.blueprint` RPC with Router, Grabber, Analysis, Evidence Reviewer, Writer, Writer-Viewer, Arbitration.
- Settings is now foldable: diagram stays open; sources, automation, and skills collapse to summary rows.
- Evidence Reviewer remains a distinct stage between Analysis and Writer.

## 0.32.0 — 2026-11-26

- Settings “Subagent call flow” now shows **Evidence Reviewer** as its own stage between Analysis and Writer, not inline with Grabber/Analysis.
- Evidence Reviewer is visually highlighted and labeled “card classification / merge / figure review”.
- Writer-Viewer ×4 remains the four independent writer reviewers before arbitration.

## 0.31.0 — 2026-11-26

- Settings now shows a visual **Subagent call flow**: Router → Grabber → Analysis → Evidence reviewer → Writer → 4 reviewers → arbitration/revision loop.
- Skill manager now supports quick enable/disable, add (existing `skills/<id>/SKILL.md`), and delete (with directory removal).
- Writer/reviewer skill loading is registry-driven: disabled skills are genuinely omitted on the next report generation.
- Skill rows show role/priority and management controls.

## 0.30.0 — 2026-11-26

- Added zLanqing `research-writing-skill` (MIT) as the writer's primary Chinese-first research-writing skill.
- Added `skills/registry.json` to manage overlapping writing skills: primary-writing, evidence-integrity, structure, LaTeX-format, style-filter, reviewer roles/priorities.
- Skill manager shows role/priority; writer loads the managed writing stack in priority order.
- Kept K-Dense writing/review, synthesis, LaTeX, and Academic-Humanizer as scoped supplements rather than unmanaged duplicates.

## 0.29.0 — 2026-11-26

- Figure reviewer now protects real image-bearing figure cards; only logos/icons/no-image cards can be deleted.
- If the writer selects only self-drawn figures with no image URL, report composition falls back to up to six reviewed image cards so the report/PDF still has figures.
- Writer/reviewer prompt now carries cumulative review history from all rounds; added no-progress/review-loop controls.
- Figure labels are cleaned so “图1: 图1 …” duplicates no longer appear.

## 0.28.0 — 2026-11-26

- Review memory is now cumulative across all rounds, not just the previous 3: every round's decision, score, arbitration counts, and deduplicated issues are passed to writer and reviewers.
- The writer's revision context includes the full unresolved-issue ledger; reviewers must check earlier fixes.
- Kept the 8-round/no-progress safety stop to prevent infinite loops; `report.cancel` and restart recovery remain.

## 0.27.0 — 2026-11-26

- Stopped unbounded report loops: max 8 rounds plus no-progress detection (two rounds with ≤0.2 overall improvement) → `needs_human`.
- Writer and reviewers now receive explicit review history (last rounds' issues and decisions); reviewers must check whether prior issues were fixed.
- 2+2 ties trigger up to 3 fresh four-reviewer re-reviews.
- Reviewer JSON failures return `abstain` rather than aborting; retries increased.
- Added `report.cancel` and a **停止生成** button; plugin restart marks stale running reports as interrupted.
- Timeline is in the appendix; UI timeline is collapsed at the end.

## 0.26.0 — 2026-11-25

- Removed the 3-round cap: revisions continue until accept (reject/rebuttal → writer rewrite same report).
- 2+2 ties trigger a fresh re-review by all four reviewers instead of falling straight to rebuttal.
- Reviewer JSON failures retry three times; exhausted reviewers abstain and do not abort the loop.
- Added Academic-Humanizer-derived writing rules and jargon/AI-tone cleanup for writer and reviewers.
- Timeline is an appendix in PDF and a collapsed appendix in UI; TikZ spacing is content-aware.

## 0.25.0 — 2026-11-25

- Added `academic-humanizer` skill (adapted from Academic-Humanizer and sci-paper de-ai, MIT) to remove AI tone while preserving numbers, citations, and claims.
- Writer no longer uses bare `not reported` in prose; jargon is explained at first use; section headings can be nested (`2.1/2.2`).
- Source analysis cards no longer use the heavy left rule; nested report subsections are indented distinctly.
- Reviewer JSON retries; timeline moved to the appendix with dynamic TikZ spacing.
- Writer/reviewer load the LaTeX and humanizer skills; reviewer gets a `latex` dimension.

## 0.24.0 — 2026-11-25

- Rebuttal/reject now retries Reviewer JSON failures and falls back to a recorded reviewer error instead of aborting the whole loop.
- Revisions continue up to 3 rounds; the same report is rewritten in place.
- Timeline moved out of the article front matter into the LaTeX appendix; UI timeline is a collapsed appendix section.
- TikZ timeline spacing is computed from content length to avoid overlapping nodes.
- LaTeX reviewers also load the LaTeX skill and score LaTeX/format.

## 0.23.0 — 2026-11-25

- Writer reviewers now load the LaTeX skill and add a `latex` dimension; reviewer sees the generated `.tex` source.
- Writer sections must be plain prose; raw LaTeX table/figure environments are rejected/reported, with a sanitizer fallback.
- LaTeX renderer now generates a TikZ timeline with branch tree, preserves inline `$...$` math, and embeds cached figures with `\includegraphics` when image assets are available.
- Added score threshold enforcement including LaTeX dimension.

## 0.22.0 — 2026-11-25

- Rebuttal/reject now revise the **same report** in place instead of creating a second unrelated report; revision history is kept.
- Added up to 3 review rounds: each rebuttal/reject sends Reviewer 1's integrated feedback back to writer, then re-reviews; accept stops.
- Added explicit score thresholds: accept = overall ≥ 8 and every dimension ≥ 7; reject = overall < 6 or any dimension < 4; otherwise rebuttal.
- Generation process is UI-only, expandable per report/PDF, never embedded in the PDF. Shows every round, scores, dimension notes, and hover-only suggestions.

## 0.21.0 — 2026-11-25

- Writer reviewers expanded from 3 to 4; arbitration uses the plurality decision (tie → rebuttal).
- Reviewer output adds per-dimension one-sentence notes; the generation process is shown as an expandable panel under each report/PDF, not in the main report page.
- Reviewer rows show scores and one-sentence dimension reasons; specific suggestions are available on hover only.
- Reject/rebuttal still sends Reviewer 1's integrated feedback to writer for rewrite/revision; accept shows each reviewer's reason.

## 0.20.0 — 2026-11-25

- PDF export is now compiled from the LaTeX manuscript, not browser print.
- Added Tectonic/TeX engine discovery (`~/.dsh/sci-sideband/bin`, plugin `bin`, PATH) and `report.pdf` action.
- Added Chinese support (`ctex`, Fandol) to the Research Future-style template.
- The **下载 PDF** button calls LaTeX compilation and downloads the resulting PDF; failures show the compiler log instead of silently printing.

## 0.19.0 — 2026-11-25

- Added a Research Future-style LaTeX manuscript template (`templates/research-future`) based on the public SPJ/Overleaf template (CC BY 4.0).
- Every report now stores a complete `.tex` manuscript; the report toolbar has **下载 LaTeX**.
- Writer loads a `latex-manuscript` skill and writes LaTeX-ready single-column review content; the renderer handles title, abstract, keywords, timeline tree, sections, inline figures, suggestions, and references.
- Report suggestions are rendered as one-paragraph future-work items.

## 0.18.0 — 2026-11-25

- Report generation now runs a three-reviewer panel with accept / rebuttal / reject decisions, per-dimension scores (review, figures, exploration, feasibility, writing), and a visible arbitration process.
- Reviewer 1 integrates revision feedback; the writer revises and gets a final panel. Accept reasons are one paragraph per reviewer.
- Writer outputs actionable Suggestions (gap, proposal, minimal execution), each one paragraph.
- Report generation uses a dedicated background `reportRun` state, independent of Router ingest, and the panel shows stages/reviews as they happen.

## 0.17.0 — 2026-11-25

- Default report genre is now a topic review; a user focus only guides emphasis.
- Timeline stages now contain a nested tree of research-direction branches; rendered in the report view and PDF.
- Writer must place each retained figure in a section with `sectionIndex`; figures are no longer listed separately.
- Added a dedicated figure reviewer pass in evidence review to delete decorative/irrelevant images, merge duplicates, and assign theme/role/takeaway.

## 0.16.0 — 2026-11-25

- Added an evidence-reviewer figure pass (`reviewFigureCards`): deletes logos/icons/decorative or irrelevant figures, merges duplicates, assigns theme/role/takeaway, and keeps figure cards that support the thesis.
- Writer no longer auto-attaches every figure. Figures must be selected by the writer, assigned a `sectionIndex`, and cited in the corresponding section.
- Report view and PDF place each figure inside its section instead of listing all figures at the end.
- Report timeline is mandatory and rendered from the report plan.

## 0.15.1 — 2026-11-25

- Filter arXiv logos/icons/spinners out of extracted figure assets; only real figure images are attached to cards/reports.

## 0.15.0 — 2026-11-25

- Analysis now extracts figure image URLs from full-text HTML and attaches them to figure cards; source assets are stored on the source.
- Reports accept `figures` with real image URLs, and the report view/PDF render images and captions.
- Reports now require a dated `timeline`; the report view renders a vertical development timeline.
- The report plan also produces the timeline before drafting; writer prompt treats the article as a development review (early/formation/recent phases).
- Existing figure cards are hydrated from source HTML on report generation when image URLs are missing.

## 0.14.1 — 2026-11-24

- Report generation is decoupled from the Router pipeline. The **生成报告** button is no longer disabled by an ingest/analysis run; it calls `report.compose` + writer review directly.
- This fixes the apparent permanently-busy button while Router is analyzing newly discovered papers.

## 0.14.0 — 2026-11-24

- Added a dedicated `scientific-synthesis` skill for writer: one thesis, 3–6 themes, one claim per paragraph, experiment cards as primary evidence, no paper-by-paper summaries.
- Added a separate report-planning LLM stage before drafting: thesis, themes, experiment-card mapping, and the strongest counter-evidence.
- Writer prompt now requires every theme to use experiment cards with values/units/conditions, and forbids replacing missing data with qualitative guesses.

## 0.13.3 — 2026-11-24

- Removed per-source evidence/summary caps in the report corpus as well; writer now receives the full per-source analysis, evidence rows, findings, data points, and limitations.

## 0.13.2 — 2026-11-24

- Removed context caps requested by the user:
  - Analysis sends the full source text (no 28k-character truncation).
  - Writer receives every card for the current task (no top-48 limit).
  - Evidence reviewer receives every card for the current task (no 90-card limit).
  - Writer output budget is 100k tokens.
  - Report corpus and reviewer payloads are no longer sliced.

## 0.13.1 — 2026-11-23

- Added a local CardIndex (keyword/BM25-style retrieval with CJK bigrams) and wired it into writer and evidence reviewer.
- Writer now ranks cards by the current focus and takes top 48 instead of the first 160.
- Evidence reviewer prioritizes unclassified cards plus focus-relevant cards; unclassified cards keep the consolidation loop running in batches.
- Deleting a source/task also removes its cards from the knowledge base.

## 0.13.0 — 2026-11-23

- Professional settings redesign: literature-source management, automation, and skill management are now in one Settings tab.
- Skill management is embedded in Settings; the separate Skills tab is gone.
- Refined overall layout: card depth, settings sections, source option grid, switch rows, active task rail, tab treatment, and stat accents.

## 0.12.5 — 2026-11-23

- Removed the meaningless “下一步 / 运行后台探索：逐条抓取、分析并沉淀可核查证据” block and its dead copy from the overview.

## 0.12.4 — 2026-11-23

- Moved discovery-channel management out of the overview into a **设置** tab: default sources (arXiv/OpenAlex/Crossref/Europe PMC/DOAJ/Semantic Scholar), auto-scan, and scan interval.
- Removed the channel card and discovery button from the overview; the main content tab remains add + count.

## 0.12.3 — 2026-11-23

- Full-text fetching: arXiv URLs try `/html`, ar5iv, and `/pdf` instead of only the abstract page; the longest readable candidate wins.
- Added `sci_source action=reanalyze` to re-fetch all sources and re-run analysis, replacing abstract-only analyses.

## 0.12.2 — 2026-11-23

- Removed the knowledge-card listing tab; the knowledge base stays internal for writer/reviewer.
- Backfills figure cards from figure captions for existing sources, and new analyses emit figure interpretation cards.
- Background evidence consolidation: the router periodically classifies/merges cards even when no new papers are due, tracked by `knowledgeReviewedAt`.

## 0.12.1 — 2026-11-23

- Backfilled knowledge cards from existing analyses, so old projects populate the knowledge base without re-running every paper.
- Compacted the public state payload (source analysis + report list) to keep the panel and state RPC responsive with 38+ sources and cards.
- Added the knowledge tab and router status to the public state.

## 0.12.0 — 2026-11-23

- Analysis now emits long-term knowledge cards: experiment data, conclusions, and figure/table interpretations with provenance.
- Added a unified `cards` knowledge base; evidence reviewer classifies, merges, and deletes cards (`cardOps`), and the pipeline applies the result.
- Writer consumes knowledge cards (not only raw sources/evidence) when writing reports.
- Added a **知识库** tab showing cards grouped by theme/kind.
- Added a top-level **Router**: auto-scan now triggers `grabber → analysis → evidence reviewer` with `mode=ingest`; writer remains user-triggered.

## 0.11.6 — 2026-11-23

- PDF export no longer opens a popup (which the browser blocked). It renders a print-only A4 report in the current page and calls `window.print()`, so “另存为 PDF” works without popup permission.

## 0.11.5 — 2026-11-23

- Fixed the broken PDF export: it no longer prints a hidden 0×0 iframe (which could save an empty/unopenable PDF). It now opens a visible A4 report preview with a “打印 / 保存为 PDF” button.

## 0.11.4 — 2026-11-23

- Reduced report corpus size (900-char summaries, 6 evidence rows/source) and capped the manuscript at 8 sections/2000 characters; raised output budget to 40k. This prevents the 38-source report from exhausting JSON output and falling back to evidence assembly.

## 0.11.3 — 2026-11-23

- Writer now explicitly honors a format/venue requested in the focus (e.g. IEEE): Index Terms, numbered sections, References, thematic synthesis instead of per-paper summaries.

## 0.11.2 — 2026-11-23

- Fixed report generation falling back to evidence assembly: the writer now gets a 30k output budget and low reasoning effort, so long report JSON is not cut off into “模型返回的内容不是可解析的 JSON”.

## 0.11.1 — 2026-11-23

- Removed the local `scientific-figures` skill and its manifest entry; writer only loads K-Dense `scientific-writing`. Report figure-plan generation was removed to reduce prompt/output overhead.

## 0.11.0 — 2026-11-23

- Writer now loads a K-Dense-derived `scientific-writing` skill; writer/proposal reviewers load a K-Dense-derived `peer-review` skill. Source, MIT license, version, and pinned commit are recorded in `skills/manifest.json`.
- Added a **技能管理** tab: lists local/external skills, source, version, license, pinned commit, install state, and checks GitHub for newer commits.
- Report writer receives the input focus and must answer it directly; reviewers use the same focus.
- Added **导出 PDF** (A4 print layout) and a figure plan in reports.
- Simplified Sources to add + count and Reports to one focus input + one generate button.

## 0.10.2 — 2026-11-23

- Writer now receives the report input focus explicitly; the report prompt must directly answer it rather than only restating the project objective.
- Reviewers already receive the same focus; report mode passes it through writer → writer reviewer.

## 0.10.1 — 2026-11-23

- Added **导出 PDF** on reports: a print-ready A4 academic layout opens the browser print dialog, which can be saved as PDF with CJK fonts and figure plans.

## 0.10.0 — 2026-11-23

- Simplified the Sources tab to only **添加科研内容** and a paper count; discovery/analysis happen in the background after adding.
- Removed the experiment tab; **报告生成** now has one focus input, one generate button, and the generated report list/detail.
- Report mode of the pipeline runs writer + dedicated writer reviewer without re-running grabber/analysis.
- Writer loads `skills/scientific-writing` and `skills/scientific-figures`; reports include a figure plan.
- Added `docs/ARCHITECTURE.md` with the plugin's agent/pipeline topology.

## 0.9.0 — 2026-11-23

- Moved orchestration into the plugin itself: no conversation preset is required. The panel now has **运行完整研究流程**, backed by `pipeline.start` / `sci_pipeline`.
- Built-in stages: grabber → analysis → evidence reviewer → writer → dedicated writer reviewer.
- Added a writer-specific reviewer (`sci_review action=writer`) that judges the manuscript at research-paper level: contribution, evidence, citations, structure, limitations, and publishability.
- Removed the integrated Superagent preset; the plugin is a standalone panel workflow again.

## 0.8.1 — 2026-11-23

- The Research Supervisor now chooses the pipeline itself: users ask for research in natural language; the scheduler infers which stages are needed, skips completed stages, and dispatches the batch without asking for role names or pipeline confirmation.
- Progress messages are user-facing; internal route labels stay in the briefs.

## 0.8.0 — 2026-11-23

- Integrated the **科研 Superagent** preset into the plugin's own `cordis.patch.yml`; it no longer needs a separate preset bundle.
- The preset registers the scheduler persona and routing rules; `dsh-mini-superagent` remains the companion dispatch runtime.
- Added `sci_review` for independent, context-free evidence/report review at temperature 0.

## 0.7.0 — 2026-11-23

- Added `sci_review`: an independent evidence/report reviewer call with no conversation context and temperature 0. It returns approve/score, evidence merge/delete/add recommendations, citation issues, and required fixes.
- Added the companion `dsh-sci-superagent` preset: a Research Supervisor that dispatches grabber → analysis → reviewer → writer → report-reviewer as independent child sessions through `dsh-mini-superagent`. The scheduler briefs each role; reviewers are fresh subagents and report requirements are part of their rubric.
- The panel remains the shared ledger; subagents use the same `sci_*` tools.

## 0.6.2 — 2026-11-20

- Query expansion now enforces 2–4 word phrases; long concatenated phrases were returning zero arXiv hits.
- Providers run sequentially with retry/backoff, page sizes are capped at 100, Crossref is paginated in 25-item pages, and a native `fetch` fallback is used when the host web service rejects/truncates a JSON response.
- This makes 100-source discovery more reliable when a provider rate-limits or returns an unsupported content type.

## 0.6.1 — 2026-11-20

- Replaced the cramped three-card variable grid with an aligned label/value table; readouts are now a normal bulleted list with a consistent label column.
- Moved section 04 to “变量与读端” to match its content.

## 0.6.0 — 2026-11-20

- Discovery now defaults to 100 candidates per provider and can import up to 200; the previous 50-per-provider clamp is gone.
- Experiment proposals go through an independent reviewer call: a fresh context with no conversation memory, temperature 0, reasoning off. Only approved proposals are returned; review score/issues are stored and shown.
- Each proposal now carries a `references` list with the cited paper title/URL/DOI, not just citation numbers.
- Paper analysis now outputs only five fields: problem addressed, proposed method, key achievements, critical assessment/limitations, and key formulas. The source detail and wiki export use this structure only.

## 0.5.2 — 2026-11-20

- Updated the `sci_task` tool description so `experimentBrief` is documented as a targeted research question/focus, matching the panel.

## 0.5.1 — 2026-11-20

- Relabelled the experiment input from “实验条件” to “想探究的问题” and changed its semantics: it is now a targeted research question/focus, not only a resource field.
- Proposal generation must make every `question` directly answer the user focus; resource limits in the same text are still respected.
- The current project's A100/time limits moved into “已有成果 / 当前进展”, and its focus seeded with a targeted question about quantization width/algorithms and SDC detectability.

## 0.5.0 — 2026-11-20

- Automatic knowledge-base export: every analyzed source is written as Markdown under `sci-sideband/wiki/`, with a machine-readable `index.jsonl` for LLM/RAG ingestion.
- Long-running projects: new projects have optional auto-scan enabled (default 24h, configurable 12/24/72/168h); a host timer checks due projects every 15 minutes and runs discovery/analysis in the background. Existing projects can opt in from the Sources tab.
- Simplified experiment page: removed the project objective block and long constraints hint; the input is now one field labelled “实验条件”. Removed the design-disclaimer paragraph.

## 0.4.0 — 2026-11-20

- Experiment suggestions now follow a concise research-proposal structure: research question/aim, hypothesis, approach, variables/controls, readouts, resources/timeline, risks, expected outcome, and traceable evidence.
- Prompt follows standard proposal components (specific aims/objectives, hypothesis, approach, feasibility, expected outcomes) and enforces short sections.
- Proposal UI uses distinct numbered section labels, compact typography, a left accent rail, and collapsible source evidence to reduce visual fatigue.
- Removed the long experiment-page hint; objectives and constraints remain at the top.

## 0.3.3 — 2026-11-20

- Simplified the panel: removed the query line, discovery summary, provider candidate/passed stats, source error list, and the long discovery/deepening hints from the Sources tab.
- Removed provider/relation/similarity metadata from source cards.
- The overview no longer repeats discovery counts.

## 0.3.2 — 2026-11-20

- The evidence tab is hidden from the panel; evidence is still captured and used internally by experiment proposals and review synthesis.
- Evidence counts are removed from the overview, experiment, and review chrome.
- Discovery now scores twice as many candidates per provider (40 at depth 20) instead of slicing to the first page, and shows per-provider candidate/passed counts plus errors.
- Deduplication checks both DOI and title, so an arXiv record without a DOI no longer duplicates the same paper imported from OpenAlex/Semantic Scholar.

## 0.3.1 — 2026-11-19

- Discovery no longer imports a fixed 3 records per source. It retrieves up to 20 candidates per provider (adjustable to 100), scores every candidate against the objective/search phrases, and imports everything above a 0.3 similarity threshold (adjustable 0.2–0.6).
- The Sources tab shows each record's similarity score and the active threshold; the safety ceiling is 120 imports per run.
- Citation deepening uses the same relevance logic and still filters noisy reference/citation neighbors.

## 0.3.0 — 2026-11-19

- Citation snowballing: “按引用深度探索” follows references and cited-by papers of analyzed sources via OpenAlex, with Semantic Scholar fallback, dedup, relevance filtering, and one-level-at-a-time depth.
- Broader first-pass discovery: default 3 records per provider (up to 6), up to 24 records per run.
- Experiment proposals are now a separate, constraint-aware flow: a lab-constraints input (e.g. one A100 80GB, 20 GPU-hours/week) is stored with the project and fed into generation.
- Proposal output is shorter and structured like a research proposal: hypothesis, brief rationale, 3–4 design steps, variables/controls, 2–3 readouts, resources, 1–2 risks.
- Suggestion generation uses lower reasoning effort and a larger output budget, avoiding reasoning-only failures.

## 0.2.2 — 2026-11-19

- Discovery precision: model extracts 2–4 English phrases; arXiv uses quoted AND phrases; candidates must match at least two phrases when available.
- Discovery UX: per-provider count (1–4), “analyze immediately” toggle, and the actual query/expanded state shown in the Sources tab.
- 0 results, partial provider failure, and all-provider failure are distinguished; 429 is retried once with a short backoff.
- Purpose is required for creation and discovery; per-task discovery lock prevents duplicate concurrent inserts.
- Manual DOI is normalized and duplicate DOI/title content is rejected.
- OpenAlex/Crossref access is marked open only with an actual PDF/open link; abstract-less crossref records are skipped.
- Chinese/mixed interests are expanded even when a Latin token such as “SDC” appears.

## 0.2.1 — 2026-11-19

- Chinese research interests are expanded into a concise English academic query with the configured model before provider search; discovery falls back to the original query when no model is available.
- Discovery still accepts English objectives unchanged.

## 0.2.0 — 2026-11-19

- Topics are no longer required. A project needs one research interest/objective; analysis and evidence extraction run from it directly.
- Default source discovery: arXiv, OpenAlex, Crossref, Europe PMC, DOAJ, and Semantic Scholar.
- Discovery UI with channel selection, per-provider counts, deduplication by DOI/title, and automatic background analysis.
- New projects can auto-discover and analyze right after creation.
- Paywalled records fall back to abstract analysis when full text is unavailable.
- Description/README updated to “interest → auto-discover → analyze → evidence → experiments → review”.

## 0.1.0 — 2026-11-19

- First public sideband release.
- Research projects with objective and current-results fields.
- Default discovery from arXiv, OpenAlex, Crossref, Europe PMC, DOAJ, and Semantic Scholar; no topics required.
- Topic decomposition remains optional in the action layer for advanced callers.
- Research content management (paper, preprint, report, dataset, project, patent, blog, other).
- Background content exploration with model analysis and local-rule fallback.
- Traceable evidence table with provenance labels, confidence, manual editing, and per-source citations.
- Experiment suggestions grounded in analyzed content, with explicit “design only, not results” framing.
- Review-article composition with cited references, Markdown copy/download.
- Agent tools: `sci_task`, `sci_source`, `sci_status`, `sci_data`, `sci_experiment`, `sci_report`.
- Self-hosted format-1 plugin market index under `market/`.
