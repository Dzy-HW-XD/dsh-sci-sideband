import assert from 'node:assert/strict';
import { evaluateReviewGate, REVIEW_DIMENSIONS, REVIEWER_ROLES } from '../lib/analysis.js';

function review(index, scores, decision = 'accept', majorConcerns = []) {
  return {
    reviewer: index,
    role: REVIEWER_ROLES[index - 1].name,
    scores: { ...scores, overall: scores.overall },
    decision,
    majorConcerns,
    minorConcerns: [],
    missingResearchOpportunities: [],
  };
}

const allSeven = Object.fromEntries(REVIEW_DIMENSIONS.map((key) => [key, 7]));
const allEight = Object.fromEntries(REVIEW_DIMENSIONS.map((key) => [key, 8]));
const qaOk = { ok: true };

// 1. All three reviewers meet six × 7 and overall × 8 → accept.
const accepted = evaluateReviewGate([
  review(1, { ...allSeven, overall: 8 }),
  review(2, { ...allSeven, overall: 8 }),
  review(3, { ...allSeven, overall: 8 }),
], qaOk);
assert.equal(accepted.decision, 'accept');
assert.equal(accepted.gate.allDimensions, true);
assert.equal(accepted.gate.allOverall, true);
assert.equal(accepted.reviewerPass.length, 3);

// 2. One dimension at 6.9 or overall at 7.9 → rebuttal, not reject.
const missingDimension = evaluateReviewGate([
  review(1, { ...allSeven, figures: 6.9, overall: 8 }),
  review(2, { ...allSeven, overall: 8 }),
  review(3, { ...allSeven, overall: 8 }),
], qaOk);
assert.equal(missingDimension.decision, 'rebuttal');
const missingOverall = evaluateReviewGate([
  review(1, { ...allSeven, overall: 7.9 }),
  review(2, { ...allSeven, overall: 8 }),
  review(3, { ...allSeven, overall: 8 }),
], qaOk);
assert.equal(missingOverall.decision, 'rebuttal');

// 3. Reviewer 2's independent low score cannot be offset by the other two.
const independent = evaluateReviewGate([
  review(1, { ...allEight, overall: 8.8 }),
  review(2, { ...allSeven, figures: 6.5, overall: 7.2 }),
  review(3, { ...allEight, overall: 8.9 }),
], qaOk);
assert.equal(independent.decision, 'rebuttal');
assert.equal(independent.reviewerPass.find((row) => row.reviewer === 2).allDimensions, false);

// 4. A fundamental reject is reject; unresolved P0 blocks accept.
const rejected = evaluateReviewGate([
  review(1, { ...allEight, overall: 8 }),
  review(2, { ...allEight, overall: 8 }, 'reject'),
  review(3, { ...allEight, overall: 8 }),
], qaOk);
assert.equal(rejected.decision, 'reject');
const p0 = evaluateReviewGate([
  review(1, { ...allEight, overall: 8 }, 'accept', [{ priority: 'P0', problem: 'unsupported central claim' }]),
  review(2, { ...allEight, overall: 8 }),
  review(3, { ...allEight, overall: 8 }),
], qaOk);
assert.equal(p0.decision, 'rebuttal');
assert.equal(p0.gate.blockingP0, true);

// 5. Re-review: after fixing the one reviewer's gap, all three pass → accept.
const reReviewed = evaluateReviewGate([
  review(1, { ...allEight, overall: 8.2 }),
  review(2, { ...allEight, overall: 8.1 }),
  review(3, { ...allEight, overall: 8.3 }),
], qaOk);
assert.equal(reReviewed.decision, 'accept');
assert.equal(reReviewed.gate.validReviewers, 3);

console.log(JSON.stringify({
  ok: true,
  reviewerRoles: REVIEWER_ROLES.map((row) => `${row.id}:${row.name}`),
  checks: {
    accept: accepted.decision,
    missingDimension: missingDimension.decision,
    missingOverall: missingOverall.decision,
    independentLowScore: independent.decision,
    fundamentalReject: rejected.decision,
    blockingP0: p0.decision,
    reReview: reReviewed.decision,
  },
}, null, 2));
