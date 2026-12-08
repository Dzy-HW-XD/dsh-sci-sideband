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

## Limitations and follow-up

1. No visual-browser controller is exposed in this session. The tests verify slot occupancy, host calls and JavaScript behavior, not a screenshot-grade visual/mobile/light-dark render check.
2. Dynamic topic coverage is a candidate source hint until specific claims are verified by the independent review. The original model-synthesis and QA structure is not bypassed by token similarity.
3. The oldest `lib/discovery.js` services still share native and host retrieval behavior; service-level timeout/backoff needs a formal shared abort scheduler in the next iteration.
4. Single-file JSON atoms persist everything. They are reliable locally but not a distributed database; future tens-of-MB data should store one content blob per source, with atomic metadata and job updates rather than full-clone writes.
5. LaTeX/math and local model output must not be treated as a sandbox language. Do not execute untrusted TeX directives; the safe-text rendering rules and cached-figure filename validation are not a full TeX sandbox.
6. Framework-level task leases, heartbeat and cross-process leases do not replace the local job state yet. Startup restores stale jobs as `needs_human`, never as an automatic Accept. A reload should not silently duplicate a running job.

The research scripts and reviewer/quality skills remain the product's actual writing and assessment code; no new ordinary-language wrapper substitutes them for domain relevance.
