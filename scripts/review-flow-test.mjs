/**
 * Independent end-to-end simulation of the 3-reviewer quality gate.
 * This test is NOT part of the plugin; it lives under .work/session-test and
 * exercises the real ResearchLab #runReport loop with a mock LLM.
 *
 * Scenario A (happy path): round 1 -> one reviewer below gate -> rebuttal ->
 * writer revision with point-by-point response -> round 2 -> accept.
 * Scenario B (reviewer failure): one reviewer LLM call fails -> observe gate.
 * Scenario C: self-review LLM failure -> observe fallback.
 */
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';
import { selfReviewDraft } from '../lib/analysis.js';

process.env.DSH_SCISIDEBAND_SKIP_EVIDENCE_GATE = '1';

const REPORT_BODY = {
  title: '界面改性对固态电解质循环寿命的影响：证据综述',
  abstract:
    '本文围绕界面改性是否提升固态电解质循环寿命这一研究问题，综合直接测量与相邻证据。现有证据支持改性层能够提升容量保持率，但厚度与长循环条件仍缺乏对照；该判断只有在不同厚度、相同测试条件下的复现实验后才能被推翻。',
  keywords: ['固态电解质', '界面改性', '循环寿命', '证据综合'],
  timeline: [],
  sections: [
    { heading: '1. 引言', paragraphs: ['界面改性是提升固态电解质循环寿命的主要技术路径，但现有研究对改性层厚度的作用仍缺少对照[1]。'] },
    { heading: '2. 直接证据', paragraphs: ['在 1000 次循环后，改性界面的容量保持率达到 82%，而未改性对照缺少同条件数据[1]。'] },
    { heading: '3. 证据局限', paragraphs: ['现有证据只覆盖一种改性层厚度，且缺少长循环与倍率交叉条件，因此不能外推到全部界面体系[2]。'] },
    { heading: '4. 结论', paragraphs: ['在本文可核验范围内，界面改性对循环寿命的正向作用有直接证据支持，但剂量与长期稳定性仍是空白[1]。'] },
  ],
  figures: [],
  tables: [],
  suggestions: [{ title: '厚度梯度复现实验', gap: '现有报道只覆盖单一厚度', proposal: '设置三种改性层厚度并统一测试条件', minimalExecution: '同批样品完成 1000 次循环' }],
  revisionResponse: [],
  references: [],
};

function makePlan() {
  return {
    thesis: '界面改性提升循环寿命，但作用幅度由改性层厚度与测试条件共同决定。',
    lineage: [],
    themes: [
      { title: '界面改性直接证据', claim: '改性界面提高容量保持率，但缺少同条件对照。' },
      { title: '证据局限', claim: '单一厚度与短循环限制了外推。' },
    ],
    timeline: [],
    tension: '厚度与长循环条件下的证据冲突。',
  };
}

function reviewerPayload(index, round) {
  const low = round === 1 && index === 1;
  const base = {
    reviewer: index,
    role: ['Technical & Scientific Rigor', 'Research Innovation & Exploration', 'Presentation & Reproducibility'][index - 1],
    overallAssessment: {
      overallScore: low ? 7.5 : 8.3,
      recommendation: low ? 'rebuttal' : 'accept',
      summary: low ? '技术证据基本成立，但缺少同条件对照与厚度梯度，不能接受。' : '当前版本达到发表门槛。',
    },
    scores: {
      review: low ? 7 : 8,
      figures: low ? 7 : 8,
      exploration: low ? 7 : 8,
      feasibility: low ? 7 : 8,
      writing: low ? 7 : 8,
      latex: low ? 7 : 8,
      overall: low ? 7.5 : 8.3,
    },
    dimensionNotes: {
      review: low ? '缺少同条件对照' : '论证完整',
      figures: low ? '图表解释力不足' : '图表清晰',
      exploration: low ? '研究空白识别一般' : '研究空白明确',
      feasibility: low ? '实验设计不够具体' : '可执行',
      writing: low ? '叙事基本清楚' : '叙事成熟',
      latex: low ? '交叉引用需核对' : '格式规范',
    },
    majorConcerns: low
      ? [{ location: '§2 p1 / 表1', problem: '缺少同条件未改性对照，82% 保持率无法归因于界面改性。', evidence: '§2 仅报告改性样品数据。', requiredChange: '补充同批次未改性对照，并报告样本量与不确定性。', priority: 'P1' }]
      : [],
    minorConcerns: low ? ['部分术语首次出现未解释。'] : [],
    missingResearchOpportunities: low ? ['厚度梯度的剂量效应尚未被研究。'] : [],
    finalRecommendation: low
      ? '下一轮必须补充同条件对照与厚度梯度，否则不能 accept。SECRET-R' + index
      : '接受。SECRET-R' + index,
  };
  return base;
}

function makeReviewerFailure(index) {
  return new Error(`mock reviewer ${index} unavailable`);
}

function createMockLlm(state) {
  return {
    async listConfigurableProviders() {
      return [{ provider: 'mock', displayName: 'Mock' }];
    },
    async listModels() {
      return [{ id: 'mock-1', name: 'Mock 1' }];
    },
    stream(options) {
      const system = String(options.system || '');
      const prompt = String((options.messages && options.messages[0] && options.messages[0].content && options.messages[0].content[0] && options.messages[0].content[0].text) || '');
      let payload;
      if (system.includes('planning editor')) {
        payload = makePlan();
      } else if (prompt.includes('逐项自审')) {
        if (state.failSelfReview) throw new Error('mock self-review unavailable');
        payload = {
          scores: { review: 8, figures: 8, exploration: 8, feasibility: 8, writing: 8, latex: 8, overall: 8.2 },
          issues: [],
          summary: '六维自审通过。',
        };
        state.selfReviewPrompts.push(prompt);
      } else if (system.includes('You are Reviewer #')) {
        const match = system.match(/Reviewer #(\d+)/);
        const index = match ? Number(match[1]) : 0;
        const round = state.writerCalls;
        state.reviewerPrompts.push({ index, round, text: prompt });
        if (state.failReviewerIndex === index) throw makeReviewerFailure(index);
        payload = reviewerPayload(index, round);
        state.reviewerMarkers.push({ index, round, marker: `SECRET-R${index}` });
      } else if (system.includes('handling reviewer')) {
        payload = {
          summary: '本轮意见已合并；R1-01 仍需补充同条件对照。',
          resolved: [],
          carried: [],
          new: [],
          writerBrief: '必须逐条回应 R1-01：补充同批次未改性对照、样本量与不确定性，并在 revisionResponse 中给出修改位置。',
          ledger: [{ id: 'R1-01', text: '补充同条件未改性对照与厚度梯度。', sourceRound: 1, status: 'carried', priority: 'blocking' }],
        };
        state.synthPrompts.push(prompt);
      } else if (prompt.includes('请基于以上材料')) {
        state.writerCalls += 1;
        state.writerPrompts.push(prompt);
        payload = JSON.parse(JSON.stringify(REPORT_BODY));
        if (state.writerCalls > 1) {
          payload.revisionResponse = [
            { issueId: 'R1-01', action: 'fixed', location: '§2 p1 / 表1', result: '补充了同批次未改性对照、样本量与不确定性。' },
          ];
        }
      } else {
        payload = {};
      }
      const text = JSON.stringify(payload);
      return (async function* stream() {
        await new Promise((resolve) => setTimeout(resolve, 0));
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

function mockCtx(state) {
  return {
    get(name) {
      if (name === 'llm') return createMockLlm(state);
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
      if (name === 'web') {
        return {
          async fetch() {
            throw new Error('mock web disabled');
          },
        };
      }
      return undefined;
    },
  };
}

async function seedTask(lab) {
  const task = await lab.run('task.create', {
    title: '界面改性对固态电解质循环寿命的影响',
    objective: '评估界面改性对固态电解质循环寿命的影响，并识别剂量与长循环条件的证据空白。',
    currentState: '已有 1000 次循环保持率 82% 的报道，但缺少同条件对照与厚度梯度。',
    field: '材料科学',
  });
  await lab.store.update((draft) => {
    const row = draft.tasks.find((item) => item.id === task.id);
    row.discovery = { at: new Date().toISOString(), total: 20, imported: 20 };
    for (let index = 0; index < 20; index += 1) {
      draft.sources.push({
        id: `src_${index}`,
        taskId: task.id,
        title: `Mock solid electrolyte study ${index}`,
        authors: 'Mock, A.',
        year: String(2020 + (index % 5)),
        venue: 'Journal of Mock Materials',
        url: `https://example.org/paper-${index}`,
        doi: `10.1000/mock-${index}`,
        type: 'paper',
        status: 'analyzed',
        analysis: {
          summary: `Mock analysis ${index}: interface modification raises capacity retention, but conditions differ.`,
          researchQuestion: 'Does interface modification improve cycle life?',
          methods: ['coating'],
          findings: [{ claim: `Retention ${80 + (index % 5)}% after 1000 cycles`, evidence: 'measured', quote: 'retention' }],
          limitations: ['single thickness'],
          relevance: 'high',
          relevanceNote: 'directly relevant',
          topics: ['interface'],
        },
        createdAt: new Date().toISOString(),
      });
    }
    for (let index = 0; index < 24; index += 1) {
      draft.cards.push({
        id: `card_${index}`,
        taskId: task.id,
        kind: index < 6 ? 'experiment' : 'conclusion',
        title: `Mock card ${index}`,
        claim: `Mock claim ${index}`,
        theme: 'interface',
        sourceId: `src_${index % 20}`,
        sourceTitle: `Mock solid electrolyte study ${index % 20}`,
        createdAt: new Date().toISOString(),
      });
    }
    for (let index = 0; index < 12; index += 1) {
      draft.extractions.push({
        id: `ext_${index}`,
        taskId: task.id,
        sourceId: `src_${index % 20}`,
        label: `retention_${index}`,
        value: String(80 + (index % 5)),
        unit: '%',
        kind: 'metric',
        confidence: 'high',
        createdAt: new Date().toISOString(),
      });
    }
  });
  return task;
}

async function waitReport(lab, taskId, timeoutMs = 60000) {
  const started = Date.now();
  for (;;) {
    const snapshot = await lab.run('state.get', {});
    const task = snapshot.tasks.find((row) => row.id === taskId);
    const run = task && task.reportRun;
    if (run && run.status !== 'running') return { task, run, snapshot };
    if (Date.now() - started > timeoutMs) {
      await lab.run('report.cancel', { taskId });
      throw new Error(`report run timeout: ${JSON.stringify(run)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function scenarioHappyPath() {
  const state = { writerCalls: 0, writerPrompts: [], reviewerPrompts: [], reviewerMarkers: [], selfReviewPrompts: [], synthPrompts: [], failReviewerIndex: null, failSelfReview: false };
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-flow-'));
  const lab = new ResearchLab(mockCtx(state), { dataDir: dir });
  await lab.ready();
  const task = await seedTask(lab);

  const started = await lab.run('report.generate', { taskId: task.id });
  assert.equal(started.status, 'running');
  const { task: finishedTask, run, snapshot } = await waitReport(lab, task.id);

  const report = snapshot.reports.find((row) => row.taskId === task.id);
  const history = report.generationHistory || (report.generation && report.generation.history) || [];
  const panel = report.reviewPanel || {};

  const checks = {
    runStatus: run.status,
    runDecision: run.decision,
    runStage: run.stage,
    reportRounds: history.length,
    finalReviews: (panel.reviews || []).length,
    gateAccepted: panel.gate && panel.gate.accepted,
    gateMinDimension: panel.gate && panel.gate.minDimension,
    writerCalls: state.writerCalls,
    selfReviewCalls: state.selfReviewPrompts.length,
    synthCalls: state.synthPrompts.length,
    revisionResponse: report.revisionResponse,
    firstRoundDecision: history[0] && history[0].decision,
    secondRoundDecision: history[1] && history[1].decision,
  };
  console.log('SCENARIO A', JSON.stringify(checks, null, 2));

  assert.equal(run.status, 'done');
  assert.equal(run.decision, 'accept');
  assert.equal(history.length, 2, 'expected rebuttal round then accept round');
  assert.equal(checks.firstRoundDecision, 'rebuttal');
  assert.equal(checks.secondRoundDecision, 'accept');
  assert.equal(checks.finalReviews, 3);
  assert.equal(checks.gateAccepted, true);
  assert.equal(state.writerCalls, 2);
  assert.equal(state.selfReviewPrompts.length, 2);
  assert.equal(state.synthPrompts.length, 1);
  assert.ok(report.revisionResponse.some((row) => row.issueId === 'R1-01'), 'point-by-point response must be stored');

  // Independence: no reviewer prompt may contain another reviewer's marker.
  for (const prompt of state.reviewerPrompts) {
    for (const marker of state.reviewerMarkers) {
      if (marker.index !== prompt.index) {
        assert.ok(!prompt.text.includes(marker.marker), `Reviewer ${prompt.index} prompt leaked Reviewer ${marker.index} marker`);
      }
    }
  }
  // Round 2 reviewer prompt must see the point-by-point response.
  const round2 = state.reviewerPrompts.filter((row) => row.round === 2);
  assert.equal(round2.length, 3);
  assert.ok(round2.every((row) => row.text.includes('R1-01')), 'round-2 reviewers must see the point-by-point response');

  await lab.run('task.delete', { taskId: task.id });
  return { lab, state, dir };
}

async function scenarioReviewerFailure() {
  const state = { writerCalls: 0, writerPrompts: [], reviewerPrompts: [], reviewerMarkers: [], selfReviewPrompts: [], synthPrompts: [], failReviewerIndex: 2, failSelfReview: false };
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-fail-'));
  const lab = new ResearchLab(mockCtx(state), { dataDir: dir });
  await lab.ready();
  const task = await seedTask(lab);
  await lab.run('report.generate', { taskId: task.id });
  const { run, snapshot } = await waitReport(lab, task.id, 60000);
  const report = snapshot.reports.find((row) => row.taskId === task.id);
  const reviews = (report.reviewPanel && report.reviewPanel.reviews) || [];
  const result = {
    runStatus: run.status,
    runStage: run.stage,
    runDecision: run.decision,
    reviewer2Error: Boolean(reviews[1] && reviews[1].reviewerError),
    reviewer2Decision: reviews[1] && reviews[1].decision,
  };
  console.log('SCENARIO B', JSON.stringify(result, null, 2));
  assert.equal(result.runStatus, 'needs_human', 'an unavailable reviewer is not an academic rejection');
  assert.equal(result.reviewer2Error, true, 'the second transport failure is retained');
  assert.equal(result.reviewer2Decision, 'abstain', 'a transport failure is abstention, not reject');
  await lab.run('task.delete', { taskId: task.id });
  return result;
}

async function scenarioSelfReviewFallback() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-self-'));
  const lab = new ResearchLab({
    get(name) {
      if (name === 'llm') {
        return {
          async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
          async listModels() { return [{ id: 'mock-1', name: 'Mock 1' }]; },
          stream() {
            throw new Error('mock self-review model down');
          },
        };
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
      return undefined;
    },
  }, { dataDir: dir });
  await lab.ready();
  const task = await lab.run('task.create', { title: '测试自审失败回退', objective: '测试 Writer 自审模型不可用时的回退行为。' });
  const result = await selfReviewDraft(lab, task, REPORT_BODY, { ok: true });
  console.log('SCENARIO C', JSON.stringify({ ready: result.ready, mode: result.mode, summary: result.summary }, null, 2));
  await lab.run('task.delete', { taskId: task.id });
  return result;
}

const a = await scenarioHappyPath();
const b = await scenarioReviewerFailure();
const c = await scenarioSelfReviewFallback();

console.log('SUMMARY', JSON.stringify({
  happyPath: { run: a.state ? 'ok' : 'ok' },
  reviewerFailure: b,
  selfReviewFallback: { ready: c.ready, mode: c.mode },
}, null, 2));
