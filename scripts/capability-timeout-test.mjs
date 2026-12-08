import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { llmComplete } from '../lib/analysis.js';

const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sci-capability-timeout-'));
const state = {
  tasks: [],
  sources: [],
  topics: [],
  extractions: [],
  cards: [],
  reports: [],
  suggestions: [],
  settings: { channels: [], autoScan: false, scanHours: 24, model: {} },
  jobs: {},
};
const lab = {
  pickService(name) {
    if (name === 'llm') return {
      resolveModelInfo() { return new Promise(() => {}); },
      stream() {
        return (async function* () {
          yield { type: 'text-delta', text: '{"phrases":["topic"]}', index: 0 };
          yield { type: 'finish', reason: { kind: 'stop' } };
        })();
      },
    };
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'slow', model: 'unknown' }) };
    return undefined;
  },
  dir: directory,
  state() { return state; },
};
try {
  const startedAt = Date.now();
  const result = await llmComplete(lab, { prompt: 'Topic', maxTokens: 100, retryMaxTokens: false });
  const elapsed = Date.now() - startedAt;
  assert.ok(result.text.includes('topic'));
  assert.ok(elapsed >= 7500, `waited only ${elapsed}ms: timeout was not measured`);
  assert.ok(elapsed < 20000, `ignored AbortSignal still left the capability lookup unbounded: ${elapsed}ms`);
  console.log(JSON.stringify({ ok: true, elapsedMs: elapsed, compatibleProviderNoSignalSupported: true }, null, 2));
} finally {
  await fs.rm(directory, { force: true, recursive: true });
}
