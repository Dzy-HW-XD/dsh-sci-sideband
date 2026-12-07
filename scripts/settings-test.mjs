import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';

const ctx = {
  get(name) {
    if (name === 'llm') {
      return {
        async listConfigurableProviders() { return [{ provider: 'mock', displayName: 'Mock' }]; },
        async listModels(provider) { return provider === 'mock' ? [{ id: 'mock-1', name: 'Mock 1' }] : []; },
        async resolveModelInfo() { return null; },
        async status() { return { available: true }; },
      };
    }
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock', model: 'mock-1' }) };
    return undefined;
  },
};

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'settings-test-'));
const lab = new ResearchLab(ctx, { dataDir: dir });
await lab.ready();
const initial = await lab.run('settings.get', {});
assert.ok(initial.settings.channels.length > 0);
assert.equal(initial.providers[0].provider, 'mock');
assert.deepEqual(initial.models.mock.map((row) => row.id), ['mock-1']);

const updated = await lab.run('settings.update', {
  channels: ['arxiv', 'openalex'],
  autoScan: false,
  scanHours: 72,
  model: { provider: 'mock', model: 'mock-1', reasoningEffort: 'low' },
});
assert.deepEqual(updated.settings.channels, ['arxiv', 'openalex']);
assert.equal(updated.settings.autoScan, false);
assert.equal(updated.settings.scanHours, 72);
assert.equal(updated.settings.model.provider, 'mock');
assert.equal(updated.settings.model.model, 'mock-1');

const task = await lab.run('task.create', {
  title: '全局设置测试',
  objective: '验证全局模型与发现设置会应用到新项目。',
});
assert.deepEqual(task.channels, ['arxiv', 'openalex']);
assert.equal(task.autoScan, false);
assert.equal(task.scanHours, 72);

const snapshot = await lab.run('state.get', {});
assert.equal(snapshot.settings.model.model, 'mock-1');
assert.equal(snapshot.llm.source, 'settings');

await lab.run('task.delete', { taskId: task.id });
await fs.rm(dir, { recursive: true, force: true });
console.log(JSON.stringify({
  ok: true,
  providers: initial.providers.map((row) => row.provider),
  model: updated.settings.model,
  channels: updated.settings.channels,
  taskDefaultsApplied: true,
}, null, 2));
