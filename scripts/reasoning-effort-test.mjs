/**
 * Regression test for the reasoning-effort negotiation (F1) and the
 * "evidence-assembly draft must never be reviewed" rule (F2).
 *
 * Scenario 1: the route declares only `off` (a custom gateway model whose
 *             profile does not list reasoningEfforts). `report.compose` and
 *             `suggestion.generate` must still be model-written: the plugin
 *             downgrades/omits the effort instead of falling back.
 * Scenario 2: the writer call is unrecoverable but the reviewer route works.
 *             `report.generate` must stop at needs_human / writer-unavailable,
 *             call no reviewer, and mark `reviewPanel.modelUnavailable`.
 * Scenario 3: a route that advertises `off/low/high/max` keeps using `low`.
 *
 * Every scenario runs the real ResearchLab against a mock `llm` service, so the
 * assertions cover the production code paths rather than a copy of them.
 */
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';
import { llmComplete } from '../lib/analysis.js';

process.env.DSH_SCISIDEBAND_SKIP_EVIDENCE_GATE = '1';

const DIMS = ['review', 'figures', 'exploration', 'feasibility', 'writing', 'latex'];

const REPORT_BODY = {
  title: '量化对 SDC 敏感度的影响：证据综述',
  abstract: '本文回答量化是否改变 SDC 敏感度这一问题。现有直接证据支持格式改变敏感度，但方向依赖注入位。',
  keywords: ['量化', 'SDC'],
  timeline: [],
  sections: [
    { heading: '1. 引言', paragraphs: ['量化格式改变 SDC 敏感度，但方向依赖注入位[1]。'] },
    { heading: '2. 直接证据', paragraphs: ['同一模型下 FP16 与 BF16 的 SDC 率方向相反，样本量原文未报告[1]。'] },
    { heading: '3. 证据局限', paragraphs: ['现有证据只覆盖单一注入层[2]。'] },
  ],
  figures: [],
  tables: [],
  suggestions: [],
  revisionResponse: [],
  references: [],
};

const SUGGESTIONS = {
  items: [{
    title: '同条件交叉实验',
    hypothesis: '同模型同注入层下格式与注入位存在交互。',
    rationale: '现有证据只覆盖单一注入层。',
    design: '交叉设计，每格 30 次运行，报告 95% 区间。',
    variables: { independent: '格式', dependent: 'SDC 率', controls: '同模型、同注入层' },
    readouts: ['SDC 率'],
    risks: ['样本量不足'],
    priority: 'high',
    citations: ['[1]'],
    evidence: [],
  }],
};

function reviewPayload(index, round) {
  const low = round === 1 && index === 1;
  return {
    reviewer: index,
    role: 'Technical & Scientific Rigor',
    overallAssessment: {
      overallScore: low ? 7.2 : 8.3,
      recommendation: low ? 'rebuttal' : 'accept',
      summary: low ? '缺少同条件交叉实验。' : '达到发表门槛。',
    },
    scores: {
      review: low ? 7 : 8, figures: low ? 7 : 8, exploration: low ? 7 : 8,
      feasibility: low ? 7 : 8, writing: low ? 7 : 8, latex: low ? 7 : 8,
      overall: low ? 7.2 : 8.3,
    },
    dimensionNotes: Object.fromEntries(DIMS.map((key) => [key, low ? '仍不足' : '充分'])),
    majorConcerns: low
      ? [{ location: '§2 p1', problem: '缺少同模型同注入层的交叉实验。', evidence: '§2 仅报告单层结果。', requiredChange: '补充交叉实验并报告置信区间。', priority: 'P1' }]
      : [],
    minorConcerns: [],
    missingResearchOpportunities: [],
    finalRecommendation: low ? '下一轮必须补充交叉实验。MARK-R' + index : '接受。MARK-R' + index,
  };
}

/**
 * mode:
 *   'no-low'        -> the route declares only `off` (the user's reported case)
 *   'full'          -> the route declares off/low/high/max
 *   'writer-broken' -> every writer call fails unrecoverably; other calls work
 *   'all-broken'    -> every call fails unrecoverably
 */
function makeLlm(state) {
  const supported = state.mode === 'no-low' ? ['off'] : ['off', 'low', 'high', 'max'];
  return {
    async listConfigurableProviders() {
      return [{ provider: 'company-gateway', displayName: 'deepseek-v4.1-flash' }];
    },
    async listModels() {
      return [{ id: 'deepseek-v4.1-flash', name: 'deepseek-v4.1-flash' }];
    },
    async resolveModelInfo() {
      return {
        provider: 'company-gateway',
        id: 'deepseek-v4.1-flash',
        name: 'deepseek-v4.1-flash',
        reasoning: {
          efforts: state.mode === 'no-low'
            ? [{ id: 'off', name: 'Off' }]
            : [
                { id: 'off', name: 'Off' },
                { id: 'low', name: 'Low' },
                { id: 'high', name: 'High' },
                { id: 'max', name: 'Max' },
              ],
        },
      };
    },
    stream(options) {
      const effort = options.reasoningEffort;
      const prompt = String((options.messages && options.messages[0] && options.messages[0].content && options.messages[0].content[0] && options.messages[0].content[0].text) || '');
      const system = String(options.system || '');
      const isWriter = prompt.includes('请基于以上材料') || system.includes('senior author of a review article');
      const isSuggestion = prompt.includes('科研 proposal') || system.includes('research proposal writer');
      const isSelfReview = prompt.includes('逐项自审');
      const isReviewer = system.includes('You are Reviewer #');
      const isSynthesis = system.includes('handling reviewer');

      state.calls.push({
        effort: effort ?? '(none)',
        kind: isWriter
          ? 'writer'
          : isSuggestion
            ? 'suggestion'
            : isSelfReview
              ? 'self-review'
              : isReviewer
                ? 'reviewer'
                : isSynthesis
                  ? 'synthesis'
                  : 'other',
      });

      if (state.mode === 'all-broken' || (state.mode === 'writer-broken' && isWriter)) {
        return (async function* stream() {
          yield { type: 'finish', reason: { kind: 'error', failure: { message: 'gateway unreachable', code: 'ECONNREFUSED' } } };
        })();
      }
      if (effort !== undefined && !supported.includes(effort)) {
        return (async function* stream() {
          yield {
            type: 'finish',
            reason: {
              kind: 'error',
              failure: {
                message: `provider "company-gateway" model "deepseek-v4.1-flash" does not support reasoning effort "${effort}"`,
                code: 'UNSUPPORTED_REASONING_EFFORT',
              },
            },
          };
        })();
      }

      let payload;
      if (system.includes('planning editor')) {
        payload = { thesis: '量化改变 SDC 敏感度，方向由格式与注入位交互决定。', themes: [{ title: '直接证据', claim: '格式影响 SDC。' }], lineage: [], timeline: [] };
      } else if (prompt.includes('逐项自审')) {
        payload = { scores: { review: 8, figures: 8, exploration: 8, feasibility: 8, writing: 8, latex: 8, overall: 8.2 }, issues: [], summary: '六维自审通过。' };
      } else if (system.includes('You are Reviewer #')) {
        const index = Number((system.match(/Reviewer #(\d+)/) || [])[1] || 0);
        state.reviewerCalls += 1;
        payload = reviewPayload(index, state.round);
      } else if (system.includes('handling reviewer')) {
        payload = {
          summary: '合并完成。',
          resolved: [],
          new: [],
          carried: [{ id: 'R1-01', text: '补充同条件交叉实验。', priority: 'blocking' }],
          writerBrief: '逐条回应 R1-01：补充同模型同注入层的交叉实验与置信区间。',
          ledger: [{ id: 'R1-01', text: '补充同条件交叉实验。', sourceRound: 1, status: 'carried', priority: 'blocking' }],
        };
      } else if (isSuggestion) {
        payload = SUGGESTIONS;
      } else if (isWriter) {
        state.writerCalls += 1;
        state.round = state.writerCalls;
        payload = JSON.parse(JSON.stringify(REPORT_BODY));
        if (state.writerCalls > 1) {
          payload.revisionResponse = [{ issueId: 'R1-01', action: 'fixed', location: '§2 p1', result: '补充了同模型同注入层交叉实验与置信区间。' }];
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

function mockCtx(state) {
  return {
    get(name) {
      if (name === 'llm') return makeLlm(state);
      if (name === 'agentDefaultModel') {
        return { currentSelection: () => ({ provider: 'company-gateway', model: 'deepseek-v4.1-flash', reasoningEffort: 'max' }) };
      }
      if (name === 'web') return { async fetch() { throw new Error('mock web disabled'); } };
      return undefined;
    },
  };
}

async function seed(lab) {
  const task = await lab.run('task.create', {
    title: '量化与 SDC',
    objective: '评估不同模型量化格式是否改变静默数据损坏敏感度，并识别证据空白。',
    currentState: '已有部分实验数据。',
    field: '计算机系统',
  });
  await lab.store.update((draft) => {
    const at = new Date().toISOString();
    for (let index = 0; index < 20; index += 1) {
      draft.sources.push({
        id: `src_${index}`, taskId: task.id, title: `Mock SDC ${index}`, authors: 'Mock', year: '2024', venue: 'MockConf',
        url: `https://example.org/${index}`, status: 'analyzed',
        analysis: { summary: 'Mock', researchQuestion: 'Does quantization change SDC?', findings: [{ claim: 'Format matters', evidence: 'measured', quote: 'q' }], limitations: ['one layer'], relevance: 'high' },
        createdAt: at,
      });
    }
    for (let index = 0; index < 24; index += 1) {
      draft.cards.push({ id: `card_${index}`, taskId: task.id, kind: index < 6 ? 'experiment' : 'conclusion', title: `Card ${index}`, claim: 'Mock', sourceId: `src_${index % 20}`, createdAt: at });
    }
    for (let index = 0; index < 12; index += 1) {
      draft.extractions.push({ id: `ext_${index}`, taskId: task.id, sourceId: `src_${index % 20}`, label: `m${index}`, value: '1', unit: '%', kind: 'metric', confidence: 'high', createdAt: at });
    }
  });
  return task;
}

async function withLab(mode, fn) {
  const state = { mode, calls: [], reviewerCalls: 0, writerCalls: 0, round: 0 };
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-effort-'));
  const lab = new ResearchLab(mockCtx(state), { dataDir: dir });
  await lab.ready();
  const task = await seed(lab);
  try {
    return await fn({ lab, task, state });
  } finally {
    await lab.run('task.delete', { taskId: task.id }).catch(() => {});
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function waitRun(lab, taskId, timeoutMs = 90000) {
  const started = Date.now();
  for (;;) {
    const snapshot = await lab.run('state.get', {});
    const task = snapshot.tasks.find((row) => row.id === taskId);
    if (task && task.reportRun && task.reportRun.status !== 'running') return { task, snapshot };
    if (Date.now() - started > timeoutMs) throw new Error('report run timeout');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/* ------------------------------------------------------------------ cases */

// 1. A route that declares only `off` must still produce a model-written report.
const onlyOffCompose = await withLab('no-low', async ({ lab, task, state }) => {
  const report = await lab.run('report.compose', { taskId: task.id });
  return { mode: report.mode, note: report.note, efforts: [...new Set(state.calls.map((call) => call.effort))] };
});
console.log('SCENARIO only-off compose', JSON.stringify(onlyOffCompose, null, 2));
assert.equal(onlyOffCompose.mode, 'model', 'compose must negotiate a supported effort, not fall back');
assert.ok(
  !onlyOffCompose.efforts.includes('low'),
  `compose must not request the undeclared "low" effort (saw ${onlyOffCompose.efforts.join(', ')})`,
);

// 2. Same route: experiment suggestions must also be model-written.
const onlyOffSuggestions = await withLab('no-low', async ({ lab, task }) => {
  const generated = await lab.run('suggestion.generate', { taskId: task.id, count: 1 });
  return { mode: generated.mode, items: (generated.items || []).length, note: generated.note };
});
console.log('SCENARIO only-off suggestion', JSON.stringify(onlyOffSuggestions, null, 2));
assert.equal(onlyOffSuggestions.mode, 'model', 'suggestion.generate must negotiate a supported effort too');
assert.ok(onlyOffSuggestions.items >= 1, 'at least one proposal must survive the reviewer step');

// 3. Writer unavailable (reviewers still reachable) must not enter review.
const writerUnavailable = await withLab('writer-broken', async ({ lab, task, state }) => {
  await lab.run('report.generate', { taskId: task.id });
  const { task: done, snapshot } = await waitRun(lab, task.id);
  const report = snapshot.reports.find((row) => row.taskId === task.id);
  return {
    status: done.reportRun.status,
    stage: done.reportRun.stage,
    reviewerCalls: state.reviewerCalls,
    mode: report && report.mode,
    modelUnavailable: Boolean(report && report.reviewPanel && report.reviewPanel.modelUnavailable),
    decision: report && report.generation && report.generation.decision,
    panelDecision: report && report.reviewPanel && report.reviewPanel.decision,
    selfReviewCalled: state.calls.some((call) => call.kind === 'self-review'),
    synthesisCalled: state.calls.some((call) => call.kind === 'synthesis'),
    message: done.reportRun.message,
  };
});console.log('SCENARIO writer unavailable', JSON.stringify(writerUnavailable, null, 2));
assert.equal(writerUnavailable.status, 'needs_human', 'an unavailable writer must stop the run');
assert.equal(writerUnavailable.stage, 'writer-unavailable', 'the run must report the writer-unavailable stage');
assert.equal(writerUnavailable.reviewerCalls, 0, 'an evidence-assembly draft must never be reviewed');
assert.equal(writerUnavailable.mode, 'fallback', 'the stored report stays an evidence-assembly draft');
assert.equal(writerUnavailable.modelUnavailable, true, 'the fallback report must carry reviewPanel.modelUnavailable');
assert.ok(!['accept', 'reject'].includes(writerUnavailable.decision), `no academic verdict may be recorded (saw ${writerUnavailable.decision})`);
assert.ok(!['accept', 'reject'].includes(writerUnavailable.panelDecision), `reviewPanel must not carry a verdict (saw ${writerUnavailable.panelDecision})`);
assert.ok(/未进入评审/.test(String(writerUnavailable.message || '')), 'the message must state the draft never entered review');
assert.equal(writerUnavailable.selfReviewCalled, false, 'self-review must not run for an evidence-assembly draft');
assert.equal(writerUnavailable.synthesisCalled, false, 'the Handling Reviewer must not run for an evidence-assembly draft');

// 4. A route that declares off/low/high/max keeps the preferred `low`.
const fullRoute = await withLab('full', async ({ lab, task, state }) => {
  const report = await lab.run('report.compose', { taskId: task.id });
  return { mode: report.mode, efforts: [...new Set(state.calls.map((call) => call.effort))] };
});
console.log('SCENARIO full route', JSON.stringify(fullRoute, null, 2));
assert.equal(fullRoute.mode, 'model');
assert.ok(fullRoute.efforts.includes('low'), 'a route that declares "low" must still receive it');

// 5. The negotiation helper must never throw when the host cannot answer.
const noResolverDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-effort-nocap-'));
try {
  const lab = new ResearchLab({
    get(name) {
      if (name === 'llm') {
        return {
          async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
          async listModels() { return [{ id: 'mock-1', name: 'Mock 1' }]; },
          stream() {
            return (async function* stream() {
              yield { type: 'text-delta', index: 0, text: '{"ok":true}' };
              yield { type: 'finish', reason: { kind: 'stop' } };
            })();
          },
        };
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
      return undefined;
    },
  }, { dataDir: noResolverDir });
  await lab.ready();
  const result = await llmComplete(lab, { system: 's', prompt: 'p', reasoningEffort: 'low' });
  assert.equal(result.text, '{"ok":true}', 'a host without resolveModelInfo must still complete');
} finally {
  await fs.rm(noResolverDir, { recursive: true, force: true });
}

// 6. An UNSUPPORTED_REASONING_EFFORT reply must be retried once without any effort.
let attempts = 0;
const retryDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-effort-retry-'));
try {
  const lab = new ResearchLab({
    get(name) {
      if (name === 'llm') {
        return {
          async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
          async listModels() { return [{ id: 'mock-1', name: 'Mock 1' }]; },
          // No resolveModelInfo: the host cannot answer, so the preference is sent
          // as-is and must be dropped after the rejection.
          stream(options) {
            attempts += 1;
            if (options.reasoningEffort !== undefined) {
              return (async function* stream() {
                yield {
                  type: 'finish',
                  reason: {
                    kind: 'error',
                    failure: { message: 'model does not support reasoning effort "low"', code: 'UNSUPPORTED_REASONING_EFFORT' },
                  },
                };
              })();
            }
            return (async function* stream() {
              yield { type: 'text-delta', index: 0, text: '{"ok":true}' };
              yield { type: 'finish', reason: { kind: 'stop' } };
            })();
          },
        };
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
      return undefined;
    },
  }, { dataDir: retryDir });
  await lab.ready();
  const result = await llmComplete(lab, { system: 's', prompt: 'p', reasoningEffort: 'low' });
  assert.equal(result.text, '{"ok":true}');
  assert.equal(attempts, 2, 'an unsupported effort must be retried exactly once without it');
  assert.equal(result.reasoningEffort, '', 'the retry must drop the explicit effort');
} finally {
  await fs.rm(retryDir, { recursive: true, force: true });
}

// 7. Legacy evidence-assembly drafts (written before 0.73, which still sent them
//    through the gate) must be reconciled on startup, and the correction must be
//    idempotent across restarts.
const legacyDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-effort-legacy-'));
const legacyCtx = () => ({
  get(name) {
    if (name === 'llm') {
      return {
        async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
        async listModels() { return [{ id: 'mock-1', name: 'Mock 1' }]; },
        stream() {
          return (async function* stream() {
            yield { type: 'text-delta', index: 0, text: '{"items":[]}' };
            yield { type: 'finish', reason: { kind: 'stop' } };
          })();
        },
      };
    }
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
    return undefined;
  },
});
try {
  const legacyReviews = [1, 2, 3].map((index) => ({
    reviewer: index,
    role: 'Reviewer',
    decision: 'reject',
    scores: { review: 2, figures: 2, exploration: 2, feasibility: 2, writing: 2, latex: 1.5, overall: 2 },
  }));
  const seedLab = new ResearchLab(legacyCtx(), { dataDir: legacyDir });
  await seedLab.ready();
  const legacyTask = await seedLab.run('task.create', {
    title: '历史拼装稿',
    objective: '复现 0.72 之前「模型不可用 → 拼装稿 → 被三审判 reject」的历史数据。',
    currentState: '已有历史数据。',
  });
  const legacyReportId = 'rpt_legacy_fallback';
  await seedLab.store.update((draft) => {
    draft.reports.push({
      id: legacyReportId,
      taskId: legacyTask.id,
      title: 'SDC 研究：研究现状与证据综合',
      abstract: '历史拼装稿。',
      keywords: ['SDC'],
      timeline: [],
      sections: [{ heading: '1. 引言', paragraphs: ['历史正文[1]。'] }],
      figures: [],
      tables: [],
      suggestions: [],
      revisionResponse: [],
      references: [{ label: '[1]', text: 'Mock' }],
      unreviewed: false,
      markdown: '# SDC 研究\n\n历史正文[1]。',
      latex: '',
      mode: 'fallback',
      model: null,
      note: '模型生成失败，已退回证据拼装：模型调用失败：provider "company-gateway" model "deepseek-v4.1-flash" does not support reasoning effort "low" / UNSUPPORTED_REASONING_EFFORT',
      sourceCount: 20,
      dataPointCount: 12,
      createdAt: new Date().toISOString(),
      revisedAt: null,
      revisionRound: 1,
      reviewPanel: {
        decision: 'reject',
        finalDecision: 'reject',
        reviews: legacyReviews,
        feedbackLedger: [{ id: 'R1-01', text: '补充对照。', status: 'carried' }],
      },
      generation: { decision: 'reject', reviews: legacyReviews, arbitration: { decision: 'reject' }, history: [{ round: 1, decision: 'reject' }] },
      generationHistory: [{ round: 1, decision: 'reject' }],
    });
    const taskRow = draft.tasks.find((item) => item.id === legacyTask.id);
    taskRow.reportRun = { status: 'done', stage: 'done', decision: 'reject', reviews: legacyReviews, reportId: legacyReportId };
  });

  const migrate = async () => {
    const lab = new ResearchLab(legacyCtx(), { dataDir: legacyDir });
    await lab.ready();
    const snapshot = await lab.run('state.get', {});
    const report = snapshot.reports.find((item) => item.id === legacyReportId);
    const task = snapshot.tasks.find((item) => item.id === legacyTask.id);
    return {
      mode: report.mode,
      unreviewed: report.unreviewed,
      note: report.note,
      panelDecision: report.reviewPanel && report.reviewPanel.decision,
      panelFinal: report.reviewPanel && report.reviewPanel.finalDecision,
      panelReviews: ((report.reviewPanel && report.reviewPanel.reviews) || []).length,
      modelUnavailable: Boolean(report.reviewPanel && report.reviewPanel.modelUnavailable),
      genDecision: report.generation && report.generation.decision,
      genReviews: ((report.generation && report.generation.reviews) || []).length,
      historyLen: (report.generationHistory || []).length,
      runStatus: task.reportRun && task.reportRun.status,
      runStage: task.reportRun && task.reportRun.stage,
      runDecision: task.reportRun && task.reportRun.decision,
      runReviews: ((task.reportRun && task.reportRun.reviews) || []).length,
    };
  };

  const first = await migrate();
  console.log('SCENARIO legacy fallback reconcile', JSON.stringify(first, null, 2));
  assert.equal(first.mode, 'fallback', 'the draft stays an evidence-assembly report');
  assert.equal(first.modelUnavailable, true, 'the legacy draft must be marked model-unavailable');
  assert.equal(first.panelReviews, 0, 'the meaningless reviewer reports must be cleared');
  assert.equal(first.genReviews, 0, 'generation.reviews must be cleared');
  assert.equal(first.panelDecision, 'needs_human', 'no academic verdict may remain on the panel');
  assert.equal(first.panelFinal, 'needs_human', 'finalDecision must become needs_human');
  assert.equal(first.genDecision, 'needs_human', 'generation.decision must become needs_human');
  assert.equal(first.historyLen, 0, 'the fabricated review history must be cleared');
  assert.equal(first.runStatus, 'needs_human', 'the owning run must ask for a human');
  assert.equal(first.runStage, 'writer-unavailable', 'the owning run must report writer-unavailable');
  assert.equal(first.runReviews, 0, 'the run must not keep reviewer reports');
  assert.ok(String(first.note).includes('UNSUPPORTED_REASONING_EFFORT'), 'the original cause in note must be preserved');
  assert.equal(first.unreviewed, false, 'the stored unreviewed flag must be preserved');

  const second = await migrate();
  assert.deepEqual(second, first, 'reconciling an already-migrated store must be a no-op');
} finally {
  await fs.rm(legacyDir, { recursive: true, force: true });
}

// 8. A model-written accepted report must survive the same startup pass (B6).
const acceptedDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-effort-accepted-'));
try {
  const seedLab = new ResearchLab(legacyCtx(), { dataDir: acceptedDir });
  await seedLab.ready();
  const task = await seedLab.run('task.create', {
    title: '正常接受稿',
    objective: '确认历史校正不会误伤正常通过三审的模型稿。',
    currentState: '已有数据。',
  });
  const acceptedReportId = 'rpt_model_accepted';
  // The gate requires three distinct reviewer ids (1/2/3), all six dimensions
  // ≥ 7, overall ≥ 8, an `accept` recommendation, and no P0/P1 concerns.
  const passing = [1, 2, 3].map((index) => ({
    reviewer: index,
    role: `Reviewer ${index}`,
    decision: 'accept',
    overallAssessment: { overallScore: 8.5, recommendation: 'accept', summary: '达标。' },
    scores: { review: 8, figures: 8, exploration: 8, feasibility: 8, writing: 8, latex: 8, overall: 8.5 },
    dimensionNotes: {},
    majorConcerns: [],
    minorConcerns: [],
    missingResearchOpportunities: [],
    finalRecommendation: '接受。',
  }));
  await seedLab.store.update((draft) => {
    draft.reports.push({
      id: acceptedReportId,
      taskId: task.id,
      title: '正常接受稿：证据综述',
      abstract: '模型撰写。',
      keywords: ['SDC'],
      timeline: [],
      sections: [{ heading: '1. 引言', paragraphs: ['正文[1]。'] }],
      figures: [],
      tables: [],
      suggestions: [],
      revisionResponse: [],
      references: [{ label: '[1]', text: 'Mock' }],
      unreviewed: false,
      markdown: '# 正常接受稿\n\n正文[1]。',
      latex: '',
      mode: 'model',
      model: 'mock/mock-1',
      note: '',
      sourceCount: 20,
      dataPointCount: 12,
      createdAt: new Date().toISOString(),
      revisedAt: null,
      revisionRound: 1,
      qa: { ok: true, errors: [] },
      reviewPanel: { decision: 'accept', finalDecision: 'accept', reviews: passing },
      generation: { decision: 'accept', reviews: passing, arbitration: { decision: 'accept' }, history: [{ round: 1, decision: 'accept' }] },
      generationHistory: [{ round: 1, decision: 'accept' }],
    });
  });

  const lab = new ResearchLab(legacyCtx(), { dataDir: acceptedDir });
  await lab.ready();
  const snapshot = await lab.run('state.get', {});
  const after = snapshot.reports.find((item) => item.id === acceptedReportId);
  console.log('SCENARIO model accept untouched', JSON.stringify({
    mode: after.mode,
    decision: after.generation && after.generation.decision,
    panelFinal: after.reviewPanel && after.reviewPanel.finalDecision,
    reviews: ((after.reviewPanel && after.reviewPanel.reviews) || []).length,
    modelUnavailable: Boolean(after.reviewPanel && after.reviewPanel.modelUnavailable),
  }, null, 2));
  assert.equal(after.mode, 'model');
  assert.equal(after.generation.decision, 'accept', 'a genuinely accepted model report must stay accepted');
  assert.equal(after.reviewPanel.finalDecision, 'accept');
  assert.equal((after.reviewPanel.reviews || []).length, 3, 'its reviews must be preserved');
  assert.notEqual(after.reviewPanel.modelUnavailable, true, 'a model report must never be marked model-unavailable');
} finally {
  await fs.rm(acceptedDir, { recursive: true, force: true });
}

console.log('REASONING_EFFORT_OK');
