import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';

const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sci-pipeline-scope-'));
const lab = new ResearchLab({
  get(name) {
    if (name === 'llm') return {
      async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
      async listModels() { return [{ id: 'mock-1', name: 'Mock' }]; },
      async resolveModelInfo() { return null; },
      stream() { throw new Error('mock model unavailable'); },
    };
    if (name === 'web') return {
      async fetch({ url }) {
        if (url.includes('crossref')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ message: { items: [] } }) } };
        if (url.includes('openalex')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ results: [] }) } };
        if (url.includes('europepmc')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ resultList: { result: [] } }) } };
        if (url.includes('semanticscholar')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ data: [] }) } };
        if (url.includes('doaj')) return { statusCode: 200, body: { kind: 'text', content: JSON.stringify({ results: [] }) } };
        if (url.includes('arxiv')) return { statusCode: 200, body: { kind: 'text', content: '<feed />' } };
        throw new Error(`uncontrolled web URL ${url}`);
      },
    };
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
    return undefined;
  },
}, { dataDir: directory });
try {
  await lab.ready();
  const task = await lab.run('task.create', { title: 'Pipeline scope regression', objective: 'A test of ingest without a writer stage.' });
  const started = await lab.run('pipeline.start', { taskId: task.id, mode: 'ingest' });
  assert.equal(started.status, 'running');
  let state;
  for (let retry = 0; retry < 200; retry += 1) {
    state = await lab.run('state.get', {});
    const run = state.tasks[0]?.pipeline;
    if (run?.status !== 'running') break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const run = state.tasks[0].pipeline;
  console.log('PIPELINE_DIAGNOSTIC', run, state.jobs);
  assert.equal(run.mode, 'ingest');
  assert.equal(run.status, 'needs_human');
  assert.equal(run.stage, 'reviewer-unavailable');
  assert.equal(run.stages.some((row) => row.stage === 'writer'), false);
  assert.ok(run.message.includes('mock model unavailable'), 'real review unavailability must remain visible');
  assert.notEqual(run.error, 'evidenceReview is not defined');
  console.log(JSON.stringify({ ok: true, status: run.status, stage: run.stage, message: run.message }, null, 2));
} finally {
  await fs.rm(directory, { force: true, recursive: true });
}
