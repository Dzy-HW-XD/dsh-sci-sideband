/**
 * Reviewer transport-failure regression suite (F6–F10).
 *
 * A reviewer that times out or exhausts its output budget never produced a
 * judgement, so none of these cases may be recorded as an academic verdict. The
 * suite drives the real `ResearchLab` loop with a mock `llm` that can be told to
 * fail in a specific way, and it asserts the request size, the retry ladder, and
 * the panel/message shape that the UI depends on.
 *
 * 1. payload slimming: 300k-character latex never reaches the reviewer, and the
 *    whole prompt stays under the 60,000-character ceiling;
 * 2. max-tokens is retried and succeeds, so the round has no abstain;
 * 3. a permanently aborting reviewer is marked `reviewerError` and listed in
 *    `reviewPanel.reviewerUnavailable`, and the run says the model is unavailable;
 * 4. all three reviewers failing still ends at `needs_human`, never `accept`;
 * 5. the happy path is untouched (round 1 rebuttal -> round 2 accept).
 */
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';
import { findLatexEngine } from '../lib/pdf.js';
import {
  REVIEWER_PAYLOAD_LIMIT,
  REVIEWER_PROMPT_LIMIT,
  buildReviewerPayload,
  evaluateReviewGate,
  reviewerTimeoutMs,
  reviewWriterDraft,
} from '../lib/analysis.js';

process.env.DSH_SCISIDEBAND_SKIP_EVIDENCE_GATE = '1';

const DIMS = ['review', 'figures', 'exploration', 'feasibility', 'writing', 'latex'];

const BIG_LATEX = '\\documentclass{article}\\begin{document}\n' + 'L'.repeat(300000) + '\n\\end{document}';
const BIG_PARAGRAPH =
  '静默数据损坏的观测指标在不同注入层下不可通约，因此本节的比较必须同时给出故障模型、注入位置与分母。'.repeat(40);
const BIG_SECTIONS = Array.from({ length: 60 }, (_, index) => ({
  heading: `${index + 1}. 小节`,
  paragraphs: [BIG_PARAGRAPH, BIG_PARAGRAPH, BIG_PARAGRAPH],
}));

const BODY = {
  title: '量化与 SDC：证据综述',
  abstract: '本文回答量化是否改变 SDC 敏感度。直接证据支持格式改变敏感度，方向依赖注入位。',
  keywords: ['量化'],
  timeline: [{ year: '2024', label: '阶段', event: '事件' }],
  sections: BIG_SECTIONS.map((section) => ({
    ...section,
    paragraphs: section.paragraphs.map((paragraph) => `${paragraph} 受控实验结果[1]。`),
  })),
  figures: [],
  tables: [],
  suggestions: [],
  revisionResponse: [],
  references: Array.from({ length: 200 }, (_, i) => ({
    label: `[${i + 1}]`,
    text: `Reference number ${i + 1} with a fairly long title about silent data corruption and quantization formats`,
  })),
};

function reviewPayload(index, round) {
  const low = round === 1 && index === 1;
  return {
    reviewer: index,
    role: 'Technical & Scientific Rigor',
    overallAssessment: {
      overallScore: low ? 7.2 : 8.3,
      recommendation: low ? 'rebuttal' : 'accept',
      summary: low ? '缺交叉实验。' : '达标。',
    },
    scores: {
      review: low ? 7 : 8,
      figures: low ? 7 : 8,
      exploration: low ? 7 : 8,
      feasibility: low ? 7 : 8,
      writing: low ? 7 : 8,
      latex: low ? 7 : 8,
      overall: low ? 7.2 : 8.3,
    },
    dimensionNotes: Object.fromEntries(DIMS.map((key) => [key, low ? '不足' : '充分'])),
    majorConcerns: low
      ? [{ location: '§2', problem: '缺交叉实验。', evidence: '单层结果', requiredChange: '补交叉实验', priority: 'P1' }]
      : [],
    minorConcerns: [],
    missingResearchOpportunities: [],
    finalRecommendation: low ? '补交叉实验。' : '接受。',
  };
}

/**
 * failure 模式：
 *   'none'        -> 正常
 *   'max-tokens'  -> 每个 Reviewer 第一次返回 max-tokens 无正文，之后正常
 *   'aborted'     -> 所有 Reviewer 调用都 aborted
 *   'reviewer-2'   -> 只有 Reviewer 2 永久失败，1/3 正常
 *
 * state.selfReady === false 让 Self-Review 返回不通过（H1b）。
 */
function makeLlm(state) {
  return {
    async listConfigurableProviders() {
      return [{ provider: 'company-gateway', displayName: 'gw' }];
    },
    async listModels() {
      return [{ id: 'deepseek-v4.1-flash', name: 'gw' }];
    },
    async resolveModelInfo() {
      return { provider: 'company-gateway', id: 'deepseek-v4.1-flash', reasoning: { efforts: [{ id: 'off', name: 'Off' }] } };
    },
    stream(options) {
      const prompt = String(options.messages?.[0]?.content?.[0]?.text || '');
      const system = String(options.system || '');
      const isReviewer = system.includes('You are Reviewer #');
      state.calls.push({
        isReviewer,
        promptChars: prompt.length,
        maxTokens: options.maxTokens,
        prompt,
      });

      if (isReviewer) {
        state.reviewerCalls += 1;
        const index = Number((system.match(/Reviewer #(\d+)/) || [])[1] || 0);
        if (state.failure === 'aborted' || (state.failure === 'reviewer-2' && index === 2)) {
          return (async function* stream() {
            yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'Request was aborted', code: 'ABORTED' } } };
          })();
        }
        if (state.failure === 'max-tokens') {
          const key = `${index}`;
          state.attempts[key] = (state.attempts[key] || 0) + 1;
          if (state.attempts[key] === 1) {
            return (async function* stream() {
              yield { type: 'finish', reason: { kind: 'max-tokens' } };
            })();
          }
        }
        const text = JSON.stringify(reviewPayload(index, state.round));
        return (async function* stream() {
          yield { type: 'text-delta', index: 0, text };
          yield { type: 'finish', reason: { kind: 'stop' } };
        })();
      }

      let payload;
      if (system.includes('planning editor')) {
        payload = {
          thesis: '量化改变 SDC 敏感度。',
          themes: [{ title: '直接证据', claim: '格式影响 SDC。' }],
          lineage: [],
          timeline: [],
        };
      } else if (prompt.includes('逐项自审')) {
        // H1b: a passing self-review must not mask an unavailable panel either.
        const ready = state.selfReady !== false;
        payload = {
          scores: ready
            ? { review: 8, figures: 8, exploration: 8, feasibility: 8, writing: 8, latex: 8, overall: 8.2 }
            : { review: 6, figures: 6, exploration: 6, feasibility: 6, writing: 6, latex: 6, overall: 6 },
          issues: ready ? [] : [{ dimension: 'review', problem: '证据链不完整。', fix: '补充直接证据。' }],
          summary: ready ? '通过。' : '未通过。',
        };
      } else if (system.includes('handling reviewer')) {
        // Only claim an issue resolved after a subsequent manuscript actually
        // contains a point-by-point response. Round 1 remains carried, so the
        // gate may reject a premature accept; round 2 is resolved.
        const fixed = state.round > 1;
        payload = {
          summary: '合并。',
          resolved: fixed ? [{ id: 'R1-01', text: '补交叉实验', priority: 'blocking' }] : [],
          new: [],
          carried: fixed ? [] : [{ id: 'R1-01', text: '补交叉实验', priority: 'blocking' }],
          writerBrief: '回应 R1-01。',
          ledger: [{ id: 'R1-01', text: '补交叉实验', sourceRound: 1, status: fixed ? 'resolved' : 'carried', priority: 'blocking' }],
        };
      } else if (prompt.includes('请基于以上材料')) {
        state.writerCalls += 1;
        state.round = state.writerCalls;
        payload = JSON.parse(JSON.stringify(BODY));
        payload.latex = BIG_LATEX;
        if (state.writerCalls > 1) {
          payload.revisionResponse = [
            { issueId: 'R1-01', action: 'fixed', location: '§2', result: '补了交叉实验。' },
          ];
        }
      } else {
        payload = { items: [] };
      }
      const text = JSON.stringify(payload);
      return (async function* stream() {
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

function ctxOf(state) {
  return {
    get(name) {
      if (name === 'llm') return makeLlm(state);
      if (name === 'agentDefaultModel') {
        return {
          currentSelection: () => ({
            provider: 'company-gateway',
            model: 'deepseek-v4.1-flash',
            reasoningEffort: 'off',
          }),
        };
      }
      if (name === 'web') return { async fetch() { throw new Error('off'); } };
      return undefined;
    },
  };
}

async function seed(lab) {
  const task = await lab.run('task.create', {
    title: '量化与 SDC',
    objective: '评估量化格式是否改变静默数据损坏敏感度。',
    currentState: '有部分数据。',
    field: '系统',
  });
  await lab.store.update((draft) => {
    const at = new Date().toISOString();
    for (let i = 0; i < 20; i += 1) {
      draft.sources.push({
        id: `src_${i}`, taskId: task.id, title: `S${i}`, authors: 'M', year: '2024', venue: 'V',
        url: `https://e.org/${i}`, status: 'analyzed',
        analysis: {
          summary: 'm',
          findings: [{ claim: 'c', evidence: 'e', quote: 'q' }],
          limitations: ['l'],
          relevance: 'high',
        },
        createdAt: at,
      });
    }
    for (let i = 0; i < 24; i += 1) {
      draft.cards.push({
        id: `card_${i}`, taskId: task.id, kind: i < 6 ? 'experiment' : 'conclusion',
        title: `C${i}`, claim: 'm', sourceId: `src_${i % 20}`, createdAt: at,
      });
    }
    for (let i = 0; i < 12; i += 1) {
      draft.extractions.push({
        id: `ext_${i}`, taskId: task.id, sourceId: `src_${i % 20}`,
        label: `m${i}`, value: '1', unit: '%', kind: 'metric', confidence: 'high', createdAt: at,
      });
    }
  });
  return task;
}

async function withLab(failure, fn, overrides = {}) {
  const state = { failure, calls: [], reviewerCalls: 0, writerCalls: 0, round: 0, attempts: {}, ...overrides };
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-rfail-'));
  const lab = new ResearchLab(ctxOf(state), { dataDir: dir });
  await lab.ready();
  const task = await seed(lab);
  try {
    return await fn({ lab, task, state });
  } finally {
    await lab.run('task.delete', { taskId: task.id }).catch(() => {});
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function waitRun(lab, taskId, timeoutMs = 120000) {
  const started = Date.now();
  for (;;) {
    const snap = await lab.run('state.get', {});
    const task = snap.tasks.find((row) => row.id === taskId);
    if (task && task.reportRun && task.reportRun.status !== 'running') return { task, snap };
    if (Date.now() - started > timeoutMs) throw new Error('timeout');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const results = {};

// --- 0. Payload builder in isolation: the hard cap must hold on its own. ------
{
  const report = { ...BODY, latex: BIG_LATEX, references: BODY.references };
  const built = buildReviewerPayload(report);
  results.payloadBuilder = {
    chars: built.chars,
    limit: REVIEWER_PAYLOAD_LIMIT,
    containsFullLatex: JSON.stringify(built.payload).includes('L'.repeat(50000)),
    hasLatexSummary: Boolean(built.payload.latexSummary),
    latexSummaryChars: built.payload.latexSummary?.chars,
    firstCharsLength: built.payload.latexSummary?.firstChars?.length,
    referenceRows: (built.payload.references || []).length,
    referenceCount: built.payload.referenceCount,
    elided: built.elided,
  };
  assert.ok(
    built.chars <= REVIEWER_PAYLOAD_LIMIT,
    `payload must stay under ${REVIEWER_PAYLOAD_LIMIT}, got ${built.chars}`,
  );
  assert.equal(results.payloadBuilder.containsFullLatex, false, 'the full latex must never be shipped to a reviewer');
  assert.equal(results.payloadBuilder.latexSummaryChars, BIG_LATEX.length, 'latexSummary.chars must report the real length');
  assert.ok(
    results.payloadBuilder.firstCharsLength <= 2000,
    'latexSummary.firstChars must be a preview, not the document',
  );
  assert.equal(results.payloadBuilder.referenceCount, 200, 'referenceCount must report every reference');
  assert.ok(results.payloadBuilder.referenceRows <= 40, 'at most 40 reference rows may be shipped');
}

// --- 1. R1: a 300k-character latex never reaches the reviewer. --------------
results.R1 = await withLab('none', async ({ lab, task, state }) => {
  await lab.run('report.generate', { taskId: task.id });
  await waitRun(lab, task.id);
  const reviewerPrompts = state.calls.filter((call) => call.isReviewer);
  return {
    calls: reviewerPrompts.length,
    maxPromptChars: reviewerPrompts.length ? Math.max(...reviewerPrompts.map((call) => call.promptChars)) : 0,
    promptLimit: REVIEWER_PROMPT_LIMIT,
    containsBigLatex: reviewerPrompts.some((call) => call.prompt.includes('L'.repeat(50000))),
    mentionsTruncation: reviewerPrompts.some((call) => call.prompt.includes('因长度被截断')),
  };
});
assert.ok(results.R1.calls >= 3, 'three reviewers must be called on the happy path');
assert.ok(
  results.R1.maxPromptChars <= REVIEWER_PROMPT_LIMIT,
  `reviewer prompt must stay under ${REVIEWER_PROMPT_LIMIT}, got ${results.R1.maxPromptChars}`,
);
assert.equal(results.R1.containsBigLatex, false, 'the reviewer prompt must not contain the full latex');

// --- 2. max-tokens is retried, so the round has no abstain. ------------------
results.R2 = await withLab('max-tokens', async ({ lab, task, state }) => {
  await lab.run('report.generate', { taskId: task.id });
  const { task: done, snap } = await waitRun(lab, task.id);
  const report = snap.reports.find((row) => row.taskId === task.id);
  const rounds = (report && report.generationHistory) || [];
  const first = rounds[0] || {};
  return {
    status: done.reportRun.status,
    decision: done.reportRun.decision,
    reviewerCalls: state.reviewerCalls,
    abstains: (first.reviews || []).filter((row) => row.decision === 'abstain' || row.reviewerError).length,
    maxTokensUsed: [...new Set(state.calls.filter((call) => call.isReviewer).map((call) => call.maxTokens))],
    roundDecision: first.decision,
  };
});
assert.equal(results.R2.abstains, 0, 'a retried max-tokens reply must not become an abstain');
assert.ok(results.R2.reviewerCalls > 3, 'the max-tokens failure must trigger a retry');
assert.ok(
  results.R2.maxTokensUsed.some((value) => Number(value) > 18000),
  'the retry must raise the output budget above the 18000 default',
);
assert.ok(
  results.R2.maxTokensUsed.every((value) => Number(value) <= 96000),
  'the raised budget must stay at or below the 96000 ceiling',
);

// --- 3. One permanently failing reviewer: error marked, run not frozen by it. --
results.R3 = await withLab('reviewer-2', async ({ lab, task, state }) => {
  await lab.run('report.generate', { taskId: task.id });
  const { task: done, snap } = await waitRun(lab, task.id);
  const report = snap.reports.find((row) => row.taskId === task.id);
  const panel = (report && report.reviewPanel) || {};
  const reviews = panel.reviews || [];
  return {
    status: done.reportRun.status,
    decision: panel.finalDecision,
    reviewerUnavailable: panel.reviewerUnavailable || null,
    unavailableReason: panel.unavailableReason || '',
    message: (done.reportRun.message || '').slice(0, 200),
    reviewer2Error: Boolean(reviews[1] && reviews[1].reviewerError),
    reviewer2Decision: reviews[1] && reviews[1].decision,
    reviewer2Scores: reviews[1] ? reviews[1].scores : 'missing',
    reviewer2Attempts: state.calls.filter((call) => call.isReviewer).length,
    reviewer1Scores: reviews[0] ? reviews[0].scores : null,
  };
});
assert.equal(results.R3.reviewer2Error, true, 'Reviewer 2 must be marked as a reviewer error');
assert.equal(results.R3.reviewer2Decision, 'abstain', 'a failed reviewer must abstain, not score');
assert.equal(results.R3.reviewer2Scores, null, 'an unavailable reviewer must not carry zeroed scores');
assert.deepEqual(results.R3.reviewerUnavailable, [2], 'the panel must list the failed reviewer');
assert.ok(results.R3.unavailableReason, 'the panel must keep the first failure reason');
assert.equal(results.R3.status, 'needs_human');
assert.ok(
  /不可用|unavailable|模型/.test(results.R3.message),
  `the message must say the model is unavailable, got ${results.R3.message}`,
);
assert.ok(
  /不是论文被拒/.test(results.R3.message),
  `the message must separate unavailability from rejection, got ${results.R3.message}`,
);
assert.ok(
  results.R3.reviewer1Scores && results.R3.reviewer1Scores.overall > 0,
  'the working reviewers must keep their real scores',
);

// --- 4. All three failing: needs_human, never accept. ------------------------
results.R4 = await withLab('aborted', async ({ lab, task, state }) => {
  await lab.run('report.generate', { taskId: task.id });
  const { task: done, snap } = await waitRun(lab, task.id);
  const report = snap.reports.find((row) => row.taskId === task.id);
  const panel = (report && report.reviewPanel) || {};
  const reviews = panel.reviews || [];
  return {
    status: done.reportRun.status,
    finalDecision: panel.finalDecision || null,
    reviewerUnavailable: panel.reviewerUnavailable || null,
    message: (done.reportRun.message || '').slice(0, 200),
    reviewerCalls: state.reviewerCalls,
    allAbstain: reviews.length === 3 && reviews.every((row) => row.decision === 'abstain' && row.reviewerError === true),
    anyScored: reviews.some((row) => row.scores && Number(row.scores.overall) > 0),
  };
});
assert.equal(results.R4.status, 'needs_human', 'all reviewers failing must stop at needs_human');
assert.notEqual(results.R4.finalDecision, 'accept', 'a failed panel must never accept');
assert.equal(results.R4.reviewerUnavailable.length, 3, 'the panel must list all three reviewers it could not use');
assert.equal(results.R4.allAbstain, true, 'every reviewer in a failed round must abstain with a reviewerError');
assert.equal(results.R4.anyScored, false, 'no reviewer may carry a score in a failed round');
assert.ok(/模型不可用/.test(results.R4.message), 'the run message must name the model as unavailable');
// G2: the summary must not claim a call that never happened.
assert.ok(
  /未调用/.test(results.R4.message),
  `the message must say the skipped reviewer was not called, got ${results.R4.message}`,
);
assert.ok(
  !/Reviewer #1、#2、#3 未能返回/.test(results.R4.message),
  'the message must not lump the skipped reviewer in with the failed ones',
);

// --- 4b. H1: an unavailable panel is terminal, even when self-review passes. --
// 0.77.1 ran four full rounds (24 reviewer calls, 4 wasted writer rewrites) when
// every reviewer failed and self-review was not ready: `needs_human` from the
// gate was downgraded to `rebuttal` by the self-review branch below it.
async function unavailablePanelRun(overrides) {
  return withLab('aborted', async ({ lab, task, state }) => {
    await lab.run('report.generate', { taskId: task.id });
    const { task: done, snap } = await waitRun(lab, task.id);
    const report = snap.reports.find((row) => row.taskId === task.id);
    const rounds = (report && report.generationHistory) || [];
    return {
      status: done.reportRun.status,
      decision: done.reportRun.decision,
      message: (done.reportRun.message || '').slice(0, 200),
      roundCount: rounds.length,
      roundDecisions: rounds.map((round) => round.decision),
      reviewerCalls: state.reviewerCalls,
      writerCalls: state.writerCalls,
      allRoundsAbstain: rounds.every((round) => (round.reviews || []).length
        && (round.reviews || []).every((row) => row.decision === 'abstain')),
      reviewPanelDecisions: ((report && report.reviewPanel && report.reviewPanel.reviews) || []).map((row) => row.decision),
      counts: report && report.reviewPanel && report.reviewPanel.counts,
    };
  }, overrides);
}

results.H1 = await unavailablePanelRun({ selfReady: false });
assert.equal(results.H1.roundCount, 1, `an unavailable panel must stop after 1 round, got ${results.H1.roundCount}`);
assert.equal(results.H1.status, 'needs_human', 'an unavailable panel must end at needs_human');
assert.deepEqual(results.H1.roundDecisions, ['needs_human'], 'no round may be recorded as rebuttal when every reviewer abstained');
assert.equal(results.H1.writerCalls, 1, 'the writer must not be asked to rewrite for a panel that never reviewed');
assert.equal(results.H1.allRoundsAbstain, true, 'every reviewer in the terminal round must abstain');
assert.equal(results.H1.reviewerCalls, 6, 'only the two failing calls plus their retries may run (F8 short-circuit)');
assert.ok(/模型不可用/.test(results.H1.message), `the message must name the model as unavailable, got ${results.H1.message}`);
assert.ok(
  !/根本性缺陷/.test(results.H1.message),
  `an unavailable panel must not be reported as a fundamental defect, got ${results.H1.message}`,
);

// --- 4c. H1b: a passing self-review must not rescue an unavailable panel. ----
results.H1b = await unavailablePanelRun({ selfReady: true });
assert.equal(results.H1b.roundCount, 1, `a passing self-review must still stop after 1 round, got ${results.H1b.roundCount}`);
assert.equal(results.H1b.status, 'needs_human', 'needs_human must survive a passing self-review');
assert.equal(results.H1b.writerCalls, 1, 'no writer rewrite may follow a panel that never answered');
assert.deepEqual(results.H1b.roundDecisions, ['needs_human']);

// --- 4d. H2: counts.needsHuman must report the unavailable rows. -------------
{
  const abstainRow = (reviewer) => ({ reviewer, decision: 'abstain', scores: null, reviewerError: true, majorConcerns: [] });
  const goodRow = (reviewer) => ({
    reviewer,
    decision: 'accept',
    scores: { ...Object.fromEntries(DIMS.map((key) => [key, 8])), overall: 8.2 },
    majorConcerns: [],
  });
  const allAbstain = evaluateReviewGate([abstainRow(1), abstainRow(2), abstainRow(3)], { ok: true });
  const oneAbstain = evaluateReviewGate([abstainRow(1), goodRow(2), goodRow(3)], { ok: true });
  results.H2 = {
    allAbstain: { decision: allAbstain.decision, counts: allAbstain.counts },
    oneAbstain: { decision: oneAbstain.decision, counts: oneAbstain.counts },
  };
  assert.equal(results.H2.allAbstain.decision, 'needs_human', 'three abstains must stay needs_human');
  assert.equal(results.H2.allAbstain.counts.needsHuman, 3, 'counts.needsHuman must count all three unavailable rows');
  assert.equal(results.H2.oneAbstain.decision, 'needs_human', 'one abstain must stay needs_human');
  assert.equal(results.H2.oneAbstain.counts.needsHuman, 1, 'counts.needsHuman must count the single unavailable row');
  // The other counts still describe only the rows that actually voted.
  assert.equal(results.H2.oneAbstain.counts.accept, 2, 'counts.accept must ignore the abstain row');
  assert.equal(results.H2.oneAbstain.counts.rebuttal, 0);
  assert.equal(results.H2.oneAbstain.counts.reject, 0);
}

// --- 4e. H3: report.pdf must report a verifiable byte count. ----------------
// The compiler is optional (it is a user-installed Tectonic/TeX Live binary), so
// this asserts the contract whenever it is available and stays honest otherwise.
{
  const engine = await findLatexEngine();
  if (!engine) {
    results.H3 = { skipped: true, reason: 'no LaTeX engine installed' };
    console.log('[H3] skipped: no LaTeX engine (install Tectonic to exercise the PDF contract)');
  } else {
    results.H3 = await withLab('none', async ({ lab, task }) => {
      await lab.run('report.generate', { taskId: task.id });
      const { snap } = await waitRun(lab, task.id);
      const report = snap.reports.find((row) => row.taskId === task.id);
      const first = await lab.run('report.pdf', { reportId: report.id });
      const second = await lab.run('report.pdf', { reportId: report.id });
      const base64Bytes = (value) => Math.floor(String(value || '').replace(/=+$/, '').length * 3 / 4);
      return {
        engine: engine.kind,
        bytes: first.bytes,
        base64Chars: String(first.pdfBase64 || '').length,
        decodedBytes: base64Bytes(first.pdfBase64),
        cached: first.cached,
        secondBytes: second.bytes,
        secondCached: second.cached,
        filename: first.filename,
      };
    });
    assert.ok(results.H3.bytes > 0, `report.pdf must report a positive byte count, got ${results.H3.bytes}`);
    assert.equal(
      results.H3.decodedBytes,
      results.H3.bytes,
      'the reported bytes must match the decoded base64 length',
    );
    assert.ok(/\.pdf$/.test(results.H3.filename || ''), 'the export must carry a .pdf filename');
    assert.equal(results.H3.cached, false, 'the first export compiles');
    assert.equal(results.H3.cached === false && results.H3.secondCached, true, 'the second export is served from cache');
    assert.equal(results.H3.secondBytes, results.H3.bytes, 'the cached export must report the same byte count');
  }
}

// --- 5. Happy path must be untouched by the retry ladder. --------------------
results.R5 = await withLab('none', async ({ lab, task }) => {
  await lab.run('report.generate', { taskId: task.id });
  const { task: done, snap } = await waitRun(lab, task.id);
  const report = snap.reports.find((row) => row.taskId === task.id);
  const rounds = (report && report.generationHistory) || [];
  return {
    status: done.reportRun.status,
    decision: done.reportRun.decision,
    rounds: rounds.length,
    decisions: rounds.map((round) => round.decision),
    selfReview: report && report.selfReview,
    qa: report && report.qa,
    feedback: report && report.reviewPanel && report.reviewPanel.feedback,
    reportId: report && report.id,
    reviewerUnavailable: (report.reviewPanel && report.reviewPanel.reviewerUnavailable) || [],
  };
});
assert.equal(results.R5.status, 'done', JSON.stringify(results.R5));
assert.equal(results.R5.decision, 'accept');
assert.deepEqual(results.R5.decisions, ['rebuttal', 'accept']);
assert.deepEqual(results.R5.reviewerUnavailable, []);
console.log('R5_DIAGNOSTIC', JSON.stringify(results.R5, null, 2));

// --- 6. Timeout override is honoured and clamped. ----------------------------
{
  const saved = process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS;
  delete process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS;
  const defaults = reviewerTimeoutMs();
  process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS = '120000';
  const overridden = reviewerTimeoutMs();
  process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS = '1';
  const clampedLow = reviewerTimeoutMs();
  process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS = '99999999';
  const clampedHigh = reviewerTimeoutMs();
  if (saved === undefined) delete process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS;
  else process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS = saved;
  results.R6 = { defaults, overridden, clampedLow, clampedHigh };
  assert.equal(defaults, 300000, 'the reviewer timeout must default to 300s');
  assert.equal(overridden, 120000, 'the env override must be honoured');
  assert.equal(clampedLow, 60000, 'the timeout must not fall below 60s');
  assert.equal(clampedHigh, 900000, 'the timeout must not exceed 900s');
}

// --- 7. G1: the legacy single-reviewer audit is slimmed too. ------------------
// `reviewWriterDraft` is reached by the pipeline's `writer-review` stage, so it
// must obey the same 60k ceiling instead of shipping the whole markdown body.
results.G1 = await withLab('none', async ({ lab, task, state }) => {
  const report = {
    ...BODY,
    latex: BIG_LATEX,
    markdown: `# 标题\n${'M'.repeat(300000)}`,
    references: BODY.references,
  };
  state.calls.length = 0;
  const review = await reviewWriterDraft(lab, task, report, '量化与 SDC', { attempts: 1 });
  const call = state.calls[state.calls.length - 1] || {};
  return {
    mode: review.mode,
    promptChars: call.promptChars,
    promptLimit: REVIEWER_PROMPT_LIMIT,
    containsBigLatex: String(call.prompt || '').includes('L'.repeat(50000)),
    containsBigMarkdown: String(call.prompt || '').includes('M'.repeat(50000)),
    mentionsTruncation: String(call.prompt || '').includes('因长度被截断'),
    timeoutMs: reviewerTimeoutMs(),
  };
});
assert.equal(results.G1.mode, 'model', 'the single-reviewer audit must still work');
assert.ok(
  results.G1.promptChars <= REVIEWER_PROMPT_LIMIT,
  `the writer-audit prompt must stay under ${REVIEWER_PROMPT_LIMIT}, got ${results.G1.promptChars}`,
);
assert.equal(results.G1.containsBigLatex, false, 'the audit must not ship the full latex');
assert.equal(results.G1.containsBigMarkdown, false, 'the audit must not ship the full markdown');
assert.equal(results.G1.mentionsTruncation, true, 'the audit must tell the reviewer what was cut');
assert.equal(results.G1.timeoutMs, 300000, 'the audit must use the shared 300s reviewer timeout');

// --- 8. G1: a max-tokens reply from the audit is retried, not fatal. ---------
results.G1b = await withLab('none', async ({ lab, task, state }) => {
  const report = { ...BODY, latex: BIG_LATEX, markdown: '# t\n' + 'M'.repeat(5000), references: BODY.references };
  // Fail the first audit call with max-tokens, then answer normally.
  let auditCalls = 0;
  const baseCtx = ctxOf(state);
  const llm = baseCtx.get('llm');
  const originalStream = llm.stream.bind(llm);
  llm.stream = (options) => {
    const system = String(options.system || '');
    if (system.includes('senior journal reviewer')) {
      auditCalls += 1;
      state.calls.push({ isReviewer: false, promptChars: String(options.messages?.[0]?.content?.[0]?.text || '').length, maxTokens: options.maxTokens });
      if (auditCalls === 1) {
        return (async function* stream() {
          yield { type: 'finish', reason: { kind: 'max-tokens' } };
        })();
      }
      const text = JSON.stringify({ approved: true, score: 8, summary: 'ok', issues: [], citationIssues: [], requiredFixes: [], publishable: true });
      return (async function* stream() {
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    }
    return originalStream(options);
  };
  const lab2 = new ResearchLab(
    {
      get(name) {
        if (name === 'llm') return llm;
        return baseCtx.get(name);
      },
    },
    { dataDir: lab.dir },
  );
  await lab2.ready();
  const review = await reviewWriterDraft(lab2, task, report, '量化', { attempts: 2 });
  const auditTokens = state.calls.map((call) => call.maxTokens);
  return { mode: review.mode, auditCalls, maxTokensUsed: auditTokens };
});
assert.equal(results.G1b.auditCalls, 2, 'a max-tokens audit reply must be retried once');
assert.equal(results.G1b.mode, 'model', 'the retried audit must succeed');
assert.ok(
  results.G1b.maxTokensUsed.some((value) => Number(value) > 5000),
  'the audit retry must raise the output budget above the 5000 default',
);
assert.ok(
  results.G1b.maxTokensUsed.every((value) => Number(value) <= 32000),
  'the audit retry must stay within the 32000 ceiling',
);

console.log(JSON.stringify(results, null, 2));
console.log('REVIEWER_FAILURE_OK');
