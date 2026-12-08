# Research Workflow 0.80.0

## Current architecture

The UI entry is now two inputs (`domain`, `researchQuestions`) and one `制作综述` button.

The existing modules are reused, not replaced:
- **Source discovery and citations**: `lib/discovery.js`.
- **Single-paper reading and structured evidence**: `lib/analysis.js` (`ANALYSIS_SYSTEM`, `normalizeAnalysis`).
- **History, technical lineage and taxonomy planning**: `planReport` → stored `report.plan`.
- **Writer**: `composeReport` with all existing writing skills and report QA.
- **Independent reviewers**: `reviewWriterDraftAs` for Technical Rigor / Research Innovation / Presentation.
- **Handling / Meta reviewer**: `synthesizeRevisionPlan`, carried/resolved/new feedback and revision responses.
- **Quality gate**: `auditReport` + `arbitrateReviews` + source/evidence gates, no editorial bypasses.
- **Exports**: same report source of truth → Markdown, LaTeX, compiled PDF, python-docx, BibTeX, paper registry and review reports.

`task.researchJob` owns a small state machine for the one-click orchestration. It does not claim that a mere run state is proof of research quality.

## What is different

- The user does not choose channels, number of papers, reviewer, section template or stage.
- Existing knowledge and reports are preserved; tabs for experimental suggestions and knowledge-card-only displays are removed from the main navigation.
- Each click creates an idempotent job keyed by domain and original question. Cancelled/interrupted jobs are not considered completed.
- Retrieval and analysis are separate. A DOI/abstract is not a full-text read.
- RQ–source links are candidate recall hints, not an assertion that an RQ has been answered. Evidence rows retain `sourceId`, source quote/context, type and confidence.
- Stage coverage insufficiency prevents writing. A high reviewer score cannot waive insufficient source content or malformed references.
- After the final quality checks pass, a single directory per job stores both final PDF/DOCX and the evidence/review traces.
- Undefined fields are normalized at the actual Host tool boundary. Current-profile `sci_*` use the same lab as the GUI.

## Test scope (tested, not merely planned)

- `scripts/research-flow-test.mjs`: domain + 2 questions → 2 RQs → 13 analyzed papers → actual 3-reviewer loop → quality gate → PDF, bib, metadata, claims, DOCX. Source and use of citations are checked.
- `scripts/review-flow-test.mjs`: Rebuttal → pointed response → accept is retained.
- `scripts/reviewer-failure-test.mjs`: full/partial model unavailability, budget escalation, gate and actual PDF cache.
- `scripts/integrity-test.mjs`: evidence-card metric retention, citation errors, tool schemas, source filename guard, failure cleanup.
- `scripts/research-job-test.mjs`, `selftest.mjs`, `review-gate-test.mjs`, `gate-edge-test.mjs`, `review-loop-limit-test.mjs`, `settings-test.mjs`, `reasoning-effort-test.mjs`.

These use isolated data directories and carefully mocked providers. They do not prove a paid network model or the six live academic services' current availability.
The host `main` slot and actual tool registration are checked after plugin installation.

## Follow-up measurements and recovery hardening

In an isolated copy of the current production store (40,682,499 bytes; 652 sources; 21 reports; 54 generation-history rounds):
- The explicit `state.get({overview:true})` response is **64,729 bytes**, versus **18,530,159 bytes** for the legacy public UI snapshot. A repeated measurement took **5.8 ms vs 59.2 ms**. Full `state.get` and `report.get` remain unchanged for detail views.
- A normal full persistence update took **783.8–1,475.3 ms** in the measured runs; the new `updateTask` task-state snapshot took **5.3–12.1 ms** on the same isolated store. This is an operational task-status optimization, not a reduction of historical content.
- The current canonical `data.json` schema remains version 4. `task-state/<sha256(taskId).json>` preserves the latest task run and applies on restart. It is merged into the next full atomic commit; deleting its parent task removes its snapshot and leaves source/report storage untouched.
- Rehydration equality, two concurrent task updates, error rollback, full-report history preservation, source text preservation, and subsequent full commit merging are tested.
- Real-source reading states distinguish metadata, abstract, full-text retrieval/parsing and model analysis of actual full text. Literature-derived claims are now explicitly `Reported`, not falsely labelled as locally observed experiments.
- The legacy `pipeline.ingest` evidence-review scope error is fixed and has an explicit model-unavailable test. Capability resolution now has a measured timeout even when a provider ignores AbortSignal.
- Cancellation is propagated from report cancellation to the existing analysis workers; no failed or cancelled research becomes a finished review.
- One-click retry resumes an existing Research Job with its stored sources and a bounded citation-backtracking attempt, not a second automatic scheduler.

### Known limitations / honesty gates

- Large full writes for reports still intentionally serialize the entire main document; no destructive compression or dropped model histories is accepted for a faster-looking save.
- This is a **single-process serialized, task-snapshot-augmented local store**, not a multi-process transactional database. Portable user-file operations must remain under the same local data directory.
- Exact source-reading coverage is reported, including abstract-only papers. It may legitimately stop an otherwise well-written report if insufficient direct full-text evidence is available.
- Host inspection confirms that `web.fetch` supports HTML and text, not generic PDF bytes. A PDF-only source remains explicitly unread until an HTML/full-text source is available or the user supplies the text.
- Live-model availability and actual browser click/visual verification are outside these mocks. No acceptance claim is inferred from the mere existence of output files.

## Limitations and follow-up

1. No visual-browser controller is exposed in this session. The tests verify slot occupancy, host calls and JavaScript behavior, not a screenshot-grade visual/mobile/light-dark render check.
2. Dynamic topic coverage is a candidate source hint until specific claims are verified by the independent review. The original model-synthesis and QA structure is not bypassed by token similarity.
3. The oldest `lib/discovery.js` services still share native and host retrieval behavior; service-level timeout/backoff needs a formal shared abort scheduler in the next iteration.
4. Single-file JSON atoms persist everything. They are reliable locally but not a distributed database; future tens-of-MB data should store one content blob per source, with atomic metadata and job updates rather than full-clone writes.
5. LaTeX/math and local model output must not be treated as a sandbox language. Do not execute untrusted TeX directives; the safe-text rendering rules and cached-figure filename validation are not a full TeX sandbox.
6. Framework-level task leases, heartbeat and cross-process leases do not replace the local job state yet. Startup restores stale jobs as `needs_human`, never as an automatic Accept. A reload should not silently duplicate a running job.

The research scripts and reviewer/quality skills remain the product's actual writing and assessment code; no new ordinary-language wrapper substitutes them for domain relevance.
