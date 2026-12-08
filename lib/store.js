import { promises as fs } from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { nowIso } from './util.js';

export const STORE_VERSION = 4;

export function defaultDataDir() {
  const override = process.env.DSH_SCI_SIDEBAND_DATA;
  if (override && override.trim()) return path.resolve(override.trim());
  const home = process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : path.join(os.homedir(), '.dsh');
  return path.join(home, 'sci-sideband');
}

export function emptyState() {
  const at = nowIso();
  return {
    version: STORE_VERSION,
    createdAt: at,
    updatedAt: at,
    tasks: [],
    topics: [],
    sources: [],
    extractions: [],
    reports: [],
    suggestions: [],
    cards: [],
    settings: {
      channels: [],
      autoScan: true,
      scanHours: 24,
      model: {
        provider: '',
        model: '',
        reasoningEffort: '',
      },
    },
    router: {
      enabled: true,
      status: 'idle',
      lastTickAt: null,
      lastRunAt: null,
      taskId: null,
      message: '',
    },
    jobs: {},
  };
}

function array(value) {
  return Array.isArray(value) ? value : [];
}

/** Bring older or hand-edited files to the current shape without losing fields. */
function migrate(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  return {
    ...base,
    ...raw,
    version: STORE_VERSION,
    tasks: array(raw.tasks),
    topics: array(raw.topics),
    sources: array(raw.sources),
    extractions: array(raw.extractions),
    reports: array(raw.reports),
    suggestions: array(raw.suggestions),
    cards: array(raw.cards),
    settings: raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings)
      ? { ...base.settings, ...raw.settings, model: { ...base.settings.model, ...(raw.settings.model || {}) } }
      : base.settings,
    router: raw.router && typeof raw.router === 'object' && !Array.isArray(raw.router) ? raw.router : base.router,
    jobs: raw.jobs && typeof raw.jobs === 'object' && !Array.isArray(raw.jobs) ? raw.jobs : {},
  };
}

export class Store {
  constructor(directory) {
    this.dir = directory;
    this.file = path.join(directory, 'data.json');
    this.taskStateDir = path.join(directory, 'task-state');
    this.state = null;
    this.chain = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dir, { recursive: true });
    let raw = null;
    try {
      raw = JSON.parse(await fs.readFile(this.file, 'utf8'));
    } catch (error) {
      if (error && error.code !== 'ENOENT') {
        const aside = `${this.file}.corrupt-${Date.now()}`;
        try {
          await fs.rename(this.file, aside);
          console.warn(`[sci-sideband] store is unreadable, moved to ${aside}: ${error.message}`);
        } catch {
          /* keep the original file; a fresh in-memory state still lets the panel open */
        }
      }
    }
    this.state = raw ? migrate(raw) : emptyState();
    await this.#restoreTaskSnapshots();
    if (!raw) await this.#write(this.state);
    return this.state;
  }

  getState() {
    return this.state;
  }

  async idle() {
    await this.chain;
  }

  /**
   * Serialize mutations: each caller gets a private draft, and later callers see
   * the result of earlier commits. A rejected mutation never poisons the queue.
   */
  async update(mutator) {
    const run = async () => {
      const draft = structuredClone(this.state);
      mutator(draft);
      draft.version = STORE_VERSION;
      draft.updatedAt = nowIso();
      await this.#write(draft);
      this.state = draft;
      return draft;
    };
    const task = this.chain.then(run, run);
    this.chain = task.catch(() => {});
    return task;
  }

  #taskSnapshotFile(taskId) {
    // Hash, not interpolate, the external id: never create paths from user text.
    const name = crypto.createHash('sha256').update(String(taskId)).digest('hex').slice(0, 32);
    return path.join(this.taskStateDir, `${name}.json`);
  }

  async #restoreTaskSnapshots() {
    let files = [];
    try {
      files = await fs.readdir(this.taskStateDir);
    } catch {
      return;
    }
    const tasks = new Map(this.state.tasks.map((task) => [task.id, task]));
    let latestUpdatedAt = this.state.updatedAt;
    const restoredIds = new Set();
    for (const filename of files.sort()) {
      if (!/^[a-f0-9]{32}\.json$/.test(filename)) continue;
      try {
        const record = JSON.parse(await fs.readFile(path.join(this.taskStateDir, filename), 'utf8'));
        if (record?.kind !== 'task-snapshot' || record.format !== 1 || typeof record.taskId !== 'string' || !tasks.has(record.taskId)) continue;
        if (typeof record.updatedAt !== 'string' || !Number.isFinite(Date.parse(record.updatedAt))) continue;
        if (this.#taskSnapshotFile(record.taskId) !== path.join(this.taskStateDir, filename)) continue;
        const task = record.task;
        if (task && typeof task === 'object' && !Array.isArray(task) && task.id === record.taskId) {
          tasks.set(record.taskId, { ...tasks.get(record.taskId), ...task });
          restoredIds.add(record.taskId);
          latestUpdatedAt = record.updatedAt > latestUpdatedAt ? record.updatedAt : latestUpdatedAt;
        }
      } catch (error) {
        console.warn(`[sci-sideband] task snapshot retained but could not be read: ${error.message}`);
      }
    }
    if (latestUpdatedAt) this.state = { ...this.state, updatedAt: latestUpdatedAt, tasks: this.state.tasks.map((task) => tasks.get(task.id)) };
  }

  /** Serialize small task-progress writes with the main store updates.
   * This avoids re-cloning/re-writing every raw paper and review-history entry
   * for an operational status change. The main document remains the canonical
   * record, and the newest per-task snapshot is reapplied at startup.
   */
  async updateTask(taskId, mutator) {
    const run = async () => {
      const index = this.state.tasks.findIndex((task) => task.id === taskId);
      if (index < 0) return false;
      const task = structuredClone(this.state.tasks[index]);
      await mutator(task);
      const snapshotAt = nowIso();
      const snapshot = { kind: 'task-snapshot', format: 1, taskId, task, updatedAt: snapshotAt };
      const payload = `${JSON.stringify(snapshot, null, 2)}\n`;
      await fs.mkdir(this.taskStateDir, { recursive: true });
      const file = this.#taskSnapshotFile(taskId);
      const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
      let renamed = false;
      for (let attempt = 1; attempt <= 8; attempt += 1) {
        try {
          await fs.writeFile(temp, payload, 'utf8');
          await fs.rename(temp, file);
          renamed = true;
          break;
        } catch (error) {
          if (!['EPERM', 'EBUSY', 'EACCES', 'EEXIST'].includes(error?.code) || attempt === 8) {
            await fs.rm(temp, { force: true }).catch(() => {});
            throw error;
          }
          await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
        }
      }
      if (!renamed) throw new Error('无法保存任务状态。');
      const tasks = this.state.tasks.slice();
      tasks[index] = task;
      this.state = { ...this.state, updatedAt: snapshotAt, tasks };
      return true;
    };
    const task = this.chain.then(run, run);
    this.chain = task.catch(() => {});
    return task;
  }

  async deleteTaskSnapshot(taskId) {
    const run = async () => {
      await fs.rm(this.#taskSnapshotFile(taskId), { force: true });
    };
    const task = this.chain.then(run, run);
    this.chain = task.catch(() => {});
    return task;
  }

  async #write(next) {
    const data = `${JSON.stringify(next, null, 2)}\n`;
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    let lastError = null;
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      try {
        await fs.writeFile(tmp, data, 'utf8');
        await fs.rename(tmp, this.file);
        return;
      } catch (error) {
        lastError = error;
        const code = error && error.code;
        if (!['EPERM', 'EBUSY', 'EACCES', 'EEXIST'].includes(code) || attempt === 8) break;
        await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
      }
    }
    // On Windows an antivirus/indexer can keep data.json briefly locked.
    // Keep the store usable instead of crashing the whole sideband.
    try {
      await fs.writeFile(this.file, data, 'utf8');
      await fs.rm(tmp, { force: true }).catch(() => {});
      return;
    } catch (fallbackError) {
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw lastError || fallbackError;
    }
  }
}
