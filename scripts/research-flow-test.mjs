import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';

process.env.DSH_SCISIDEBAND_SKIP_EVIDENCE_GATE = '0';

const reportBody = {
  title: 'GPU Tensor Core 数值机制与误差综述',
  abstract: '数值误差体现为累加路径、舍入格式与故障模型的交互，而不是单纯的位宽排序，这是本文对不同研究的综合分析。',
  keywords: ['GPU', 'numerical computing', 'Tensor Core'],
  sections: [
    { heading: '1. 问题与发展', paragraphs: ['早期浮点累加的数值收益促进了 Tensor Core 的采用；[1][3] 的实验区分了累积路径而非简单位宽。'] },
    { heading: '2. 技术分类', paragraphs: ['不同 MMA 实现的评价必须匹配元操作、舍入、累积顺序与任务约束。'] },
    { heading: '3. 误差研究', paragraphs: ['在固定故障模型与注入位置下，[1] 的分析显示累积误差并非永恒严格单调上升，合成测试需区分。'] },
    { heading: '4. 结论', paragraphs: ['当前研究建议对照实际指令与评价分母，而非直接跨架构比较一个位宽数字。'] },
  ],
  references: [],
  revisionResponse: [],
};

const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sci-research-flow-'));
const calls = [];
function ctx() {
  return {
    get(name) {
      if (name === 'llm') return {
        async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
        async listModels() { return [{ id: 'mock-route', name: 'Mock route' }]; },
        async resolveModelInfo() { return null; },
        stream(options) {
          const system = String(options.system || '');
          calls.push(system.slice(0, 90));
          let output;
          if (system.includes('evidence analyst for a high-impact review')) {
            output = {
              problem: 'evaluation of Tensor Core arithmetic',
              method: 'controlled matrix experiments',
              achievements: ['measured behavior depends on cumulative path'],
              critique: ['small workload limits transfer'],
              cards: [
                { kind: 'experiment', title: 'error growth', claim: 'Measured relative difference', data: { label: 'relative_error', value: '0.01', unit: '%' } },
                { kind: 'conclusion', title: 'Instruction conventions matter', claim: 'Comparisons require one instruction convention and a common denominator.' },
              ],
            };
          } else if (system.includes('planning editor')) {
            output = { thesis: 'different benchmark paths carry different errors', themes: [{ title: '累加路径', claim: '误差取决于数据表示与累积顺序', sourceIndexes: [1] }], timeline: [] };
          } else if (system.includes('self-review')) {
            output = { scores: { review: 8, figures: 8, exploration: 8, feasibility: 8, writing: 8, latex: 8, overall: 8.2 }, issues: [], summary: 'pass' };
          } else if (system.includes('Reviewer #')) {
            const reviewer = Number(system.match(/Reviewer #(\d+)/)?.[1] || 1);
            output = { reviewer, overallAssessment: { overallScore: 8, recommendation: 'accept', summary: 'coverage, evidence and narrative are adequate for this small source base' }, scores: { review: 8, figures: 8, exploration: 8, feasibility: 8, writing: 8, latex: 8, overall: 8 }, dimensionNotes: { review: 'accurate', figures: 'cited', exploration: 'clear', feasibility: 'workable', writing: 'coherent', latex: 'valid' }, majorConcerns: [], minorConcerns: [], missingResearchOpportunities: [], finalRecommendation: 'accept this simulation' };
          } else if (system.includes('handling reviewer') || system.includes('consolidating')) {
            output = { ledger: [], resolved: [], carried: [], new: [], writerBrief: 'no further action' };
          } else if (system.includes('search phrases')) {
            output = { phrases: ['GPU Tensor Core numerical errors'] };
          } else {
            output = reportBody;
          }
          return (async function* () { yield { type: 'text-delta', index: 0, text: JSON.stringify(output) }; yield { type: 'finish', reason: { kind: 'stop' } }; })();
        },
      };
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-route' }) };
      if (name === 'web') return { async fetch({ url }) {
        if (url.includes('crossref')) return {
          statusCode: 200,
          body: {
            kind: 'text',
            content: JSON.stringify({ message: { items: Array.from({ length: 12 }, (_, index) => ({ title: [`Tensor Core accumulation study ${index + 1}`], abstract: 'Tensor Core accumulation controlled experiments describe GPU numeric error and cumulative arithmetic differences in hardware operation and LLM training.', DOI: `10.9999/mock-${index}`, 'is-referenced-by-count': 30, type: 'journal-article', link: [{ URL: 'https://example.org/tensor-core', 'content-type': 'text/html' }] })) } }),
            content: JSON.stringify({ message: { items: Array.from({ length: 12 }, (_, index) => ({ title: [`Tensor Core accumulation study ${index + 1}`], abstract: 'Tensor Core accumulation controlled experiments describe GPU numeric error and cumulative arithmetic differences in hardware operation and LLM training.', DOI: `10.9999/mock-${index}`, 'is-referenced-by-count': 30, type: 'journal-article', link: [{ URL: 'https://example.org/tensor-core', 'content-type': 'text/html' }] })) } }),
          },
        };
        if (url.includes('openalex')) return {
          statusCode: 200,
          body: {
            kind: 'text',
            content: JSON.stringify({ results: [{ title: 'Tensor Core accumulation', doi: 'https://doi.org/10.9999/mock-one', publication_year: 2024, id: 'https://openalex.org/mock-one', abstract_inverted_index: { Tensor: [0], Core: [1], accumulation: [2], limits: [3] }, open_access: { is_oa: true }, best_oa_location: { landing_page_url: 'https://example.org/tensor-core' } }] }),
          },
        };
        if (url.includes('example.org/tensor-core')) return { statusCode: 200, body: { kind: 'text', content: '<html><body><h1>Tensor Core accumulation experiments</h1><p>' + 'A measured numeric method experiment describes conditions and limits. '.repeat(30) + '</p></body></html>' } };
        if (url.includes('export.arxiv')) return { statusCode: 200, body: { kind: 'text', content: '<feed />' } };
        if (url.includes('doaj')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ results: [] }) } };
        if (url.includes('semanticscholar')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ data: [] }) } };
        throw new Error('unexpected URL in isolated mock retrieval');
      } };
      return undefined;
    },
  };
}

const lab = new ResearchLab(ctx(), { dataDir: directory });
await lab.ready();
const started = await lab.run('research.start', { domain: 'GPU Architecture and Numerical Computing', researchQuestions: 'Tensor Core 如何累加？\n数值误差如何影响训练和推理？' });
assert.ok(started.job.id.startsWith('rjob_'));
const duplicate = (await Promise.all([
  lab.run('research.start', { domain: 'GPU Architecture and Numerical Computing', researchQuestions: 'Tensor Core 如何累加？\n数值误差如何影响训练和推理？' }),
  lab.run('research.start', { domain: 'GPU Architecture and Numerical Computing', researchQuestions: 'Tensor Core 如何累加？\n数值误差如何影响训练和推理？' }),
]))[1];
assert.equal(duplicate.job.id, started.job.id);

let current;
for (let i = 0; i < 300; i += 1) {
  current = await lab.run('research.get', { taskId: started.task.id });
  if (current.status === 'failed' || current.status === 'needs_human') {
    throw new Error(`Research job stopped during test: ${current.stage}: ${(current.blockers || []).join('; ')}`);
  }
  if (current.status !== 'running') break;
  await new Promise((resolve) => setTimeout(resolve, 50));
}
assert.ok(current, 'research job exists');
// Full trace is kept in the ResearchJob records, not inflated into test output.
const resolvedReport = current.reports[0];
assert.equal(resolvedReport.qa.ok, true);
if (current.status !== 'done') console.log('STATUS', current.status, current.progress, current.blockers, current.reports.length);
assert.equal(current.status, 'done');
assert.equal(current.progress.decision, 'accept');
assert.equal(current.progress.analyzed > 0, true);
assert.equal(current.reports.length, 1);
assert.equal(current.gate.finalPublicationAudit.pass, true);
assert.ok(calls.some((text) => text.includes('You are Reviewer #', 0)));
assert.equal(current.plan.questions.length, 2);

const exported = await lab.run('research.export', { taskId: started.task.id });
const md = await fs.readFile(exported.markdown, 'utf8');
assert.ok(md.includes('GPU Tensor Core'));
assert.ok(exported.pdf);
const pdfBytes = await fs.stat(exported.pdf);
assert.ok(pdfBytes.size > 4000);
const bib = await fs.readFile(exported.bibliography || '', 'utf8');
assert.ok(bib.includes('@'));
const registry = JSON.parse(await fs.readFile(exported.metadata, 'utf8'));
assert.equal(registry.length, 13);
assert.equal(registry.every((row) => row.readingStatus === 'critical_analysis_completed'), true);
const claimJson = JSON.parse(await fs.readFile(exported.claims, 'utf8'));
assert.equal(claimJson.length, 26);
assert.ok(claimJson.every((claim) => claim.source.paperId));
if (!exported.docxError) {
  assert.ok(exported.docx);
  const docxBytes = await fs.readFile(exported.docx);
  assert.equal(docxBytes.subarray(0, 2).toString(), 'PK');
  assert.ok(docxBytes.length > 1024);
}

await lab.run('task.delete', { taskId: started.task.id });
await fs.rm(directory, { recursive: true, force: true });
console.log(JSON.stringify({ ok: true, id: current.id, status: current.status, analyzed: current.progress.analyzed, questions: current.plan.questions.length, reviewerCalled: true, blockers: current.blockers }, null, 2));
