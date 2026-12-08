import { asString, newId, nowIso } from './util.js';

/** Provider-independent planning state used by both the UI and Agent tools.
 * It is deliberately small and serializable, not a second task scheduler. The
 * existing ResearchLab continues to own discovery, review and persistence.
 */
export function createResearchPlan(domain, request) {
  const scope = asString(domain, 300);
  const objective = asString(request, 8000);
  if (!scope) throw new Error('请填写研究大领域。');
  if (objective.length < 8) throw new Error('请填写具体研究问题（至少 8 个字符）。');
  const rows = objective.split(/\r?\n|(?<=[。！？.!?])\s+|(?=\d+[.、)]\s)/u)
    .map((value) => value.replace(/^\d+[.、)]\s*/, '').trim())
    .filter((value) => value.length >= 4);
  const questions = (rows.length ? rows : [objective]).map((question, index) => ({
    id: `RQ${index + 1}`,
    statement: question,
    subject: scope,
    originalQuestion: question,
    evidenceQuery: [scope, question].filter(Boolean).join(' '),
    // These are always inferred from the user's input, not claimed literature facts.
    source: 'user',
    status: 'uncovered',
    supportingSourceIds: [],
  }));
  const terms = [...new Set(objective.match(/[A-Za-z][A-Za-z0-9-]{2,}/g) || [])].filter((word) => !/research|review|study|current|future|recent|paper/i.test(word)).slice(0, 12);
  return {
    domain: scope,
    objective,
    questions,
    strategy: {
      keywords: [...new Set([scope, ...terms])],
      expansion: 'Use the preset literature-discovery prompt to expand search terms, then trace seminal work, recent work and citation links; do not change the user’s research question.',
      venues: 'Open accessible sources and metadata endpoints selected by the current plugin configuration.',
      inclusion: 'A paper must respond to at least one RQ or a necessary historical/mechanism predecessor.',
      exclusion: 'Do not retain unrelated records solely because they share a broad keyword.',
    },
    createdAt: nowIso(),
  };
}

export function gateSnapshot({ plan, sources = [], extractions = [], report, readiness }) {
  const analyzed = sources.filter((source) => source.analysis);
  const reads = { metadataOnly: 0, abstractOnly: 0, fullTextRetrieved: 0, fullTextParsed: 0, criticalAnalysisCompleted: 0 };
  for (const source of sources) {
    const status = readingState(source);
    if (status === 'critical_analysis_completed') reads.criticalAnalysisCompleted += 1;
    else if (status === 'full_text_parsed') reads.fullTextParsed += 1;
    else if (status === 'full_text_retrieved') reads.fullTextRetrieved += 1;
    else if (status === 'abstract_only') reads.abstractOnly += 1;
    else reads.metadataOnly += 1;
  }
  const total = Math.max(1, sources.length);
  const mode = report?.mode || '';
  const current = report?.qa?.ok === true && report?.reviewPanel?.finalDecision === 'accept';
  return {
    scopeValidity: { pass: Boolean(plan?.questions?.length && plan?.domain?.length > 0), checkedAt: nowIso() },
    literatureCoverage: {
      pass: Boolean(readiness?.ok && analyzed.length >= 12),
      checkedAt: nowIso(),
      analyzed: analyzed.length,
      discovered: sources.length,
      requirements: readiness?.requirements || null,
      counts: readiness?.counts || null,
    },
    fullTextAnalysis: {
      pass: analyzed.length > 0 && reads.criticalAnalysisCompleted / Math.max(1, analyzed.length) >= 0.5,
      threshold: 'At least half of analyzed records must be actual full-text model analyses; abstracts are not counted as full text.',
      ...reads,
      fullTextRatio: Number((reads.criticalAnalysisCompleted / total).toFixed(2)),
      checkedAt: nowIso(),
    },
    evidenceIntegrity: {
      pass: Boolean(extractions.length >= 12 && report?.qa?.ok === true),
      evidenceRows: extractions.length,
      qa: report?.qa || null,
      checkedAt: nowIso(),
    },
    independentPeerReview: { pass: current, checkedAt: nowIso() },
    finalPublicationAudit: {
      pass: current && mode === 'model' && Boolean(readiness?.ok) && Boolean(extractions.length >= 12) && analyzed.length > 0 && reads.criticalAnalysisCompleted / Math.max(1, analyzed.length) >= 0.5,
      checkedAt: nowIso(),
    },
  };
}

export function readingState(source) {
  if (source.readingStatus) return source.readingStatus;
  const hasFullText = source.readingMode === 'full_text'
    || Boolean(source.content && source.content.length >= 4000 && source.content !== source.abstract && !String(source.analysis?.note || '').includes('改用摘要分析'));
  if (hasFullText && source.analysis) return source.analysis.mode === 'model' ? 'critical_analysis_completed' : 'full_text_parsed';
  if (source.abstract || source.content || source.analysis) return 'abstract_only';
  return 'metadata_only';
}

export function makeJob(task, plan) {
  const at = nowIso();
  return {
    id: newId('rjob'),
    taskId: task.id,
    status: 'running',
    stage: 'research-understanding',
    domain: task.field || task.title,
    objective: plan.objective,
    plan,
    progress: {
      discovered: 0,
      analyzed: 0,
      capturedEvidenceRows: 0,
      classifications: 0,
      quality: null,
    },
    blockers: [],
    startedAt: at,
    updatedAt: at,
    finishedAt: null,
  };
}
