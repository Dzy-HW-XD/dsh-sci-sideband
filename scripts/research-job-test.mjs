import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createResearchPlan, makeJob, gateSnapshot } from '../lib/research-job.js';

const plan = createResearchPlan('GPU Architecture and Numerical Computing', [
  '1. GPU Tensor Core internal accumulation behavior and error sources?',
  '2. How do instructions and numeric formats change comparative results?',
].join('\n'));
assert.equal(plan.questions.length, 2);
assert.equal(plan.questions[0].id, 'RQ1');
assert.equal(plan.questions[1].id, 'RQ2');
assert.ok(plan.strategy.keywords.includes('GPU'));
assert.equal(plan.questions[0].source, 'user');
assert.equal(plan.questions[0].supportingSourceIds.length, 0, 'no evidence is inferred merely from the question');

assert.throws(() => createResearchPlan('', 'question'), /研究大领域/);
assert.throws(() => createResearchPlan('GPU', ''), /具体研究问题/);

const task = { id: 'task_test', title: plan.domain, field: plan.domain };
const job = makeJob(task, plan);
assert.equal(job.status, 'running');
assert.equal(job.taskId, task.id);
assert.equal(job.plan.objective.split('\n').length, 2);

const sourceAbstract = {
  id: 'source-a', title: 'Tensor core arithmetic', abstract: 'Detailed report',
  // A nonexistent model analysis is not equivalent to full-text analysis.
};
const sourceAnalysis = { id: 'source-b', title: 'MMA kernels', analysis: { problem: 'numerical errors' }, content: 'x'.repeat(600), abstract: 'detail' };
const result = gateSnapshot({ plan, sources: [sourceAbstract, sourceAnalysis], extractions: [], readiness: { ok: false } });
assert.equal(result.fullTextAnalysis.fullTextParsed, 0);
assert.equal(result.fullTextAnalysis.criticalAnalysisCompleted, 0);
assert.equal(result.fullTextAnalysis.abstractOnly, 2);
assert.equal(result.literatureCoverage.pass, false);
assert.equal(result.evidenceIntegrity.pass, false);
assert.equal(result.finalPublicationAudit.pass, false);
assert.equal(result.scopeValidity.pass, true);

console.log(JSON.stringify({ ok: true, questions: plan.questions.length, abstractOnly: result.fullTextAnalysis.abstractOnly, gateScopes: Object.keys(result) }, null, 2));
