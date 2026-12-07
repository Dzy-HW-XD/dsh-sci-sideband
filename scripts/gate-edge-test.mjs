import assert from 'node:assert/strict';
import { evaluateReviewGate, REVIEW_DIMENSIONS } from '../lib/analysis.js';

const dims = ['review', 'figures', 'exploration', 'feasibility', 'writing', 'latex'];

function review(index, score = 8, overrides = {}) {
  return {
    reviewer: index,
    decision: overrides.decision || 'accept',
    scores: { ...Object.fromEntries(dims.map((key) => [key, score])), overall: overrides.overall ?? score, ...(overrides.scores || {}) },
    majorConcerns: overrides.majorConcerns || [],
  };
}

function show(name, gate) {
  console.log(name, JSON.stringify({ decision: gate.decision, accepted: gate.gate.accepted, allDimensions: gate.gate.allDimensions, allOverall: gate.gate.allOverall, valid: gate.gate.validReviewers, p0: gate.gate.blockingP0, counts: gate.counts }));
}

const cases = {};
cases.threePass = evaluateReviewGate([review(1), review(2), review(3)], { ok: true });
cases.exactBoundary = evaluateReviewGate([review(1, 7, { overall: 8 }), review(2, 7, { overall: 8 }), review(3, 7, { overall: 8 })], { ok: true });
cases.oneBelow = evaluateReviewGate([review(1, 7, { scores: { figures: 6.99 } }), review(2, 8), review(3, 8)], { ok: true });
cases.oneOverallBelow = evaluateReviewGate([review(1, 8, { overall: 7.99 }), review(2, 8), review(3, 8)], { ok: true });
cases.fourPass = evaluateReviewGate([review(1), review(2), review(3), review(4)], { ok: true });
cases.oneAbstain = evaluateReviewGate([review(1), review(2), { ...review(3), decision: 'abstain' }], { ok: true });
cases.qaFail = evaluateReviewGate([review(1), review(2), review(3)], { ok: false });
cases.p0 = evaluateReviewGate([
  review(1, 8, { majorConcerns: [{ priority: 'P0', problem: 'unsupported central claim' }] }),
  review(2),
  review(3),
], { ok: true });
cases.p1 = evaluateReviewGate([
  review(1, 8, { majorConcerns: [{ priority: 'P1', problem: 'major unresolved evidence gap' }] }),
  review(2),
  review(3),
], { ok: true });
cases.rebuttalRecommendation = evaluateReviewGate([
  review(1, 8, { decision: 'rebuttal' }),
  review(2),
  review(3),
], { ok: true });
cases.rejectRecommendation = evaluateReviewGate([review(1, 8, { decision: 'reject' }), review(2), review(3)], { ok: true });
cases.duplicateReviewers = evaluateReviewGate([review(1), review(1), review(1)], { ok: true });
cases.missingScores = evaluateReviewGate([
  { reviewer: 1, decision: 'accept', scores: { review: 8 }, majorConcerns: [] },
  review(2),
  review(3),
], { ok: true });

for (const [name, gate] of Object.entries(cases)) show(name, gate);

assert.equal(cases.threePass.decision, 'accept');
assert.equal(cases.exactBoundary.decision, 'accept');
assert.equal(cases.oneBelow.decision, 'rebuttal');
assert.equal(cases.oneOverallBelow.decision, 'rebuttal');
assert.equal(cases.fourPass.decision, 'rebuttal');
assert.equal(cases.oneAbstain.decision, 'needs_human');
assert.equal(cases.qaFail.decision, 'rebuttal');
assert.equal(cases.p0.decision, 'rebuttal');
assert.equal(cases.rejectRecommendation.decision, 'reject');
assert.equal(cases.missingScores.decision, 'rebuttal');

console.log('OBSERVE', JSON.stringify({
  p1WithAllPassingScores: cases.p1.decision,
  reviewerRecommendsRebuttalButAllScoresPass: cases.rebuttalRecommendation.decision,
  duplicateReviewerIdsAccepted: cases.duplicateReviewers.decision,
}, null, 2));
