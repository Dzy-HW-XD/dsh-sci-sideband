import path from 'node:path';
import { readingState } from './research-job.js';

export function claimEvidenceRows(taskId, extractions = []) {
  return extractions.map((row, index) => ({
    claimId: row.id || `CLAIM-${String(index + 1).padStart(3, '0')}`,
    statement: row.label || '',
    classification: ['Observed', 'Inferred', 'Speculative'].includes(row.sourceKind) ? row.sourceKind : 'Reported',
    confidence: row.confidence || 'medium',
    source: row.sourceId ? { paperId: row.sourceId } : { paperId: null, note: 'Manually supplied record' },
    evidence: row.quote ? { quote: row.quote, context: row.context || '' } : { quote: row.context || '', context: 'Structured extraction, original page not available' },
    evidenceType: row.kind || 'finding',
    verificationStatus: row.confidence === 'high' ? 'reported' : 'pending',
    limitations: row.context || 'Not all extraction records carry page/section locators. Do not invent them.',
    taskId,
  }));
}




export function bibliographyTex(references = []) {
  return (Array.isArray(references) ? references : []).map((reference, index) => {
    const source = reference.source || reference;
    const type = ['book', 'chapter', 'preprint'].includes(source.type) ? 'misc' : 'article';
    const id = source.citationKey || `source${index + 1}`;
    const fields = {
      title: source.title || source.text || source.citationText || '',
      author: source.authors || '',
      year: source.year || '',
      journal: source.venue || '',
      doi: source.doi || '',
      url: source.url || (source.doi ? `https://doi.org/${source.doi}` : ''),
      note: 'Literature metadata imported by Sci Sideband; verify publication venue before citing.',
    };
    return `@${type}{${id},\n${Object.entries(fields).filter(([, value]) => value).map(([key, value]) => `  ${key} = {${String(value).replace(/[{}]/g, '')}}`).join(',\n')}\n}`;
  }).join('\n\n');
}

export function jobDirectory(dataDir, jobId) {
  if (!/^rjob_[a-f0-9-]{1,64}$/.test(String(jobId || ''))) throw new Error('invalid Research Job id');
  return path.join(dataDir, 'research_jobs', jobId);
}

export function sourceMetadata(sources = []) {
  return sources.map((source) => ({
    id: source.id,
    title: source.title,
    authors: source.authors,
    year: source.year,
    venue: source.venue,
    doi: source.doi,
    url: source.url,
    provider: source.provider,
    access: source.access || 'meta',
    readingStatus: readingState(source),
    analyzedAt: source.analysis?.analyzedAt || null,
    reportCitationLabel: source.label || null,
  }));
}

export function auditReport(report, readiness) {
  return {
    status: report?.reviewPanel?.finalDecision === 'accept' && report?.qa?.ok ? 'pass' : 'not-pass',
    reviewed: Boolean(report?.reviewPanel?.reviews?.length),
    qa: report?.qa || null,
    coverage: readiness?.counts || null,
    requirements: readiness?.requirements || null,
    // This is an audit of existing checks, not self-declared quality proof.
    engine: 'dsh-sci-sideband quality gate + independent reviewers',
    complete: report?.reviewPanel?.finalDecision === 'accept' && report?.qa?.ok === true,
  };
}
