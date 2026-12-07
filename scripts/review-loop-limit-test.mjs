/**
 * Demonstrates the unbounded rebuttal loop: every reviewer round stays below
 * the gate, and the run does not stop on its own. We observe, then cancel.
 */
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';

process.env.DSH_SCISIDEBAND_SKIP_EVIDENCE_GATE = '1';

const REPORT_BODY = {
  title: '界面改性对循环寿命的影响：证据综述',
  abstract: '本文围绕界面改性是否提升循环寿命这一问题综合证据。现有证据支持改性层提升容量保持率，但厚度与长循环条件仍缺乏对照。',
  keywords: ['界面改性', '循环寿命'],
  timeline: [],
  sections: [
    { heading: '1. 引言', paragraphs: ['界面改性是提升循环寿命的主要路径，但厚度作用缺少对照[1]。'] },
    { heading: '2. 直接证据', paragraphs: ['改性后 1000 次循环容量保持率达到 82%，未改性对照缺少同条件数据[1]。'] },
    { heading: '3. 证据局限', paragraphs: ['现有证据只覆盖一种厚度，不能外推到全部体系[2]。'] },
  ],
  figures: [],
  tables: [],
  suggestions: [],
  revisionResponse: [],
  references: [],
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function payloadFor(system, prompt, state) {
  if (system.includes('planning editor')) {
    return { thesis: '改性提升循环寿命，但幅度由厚度决定。', themes: [{ title: '直接证据', claim: '改性提升保持率。' }], lineage: [], timeline: [] };
  }
  if (prompt.includes('逐项自审')) {
    return { scores: { review: 7, figures: 7, exploration: 7, feasibility: 7, writing: 7, latex: 7, overall: 7 }, issues: [], summary: '自审通过' };
  }
  if (system.includes('You are Reviewer #')) {
    state.reviewerCalls += 1;
    const match = system.match(/Reviewer #(\d+)/);
    const index = match ? Number(match[1]) : 1;
    return {
      reviewer: index,
      role: ['Technical & Scientific Rigor', 'Research Innovation & Exploration', 'Presentation & Reproducibility'][index - 1],
      overallAssessment: { overallScore: 7.5, recommendation: 'rebuttal', summary: '仍未达标。' },
      scores: { review: 7, figures: 7, exploration: 7, feasibility: 7, writing: 7, latex: 7, overall: 7.5 },
      dimensionNotes: {},
      majorConcerns: [{ location: '§2', problem: '仍缺少对照。', evidence: '无', requiredChange: '补对照。', priority: 'P1' }],
      minorConcerns: [],
      missingResearchOpportunities: [],
      finalRecommendation: '继续修改。',
    };
  }
  if (system.includes('handling reviewer')) {
    return {
      summary: '继续修改。',
      resolved: [],
      carried: [],
      new: [],
      writerBrief: '继续回应 R1-01。',
      ledger: [{ id: 'R1-01', text: '补充对照。', sourceRound: 1, status: 'carried', priority: 'blocking' }],
    };
  }
  if (prompt.includes('请基于以上材料')) {
    state.writerCalls += 1;
    return { ...REPORT_BODY };
  }
  return {};
}

function mockCtx(state) {
  return {
    get(name) {
      if (name === 'llm') {
        return {
          async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
          async listModels() { return [{ id: 'mock-1', name: 'Mock 1' }]; },
          stream(options) {
            const system = String(options.system || '');
            const prompt = String((options.messages && options.messages[0] && options.messages[0].content && options.messages[0].content[0] && options.messages[0].content[0].text) || '');
            const payload = payloadFor(system, prompt, state);
            const text = JSON.stringify(payload);
            return (async function* stream() {
              await delay(20);
              yield { type: 'text-delta', index: 0, text };
              yield { type: 'finish', reason: { kind: 'stop' } };
            })();
          },
        };
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
      if (name === 'web') return { async fetch() { throw new Error('mock web disabled'); } };
      return undefined;
    },
  };
}

async function seedTask(lab) {
  const task = await lab.run('task.create', {
    title: '无界循环演示',
    objective: '演示评审永远不达标时报告生成循环是否会自行停止。',
    currentState: '已有初步证据。',
    field: '材料科学',
  });
  await lab.store.update((draft) => {
    const row = draft.tasks.find((item) => item.id === task.id);
    row.discovery = { at: new Date().toISOString(), total: 20 };
    for (let index = 0; index < 20; index += 1) {
      draft.sources.push({
        id: `src_${index}`, taskId: task.id, title: `Mock ${index}`, authors: 'Mock', year: '2024', venue: 'Mock Journal',
        url: `https://example.org/${index}`, status: 'analyzed',
        analysis: { summary: 'Mock', researchQuestion: 'Mock?', findings: [{ claim: 'Mock', evidence: 'mock', quote: 'mock' }], limitations: ['mock'], relevance: 'high' },
        createdAt: new Date().toISOString(),
      });
    }
    for (let index = 0; index < 24; index += 1) {
      draft.cards.push({ id: `card_${index}`, taskId: task.id, kind: index < 6 ? 'experiment' : 'conclusion', title: `Card ${index}`, claim: 'Mock', sourceId: `src_${index % 20}`, createdAt: new Date().toISOString() });
    }
    for (let index = 0; index < 12; index += 1) {
      draft.extractions.push({ id: `ext_${index}`, taskId: task.id, sourceId: `src_${index % 20}`, label: `m${index}`, value: '1', unit: '%', kind: 'metric', confidence: 'high', createdAt: new Date().toISOString() });
    }
  });
  return task;
}

const state = { writerCalls: 0, reviewerCalls: 0 };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-loop-'));
const lab = new ResearchLab(mockCtx(state), { dataDir: dir });
await lab.ready();
const task = await seedTask(lab);
await lab.run('report.generate', { taskId: task.id });

let snapshot = await lab.run('state.get', {});
let row = snapshot.tasks.find((item) => item.id === task.id);
for (let index = 0; index < 200 && row.reportRun && row.reportRun.status === 'running'; index += 1) {
  await delay(100);
  snapshot = await lab.run('state.get', {});
  row = snapshot.tasks.find((item) => item.id === task.id);
}
const observed = {
  status: row.reportRun && row.reportRun.status,
  stage: row.reportRun && row.reportRun.stage,
  writerCalls: state.writerCalls,
  reviewerCalls: state.reviewerCalls,
};
console.log('OBSERVED_AFTER_LOOP', JSON.stringify(observed, null, 2));
assert.equal(observed.status, 'needs_human', 'run should stop at a bounded state, not run forever');
assert.ok(observed.writerCalls >= 3, 'at least multiple rounds should run before stagnation stop');
assert.ok(observed.reviewerCalls >= 9, 'three reviewers must run per round');

await lab.run('task.delete', { taskId: task.id });
await fs.rm(dir, { recursive: true, force: true });
console.log('LOOP_LIMIT_OK');
