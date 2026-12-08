import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { listSkills, checkSkills, setSkillEnabled, addSkill, deleteSkill } from './skills.js';
import { Store, defaultDataDir } from './store.js';
import { ResearchOrchestrator } from './research-orchestrator.js';
import { renderLatexReport } from './latex.js';
import { compileLatexPdf } from './pdf.js';
import {
  analyzeSource,
  composeReport,
  repairReportContent,
  auditReport,
  reportMarkdown,
  assessEvidenceReadiness,
  agentBlueprint,
  composeSuggestions,
  fetchSourceContent,
  llmStatus,
  listModelRoutes,
  reviewArtifact,
  reviewWriterDraft,
  reviewWriterDraftAs,
  selfReviewDraft,
  synthesizeRevisionPlan,
  arbitrateReviews,
  REVIEWER_ROLES,
  reviewFigureCards,
  normalizeCards,
  extractFigureCards,
} from './analysis.js';
import {
  DEFAULT_CHANNEL_IDS,
  candidateKey,
  candidateKeys,
  channelCatalog,
  discoverSources,
  findCitationNeighbors,
  normalizeChannels,
  normalizeDoi,
  sourceKey,
} from './discovery.js';
import {
  asString,
  newId,
  normalizeConfidence,
  nowIso,
  oneOf,
  truncate,
} from './util.js';

const SOURCE_TYPES = ['paper', 'preprint', 'report', 'dataset', 'project', 'patent', 'blog', 'other'];
const TASK_STATUS = ['active', 'paused', 'done'];
const TOPIC_STATUS = ['open', 'focus', 'done'];
const JOB_ERRORS_MAX = 30;

function figureAssetFor(card, assets, index) {
  if (!Array.isArray(assets) || !assets.length) return null;
  const text = `${card.title || ''} ${(card.figure && card.figure.caption) || ''} ${card.claim || ''}`.toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const asset of assets) {
    const haystack = `${asset.caption || ''} ${asset.alt || ''}`.toLowerCase();
    if (!haystack.trim()) continue;
    let score = 0;
    for (const token of haystack.split(/[^a-z0-9\u4e00-\u9fff]+/u)) {
      if (token.length >= 3 && text.includes(token)) score += 1;
    }
    if (score > bestScore) {
      best = asset;
      bestScore = score;
    }
  }
  return best || assets[index] || null;
}


function isCancelledError(error) {
  return Boolean(error && (error.cancelled || error.code === 'ABORT_ERR' || /报告生成已取消/.test(errorMessage(error))));
}

function errorMessage(error) {
  return String((error && error.message) || error || '未知错误');
}

const LEGACY_FALLBACK_MESSAGE = '历史证据拼装稿：模型不可用，未经过评审。';

/** Decisions that only a real reviewer round may produce. */
const REVIEW_VERDICTS = ['accept', 'reject', 'rebuttal'];

/**
 * The cause behind an evidence-assembly draft, without the
 * "模型生成失败，已退回证据拼装：" prefix that `report.note` already carries.
 */
function fallbackReason(report) {
  const raw = asString(report && report.note, 2000) || '模型不可用';
  return raw.replace(/^模型生成失败[，,]\s*已退回证据拼装[：:]\s*/u, '').trim() || raw;
}

function writerUnavailableMessage(report) {
  return `模型生成失败，未进入评审：${fallbackReason(report)}`;
}

/**
 * The message a run must carry when reviewers could not answer (F8). It has to say
 * "the model is unavailable" out loud, because the same `needs_human` status also
 * covers "the paper did not reach the bar" — and those are opposite situations for
 * the user.
 *
 * `notAttempted` lists the reviewers that were skipped once the panel could no
 * longer reach a decision. Saying they "failed to return a result" would be a lie:
 * they were never called (G2).
 */
function reviewerUnavailableMessage(indices, reason, notAttempted = []) {
  const list = (Array.isArray(indices) ? indices : []);
  const skipped = new Set((Array.isArray(notAttempted) ? notAttempted : []).map((value) => Number(value)));
  const failed = list.filter((index) => !skipped.has(Number(index)));
  const missing = list.filter((index) => skipped.has(Number(index)));
  const detail = asString(reason, 300);
  const parts = [];
  if (failed.length) {
    parts.push(
      `Reviewer ${failed.map((index) => `#${index}`).join('、')} 未能返回评审结果${detail ? `（${detail}）` : ''}`,
    );
  }
  if (missing.length) {
    parts.push(`Reviewer ${missing.map((index) => `#${index}`).join('、')} 未调用`);
  }
  const body = parts.length ? parts.join('；') : `Reviewer ${list.map((index) => `#${index}`).join('、')} 未能返回评审结果`;
  return `评审模型不可用，不是论文被拒：${body}。请检查模型设置后重试。`;
}

/** The neutral review panel an unreviewed evidence-assembly draft must carry. */
function modelUnavailablePanel(message) {
  return {
    modelUnavailable: true,
    decision: 'needs_human',
    finalDecision: 'needs_human',
    reviews: [],
    feedbackLedger: [],
    selfReview: null,
    message,
  };
}

/**
 * True when a report claims a reviewer verdict it cannot have earned: it is an
 * evidence-assembly draft, yet it carries reviewer reports or an academic
 * decision. Either half alone is enough to make the UI misleading.
 */
function needsFallbackReconcile(report) {
  if (!report || report.mode !== 'fallback') return false;
  const panel = report.reviewPanel || {};
  const generation = report.generation || {};
  const hasReviews = (Array.isArray(panel.reviews) && panel.reviews.length > 0)
    || (Array.isArray(generation.reviews) && generation.reviews.length > 0);
  const hasVerdict = REVIEW_VERDICTS.includes(panel.finalDecision)
    || REVIEW_VERDICTS.includes(panel.decision)
    || REVIEW_VERDICTS.includes(generation.decision);
  return hasReviews || hasVerdict;
}


const CITATION_STOPWORDS = new Set([
  'about', 'after', 'also', 'among', 'analysis', 'and', 'are', 'based', 'been', 'between', 'both',
  'can', 'could', 'does', 'during', 'each', 'evidence', 'find', 'for', 'from', 'has', 'have', 'how',
  'into', 'its', 'large', 'language', 'more', 'most', 'not', 'our', 'over', 'recent', 'research',
  'sensitivity', 'should', 'show', 'study', 'such', 'than', 'that', 'their', 'these', 'they', 'this',
  'through', 'under', 'using', 'was', 'were', 'what', 'when', 'where', 'which', 'while', 'with',
  'would', 'model', 'models', 'effect', 'effects',
]);

function citationTerms(task, phrases) {
  const text = [task.objective, task.title, task.field]
    .concat(Array.isArray(phrases) ? phrases : [])
    .map((value) => asString(value, 2000))
    .join(' ');
  const terms = [];
  for (const word of text.match(/[A-Za-z][A-Za-z0-9-]{3,}/g) || []) {
    const lower = word.toLowerCase();
    if (CITATION_STOPWORDS.has(lower)) continue;
    if (!terms.some((value) => value.toLowerCase() === lower)) terms.push(word);
  }
  return terms.slice(0, 8);
}

function citationRelevant(item, task, phrases) {
  const terms = citationTerms(task, phrases);
  if (!terms.length) return true;
  const haystack = `${item.title || ''} ${item.abstract || ''}`.toLowerCase();
  const hits = terms.filter((term) => haystack.includes(term.toLowerCase())).length;
  return hits >= (terms.length >= 3 ? 2 : 1);
}

function fail(code, message, details) {
  return { ok: false, error: { code, message, details: details || {} } };
}

export class ResearchLab {
  constructor(ctx, config = {}) {
    this.ctx = ctx;
    this.config = config && typeof config === 'object' ? config : {};
    this.research = new ResearchOrchestrator(this);
    this.dir = this.config.dataDir ? path.resolve(String(this.config.dataDir)) : defaultDataDir();
    this.wikiDir = path.join(this.dir, 'wiki');
    this.store = new Store(this.dir);
    this.readyPromise = null;
    this.looping = new Set();
    this.reporting = new Set();
    this.reportRuns = new Set();
    this.reportAbort = new Set();
    this.reportControllers = new Map();
    this.suggesting = new Set();
    this.discovering = new Set();
    this.deepening = new Set();
    this.reviewing = new Set();
    this.pipelineRunning = new Set();
    this.knowledgeReviewing = new Set();
    this.figureReviewing = new Set();
    this.pending = new Set();
    this.scanTimer = null;
    this.scanning = false;
  }

  pickService(name) {
    const ctx = this.ctx;
    if (!ctx) return undefined;
    try {
      if (typeof ctx.get === 'function') {
        const value = ctx.get(name);
        if (value) return value;
      }
      if (ctx[name]) return ctx[name];
    } catch {
      /* service absent or not ready */
    }
    return undefined;
  }

  async ready() {
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        await this.store.init();
        await this.#recoverReportRuns();
        await this.#recoverJobs();
        await this.#recoverPipelines();
        await this.#recoverRouter();
        await this.#reconcileLegacyFallbackReports();
        await this.#revokeInvalidAcceptedReports();
        if (this.research) await this.research.recover();
        await this.#backfillCards();
        await this.#rebuildWiki();
      })().catch((error) => {
        this.readyPromise = null;
        throw error;
      });
    }
    return this.readyPromise;
  }

  async #hydrateFigureAssets(taskId) {
    const state = this.state();
    const cards = (state.cards || []).filter((card) => card.taskId === taskId && card.kind === 'figure');
    if (!cards.length) return;
    const bySource = new Map();
    for (const card of cards) {
      if (!bySource.has(card.sourceId)) bySource.set(card.sourceId, []);
      bySource.get(card.sourceId).push(card);
    }
    for (const [sourceId, sourceCards] of bySource) {
      if (sourceCards.every((card) => card.figure && card.figure.imageUrl)) continue;
      const source = state.sources.find((row) => row.id === sourceId);
      if (!source) continue;
      let assets = Array.isArray(source.figures) ? source.figures : [];
      if (!assets.length && (source.url || source.doi)) {
        try {
          const fetched = await fetchSourceContent(this, source);
          assets = fetched.figures || [];
          await this.store.update((draft) => {
            const row = draft.sources.find((item) => item.id === sourceId);
            if (row) row.figures = assets;
          });
        } catch {
          assets = [];
        }
      }
      if (!assets.length) continue;
      await this.store.update((draft) => {
        const rows = draft.cards.filter((card) => card.sourceId === sourceId && card.kind === 'figure');
        rows.forEach((card, index) => {
          const asset = figureAssetFor(card, assets, index);
          if (!asset) return;
          card.figure = {
            ...(card.figure || {}),
            imageUrl: asset.url,
            imageCaption: asset.caption || asset.alt || '',
          };
          card.updatedAt = nowIso();
        });
      });
    }
  }

  async #recoverReportRuns() {
    const state = this.store.getState();
    const running = state.tasks.filter((task) => task.reportRun && task.reportRun.status === 'running');
    if (!running.length) return;
    await this.store.update((draft) => {
      for (const task of running) {
        const row = draft.tasks.find((item) => item.id === task.id);
        if (!row) continue;
        row.reportRun = {
          ...(row.reportRun || {}),
          status: 'interrupted',
          stage: 'interrupted',
          message: '插件重启，已停止上一轮报告生成。',
          finishedAt: nowIso(),
        };
      }
    });
  }

  async #backfillCards() {
    const state = this.store.getState();
    const bySource = new Map();
    for (const card of state.cards || []) {
      if (!bySource.has(card.sourceId)) bySource.set(card.sourceId, []);
      bySource.get(card.sourceId).push(card);
    }
    const targets = state.sources.filter((source) => {
      if (!source.analysis) return false;
      const cards = bySource.get(source.id) || [];
      return !cards.length || (!cards.some((card) => card.kind === 'figure') && extractFigureCards(source.content || '').length);
    });
    if (!targets.length) return;
    await this.store.update((draft) => {
      draft.cards = Array.isArray(draft.cards) ? draft.cards : [];
      for (const source of targets) {
        const analysis = source.analysis || {};
        const existing = (draft.cards || []).filter((card) => card.sourceId === source.id);
        const baseCards = existing.length
          ? []
          : normalizeCards({ cards: analysis.cards || [] }, {
              dataPoints: analysis.dataPoints || [],
              findings: analysis.findings || [],
              achievements: analysis.achievements || [],
            });
        const figureCards = existing.some((card) => card.kind === 'figure')
          ? []
          : extractFigureCards(source.content || '');
        for (const card of [...baseCards, ...figureCards]) {
          draft.cards.push({
            id: newId('card'),
            taskId: source.taskId,
            sourceId: source.id,
            sourceTitle: source.title || '',
            kind: card.kind,
            title: card.title,
            claim: card.claim,
            data: card.data || null,
            figure: card.figure || null,
            tags: card.tags || [],
            theme: card.theme || '',
            strength: card.strength || 'medium',
            auto: true,
            createdAt: nowIso(),
            updatedAt: nowIso(),
          });
        }
      }
    });
  }

  #wikiDocument(source, task, evidence) {
    const analysis = source.analysis || {};
    const lines = [
      '---',
      `id: ${JSON.stringify(source.id)}`,
      `task: ${JSON.stringify(task ? task.title : '')}`,
      `title: ${JSON.stringify(source.title || '')}`,
      `authors: ${JSON.stringify(source.authors || '')}`,
      `year: ${JSON.stringify(source.year || '')}`,
      `venue: ${JSON.stringify(source.venue || '')}`,
      `doi: ${JSON.stringify(source.doi || '')}`,
      `url: ${JSON.stringify(source.url || '')}`,
      `type: ${JSON.stringify(source.type || 'paper')}`,
      `access: ${JSON.stringify(source.access || 'meta')}`,
      `analyzedAt: ${JSON.stringify(source.analyzedAt || '')}`,
      '---',
      '',
      `# ${source.title || 'Untitled'}`,
      '',
      '## Abstract',
      '',
      source.abstract || '（无摘要）',
      '',
      '## Analysis',
      '',
      analysis.summary || '（无分析）',
      '',
    ];
    if (analysis.problem || analysis.summary) {
      lines.push('## Problem', '', analysis.problem || analysis.summary, '');
    }
    if (analysis.method || (analysis.methods && analysis.methods.length)) {
      lines.push('## Method', '', analysis.method || analysis.methods.join('；'), '');
    }
    const achievements = analysis.achievements || (analysis.findings || []).map((row) => row.claim).filter(Boolean);
    if (achievements.length) {
      lines.push('## Achievements', '');
      for (const item of achievements) lines.push(`- ${item}`);
      lines.push('');
    }
    const critique = analysis.critique || analysis.limitations || [];
    if (critique.length) {
      lines.push('## Critical assessment', '');
      for (const item of critique) lines.push(`- ${item}`);
      lines.push('');
    }
    if (Array.isArray(analysis.keyFormulas) && analysis.keyFormulas.length) {
      lines.push('## Key formulas', '');
      for (const item of analysis.keyFormulas) {
        lines.push(`- \`${item.formula || item}\`${item.meaning ? ` — ${item.meaning}` : ''}`);
      }
      lines.push('');
    }
    if (evidence.length) {
      lines.push('### Evidence', '');
      for (const row of evidence) {
        const value = [row.value, row.unit].filter(Boolean).join(' ');
        const quote = row.quote ? ` — “${row.quote}”` : '';
        lines.push(`- [${row.kind || 'note'}] ${row.label}${value ? `: ${value}` : ''}${row.context ? ` (${row.context})` : ''}${quote}`);
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  async #rebuildWiki() {
    const state = this.store.getState();
    const analyzed = state.sources.filter((row) => row.analysis);
    try {
      await fs.mkdir(this.wikiDir, { recursive: true });
      const live = new Set(analyzed.map((row) => `${row.id}.md`));
      const files = await fs.readdir(this.wikiDir).catch(() => []);
      for (const file of files) {
        if (file.endsWith('.md') && !live.has(file)) {
          await fs.rm(path.join(this.wikiDir, file), { force: true });
        }
      }
      const evidenceBySource = new Map();
      for (const row of state.extractions) {
        if (!evidenceBySource.has(row.sourceId)) evidenceBySource.set(row.sourceId, []);
        evidenceBySource.get(row.sourceId).push(row);
      }
      const taskById = new Map(state.tasks.map((row) => [row.id, row]));
      const index = [];
      for (const source of analyzed) {
        const task = taskById.get(source.taskId);
        const evidence = evidenceBySource.get(source.id) || [];
        await fs.writeFile(path.join(this.wikiDir, `${source.id}.md`), this.#wikiDocument(source, task, evidence), 'utf8');
        index.push({ ...this.#wikiIndex(source, task, evidence) });
      }
      await fs.writeFile(path.join(this.wikiDir, 'index.jsonl'), index.map((row) => JSON.stringify(row)).join('\n') + (index.length ? '\n' : ''), 'utf8');
    } catch {
      /* wiki export must not break the sideband */
    }
  }

  #wikiIndex(source, task, evidence) {
    const analysis = source.analysis || {};
    return {
      id: source.id,
      task: task ? task.title : '',
      title: source.title || '',
      authors: source.authors || '',
      year: source.year || '',
      venue: source.venue || '',
      doi: source.doi || '',
      url: source.url || '',
      provider: source.provider || '',
      access: source.access || 'meta',
      analyzedAt: source.analyzedAt || '',
      problem: analysis.problem || analysis.summary || '',
      method: analysis.method || (analysis.methods || []).join('；'),
      achievements: analysis.achievements || (analysis.findings || []).map((row) => row.claim || '').filter(Boolean),
      critique: analysis.critique || analysis.limitations || [],
      keyFormulas: analysis.keyFormulas || [],
      summary: analysis.summary || '',
      evidence: evidence.map((row) => ({
        kind: row.kind,
        label: row.label,
        value: row.value,
        unit: row.unit,
        context: row.context,
        quote: row.quote,
      })),
    };
  }

  async #publishWiki(sourceId) {
    const state = this.store.getState();
    const source = state.sources.find((row) => row.id === sourceId);
    if (!source || !source.analysis) return;
    const task = state.tasks.find((row) => row.id === source.taskId);
    const analyzed = state.sources.filter((row) => row.analysis);
    // Snapshot once per publication, not once per source. The previous nested
    // filters made updating the index O(S²) and rewrote the shared index once
    // per analyzed source, which made a 573-source library noticeably stall.
    try {
      await fs.mkdir(this.wikiDir, { recursive: true });
      await fs.writeFile(path.join(this.wikiDir, `${source.id}.md`), this.#wikiDocument(
        source,
        task,
        state.extractions.filter((row) => row.sourceId === source.id),
      ), 'utf8');
      const evidenceBySource = new Map();
      for (const row of state.extractions) {
        if (!evidenceBySource.has(row.sourceId)) evidenceBySource.set(row.sourceId, []);
        evidenceBySource.get(row.sourceId).push(row);
      }
      const taskById = new Map(state.tasks.map((row) => [row.id, row]));
      const index = analyzed.map((row) => this.#wikiIndex(
        row,
        taskById.get(row.taskId),
        evidenceBySource.get(row.id) || [],
      ));
      await fs.writeFile(path.join(this.wikiDir, 'index.jsonl'), index.map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8');
    } catch {
      /* ignore disk export errors */
    }
  }

  startAutoScan(intervalMs = 15 * 60 * 1000) {
    if (this.scanTimer) return () => {};
    const tick = async () => {
      if (this.scanning) return;
      this.scanning = true;
      try {
        await this.ready();
        const state = this.state();
        const now = Date.now();
        for (const task of state.tasks) {
          if (task.autoScan !== true || task.status !== 'active') continue;
          if (asString(task.objective, 12000).length < 8) continue;
          if (!this.pipelineRunning.has(task.id)) {
            await this.#consolidateKnowledge(task.id).catch(() => null);
          }
          const hours = Math.max(6, Math.min(168, Number(task.scanHours) || 24));
          const last = Date.parse(task.lastScanAt || task.updatedAt || task.createdAt || 0) || 0;
          if (now - last < hours * 3600 * 1000) continue;
          if (this.pipelineRunning.has(task.id)) continue;
          try {
            await this.startPipeline({
              taskId: task.id,
              focus: task.experimentBrief || task.objective,
              mode: 'ingest',
            });
            await this.store.update((draft) => {
              const row = draft.tasks.find((item) => item.id === task.id);
              if (row) row.lastScanAt = nowIso();
              draft.router = {
                ...(draft.router || {}),
                enabled: true,
                status: 'running',
                lastTickAt: nowIso(),
                lastRunAt: nowIso(),
                taskId: task.id,
                message: 'Router triggered grabber → analysis → evidence reviewer',
              };
            });
          } catch {
            /* a later tick retries */
          }
        }
      } catch {
        /* storage or service not ready */
      } finally {
        this.scanning = false;
      }
    };
    this.scanTimer = setInterval(tick, intervalMs);
    if (typeof this.scanTimer.unref === 'function') this.scanTimer.unref();
    const initial = setTimeout(tick, 10000);
    if (typeof initial.unref === 'function') initial.unref();
    return () => {
      clearInterval(this.scanTimer);
      clearTimeout(initial);
      this.scanTimer = null;
    };
  }

  async #recoverPipelines() {
    const state = this.store.getState();
    const stale = state.tasks.filter((task) => task.pipeline && task.pipeline.status === 'running');
    if (!stale.length) return;
    await this.store.update((draft) => {
      for (const task of stale) {
        const row = draft.tasks.find((item) => item.id === task.id);
        if (!row || !row.pipeline || row.pipeline.status !== 'running') continue;
        row.pipeline = {
          ...row.pipeline,
          status: 'interrupted',
          stage: 'interrupted',
          message: '上次运行在 Harness 关闭时中断，可重新启动流程。',
          finishedAt: nowIso(),
        };
      }
    });
  }

  async #recoverRouter() {
    const state = this.store.getState();
    const router = state.router;
    if (!router || router.status === 'idle') return;
    await this.store.update((draft) => {
      if (!draft.router || draft.router.status === 'idle') return;
      draft.router = {
        ...draft.router,
        status: 'idle',
        message: '上次运行在 Harness 关闭时中断；Router 已恢复 idle。',
        lastRunAt: draft.router.lastRunAt || nowIso(),
      };
    });
  }

  async #revokeInvalidAcceptedReports() {
    const state = this.store.getState();
    const accepted = (state.reports || []).filter((report) => report.generation && report.generation.decision === 'accept');
    if (!accepted.length) return;
    await this.store.update((draft) => {
      for (const report of accepted) {
        const repaired = repairReportContent(report);
        const qa = auditReport(repaired);
        const arbitration = (report.reviewPanel && report.reviewPanel.average)
          ? report.reviewPanel
          : report.generation.arbitration || {};
        const reviews = (report.reviewPanel && report.reviewPanel.reviews)
          || (report.generation && report.generation.reviews)
          || arbitration.reviews
          || [];
        const gate = arbitrateReviews(reviews, qa);
        if (gate.decision === 'accept') continue;
        const row = draft.reports.find((item) => item.id === report.id);
        if (!row) continue;
        row.qa = qa;
        row.generation = { ...row.generation, decision: 'rebuttal', editorialAccept: false };
        row.reviewPanel = { ...(row.reviewPanel || {}), finalDecision: 'rebuttal', editorialAccept: false };
        const task = draft.tasks.find((item) => item.id === report.taskId);
        if (task && task.reportRun && task.reportRun.reportId === report.id && task.reportRun.status !== 'running') {
          task.reportRun = {
            ...(task.reportRun || {}),
            status: 'needs_human',
            stage: 'score-gate',
            decision: 'rebuttal',
            editorialAccept: false,
            message: `旧报告不再满足三审 gate：${gate.gate ? `allDimensions=${gate.gate.allDimensions}, allOverall=${gate.gate.allOverall}, validReviewers=${gate.gate.validReviewers}/3` : '无有效三审'}。`,
            finishedAt: nowIso(),
          };
        }
      }
    });
  }

  /**
   * Repair evidence-assembly drafts written before 0.73.
   *
   * Those runs sent a `mode: 'fallback'` draft through the three-reviewer gate,
   * so the stored report reads `reject` with three reviews even though no model
   * wrote it. Nothing about that verdict is meaningful, and the UI showed an
   * "academic rejection" for what was really a provider outage.
   *
   * The correction is idempotent: it only touches reports that still claim a
   * verdict they cannot have earned, and leaves `mode: 'model'` reports — and
   * therefore legitimately accepted ones — untouched.
   */
  async #reconcileLegacyFallbackReports() {
    const state = this.store.getState();
    const legacy = (state.reports || []).filter(needsFallbackReconcile);
    if (!legacy.length) return 0;
    await this.store.update((draft) => {
      for (const report of legacy) {
        const row = draft.reports.find((item) => item.id === report.id);
        if (!row) continue;
        row.reviewPanel = modelUnavailablePanel(LEGACY_FALLBACK_MESSAGE);
        row.generation = {
          ...(row.generation || {}),
          decision: 'needs_human',
          modelUnavailable: true,
          reviews: [],
          arbitration: { decision: 'needs_human', modelUnavailable: true, reviews: [], feedback: LEGACY_FALLBACK_MESSAGE },
          history: [],
        };
        row.generationHistory = [];
        row.selfReview = null;
        // `note`, the manuscript body and `unreviewed` keep their original values:
        // the note still explains the real cause, and the article itself is intact.

        const task = draft.tasks.find((item) => item.id === row.taskId);
        if (task && task.reportRun && task.reportRun.reportId === row.id && task.reportRun.status !== 'running') {
          task.reportRun = {
            ...(task.reportRun || {}),
            status: 'needs_human',
            stage: 'writer-unavailable',
            modelUnavailable: true,
            decision: 'needs_human',
            reviews: [],
            message: LEGACY_FALLBACK_MESSAGE,
            finishedAt: task.reportRun.finishedAt || nowIso(),
          };
        }
        this.#touch(draft, row.taskId);
      }
    });
    return legacy.length;
  }

  async #recoverJobs() {
    const state = this.store.getState();
    const stale = Object.entries(state.jobs || {}).filter(([, job]) => job && job.status === 'running');
    if (!stale.length) return;
    await this.store.update((draft) => {
      for (const [taskId] of stale) {
        const job = draft.jobs[taskId];
        if (!job || job.status !== 'running') continue;
        job.status = 'interrupted';
        job.current = null;
        job.finishedAt = nowIso();
        job.note = '上次运行在 Harness 关闭时中断，可重新开始探索。';
      }
    });
  }

  state() {
    return this.store.getState();
  }

  #task(state, taskId) {
    const id = asString(taskId, 80);
    const task = state.tasks.find((row) => row.id === id);
    if (!task) throw new Error('找不到这个科研任务（可能已被删除）。');
    return task;
  }

  #source(state, sourceId) {
    const id = asString(sourceId, 80);
    const source = state.sources.find((row) => row.id === id);
    if (!source) throw new Error('找不到这条科研内容（可能已被删除）。');
    return source;
  }

  #counts(state, taskId) {
    const sources = state.sources.filter((row) => row.taskId === taskId);
    return {
      topics: state.topics.filter((row) => row.taskId === taskId).length,
      sources: sources.length,
      analyzed: sources.filter((row) => row.status === 'analyzed').length,
      withAnalysis: sources.filter((row) => row.analysis).length,
      pending: sources.filter((row) => row.status !== 'analyzed').length,
      extractions: state.extractions.filter((row) => row.taskId === taskId).length,
      reports: state.reports.filter((row) => row.taskId === taskId).length,
      suggestions: (state.suggestions || []).filter((row) => row.taskId === taskId).length,
      cards: (state.cards || []).filter((row) => row.taskId === taskId).length,
    };
  }

  #touch(draft, taskId) {
    const task = draft.tasks.find((row) => row.id === taskId);
    if (task) task.updatedAt = nowIso();
  }

  #quickLlm() {
    try {
      const configured = this.#globalSettings(this.state()).model;
      if (configured.provider && configured.model) {
        return { available: true, provider: configured.provider, model: configured.model, source: 'settings' };
      }
      const defaults = this.pickService('agentDefaultModel');
      const selection = defaults && typeof defaults.currentSelection === 'function' ? defaults.currentSelection() : null;
      if (selection && selection.provider && selection.model) {
        return { available: true, provider: selection.provider, model: selection.model, source: 'default' };
      }
    } catch {
      /* the explicit llm.status action reports the real reason */
    }
    return { available: false, provider: null, model: null, reason: '模型可用性将在调用时解析' };
  }

  async getSettings() {
    const state = this.state();
    const settings = this.#globalSettings(state);
    const [routes, llm] = await Promise.all([listModelRoutes(this), llmStatus(this)]);
    return {
      settings,
      providers: routes.providers,
      models: routes.models,
      modelError: routes.error || Object.values(routes.modelErrors || {}).join('；'),
      projectCount: state.tasks.length,
      llm,
    };
  }

  async updateSettings(args) {
    const state = this.state();
    const current = this.#globalSettings(state);
    const channels = args.channels !== undefined ? normalizeChannels(args.channels) : current.channels;
    const autoScan = args.autoScan !== undefined ? Boolean(args.autoScan) : current.autoScan;
    const scanHours = args.scanHours !== undefined
      ? Math.max(6, Math.min(168, Number(args.scanHours) || current.scanHours))
      : current.scanHours;
    const requestedModel = args.model && typeof args.model === 'object' ? args.model : {};
    const model = {
      provider: requestedModel.provider !== undefined ? asString(requestedModel.provider, 120) : current.model.provider,
      model: requestedModel.model !== undefined ? asString(requestedModel.model, 160) : current.model.model,
      reasoningEffort: requestedModel.reasoningEffort !== undefined ? asString(requestedModel.reasoningEffort, 40) : current.model.reasoningEffort,
    };
    if (model.provider && !model.model) throw new Error('选择模型提供方后还需要选择具体模型。');
    await this.store.update((draft) => {
      draft.settings = { ...(draft.settings || {}), channels, autoScan, scanHours, model };
      // Project settings are global now; keep legacy per-project fields in sync
      // so existing loops and tools observe the same defaults.
      for (const row of draft.tasks) {
        row.channels = [...channels];
        row.autoScan = autoScan;
        row.scanHours = scanHours;
      }
    });
    return this.getSettings();
  }

  #globalSettings(state) {
    const raw = (state && state.settings) || {};
    return {
      channels: normalizeChannels(raw.channels),
      autoScan: raw.autoScan !== false,
      scanHours: Math.max(6, Math.min(168, Number(raw.scanHours) || 24)),
      model: {
        provider: asString(raw.model && raw.model.provider, 120),
        model: asString(raw.model && raw.model.model, 160),
        reasoningEffort: asString(raw.model && raw.model.reasoningEffort, 40),
      },
    };
  }

  /** Explicit UI read view. Full reports are never rewritten or discarded.
   * Consumers that need review history still use publicState()/report.get.
   */
  overviewState() {
    const state = this.store.getState();
    const taskIds = new Set(state.tasks.map((task) => task.id));
    const tasks = state.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      objective: task.objective,
      currentState: task.currentState,
      field: task.field,
      status: task.status,
      channels: task.channels,
      discovery: task.discovery,
      pipeline: task.pipeline,
      researchJob: task.researchJob,
      reportRun: task.reportRun ? {
        ...task.reportRun,
        reviews: (task.reportRun.reviews || []).map((review) => ({
          reviewer: review.reviewer,
          decision: review.decision,
          scores: review.scores,
          reviewerError: review.reviewerError,
        })),
      } : null,
      counts: this.#counts(state, task.id),
      job: state.jobs[task.id] || null,
      updatedAt: task.updatedAt,
      experimentBrief: task.experimentBrief,
      autoScan: task.autoScan,
      scanHours: task.scanHours,
      lastScanAt: task.lastScanAt,
      figuresReviewedAt: task.figuresReviewedAt,
      knowledgeReviewedAt: task.knowledgeReviewedAt,
    }));
    const reports = state.reports
      .filter((report) => taskIds.has(report.taskId))
      .map((report) => ({
        id: report.id,
        taskId: report.taskId,
        title: report.title,
        createdAt: report.createdAt,
        revisedAt: report.revisedAt,
        mode: report.mode,
        note: report.note,
        sourceCount: report.sourceCount,
        dataPointCount: report.dataPointCount,
        revisionRound: report.revisionRound,
        unreviewed: report.unreviewed,
        pdfHash: report.pdfHash,
        qa: report.qa,
        historySummary: {
          rounds: report.generationHistory?.length || report.generation?.history?.length || 0,
        },
        reviewPanel: report.reviewPanel ? {
          finalDecision: report.reviewPanel.finalDecision,
          modelUnavailable: report.reviewPanel.modelUnavailable,
          gate: report.reviewPanel.gate,
          average: report.reviewPanel.average,
          decision: report.reviewPanel.decision,
          reviews: (report.reviewPanel.reviews || []).map((review) => ({
            reviewer: review.reviewer,
            decision: review.decision,
            scores: review.scores,
            reviewerError: review.reviewerError,
          })),
        } : null,
      }));
    return {
      lightweight: true,
      dataDir: this.dir,
      wikiDir: this.wikiDir,
      llm: this.#quickLlm(),
      settings: this.#globalSettings(state),
      tasks,
      reports,
      router: state.router || null,
      jobs: state.jobs,
      stats: {
        tasks: state.tasks.length,
        topics: state.topics.length,
        sources: state.sources.length,
        analyzed: state.sources.filter((row) => row.status === 'analyzed').length,
        extractions: state.extractions.length,
        reports: state.reports.length,
        suggestions: (state.suggestions || []).length,
      },
    };
  }

  publicState() {
    const state = this.store.getState();
    const tasks = state.tasks
      .map((task) => ({ ...task, counts: this.#counts(state, task.id), job: state.jobs[task.id] || null }))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const sources = state.sources
      .map((source) => {
        const { content, analysis, ...rest } = source;
        const compactAnalysis = analysis
          ? {
              problem: analysis.problem,
              method: analysis.method,
              achievements: analysis.achievements,
              critique: analysis.critique,
              keyFormulas: analysis.keyFormulas,
              relevance: analysis.relevance,
              relevanceNote: analysis.relevanceNote,
              mode: analysis.mode,
              model: analysis.model,
              note: analysis.note || '',
              analyzedAt: analysis.analyzedAt,
            }
          : null;
        return {
          ...rest,
          analysis: compactAnalysis,
          contentChars: typeof content === 'string' ? content.length : 0,
        };
      })
      .sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));
    const reports = state.reports
      .map(({ markdown, latex, sections, references, abstract, ...rest }) => rest)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const suggestions = (state.suggestions || [])
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return {
      dataDir: this.dir,
      wikiDir: this.wikiDir,
      llm: this.#quickLlm(),
      settings: this.#globalSettings(state),
      tasks,
      topics: state.topics,
      sources,
      extractions: state.extractions,
      reports,
      suggestions,
      cards: (state.cards || []).slice().sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))),
      router: state.router || null,
      jobs: state.jobs,
      stats: {
        tasks: state.tasks.length,
        topics: state.topics.length,
        sources: state.sources.length,
        analyzed: state.sources.filter((row) => row.status === 'analyzed').length,
        extractions: state.extractions.length,
        reports: state.reports.length,
        suggestions: (state.suggestions || []).length,
      },
    };
  }

  async handle(payload) {
    try {
      const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      const action = asString(body.action, 120);
      const args = body.args && typeof body.args === 'object' && !Array.isArray(body.args) ? body.args : {};
      const value = await this.run(action, args);
      return { ok: true, value };
    } catch (error) {
      return fail(error && error.code ? error.code : 'action-failed', errorMessage(error));
    }
  }

  async run(action, args = {}) {
    await this.ready();
    switch (action) {
      case 'state.get':
        return args.overview === true ? this.overviewState() : this.publicState();
      case 'llm.status':
        return llmStatus(this);
      case 'settings.get':
        return this.getSettings();
      case 'settings.update':
        return this.updateSettings(args);
      case 'model.list':
        return listModelRoutes(this);
      case 'task.list':
        return this.publicState().tasks;
      case 'research.start':
        return this.research.start(args);
      case 'research.get': {
        const result = this.research.get(asString(args.taskId, 80));
        return { ...result.job, ...result };
      }
      case 'research.export':
        return this.research.export(args);
      case 'task.create':
        return this.createTask(args);
      case 'task.update':
        return this.updateTask(args);
      case 'task.delete':
        return this.deleteTask(args);
      case 'channels.list':
        return { channels: channelCatalog(), defaults: DEFAULT_CHANNEL_IDS };
      case 'topic.list':
        return this.listTopics(args);
      case 'topic.create':
        return this.createTopic(args);
      case 'topic.update':
        return this.updateTopic(args);
      case 'topic.delete':
        return this.deleteTopic(args);
      case 'source.list':
        return this.publicState().sources.filter((row) => !args.taskId || row.taskId === args.taskId);
      case 'source.create':
        return this.createSource(args);
      case 'source.discover':
        return this.discoverTaskSources(args);
      case 'source.deepen':
        return this.deepenTaskSources(args);
      case 'source.refresh':
        return this.refreshSource(args);
      case 'source.reanalyze':
        return this.reanalyzeSources(args);
      case 'source.delete':
        return this.deleteSource(args);
      case 'explore.start':
        return this.startExplore(args);
      case 'explore.resume':
        return this.startExplore({ taskId: args.taskId, sourceIds: [] });
      case 'explore.status':
        return this.exploreStatus(args);
      case 'extraction.list':
        return this.listExtractions(args);
      case 'extraction.add':
        return this.addExtraction(args);
      case 'extraction.update':
        return this.updateExtraction(args);
      case 'extraction.delete':
        return this.deleteExtraction(args);
      case 'report.list':
        return this.publicState().reports.filter((row) => !args.taskId || row.taskId === args.taskId);
      case 'report.compose':
        return this.createReport({ ...args, unreviewed: true });
      case 'report.generate':
        return this.startReportRun(args);
      case 'report.cancel':
        return this.cancelReportRun(args);
      case 'report.pdf':
        return this.getReportPdf(args);
      case 'report.get':
        return this.getReport(args);
      case 'report.repair':
        return this.repairReport(args);
      case 'report.delete':
        return this.deleteReport(args);
      case 'suggestion.list':
        return this.listSuggestions(args);
      case 'suggestion.generate':
        return this.createSuggestions(args);
      case 'suggestion.delete':
        return this.deleteSuggestion(args);
      case 'review':
        return this.reviewTaskArtifact(args);
      case 'pipeline.start':
        return this.startPipeline(args);
      case 'agents.blueprint':
        return { agents: agentBlueprint() };
      case 'skills.list':
        return listSkills();
      case 'skills.check':
        return checkSkills();
      case 'skills.toggle':
        return setSkillEnabled(asString(args.id, 80), args.enabled !== false);
      case 'skills.add':
        return addSkill(args);
      case 'skills.delete':
        return deleteSkill(asString(args.id, 80), args.removeFiles === true);
      default:
        throw new Error(`未知动作：${action || '(空)'}`);
    }
  }

  async createTask(args) {
    const title = asString(args.title, 300);
    if (!title) throw new Error('科研项目需要一个标题。');
    const objective = asString(args.objective, 12000);
    if (objective.length < 8) throw new Error('请填写研究兴趣/目的（至少 8 个字符），自动发现和分析都依赖它。');
    const globalSettings = this.#globalSettings(this.state());
    const task = {
      id: newId('task'),
      title,
      objective,
      currentState: asString(args.currentState, 12000),
      field: asString(args.field, 200),
      experimentBrief: asString(args.experimentBrief, 4000),
      autoScan: args.autoScan !== undefined ? Boolean(args.autoScan) : globalSettings.autoScan,
      scanHours: args.scanHours !== undefined
        ? Math.max(6, Math.min(168, Number(args.scanHours) || globalSettings.scanHours))
        : globalSettings.scanHours,
      lastScanAt: nowIso(),
      status: oneOf(args.status, TASK_STATUS, 'active'),
      channels: args.channels !== undefined ? normalizeChannels(args.channels) : globalSettings.channels,
      discovery: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    await this.store.update((state) => {
      state.tasks.push(task);
    });
    return { ...task, counts: this.#counts(this.store.getState(), task.id), job: null };
  }

  async updateTask(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId || args.id);
    const patch = {};
    if (args.title !== undefined) {
      const title = asString(args.title, 300);
      if (!title) throw new Error('标题不能为空。');
      patch.title = title;
    }
    if (args.objective !== undefined) patch.objective = asString(args.objective, 12000);
    if (args.currentState !== undefined) patch.currentState = asString(args.currentState, 12000);
    if (args.field !== undefined) patch.field = asString(args.field, 200);
    if (args.experimentBrief !== undefined) patch.experimentBrief = asString(args.experimentBrief, 4000);
    if (args.autoScan !== undefined) patch.autoScan = Boolean(args.autoScan);
    if (args.scanHours !== undefined) patch.scanHours = Math.max(6, Math.min(168, Number(args.scanHours) || 24));
    if (args.channels !== undefined) patch.channels = normalizeChannels(args.channels);
    if (args.status !== undefined) patch.status = oneOf(args.status, TASK_STATUS, task.status);
    await this.store.update((draft) => {
      const row = draft.tasks.find((item) => item.id === task.id);
      Object.assign(row, patch, { updatedAt: nowIso() });
    });
    return this.publicState().tasks.find((row) => row.id === task.id);
  }

  async deleteTask(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId || args.id);
    await this.store.update((draft) => {
      draft.tasks = draft.tasks.filter((row) => row.id !== task.id);
      draft.topics = draft.topics.filter((row) => row.taskId !== task.id);
      draft.sources = draft.sources.filter((row) => row.taskId !== task.id);
      draft.extractions = draft.extractions.filter((row) => row.taskId !== task.id);
      draft.reports = draft.reports.filter((row) => row.taskId !== task.id);
      draft.suggestions = (draft.suggestions || []).filter((row) => row.taskId !== task.id);
      draft.cards = (draft.cards || []).filter((row) => row.taskId !== task.id);
      delete draft.jobs[task.id];
    });
    await this.store.deleteTaskSnapshot?.(task.id);
    await this.#rebuildWiki();
    return { deleted: true, taskId: task.id };
  }

  listTopics(args) {
    const taskId = asString(args.taskId, 80);
    return this.state().topics.filter((row) => !taskId || row.taskId === taskId);
  }

  async createTopic(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    const title = asString(args.title, 300);
    if (!title) throw new Error('题目需要一个标题。');
    const topic = {
      id: newId('topic'),
      taskId: task.id,
      title,
      question: asString(args.question, 4000),
      status: oneOf(args.status, TOPIC_STATUS, 'open'),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    await this.store.update((draft) => {
      draft.topics.push(topic);
      this.#touch(draft, task.id);
    });
    return topic;
  }

  async updateTopic(args) {
    const state = this.state();
    const topic = state.topics.find((row) => row.id === asString(args.topicId || args.id, 80));
    if (!topic) throw new Error('找不到这个题目。');
    const patch = {};
    if (args.title !== undefined) {
      const title = asString(args.title, 300);
      if (!title) throw new Error('题目标题不能为空。');
      patch.title = title;
    }
    if (args.question !== undefined) patch.question = asString(args.question, 4000);
    if (args.status !== undefined) patch.status = oneOf(args.status, TOPIC_STATUS, topic.status);
    await this.store.update((draft) => {
      const row = draft.topics.find((item) => item.id === topic.id);
      Object.assign(row, patch, { updatedAt: nowIso() });
      this.#touch(draft, topic.taskId);
    });
    return this.publicState().topics.find((row) => row.id === topic.id);
  }

  async deleteTopic(args) {
    const state = this.state();
    const topic = state.topics.find((row) => row.id === asString(args.topicId || args.id, 80));
    if (!topic) throw new Error('找不到这个题目。');
    await this.store.update((draft) => {
      draft.topics = draft.topics.filter((row) => row.id !== topic.id);
      this.#touch(draft, topic.taskId);
    });
    return { deleted: true, topicId: topic.id };
  }

  async createSource(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    const rawText = asString(args.rawText || args.text, 600000);
    const url = asString(args.url, 3000);
    const doi = normalizeDoi(args.doi);
    if (!rawText && !url && !doi) throw new Error('科研内容至少要有 URL、DOI 或粘贴的全文。');
    const title =
      asString(args.title, 500) ||
      (rawText ? truncate(rawText.split(/\r?\n/).find((line) => line.trim()) || '未命名科研内容', 160) : '') ||
      doi ||
      url;
    const source = {
      id: newId('src'),
      taskId: task.id,
      type: oneOf(args.type, SOURCE_TYPES, 'paper'),
      title,
      url,
      doi,
      authors: asString(args.authors, 600),
      year: asString(args.year, 20),
      venue: asString(args.venue, 400),
      abstract: asString(args.abstract, 12000),
      content: rawText ? truncate(rawText, 600000) : '',
      status: rawText ? 'ready' : 'new',
      contentChars: rawText ? Math.min(rawText.length, 600000) : 0,
      queued: Boolean(args.autoExplore),
      provider: 'manual',
      access: rawText ? 'open' : 'unknown',
      externalId: '',
      analysis: null,
      error: null,
      addedAt: nowIso(),
      fetchedAt: rawText ? nowIso() : null,
      analyzedAt: null,
    };
    const duplicate = state.sources.find(
      (row) => row.taskId === task.id && sourceKey(row) === sourceKey(source),
    );
    if (duplicate) throw new Error('这条科研内容已经在项目中（DOI 或标题重复）。');
    await this.store.update((draft) => {
      draft.sources.push(source);
      this.#touch(draft, task.id);
    });
    let job = null;
    if (args.autoExplore) {
      job = await this.startExplore({ taskId: task.id, sourceIds: [source.id] });
    }
    const { content, ...rest } = source;
    return { ...rest, contentChars: content.length, job };
  }

  async discoverTaskSources(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    if (asString(task.objective, 12000).length < 8) {
      throw new Error('请先填写研究兴趣/目的（至少 8 个字符），再自动发现来源。');
    }
    if (this.discovering.has(task.id)) {
      throw new Error('这个项目正在发现来源，请等当前检索结束。');
    }
    this.discovering.add(task.id);
    try {
      return await this.#discoverTaskSourcesInner(task, args);
    } finally {
      this.discovering.delete(task.id);
    }
  }

  async #discoverTaskSourcesInner(task, args) {
    const state = this.state();
    const channels = normalizeChannels(args.channels || task.channels);
    const perProvider = Math.max(1, Math.min(100, Number(args.perProvider) || 100));
    const minSimilarity = Math.max(0.05, Math.min(0.9, Number(args.minSimilarity) || 0.3));
    const autoAnalyze = args.autoAnalyze !== false;
    const existing = state.sources.filter((row) => row.taskId === task.id);
    const existingKeys = new Set();
    for (const row of existing) {
      for (const key of candidateKeys(row)) existingKeys.add(key);
    }
    const result = await discoverSources(this, task, channels, perProvider, minSimilarity);
    const added = [];
    let skipped = 0;

    for (const item of result.items) {
      const keys = candidateKeys(item);
      if (!keys.length || keys.some((key) => existingKeys.has(key))) {
        skipped += 1;
        continue;
      }
      // A metadata-only record with no abstract and no open link would be added
      // only to fail analysis; skip it instead of polluting the content list.
      if (!item.abstract && (item.provider === 'crossref' || item.access !== 'open')) {
        skipped += 1;
        continue;
      }
      for (const key of keys) existingKeys.add(key);
      added.push({
        id: newId('src'),
        taskId: task.id,
        type: oneOf(item.type, SOURCE_TYPES, 'paper'),
        title: asString(item.title, 500),
        url: asString(item.url, 3000),
        doi: asString(item.doi, 300),
        authors: asString(item.authors, 600),
        year: asString(item.year, 20),
        venue: asString(item.venue, 400),
        abstract: asString(item.abstract, 12000),
        content: '',
        contentChars: 0,
        status: 'new',
        queued: autoAnalyze,
        provider: item.provider,
        access: item.access || 'meta',
        similarity: item.similarity || 0,
        externalId: item.externalId || '',
        analysis: null,
        error: null,
        addedAt: nowIso(),
        discoveredAt: nowIso(),
        fetchedAt: null,
        analyzedAt: null,
      });
    }

    const discovery = {
      at: nowIso(),
      query: result.query,
      queryExpanded: Boolean(result.expanded),
      phrases: result.phrases || [],
      channels: result.channels,
      minSimilarity: result.minSimilarity,
      providerStats: result.providerStats || [],
      added: added.length,
      skipped,
      errors: result.errors.slice(0, 8),
    };
    await this.store.update((draft) => {
      const row = draft.tasks.find((item) => item.id === task.id);
      if (!row) throw new Error('任务在发现过程中被删除。');
      row.channels = channels;
      row.discovery = discovery;
      row.lastScanAt = nowIso();
      draft.sources.push(...added);
      this.#touch(draft, task.id);
    });

    let job = null;
    if (autoAnalyze && added.length) {
      job = await this.startExplore({ taskId: task.id, sourceIds: added.map((row) => row.id) });
    }
    return {
      ...discovery,
      autoAnalyze,
      sources: added.map(({ content, ...rest }) => rest),
      job,
    };
  }

  async deepenTaskSources(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    if (asString(task.objective, 12000).length < 8) {
      throw new Error('请先填写研究兴趣/目的，再按引用深入探索。');
    }
    if (this.deepening.has(task.id)) throw new Error('这个项目正在做引用探索，请稍候。');
    this.deepening.add(task.id);
    try {
      const perSource = Math.max(1, Math.min(8, Number(args.perSource) || 4));
      const maxTotal = Math.max(1, Math.min(24, Number(args.maxTotal) || 12));
      const autoAnalyze = args.autoAnalyze !== false;
      const phrases = Array.isArray(task.discovery && task.discovery.phrases)
        ? task.discovery.phrases
        : [];
      const wanted = Array.isArray(args.sourceIds)
        ? new Set(args.sourceIds.map((value) => String(value)))
        : null;
      const targets = state.sources
        .filter((row) => row.taskId === task.id && row.analysis)
        .filter((row) => !wanted || wanted.has(row.id))
        .filter((row) => (row.depth || 0) < 3)
        .slice(0, 6);
      if (!targets.length) {
        throw new Error('先完成至少一条内容的分析，再按它的参考文献/引用做深度探索。');
      }

      const existingKeys = new Set(
        state.sources.filter((row) => row.taskId === task.id).map((row) => sourceKey(row)),
      );
      const added = [];
      const errors = [];
      for (const target of targets) {
        if (added.length >= maxTotal) break;
        try {
          const result = await findCitationNeighbors(this, target, perSource);
          errors.push(...(result.errors || []));
          for (const item of result.items) {
            if (added.length >= maxTotal) break;
            const key = candidateKey(item);
            if (!key || existingKeys.has(key)) continue;
            if (!item.abstract && item.access !== 'open') continue;
            if (!citationRelevant(item, task, phrases)) continue;
            existingKeys.add(key);
            added.push({
              id: newId('src'),
              taskId: task.id,
              type: oneOf(item.type, SOURCE_TYPES, 'paper'),
              title: asString(item.title, 500),
              url: asString(item.url, 3000),
              doi: asString(item.doi, 300),
              authors: asString(item.authors, 600),
              year: asString(item.year, 20),
              venue: asString(item.venue, 400),
              abstract: asString(item.abstract, 12000),
              content: '',
              contentChars: 0,
              status: 'new',
              queued: autoAnalyze,
              provider: item.provider,
              access: item.access || 'meta',
              externalId: item.externalId || '',
              relation: item.relation || 'citation',
              parentSourceId: target.id,
              depth: (target.depth || 0) + 1,
              analysis: null,
              error: null,
              addedAt: nowIso(),
              discoveredAt: nowIso(),
              fetchedAt: null,
              analyzedAt: null,
            });
          }
        } catch (error) {
          errors.push({ channel: 'citation', message: errorMessage(error) });
        }
      }

      const summary = {
        at: nowIso(),
        targets: targets.map((row) => ({ id: row.id, title: row.title })),
        added: added.length,
        errors: errors.slice(0, 8),
      };
      await this.store.update((draft) => {
        const row = draft.tasks.find((item) => item.id === task.id);
        if (!row) throw new Error('任务在引用探索过程中被删除。');
        row.deepening = summary;
        draft.sources.push(...added);
        this.#touch(draft, task.id);
      });
      let job = null;
      if (autoAnalyze && added.length) {
        job = await this.startExplore({ taskId: task.id, sourceIds: added.map((row) => row.id) });
      }
      return {
        ...summary,
        autoAnalyze,
        sources: added.map(({ content, ...rest }) => rest),
        job,
      };
    } finally {
      this.deepening.delete(task.id);
    }
  }

  async reanalyzeSources(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    const sources = state.sources.filter((row) => row.taskId === task.id);
    if (!sources.length) throw new Error('这个项目还没有科研内容。');
    if (this.exploreStatus({ taskId: task.id }).status === 'running') throw new Error('已有分析任务在运行。');
    await this.store.update((draft) => {
      for (const row of draft.sources) {
        if (row.taskId !== task.id) continue;
        row.status = row.content ? 'ready' : 'new';
        row.contentChars = typeof row.content === 'string' ? row.content.length : 0;
        row.analysis = null;
        row.analyzedAt = null;
        if (row.provider !== 'manual' || !row.content) row.fetchedAt = null;
        row.error = null;
      }
      this.#touch(draft, task.id);
    });
    return this.startExplore({ taskId: task.id });
  }

  async refreshSource(args) {
    const state = this.state();
    const source = this.#source(state, args.sourceId || args.id);
    await this.store.update((draft) => {
      const row = draft.sources.find((item) => item.id === source.id);
      row.status = 'fetching';
      row.error = null;
      this.#touch(draft, source.taskId);
    });
    try {
      const fetched = await fetchSourceContent(this, source);
      await this.store.update((draft) => {
        const row = draft.sources.find((item) => item.id === source.id);
        row.content = truncate(fetched.content, 600000);
        row.contentChars = row.content.length;
        row.url = row.url || fetched.url;
        row.status = 'ready';
        row.fetchedAt = nowIso();
        row.error = null;
        this.#touch(draft, source.taskId);
      });
    } catch (error) {
      await this.store.update((draft) => {
        const row = draft.sources.find((item) => item.id === source.id);
        row.status = 'failed';
        row.error = errorMessage(error);
        this.#touch(draft, source.taskId);
      });
      throw error;
    }
    const { content, ...rest } = this.#source(this.state(), source.id);
    return { ...rest, contentChars: content.length };
  }

  async deleteSource(args) {
    const state = this.state();
    const source = this.#source(state, args.sourceId || args.id);
    await this.store.update((draft) => {
      draft.sources = draft.sources.filter((row) => row.id !== source.id);
      draft.extractions = draft.extractions.filter((row) => row.sourceId !== source.id);
      draft.cards = (draft.cards || []).filter((row) => row.sourceId !== source.id);
      this.#touch(draft, source.taskId);
    });
    await this.#rebuildWiki();
    return { deleted: true, sourceId: source.id };
  }

  exploreStatus(args) {
    const state = this.state();
    const taskId = asString(args.taskId, 80);
    if (taskId) return state.jobs[taskId] || { status: 'idle', total: 0, done: 0, current: null };
    return state.jobs;
  }

  async startExplore(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    const requested = Array.isArray(args.sourceIds) ? args.sourceIds.map((id) => asString(id, 80)).filter(Boolean) : [];
    const running = state.jobs[task.id];
    if (running && running.status === 'running') {
      // Queue only what this request actually asked for. The active loop scans
      // `queued` sources, so an explicitly saved source is never pulled in and a
      // historical failure is not retried behind the user's back.
      const queue = state.sources.filter((source) => {
        if (source.taskId !== task.id) return false;
        if (requested.length) return requested.includes(source.id);
        return source.status !== 'analyzed';
      });
      if (queue.length) {
        const ids = new Set(queue.map((source) => source.id));
        await this.store.update((draft) => {
          for (const row of draft.sources) {
            if (ids.has(row.id)) row.queued = true;
          }
          this.#touch(draft, task.id);
        });
      }
      this.pending.add(task.id);
      return running;
    }

    const candidates = state.sources.filter((source) => {
      if (source.taskId !== task.id) return false;
      if (requested.length) return requested.includes(source.id);
      return source.status !== 'analyzed';
    });
    if (!candidates.length) {
      return {
        status: 'idle',
        taskId: task.id,
        total: 0,
        done: 0,
        current: null,
        message: requested.length ? '选中的科研内容都已经分析过。' : '没有待分析的科研内容。',
      };
    }

    const queuedIds = new Set(candidates.map((source) => source.id));
    const job = {
      status: 'running',
      taskId: task.id,
      total: candidates.length,
      done: 0,
      current: null,
      currentTitle: null,
      startedAt: nowIso(),
      finishedAt: null,
      errors: [],
    };
    await this.store.update((draft) => {
      draft.jobs[task.id] = job;
      for (const row of draft.sources) {
        if (queuedIds.has(row.id)) row.queued = true;
      }
      this.#touch(draft, task.id);
    });
    void this.#exploreLoop(task.id, candidates.map((source) => source.id)).catch(async (error) => {
      try {
        await this.store.update((draft) => {
          const job = draft.jobs[task.id];
          if (!job || job.status !== 'running') return;
          job.status = 'failed';
          job.current = null;
          job.currentTitle = null;
          job.finishedAt = nowIso();
          job.note = `探测循环异常：${errorMessage(error)}；可点击继续探索恢复。`;
        });
      } catch (writeError) {
        console.error('[sci-sideband] could not persist failed explore job', writeError);
      }
      console.error('[sci-sideband] explore loop failed', error);
    });
    return job;
  }

  async #exploreLoop(taskId, sourceIds) {
    this.looping.add(taskId);
    const processed = new Set();
    const queue = [];
    for (const sourceId of sourceIds) {
      processed.add(sourceId);
      queue.push(sourceId);
    }
    try {
      while (queue.length) {
        const signal = this.reportControllers.get(taskId)?.signal;
        if (signal?.aborted || this.reportAbort.has(taskId)) {
          await this.store.update((draft) => {
            const job = draft.jobs[taskId];
            if (job) {
              job.status = 'cancelled';
              job.current = null;
              job.currentTitle = null;
              job.finishedAt = nowIso();
              job.note = '文献分析已取消，未完整阅读的记录保持未完成状态。';
            }
          });
          return;
        }
        const sourceId = queue.shift();
        const state = this.state();
        const task = state.tasks.find((row) => row.id === taskId);
        if (!task) break;
        const source = state.sources.find((row) => row.id === sourceId);
        if (!source) {
          await this.#bumpJob(taskId, null, '这条科研内容已被删除。');
          continue;
        }
        await this.store.update((draft) => {
          const job = draft.jobs[taskId];
          if (job && job.status === 'running') {
            job.current = source.id;
            job.currentTitle = source.title;
          }
          const row = draft.sources.find((item) => item.id === source.id);
          if (row) row.queued = false;
        });

        try {
          const content = source.content || '';
          await this.store.update((draft) => {
            const row = draft.sources.find((item) => item.id === source.id);
            if (row) {
              row.status = 'analyzing';
              row.error = null;
            }
            this.#touch(draft, taskId);
          });

          const latestState = this.state();
          const latestTask = latestState.tasks.find((row) => row.id === taskId);
          const latestSource = latestState.sources.find((row) => row.id === source.id);
          const topics = latestState.topics.filter((row) => row.taskId === taskId);
          if (!latestTask || !latestSource) throw new Error('任务或科研内容在分析过程中被删除。');
          const result = await analyzeSource(this, latestTask, topics, { ...latestSource, content });

          await this.store.update((draft) => {
            const row = draft.sources.find((item) => item.id === source.id);
            if (!row) return;
            row.content = truncate(result.content || row.content || '', 600000);
            row.contentChars = row.content.length;
            row.readingMode = result.readingMode || (result.mode === 'model' && row.access === 'open' && row.content.length >= 4000 ? 'full_text' : 'abstract');
            row.readingAt = nowIso();
            row.readingStatus = row.readingMode === 'full_text'
              ? (result.mode === 'model' ? 'critical_analysis_completed' : 'full_text_parsed')
              : 'abstract_only';
            row.status = 'analyzed';
            row.analysis = result.analysis;
            row.analyzedAt = result.analysis.analyzedAt;
            row.error = null;
            row.figures = Array.isArray(result.figures) ? result.figures : row.figures || [];
            const figureAssets = row.figures;
            let figureIndex = 0;
            draft.cards = (Array.isArray(draft.cards) ? draft.cards : []).filter(
              (card) => !(card.sourceId === source.id && card.auto === true),
            );
            for (const card of result.analysis.cards || []) {
              const figure = card.figure ? { ...card.figure } : null;
              if (figure && figureAssets.length) {
                const asset = figureAssetFor(card, figureAssets, figureIndex);
                figureIndex += 1;
                if (asset) {
                  figure.imageUrl = asset.url;
                  figure.imageCaption = asset.caption || asset.alt || '';
                }
              }
              draft.cards.push({
                id: newId('card'),
                taskId,
                sourceId: source.id,
                sourceTitle: row.title || '',
                kind: card.kind,
                title: card.title,
                claim: card.claim,
                data: card.data || null,
                figure,
                tags: card.tags || [],
                theme: card.theme || '',
                strength: card.strength || 'medium',
                auto: true,
                createdAt: nowIso(),
                updatedAt: nowIso(),
              });
            }
            draft.extractions = draft.extractions.filter(
              (item) => !(item.sourceId === source.id && item.auto === true && item.edited !== true),
            );
            const editedLabels = new Set(
              draft.extractions
                .filter((item) => item.sourceId === source.id && item.edited === true)
                .map((item) => item.label),
            );
            for (const point of result.analysis.dataPoints || []) {
              const label = point.label || '观测指标';
              if (editedLabels.has(label)) continue;
              draft.extractions.push({
                id: newId('ext'),
                taskId,
                sourceId: source.id,
                kind: 'metric',
                label,
                value: point.value || '',
                unit: point.unit || '',
                context: point.context || '',
                quote: '',
                confidence: normalizeConfidence(point.confidence),
                auto: true,
                mode: result.mode,
                createdAt: nowIso(),
              });
            }
            for (const finding of result.analysis.findings || []) {
              const label = finding.claim || '可引用结论';
              if (editedLabels.has(label)) continue;
              draft.extractions.push({
                id: newId('ext'),
                taskId,
                sourceId: source.id,
                kind: 'finding',
                label,
                value: '',
                unit: '',
                context: finding.evidence || '',
                quote: finding.quote || '',
                confidence: 'medium',
                auto: true,
                mode: result.mode,
                createdAt: nowIso(),
              });
            }
            const job = draft.jobs[taskId];
            if (job) {
              job.done = (job.done || 0) + 1;
              job.mode = result.mode;
            }
            this.#touch(draft, taskId);
          });
          await this.#publishWiki(source.id);
        } catch (error) {
          await this.store.update((draft) => {
            const row = draft.sources.find((item) => item.id === source.id);
            if (row) {
              row.status = 'failed';
              row.error = errorMessage(error);
            }
            const job = draft.jobs[taskId];
            if (job) {
              job.done = (job.done || 0) + 1;
              if (job.errors.length < JOB_ERRORS_MAX) {
                job.errors.push({ sourceId, title: source.title, message: errorMessage(error) });
              }
            }
            this.#touch(draft, taskId);
          });
        }

        // A source can be added while this job is running; pick it up instead of
        // leaving it pending behind a job that looks busy.
        const fresh = this.state().sources.filter(
          (row) => row.taskId === taskId && row.queued === true && !processed.has(row.id),
        );
        for (const row of fresh) {
          processed.add(row.id);
          queue.push(row.id);
          await this.store.update((draft) => {
            const job = draft.jobs[taskId];
            if (job && job.status === 'running') job.total = (job.total || 0) + 1;
          });
        }
      }
    } finally {
      await this.store.update((draft) => {
        const job = draft.jobs[taskId];
        if (job && job.status === 'running') {
          job.status = job.errors.length && job.done === 0 ? 'failed' : 'done';
          job.current = null;
          job.currentTitle = null;
          job.finishedAt = nowIso();
        }
      });
      this.looping.delete(taskId);
      const restart = this.pending.delete(taskId);
      if (restart) {
        const queuedIds = this.state()
          .sources.filter((row) => row.taskId === taskId && row.queued === true)
          .map((row) => row.id);
        if (queuedIds.length) {
          try {
            await this.startExplore({ taskId, sourceIds: queuedIds });
          } catch {
            /* the next user action reports any remaining failure */
          }
        }
      }
    }
  }

  async #bumpJob(taskId, sourceId, message) {
    await this.store.update((draft) => {
      const job = draft.jobs[taskId];
      if (!job) return;
      job.done = (job.done || 0) + 1;
      if (job.errors.length < JOB_ERRORS_MAX) job.errors.push({ sourceId, title: '', message });
    });
  }

  listExtractions(args) {
    const taskId = asString(args.taskId, 80);
    const sourceId = asString(args.sourceId, 80);
    return this.state().extractions.filter(
      (row) => (!taskId || row.taskId === taskId) && (!sourceId || row.sourceId === sourceId),
    );
  }

  async addExtraction(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    const label = asString(args.label, 400);
    if (!label) throw new Error('证据需要一个指标名。');
    let sourceId = asString(args.sourceId, 80);
    if (sourceId && !state.sources.some((row) => row.id === sourceId && row.taskId === task.id)) sourceId = '';
    const row = {
      id: newId('ext'),
      taskId: task.id,
      sourceId,
      kind: oneOf(args.kind, ['metric', 'finding', 'method', 'limitation', 'note'], 'metric'),
      label,
      value: asString(args.value, 400),
      unit: asString(args.unit, 80),
      context: asString(args.context, 2000),
      quote: asString(args.quote, 1000),
      confidence: normalizeConfidence(args.confidence),
      auto: false,
      mode: 'manual',
      createdAt: nowIso(),
    };
    await this.store.update((draft) => {
      draft.extractions.push(row);
      this.#touch(draft, task.id);
    });
    return row;
  }

  async updateExtraction(args) {
    const state = this.state();
    const id = asString(args.extractionId || args.id, 80);
    const row = state.extractions.find((item) => item.id === id);
    if (!row) throw new Error('找不到这条证据。');
    const patch = {};
    if (args.label !== undefined) {
      const label = asString(args.label, 400);
      if (!label) throw new Error('指标名不能为空。');
      patch.label = label;
    }
    if (args.value !== undefined) patch.value = asString(args.value, 400);
    if (args.unit !== undefined) patch.unit = asString(args.unit, 80);
    if (args.context !== undefined) patch.context = asString(args.context, 2000);
    if (args.quote !== undefined) patch.quote = asString(args.quote, 1000);
    if (args.confidence !== undefined) patch.confidence = normalizeConfidence(args.confidence);
    if (args.sourceId !== undefined) {
      const sourceId = asString(args.sourceId, 80);
      patch.sourceId = sourceId && state.sources.some((source) => source.id === sourceId && source.taskId === row.taskId) ? sourceId : '';
    }
    if (args.kind !== undefined) {
      patch.kind = oneOf(args.kind, ['metric', 'finding', 'method', 'limitation', 'note'], row.kind || 'metric');
    }
    await this.store.update((draft) => {
      const target = draft.extractions.find((item) => item.id === id);
      Object.assign(target, patch, { updatedAt: nowIso(), edited: true });
      this.#touch(draft, row.taskId);
    });
    return this.state().extractions.find((item) => item.id === id);
  }

  async deleteExtraction(args) {
    const state = this.state();
    const id = asString(args.extractionId || args.id, 80);
    const row = state.extractions.find((item) => item.id === id);
    if (!row) throw new Error('找不到这条证据。');
    await this.store.update((draft) => {
      draft.extractions = draft.extractions.filter((item) => item.id !== id);
      this.#touch(draft, row.taskId);
    });
    return { deleted: true, extractionId: id };
  }

  async startReportRun(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    if (this.reportRuns.has(task.id) && (!task.reportRun || task.reportRun.status !== 'running')) {
      // A stale in-memory lock can survive a cancelled/failed run; do not make
      // the project permanently unable to start a new report.
      this.reportRuns.delete(task.id);
    }
    if (this.reportRuns.has(task.id) || this.reporting.has(task.id)) throw new Error('这个任务正在生成/评审报告，请稍候。');
    const readiness = assessEvidenceReadiness(
      state.sources.filter((row) => row.taskId === task.id),
      (state.cards || []).filter((row) => row.taskId === task.id),
      state.extractions.filter((row) => row.taskId === task.id),
    );
    if (!readiness.ok) {
      await this.#setReportRun(task.id, {
        status: 'blocked',
        stage: 'evidence-gate',
        decision: null,
        message: readiness.message,
        readiness,
        finishedAt: nowIso(),
      });
      void this.discoverTaskSources({
        taskId: task.id,
        channels: task.channels,
        perProvider: 100,
        minSimilarity: 0.3,
        autoAnalyze: true,
      }).catch((error) => {
        console.error('[sci-sideband] evidence-gate discovery failed', error);
      });
      return { taskId: task.id, status: 'blocked', stage: 'evidence-gate', message: readiness.message, readiness };
    }
    this.reportAbort.delete(task.id);
    this.reportControllers.set(task.id, new AbortController());
    this.reportRuns.add(task.id);
    const focus = asString(args.focus || task.experimentBrief || task.objective, 4000);
    await this.store.update((draft) => {
      const row = draft.tasks.find((item) => item.id === task.id);
      if (!row) return;
      if (!row.reportRun) this.reportControllers.delete(task.id);
      row.reportRun = {
        status: 'running',
        stage: 'writer',
        focus,
        startedAt: nowIso(),
        reviews: [],
        decision: null,
      };
      this.#touch(draft, task.id);
    });
    void this.#runReport(task.id, focus).catch(async (error) => {
      await this.store.update((draft) => {
        const row = draft.tasks.find((item) => item.id === task.id);
        if (!row) return;
        row.reportRun = {
          ...(row.reportRun || {}),
          status: 'failed',
          stage: 'failed',
          error: errorMessage(error),
          finishedAt: nowIso(),
        };
      });
      this.reportRuns.delete(task.id);
    });
    return { taskId: task.id, status: 'running', stage: 'writer' };
  }

  async cancelReportRun(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    this.reportAbort.add(task.id);
    this.reportControllers.get(task.id)?.abort();
    await this.#setReportRun(task.id, {
      status: 'cancelled',
      stage: 'cancelled',
      message: '用户取消了报告生成。',
      finishedAt: nowIso(),
    });
    return { taskId: task.id, status: 'cancelled' };
  }

  async #setReportRun(taskId, patch) {
    await this.store.updateTask(taskId, (row) => {
      row.reportRun = { ...(row.reportRun || {}), ...patch };
    });
  }

  async #saveGeneration(reportId, reviews, arbitration, round, history = [], revisionPlan = null) {
    await this.store.update((draft) => {
      const row = draft.reports.find((item) => item.id === reportId);
      if (!row) return;
      const entry = {
        round,
        reviews,
        arbitration,
        decision: arbitration.decision,
        revisionPlan,
        finishedAt: nowIso(),
      };
      row.generation = { ...entry, history };
      row.generationHistory = history;
      row.reviewPanel = {
        ...arbitration,
        reviews,
        finalDecision: arbitration.decision,
        feedbackLedger: revisionPlan && revisionPlan.ledger ? revisionPlan.ledger : [],
      };
      row.unreviewed = arbitration.decision !== 'accept';
    });
  }

  /**
   * An abstaining reviewer record. It must never look like an academic zero: the
   * scores are absent (not 0), `decision` is `abstain`, and the reason is kept so
   * the panel and the UI can say "reviewer unavailable" instead of "rejected".
   */
  #unavailableReview(index, reason, attempted = true) {
    const role = REVIEWER_ROLES[index - 1];
    const note = attempted
      ? `Reviewer unavailable: ${reason}`
      : `Reviewer not attempted: ${reason}`;
    return {
      reviewer: index,
      role: role ? role.name : `Reviewer ${index}`,
      scores: null,
      dimensionNotes: {},
      overallAssessment: { overallScore: null, recommendation: 'abstain', summary: note },
      decision: 'abstain',
      reviewerError: true,
      unavailableReason: reason,
      majorConcerns: [],
      minorConcerns: [],
      missingResearchOpportunities: [],
      finalRecommendation: '',
      issues: [],
      suggestions: [],
      reason: note,
    };
  }

  /**
   * Collect the three independent reviews (F8).
   *
   * A reviewer call is a transport, not a verdict: `reviewWriterDraftAs` already
   * retries a failed call up to three times on the F7 ladder (raise the output
   * budget, then shrink the payload). Only after that budget is spent do we record
   * `abstain`, and the panel — not the reviewer — decides what a partial panel
   * means. When two reviewers are already unavailable the third cannot change the
   * outcome (the gate needs all three), so the remaining calls are skipped rather
   * than burning another three timeouts.
   */
  async #collectReviews(taskId, report, focus, prefix) {
    const reviews = [];
    const unavailable = [];
    const notAttempted = [];
    let unavailableReason = '';
    const total = 3;
    for (let index = 1; index <= total; index += 1) {
      if (this.reportAbort.has(taskId)) throw new Error('报告生成已取消。');
      // Two failures already block acceptance; do not spend more timeouts on the
      // remaining reviewer(s). They are still recorded so the panel shows all
      // three positions, but they are tracked separately as "not attempted" so
      // the summary message never claims a call that never happened (G2).
      if (unavailable.length >= 2) {
        unavailable.push(index);
        notAttempted.push(index);
        reviews.push(this.#unavailableReview(index, '已有 2 位 Reviewer 失败，本轮不再调用。', false));
        continue;
      }
      await this.#setReportRun(taskId, { stage: `${prefix}-reviewer-${index}`, reviews });
      if (this.reportAbort.has(taskId)) {
        const error = new Error('报告生成已取消。');
        error.cancelled = true;
        throw error;
      }
      let review = null;
      let lastError = null;
      try {
        // F7 ladder lives inside reviewWriterDraftAs: 3 attempts total
        // (raise the output budget, then slim the payload). F8 reuses that same
        // budget for the single-reviewer case instead of adding a second loop.
        review = await reviewWriterDraftAs(this, this.#task(this.state(), taskId), report, focus, index, {
          attempts: 3,
        });
      } catch (error) {
        if (error.cancelled) throw error;
        lastError = error;
      }
      if (!review) {
        const reason = errorMessage(lastError);
        unavailable.push(index);
        if (!unavailableReason) unavailableReason = reason;
        review = this.#unavailableReview(index, reason, true);
      }
      reviews.push(review);
      await this.#setReportRun(taskId, { reviews });
    }
    return { reviews, reviewerUnavailable: unavailable, reviewerNotAttempted: notAttempted, unavailableReason };
  }

  async #refreshWebSources(taskId) {
    const state = this.state();
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const analyzed = state.sources.filter((source) => source.taskId === taskId && source.analysis).length;
    const last = Date.parse(task.discovery && task.discovery.at ? task.discovery.at : 0) || 0;
    const fresh = last && Date.now() - last < 12 * 60 * 60 * 1000;
    // A large but stale corpus is still stale: refresh online evidence before
    // treating "not in the corpus" as a field-level conclusion.
    if (analyzed >= 20 && fresh) return;
    await this.#setReportRun(taskId, { stage: 'web-research', message: '正在联网补充相关来源…' });
    try {
      await this.discoverTaskSources({
        taskId,
        channels: task.channels,
        perProvider: 50,
        minSimilarity: 0.3,
        autoAnalyze: true,
      });
      const job = this.exploreStatus({ taskId });
      if (job && job.status === 'running') await this.#waitForJob(taskId, 5 * 60 * 1000);
    } catch (error) {
      console.warn('[sci-sideband] online source refresh failed', error);
    }
  }

  /**
   * A `mode: 'fallback'` draft is deterministic evidence assembly, not a
   * model-written manuscript. It must never reach Self-Review, the three
   * reviewers, or the Handling Reviewer: doing so produced a "three-reviewer
   * accepted" paper that no model had written. Stop the run and ask for a human.
   */
  async #stopForWriterUnavailable(taskId, report) {
    const reason = fallbackReason(report);
    const message = writerUnavailableMessage(report);
    const finishedAt = nowIso();
    await this.store.update((draft) => {
      const row = draft.reports.find((item) => item.id === report.id);
      if (row) {
        row.selfReview = null;
        row.generation = {
          decision: 'needs_human',
          modelUnavailable: true,
          reviews: [],
          arbitration: { decision: 'needs_human', modelUnavailable: true, reviews: [], feedback: message },
          history: [],
          finishedAt,
        };
        row.generationHistory = [];
        row.reviewPanel = modelUnavailablePanel(message);
      }
      const taskRow = draft.tasks.find((item) => item.id === taskId);
      if (taskRow) {
        taskRow.reportRun = {
          ...(taskRow.reportRun || {}),
          status: 'needs_human',
          stage: 'writer-unavailable',
          decision: 'needs_human',
          modelUnavailable: true,
          reviews: [],
          reportId: report.id,
          message,
          error: reason,
          finishedAt,
        };
      }
      this.#touch(draft, taskId);
    });
    return { taskId, reportId: report.id, status: 'needs_human', stage: 'writer-unavailable', message };
  }

  async #runReport(taskId, focus) {
    try {
      await this.#refreshWebSources(taskId);
      const task = this.#task(this.state(), taskId);
      let report = await this.createReport({ taskId, focus });
      await this.#setReportRun(taskId, { stage: 'writer', reportId: report.id, reviews: [] });
      // Hard stop: an evidence-assembly draft was never model-written, so it has
      // no manuscript to review. Never score it as accept/reject.
      if (report.mode === 'fallback') {
        await this.#stopForWriterUnavailable(taskId, report);
        return;
      }
      let reviews = [];
      let arbitration = null;
      const history = [];
      let feedbackToWriter = '';
      let feedbackLedger = [];
      let selfReview = null;
      const configuredMax = Number(process.env.DSH_SCISIDEBAND_MAX_REPORT_ROUNDS) || 16;
      const maxRounds = Math.max(8, Math.min(16, configuredMax));
      let lastSignature = '';
      let stagnantRounds = 0;
      for (let round = 1; round <= maxRounds; round += 1) {
        if (this.reportAbort.has(taskId)) throw new Error('报告生成已取消。');
        if (round > 1) {
          await this.#setReportRun(taskId, { stage: `revision-${round - 1}`, arbitration, reviews: [] });
          report = await this.createReport({
            taskId,
            focus,
            feedback: feedbackToWriter || (arbitration && arbitration.feedback) || '',
            reportId: report.id,
            reviewHistory: history,
          });
          // A revision round can also degrade to evidence assembly (for example
          // when the writer route dies mid-loop). Stop instead of reviewing it.
          if (report.mode === 'fallback') {
            await this.#stopForWriterUnavailable(taskId, report);
            return;
          }
        }
        await this.#setReportRun(taskId, { stage: `self-review-${round}`, reviews: [] });
        selfReview = await selfReviewDraft(this, task, report, report.qa);
        report.selfReview = selfReview;
        await this.#setReportRun(taskId, { stage: `reviewers-${round}`, reviews: [] });
        const collected = await this.#collectReviews(taskId, report, focus, `round-${round}`);
        reviews = collected.reviews;
        arbitration = arbitrateReviews(reviews, report.qa);
        // A reviewer that never answered is a provider problem, not an academic
        // verdict. Surface it on the panel so the UI can separate "model
        // unavailable" from "paper rejected" (F8/F9).
        //
        // H1: after two failures the third reviewer is never called but is still
        // recorded as `abstain`, so derive the list from the rows as well. The
        // summary message is built from it and must never come out empty.
        const unavailableIndices = collected.reviewerUnavailable.length
          ? collected.reviewerUnavailable
          : reviews
            .filter((row) => row.reviewerError || row.decision === 'abstain')
            .map((row) => Number(row.reviewer))
            .filter((index) => Number.isFinite(index));
        if (unavailableIndices.length) {
          arbitration = {
            ...arbitration,
            reviewerUnavailable: unavailableIndices,
            reviewerNotAttempted: collected.reviewerNotAttempted,
            unavailableReason: collected.unavailableReason,
          };
        }
        // H1 (P0): a round in which the panel could not answer is a transport
        // failure, not an academic verdict. `needs_human` is terminal: nothing
        // below may soften it back into `rebuttal` and send the writer away to
        // fix a reason no reviewer ever produced.
        const panelUnavailable = collected.reviewerUnavailable.length >= 2
          || (reviews.length > 0 && reviews.every((row) => row.decision === 'abstain'));
        if (panelUnavailable && arbitration.decision !== 'needs_human' && arbitration.decision !== 'reject') {
          arbitration = {
            ...arbitration,
            decision: 'needs_human',
            reviewerPanelUnavailable: true,
            feedback: reviewerUnavailableMessage(unavailableIndices, collected.unavailableReason, collected.reviewerNotAttempted),
          };
        }
        if ((!report.qa || !report.qa.ok) && arbitration.decision !== 'needs_human') {
          arbitration = {
            ...arbitration,
            decision: 'rebuttal',
            qaBlocked: true,
            feedback: `【格式 QA 阻断项】\n${(report.qa && report.qa.errors || []).join('\n')}\n${arbitration.feedback || ''}`,
          };
        }
        if (arbitration.decision === 'accept') {
          const carried = (feedbackLedger || [])
            .filter((row) => row.status !== 'resolved' && row.id)
            .map((row) => String(row.id));
          const answered = new Set((report.revisionResponse || []).map((row) => String(row.issueId || '')));
          const missing = carried.filter((id) => !answered.has(id));
          if (missing.length) {
            arbitration = {
              ...arbitration,
              decision: 'rebuttal',
              revisionCoverageMissing: missing,
              feedback: `【Point-by-Point 不完整】以下 carried issue 未回应：${missing.join(', ')}\n${arbitration.feedback || ''}`,
            };
          }
        }
        // `needs_human` is terminal (H1): a failed panel or an unavailable
        // self-review is not something another writer revision can fix, so the
        // remaining branches only annotate a verdict the panel actually reached.
        if (!selfReview.ready
          && arbitration.decision !== 'reject'
          && arbitration.decision !== 'needs_human') {
          arbitration = {
            ...arbitration,
            decision: selfReview.mode === 'fallback' ? 'needs_human' : 'rebuttal',
            selfReviewBlocked: true,
            selfReviewUnavailable: selfReview.mode === 'fallback',
            feedback: `【Writer 自审未通过】\n${(selfReview.issues || []).map((row) => `${row.dimension || ''} ${row.problem}${row.fix ? ` → ${row.fix}` : ''}`).join('\n')}\n${arbitration.feedback || ''}`,
          };
        }
        const signature = JSON.stringify({
          scores: reviews.map((row) => row.scores),
          issues: reviews.map((row) => (row.majorConcerns || []).map((concern) => `${concern.priority || ''}:${concern.problem || ''}`)),
          self: (selfReview.issues || []).map((row) => row.problem),
        });
        stagnantRounds = arbitration.decision === 'rebuttal' && signature === lastSignature ? stagnantRounds + 1 : 0;
        lastSignature = signature;
        if (stagnantRounds >= 3 && arbitration.decision === 'rebuttal') {
          arbitration = {
            ...arbitration,
            decision: 'needs_human',
            stagnation: true,
            feedback: `连续 ${stagnantRounds} 轮评分与重大问题没有实质变化，停止自动循环。\n${arbitration.feedback || ''}`,
          };
        }
        if (round >= maxRounds
          && arbitration.decision !== 'accept'
          && arbitration.decision !== 'reject'
          && arbitration.decision !== 'needs_human') {
          arbitration = {
            ...arbitration,
            decision: 'needs_human',
            roundLimit: maxRounds,
            feedback: `已达到 ${maxRounds} 轮上限，停止自动循环。\n${arbitration.feedback || ''}`,
          };
        }
        const entry = {
          round,
          selfReview,
          reviews,
          arbitration,
          decision: arbitration.decision,
          revisionResponse: report.revisionResponse || [],
          finishedAt: nowIso(),
          qa: report.qa || null,
        };
        history.push(entry);
        await this.#saveGeneration(report.id, reviews, arbitration, round, history);
        if (arbitration.decision === 'accept' || arbitration.decision === 'reject' || arbitration.decision === 'needs_human') break;
        await this.#setReportRun(taskId, { stage: `synthesis-${round}`, arbitration, reviews: [] });
        const revisionPlan = await synthesizeRevisionPlan(
          this,
          task,
          report,
          focus,
          reviews,
          history,
          feedbackLedger,
        );
        feedbackLedger = revisionPlan.ledger || feedbackLedger;
        const resolved = (feedbackLedger || []).filter((row) => row.status === 'resolved');
        const guard = resolved.length
          ? `\n\n【不得回退的已解决项】\n${resolved.map((row) => `- ${row.id || ''} ${row.text}`).join('\n')}`
          : '';
        const selfFixes = (selfReview.issues || []).map((row) => `- ${row.dimension || ''} ${row.problem}${row.fix ? ` → ${row.fix}` : ''}`).join('\n');
        feedbackToWriter = `${revisionPlan.writerBrief || arbitration.feedback || ''}${guard}${selfFixes ? `\n\n【自审修复项】\n${selfFixes}` : ''}`;
        entry.revisionPlan = revisionPlan;
        await this.#saveGeneration(report.id, reviews, arbitration, round, history, revisionPlan);
      }
      const finished = arbitration && arbitration.decision === 'accept';
      const rejected = arbitration && arbitration.decision === 'reject';
      const needsHuman = !finished && !rejected;
      await this.store.update((draft) => {
        const row = draft.reports.find((item) => item.id === report.id);
        if (row) {
          row.selfReview = selfReview;
          row.reviewPanel = {
            ...arbitration,
            selfReview,
            reviews,
            finalDecision: arbitration.decision,
            feedbackLedger,
            // Reviewed runs always clear the marker so a re-run recovers.
            modelUnavailable: false,
          };
        }
        const taskRow = draft.tasks.find((item) => item.id === taskId);
        if (taskRow) {
          const unavailable = Array.isArray(arbitration.reviewerUnavailable) ? arbitration.reviewerUnavailable : [];
          const notAttempted = Array.isArray(arbitration.reviewerNotAttempted) ? arbitration.reviewerNotAttempted : [];
          const unavailableMessage = unavailable.length
            ? reviewerUnavailableMessage(unavailable, arbitration.unavailableReason, notAttempted)
            : '';
          taskRow.reportRun = {
            ...(taskRow.reportRun || {}),
            status: needsHuman ? 'needs_human' : 'done',
            stage: finished ? 'done' : rejected ? 'rejected' : 'needs_human',
            decision: arbitration.decision,
            modelUnavailable: false,
            reviewerUnavailable: unavailable,
            reviewerNotAttempted: notAttempted,
            unavailableReason: arbitration.unavailableReason || '',
            selfReview,
            arbitration,
            reviews,
            feedbackLedger,
            reportId: report.id,
            message: finished
              ? ''
              : rejected
                ? '存在根本性缺陷或系统性错误，评审拒绝。'
                : unavailableMessage
                  || (arbitration.stagnation
                    ? '连续多轮无实质进展，停止自动循环。'
                    : arbitration.roundLimit
                      ? `达到 ${arbitration.roundLimit} 轮上限，停止自动循环。`
                      : '未达到发表门槛，需人工决定。'),
            finishedAt: nowIso(),
          };
        }
        this.#touch(draft, taskId);
      });
    } catch (error) {
      const cancelled = isCancelledError(error) || /取消/.test(errorMessage(error));
      await this.#setReportRun(taskId, {
        status: cancelled ? 'cancelled' : 'failed',
        stage: cancelled ? 'cancelled' : 'failed',
        error: cancelled ? undefined : errorMessage(error),
        finishedAt: nowIso(),
      });
    } finally {
      this.reportAbort.delete(taskId);
      this.reportControllers.delete(taskId);
      this.reportRuns.delete(taskId);
    }
  }

  async #cacheReportAssets(report) {
    if (!report || !Array.isArray(report.figures)) return;
    const dir = path.join(this.dir, 'assets');
    await fs.mkdir(dir, { recursive: true }).catch(() => {});
    for (const figure of report.figures) {
      if (!figure || !figure.imageUrl || figure.localFile) continue;
      let url;
      try {
        url = new URL(figure.imageUrl);
      } catch {
        continue;
      }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        let response;
        let buffer;
        try {
          response = await fetch(url.href, { signal: controller.signal, redirect: 'error' });
          if (!response.ok) continue;
          const declaredBytes = Number(response.headers.get('content-length') || 0);
          if (declaredBytes > 12 * 1024 * 1024) continue;
          let size = 0;
          const parts = [];
          if (response.body && typeof response.body.getReader === 'function') {
            const reader = response.body.getReader();
            let tooLarge = false;
            while (size <= 12 * 1024 * 1024) {
              const { done, value } = await reader.read();
              if (done) break;
              size += value.byteLength;
              if (size > 12 * 1024 * 1024) { tooLarge = true; break; }
              parts.push(Buffer.from(value));
            }
            if (tooLarge) { await reader.cancel().catch(() => {}); continue; }
          }
          buffer = parts.length ? Buffer.concat(parts) : Buffer.from(await response.arrayBuffer());
        } finally {
          clearTimeout(timer);
        }
        if (!buffer.length || buffer.length > 12 * 1024 * 1024) continue;
        clearTimeout(timer);
        const type = response.headers.get('content-type') || '';
        const validImage = (type === 'image/png' || !type) && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
          || ((type === 'image/jpeg' || !type) && buffer[0] === 0xff && buffer[1] === 0xd8)
          || ((type === 'image/webp' || !type) && buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP')
          || ((type === 'image/gif' || !type) && buffer.subarray(0, 6).toString().startsWith('GIF8'));
        if (!validImage) continue;
        const ext = /jpeg/i.test(type) ? '.jpg' : /webp/i.test(type) ? '.webp' : /gif/i.test(type) ? '.gif' : '.png';
        const name = `${crypto.createHash('sha1').update(figure.imageUrl).digest('hex').slice(0, 16)}${ext}`;
        await fs.writeFile(path.join(dir, name), buffer);
        figure.localFile = name;
      } catch {
        /* leave URL placeholder when the image cannot be cached */
      }
    }
  }

  async createReport(args) {
    const initial = this.state();
    const task = this.#task(initial, args.taskId);
    const existing = args.reportId
      ? initial.reports.find((row) => row.id === asString(args.reportId, 80) && row.taskId === task.id)
      : null;
    if (this.reporting.has(task.id)) throw new Error('这个任务正在生成论述，请等当前生成结束再试。');
    this.reporting.add(task.id);
    const assertNotCancelled = () => {
      if (this.reportAbort.has(task.id)) {
        const error = new Error('报告生成已取消。');
        error.cancelled = true;
        throw error;
      }
    };
    assertNotCancelled();
    try {
      await this.#reviewFigures(task.id, args.focus || task.experimentBrief || task.objective);
      await this.#hydrateFigureAssets(task.id);
      const state = this.state();
      const topics = state.topics.filter((row) => row.taskId === task.id);
      const sources = state.sources.filter((row) => row.taskId === task.id);
      const extractions = state.extractions.filter((row) => row.taskId === task.id);
      const focus = asString(args.focus || task.experimentBrief || task.objective, 4000);
      const selectedCards = (state.cards || []).filter((row) => row.taskId === task.id);
      const generated = await composeReport(
        this,
        task,
        topics,
        sources,
        extractions,
        focus,
        selectedCards,
        asString(args.feedback, 20000),
        Array.isArray(args.reviewHistory) ? args.reviewHistory : [],
      );
      const title = asString(args.title, 300) || generated.title;
      assertNotCancelled();
      const markdown =
        title === generated.title ? generated.markdown : generated.markdown.replace(/^# .*$/m, `# ${title}`);
      const report = {
        id: existing ? existing.id : newId('rpt'),
        taskId: task.id,
        title,
        abstract: generated.abstract,
        keywords: generated.keywords,
        timeline: generated.timeline || [],
        sections: generated.sections,
        figures: generated.figures || [],
        tables: generated.tables || [],
        suggestions: generated.suggestions || [],
        revisionResponse: generated.revisionResponse || [],
        references: generated.references,
        unreviewed: Boolean(args.unreviewed || existing),
        markdown,
        latex: '',
        mode: generated.mode,
        model: generated.model || null,
        note: generated.note || '',
        // A deterministic evidence-assembly draft is not a reviewed manuscript;
        // surface that on the report itself so the UI and any consumer can tell.
        reviewPanel:
          generated.mode === 'fallback'
            ? {
                modelUnavailable: true,
                decision: 'needs_human',
                finalDecision: 'needs_human',
                reviews: [],
                feedbackLedger: [],
                selfReview: null,
                message: `模型生成失败，未进入评审：${asString(generated.note, 2000) || '模型不可用'}`,
              }
            : existing && existing.reviewPanel && existing.mode !== 'fallback'
              ? null
              : null,
        sourceCount: sources.filter((row) => row.analysis).length,
        dataPointCount: extractions.length,
        createdAt: existing ? existing.createdAt : nowIso(),
        revisedAt: existing ? nowIso() : null,
        revisionRound: existing ? (Number(existing.revisionRound) || 1) + 1 : 1,
      };
      Object.assign(report, repairReportContent(report));
      report.qa = auditReport(report);
      report.markdown = reportMarkdown({
        ...report,
        meta: `由科研探索边带生成 · ${new Date().toISOString().slice(0, 10)} · 修复后的结构化稿`,
      });
      await this.#cacheReportAssets(report);
      report.latex = renderLatexReport(report, task);
      assertNotCancelled();
      await this.store.update((draft) => {
        // The model call can outlive the task; never persist an orphan report.
        if (!draft.tasks.some((row) => row.id === task.id)) {
          throw new Error('任务在生成过程中被删除，论述未保存。');
        }
        if (existing) {
          draft.reports = draft.reports.map((row) => (row.id === report.id ? { ...row, ...report } : row));
        } else {
          draft.reports.push(report);
        }
        this.#touch(draft, task.id);
      });
      return report;
    } finally {
      this.reporting.delete(task.id);
    }
  }

  async getReportPdf(args) {
    const state = this.state();
    const report = state.reports.find((row) => row.id === asString(args.reportId || args.id, 80));
    if (!report) throw new Error('找不到这份报告（可能已被删除）。');
    await this.#cacheReportAssets(report);
    const latex = renderLatexReport(report, this.#task(state, report.taskId)) || report.latex;
    if (!latex) throw new Error('这份报告没有可编译的 LaTeX 源。');
    const assetsSignature = (report.figures || []).map((figure) => figure.localFile || figure.imageUrl || '').join('|');
    const pdfHash = crypto.createHash('sha1').update(latex).update('@assets:').update(assetsSignature).digest('hex');
    const dir = path.join(this.dir, 'pdf');
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${report.id}.pdf`);
    // H3: the result always carries `bytes` (and the matching base64 length) so a
    // caller can verify the export instead of trusting an opaque string. A
    // cached file that reads back empty is treated as a cache miss, never as a
    // successful 0-byte export.
    if (report.pdfHash === pdfHash) {
      try {
        const pdf = await fs.readFile(file);
        if (pdf.length) {
          return {
            pdfBase64: pdf.toString('base64'),
            bytes: pdf.length,
            filename: `${report.title || 'report'}.pdf`,
            cached: true,
          };
        }
      } catch {
        /* cache metadata without file: compile below */
      }
    }
    const result = await compileLatexPdf(latex, { assetsDir: path.join(this.dir, 'assets') });
    if (!result.pdf || !result.pdf.length) {
      throw new Error('LaTeX 编译未产出 PDF 内容。');
    }
    await fs.writeFile(file, result.pdf);
    await this.store.update((draft) => {
      const row = draft.reports.find((item) => item.id === report.id);
      if (!row) return;
      row.pdfHash = pdfHash;
      row.figures = report.figures;
    });
    return {
      pdfBase64: result.pdf.toString('base64'),
      bytes: result.pdf.length,
      filename: `${report.title || 'report'}.pdf`,
      engine: result.engine,
      cached: false,
    };
  }

  getReport(args) {
    const state = this.state();
    const report = state.reports.find((row) => row.id === asString(args.reportId || args.id, 80));
    if (!report) throw new Error('找不到这份报告（可能已被删除）。');
    const task = state.tasks.find((row) => row.id === report.taskId);
    return { ...report, latex: renderLatexReport(report, task) };
  }

  async repairReport(args) {
    const state = this.state();
    const report = state.reports.find((row) => row.id === asString(args.reportId || args.id, 80));
    if (!report) throw new Error('找不到这份报告（可能已被删除）。');
    const task = state.tasks.find((row) => row.id === report.taskId);
    const repaired = repairReportContent(report);
    repaired.qa = auditReport(repaired);
    repaired.latex = renderLatexReport(repaired, task);
    repaired.markdown = reportMarkdown({
      ...repaired,
      meta: `由科研探索边带生成 · ${new Date().toISOString().slice(0, 10)} · 修复后的结构化稿`,
    });
    await this.store.update((draft) => {
      const row = draft.reports.find((item) => item.id === report.id);
      if (!row) return;
      Object.assign(row, {
        sections: repaired.sections,
        figures: repaired.figures,
        tables: repaired.tables,
        qa: repaired.qa,
        // The model call can outlive the task; never persist an orphan report.
        latex: repaired.latex,
        markdown: repaired.markdown,
        pdfHash: null,
      });
      this.#touch(draft, report.taskId);
    });
    return repaired;
  }

  async deleteReport(args) {
    const state = this.state();
    const report = state.reports.find((row) => row.id === asString(args.reportId || args.id, 80));
    if (!report) throw new Error('找不到这份报告（可能已被删除）。');
    await this.store.update((draft) => {
      draft.reports = draft.reports.filter((row) => row.id !== report.id);
      this.#touch(draft, report.taskId);
    });
    await fs.rm(path.join(this.dir, 'pdf', `${report.id}.pdf`), { force: true }).catch(() => {});
    return { deleted: true, reportId: report.id };
  }

  listSuggestions(args) {
    const taskId = asString(args.taskId, 80);
    return (this.state().suggestions || [])
      .filter((row) => !taskId || row.taskId === taskId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async createSuggestions(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    if (this.suggesting.has(task.id)) throw new Error('这个任务正在生成实验建议，请稍等。');
    const topics = state.topics.filter((row) => row.taskId === task.id);
    const sources = state.sources.filter((row) => row.taskId === task.id);
    const extractions = state.extractions.filter((row) => row.taskId === task.id);
    if (!sources.some((row) => row.analysis)) {
      throw new Error('还没有已分析的科研内容：先添加内容源并完成一次后台探索，再生成实验建议。');
    }
    const count = Math.max(1, Math.min(6, Number(args.count) || 4));
    const experimentBrief = asString(
      args.experimentBrief !== undefined ? args.experimentBrief : task.experimentBrief,
      4000,
    );
    this.suggesting.add(task.id);
    try {
      const generated = await composeSuggestions(this, task, topics, sources, extractions, count, experimentBrief);
      const batchId = newId('batch');
      const batchAt = nowIso();
      const seen = new Set();
      const items = (generated.items || [])
        .filter((item) => {
          const key = String(item.hypothesis || item.title || '').trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, count);
      if (!items.length) throw new Error('模型没有给出可用的实验建议，请换一个模型或稍后重试。');
      const analyzedSources = sources.filter((source) => source.analysis);
      const referenceMap = new Map(
        analyzedSources.map((source, index) => [
          `[${index + 1}]`,
          {
            label: `[${index + 1}]`,
            title: source.title || '',
            url: source.url || (source.doi ? `https://doi.org/${source.doi}` : ''),
            doi: source.doi || '',
          },
        ]),
      );
      const rows = items.map((item) => ({
        id: newId('exp'),
        taskId: task.id,
        batchId,
        batchAt,
        title: item.title,
        question: item.question || '',
        hypothesis: item.hypothesis,
        rationale: item.rationale,
        approach: item.approach || [],
        design: item.design,
        resources: item.resources || '',
        timeline: item.timeline || '',
        expectedOutcome: item.expectedOutcome || '',
        variables: item.variables || {},
        readouts: item.readouts || [],
        risks: item.risks || [],
        priority: item.priority || 'medium',
        citations: item.citations || [],
        references: (item.citations || []).map((label) => referenceMap.get(label)).filter(Boolean),
        evidence: item.evidence || [],
        review: item.review || null,
        mode: generated.mode,
        model: generated.model || null,
        note: generated.note || '',
        createdAt: batchAt,
      }));
      await this.store.update((draft) => {
        if (!draft.tasks.some((row) => row.id === task.id)) {
          throw new Error('任务在生成过程中被删除，实验建议未保存。');
        }
        draft.suggestions = draft.suggestions || [];
        if (args.replace !== false) {
          draft.suggestions = draft.suggestions.filter((row) => row.taskId !== task.id);
        }
        const taskRow = draft.tasks.find((row) => row.id === task.id);
        if (taskRow) taskRow.experimentBrief = experimentBrief;
        draft.suggestions.push(...rows);
        this.#touch(draft, task.id);
      });
      return {
        items: rows,
        mode: generated.mode,
        model: generated.model || null,
        note: generated.note || '',
        review: generated.review || null,
        requested: count,
        returned: rows.length,
        batchId,
        batchAt,
      };
    } finally {
      this.suggesting.delete(task.id);
    }
  }

  async reviewTaskArtifact(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    const kind = args.kind === 'report' ? 'report' : args.kind === 'writer' ? 'writer' : 'evidence';
    if (this.reviewing.has(task.id)) throw new Error('这个项目正在审核，请稍候。');
    this.reviewing.add(task.id);
    try {
      const focus = asString(args.focus || task.experimentBrief || task.objective, 4000);
      let payload;
      if (kind === 'report' || kind === 'writer') {
        const report = state.reports.find((row) => row.id === asString(args.reportId, 80) && row.taskId === task.id) ||
          state.reports.filter((row) => row.taskId === task.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
        if (!report) throw new Error('还没有可审核的综述。');
        if (kind === 'writer') return await reviewWriterDraft(this, task, report, focus);
        payload = {
          reportId: report.id,
          title: report.title,
          abstract: report.abstract,
          sections: report.sections,
          references: report.references,
          markdown: report.markdown,
        };
      } else {
        payload = {
          evidence: state.extractions
            .filter((row) => row.taskId === task.id)
            .map((row) => ({
              id: row.id,
              sourceId: row.sourceId,
              kind: row.kind,
              label: row.label,
              value: row.value,
              unit: row.unit,
              context: row.context,
              quote: row.quote,
            })),
          cards: (state.cards || [])
            .filter((row) => row.taskId === task.id)
            .map((row) => ({
              id: row.id,
              sourceId: row.sourceId,
              sourceTitle: row.sourceTitle,
              kind: row.kind,
              title: row.title,
              claim: row.claim,
              data: row.data,
              figure: row.figure,
              tags: row.tags,
              theme: row.theme,
              strength: row.strength,
            })),
        };
      }
      return await reviewArtifact(this, task, kind, payload, focus);
    } finally {
      this.reviewing.delete(task.id);
    }
  }

  async startPipeline(args) {
    const state = this.state();
    const task = this.#task(state, args.taskId);
    if (this.pipelineRunning.has(task.id)) throw new Error('这个项目的研究流程正在运行，请稍候。');
    this.pipelineRunning.add(task.id);
    const focus = asString(args.focus || task.experimentBrief || task.objective, 4000);
    const mode = args.mode === 'report' ? 'report' : args.mode === 'ingest' ? 'ingest' : 'full';
    await this.store.update((draft) => {
      const row = draft.tasks.find((item) => item.id === task.id);
      if (!row) return;
      row.pipeline = {
        status: 'running',
        stage: mode === 'report' ? 'writer' : 'grabber',
        mode,
        focus,
        startedAt: nowIso(),
        stages: [],
      };
      this.#touch(draft, task.id);
    });
    void this.#runPipeline(task.id, { focus, count: args.count || 4, mode }).catch(async (error) => {
      await this.#setPipeline(task.id, { status: 'failed', error: errorMessage(error), finishedAt: nowIso() });
      this.pipelineRunning.delete(task.id);
    });
    return { taskId: task.id, status: 'running', stage: mode === 'report' ? 'writer' : 'grabber', mode };
  }

  async #setPipeline(taskId, patch) {
    await this.store.updateTask(taskId, (row) => {
      row.pipeline = { ...(row.pipeline || {}), ...patch };
    });
  }

  async #pipelineStage(taskId, stage, status, extra = {}) {
    const state = this.state();
    const task = state.tasks.find((row) => row.id === taskId);
    const stages = Array.isArray(task && task.pipeline && task.pipeline.stages) ? task.pipeline.stages.slice() : [];
    const index = stages.findIndex((row) => row.stage === stage);
    const row = { stage, status, at: nowIso(), ...extra };
    if (index >= 0) stages[index] = row;
    else stages.push(row);
    await this.#setPipeline(taskId, { stage, stages });
  }

  async #waitForJob(taskId, timeoutMs = 10 * 60 * 1000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const job = this.exploreStatus({ taskId });
      if (!job || job.status !== 'running') return job;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    throw new Error('后台分析超时（10 分钟）。');
  }

  async #reviewFigures(taskId, focus) {
    if (this.figureReviewing.has(taskId)) return null;
    const state = this.state();
    const task = state.tasks.find((row) => row.id === taskId);
    if (!task) return null;
    const figures = (state.cards || []).filter((card) => card.taskId === taskId && card.kind === 'figure');
    if (!figures.length) return null;
    this.figureReviewing.add(taskId);
    try {
      const review = await reviewFigureCards(this, task, figures, focus || task.experimentBrief || task.objective);
      const keep = new Map(review.keep.map((row) => [row.id, row]));
      const junkUrl = /(?:logo|icon|design-system|static\.arxiv\.org\/static|smileybones|favicon)/i;
      const protectedImages = new Set(
        figures
          .filter((card) => card.figure && card.figure.imageUrl && !junkUrl.test(card.figure.imageUrl))
          .map((card) => card.id),
      );
      const deletes = new Set(
        review.delete
          .map((row) => row.id)
          .filter((id) => !protectedImages.has(id)),
      );
      let merged = 0;
      await this.store.update((draft) => {
        draft.cards = Array.isArray(draft.cards) ? draft.cards : [];
        for (const card of draft.cards) {
          if (card.taskId !== taskId || card.kind !== 'figure') continue;
          const kept = keep.get(card.id);
          if (kept) {
            card.theme = kept.theme || card.theme;
            card.figure = {
              ...(card.figure || {}),
              role: kept.role || (card.figure && card.figure.role) || '',
              takeaway: kept.takeaway || (card.figure && card.figure.takeaway) || '',
            };
            card.updatedAt = nowIso();
          }
        }
        for (const op of review.merge) {
          const rows = op.ids.map((id) => draft.cards.find((card) => card.id === id && card.taskId === taskId && card.kind === 'figure')).filter(Boolean);
          if (rows.length < 2) continue;
          const target = rows[0];
          target.theme = op.theme || target.theme;
          target.figure = {
            ...(target.figure || {}),
            role: op.role || (target.figure && target.figure.role) || '',
            takeaway: op.takeaway || (target.figure && target.figure.takeaway) || '',
          };
          target.mergedFrom = [...new Set([...(target.mergedFrom || []), ...rows.slice(1).map((row) => row.id)])];
          const remove = new Set(rows.slice(1).map((row) => row.id));
          draft.cards = draft.cards.filter((card) => !remove.has(card.id));
          merged += remove.size;
        }
        if (deletes.size) draft.cards = draft.cards.filter((card) => card.taskId !== taskId || card.kind !== 'figure' || !deletes.has(card.id));
        const row = draft.tasks.find((item) => item.id === taskId);
        if (row) row.figuresReviewedAt = nowIso();
      });
      return { ...review, merged, deleted: deletes.size };
    } catch {
      return null;
    } finally {
      this.figureReviewing.delete(taskId);
    }
  }

  async #consolidateKnowledge(taskId) {
    if (this.knowledgeReviewing.has(taskId) || this.pipelineRunning.has(taskId) || this.reviewing.has(taskId)) return null;
    const state = this.state();
    const task = state.tasks.find((row) => row.id === taskId);
    if (!task) return null;
    const cards = (state.cards || []).filter((card) => card.taskId === taskId);
    if (!cards.length) return null;
    const latest = cards.reduce((max, card) => Math.max(max, Date.parse(card.updatedAt || card.createdAt || 0) || 0), 0);
    const reviewedAt = Date.parse(task.knowledgeReviewedAt || 0) || 0;
    if (reviewedAt && reviewedAt >= latest) return null;
    this.knowledgeReviewing.add(taskId);
    try {
      await this.store.update((draft) => {
        draft.router = {
          ...(draft.router || {}),
          status: 'evidence-review',
          lastTickAt: nowIso(),
          taskId,
          message: 'Evidence reviewer is classifying/merging knowledge cards',
        };
      });
      const review = await this.reviewTaskArtifact({
        taskId,
        kind: 'evidence',
        focus: task.experimentBrief || task.objective,
      });
      const ops = await this.#applyCardOps(taskId, review);
      await this.#reviewFigures(taskId, task.experimentBrief || task.objective);
      const remaining = (this.state().cards || []).filter((card) => card.taskId === taskId && !card.theme).length;
      await this.store.update((draft) => {
        const row = draft.tasks.find((item) => item.id === taskId);
        if (row) row.knowledgeReviewedAt = remaining ? null : nowIso();
        draft.router = {
          ...(draft.router || {}),
          status: 'idle',
          lastRunAt: nowIso(),
          taskId,
          message: `Knowledge consolidated: ${ops.classified} classified, ${ops.merged} merged${remaining ? `, ${remaining} pending classification` : ''}`,
        };
      });
      return { review, ops };
    } catch (error) {
      await this.store.update((draft) => {
        draft.router = {
          ...(draft.router || {}),
          status: 'idle',
          lastRunAt: nowIso(),
          taskId,
          message: `Knowledge review failed: ${errorMessage(error)}`,
        };
      });
      return null;
    } finally {
      this.knowledgeReviewing.delete(taskId);
    }
  }

  async #applyCardOps(taskId, review) {
    const ops = review && review.cardOps ? review.cardOps : {};
    const classify = Array.isArray(ops.classify) ? ops.classify : [];
    const merges = Array.isArray(ops.merge) ? ops.merge : [];
    const deletes = Array.isArray(ops.delete) ? ops.delete : [];
    if (!classify.length && !merges.length && !deletes.length) return { classified: 0, merged: 0, deleted: 0 };
    let counts = { classified: 0, merged: 0, deleted: 0 };
    await this.store.update((draft) => {
      draft.cards = Array.isArray(draft.cards) ? draft.cards : [];
      const byId = new Map(draft.cards.map((card) => [card.id, card]));
      for (const op of classify.slice(0, 80)) {
        const card = byId.get(asString(op.id, 80));
        if (!card || card.taskId !== taskId) continue;
        if (op.theme) card.theme = asString(op.theme, 160);
        const tags = Array.isArray(op.tags) ? op.tags.map((tag) => asString(tag, 60)).filter(Boolean).slice(0, 8) : [];
        if (tags.length) card.tags = [...new Set([...(card.tags || []), ...tags])].slice(0, 8);
        card.updatedAt = nowIso();
        counts.classified += 1;
      }
      for (const op of merges.slice(0, 40)) {
        const ids = Array.isArray(op.ids) ? op.ids.map((id) => asString(id, 80)).filter(Boolean) : [];
        const cards = ids.map((id) => byId.get(id)).filter((card) => card && card.taskId === taskId);
        if (cards.length < 2) continue;
        const keep = cards[0];
        keep.title = asString(op.title, 300) || keep.title;
        keep.claim = asString(op.claim, 1600) || keep.claim;
        keep.theme = asString(op.theme, 160) || keep.theme;
        const tags = Array.isArray(op.tags) ? op.tags.map((tag) => asString(tag, 60)).filter(Boolean) : [];
        keep.tags = [...new Set([...(keep.tags || []), ...tags])].slice(0, 8);
        keep.mergedFrom = [...new Set([...(keep.mergedFrom || []), ...cards.slice(1).map((card) => card.id)])];
        keep.updatedAt = nowIso();
        const remove = new Set(cards.slice(1).map((card) => card.id));
        draft.cards = draft.cards.filter((card) => !remove.has(card.id));
        counts.merged += remove.size;
      }
      for (const op of deletes.slice(0, 80)) {
        const id = asString(op.id, 80);
        const before = draft.cards.length;
        draft.cards = draft.cards.filter((card) => card.id !== id || card.taskId !== taskId);
        if (draft.cards.length < before) counts.deleted += 1;
      }
      this.#touch(draft, taskId);
    });
    return counts;
  }

  async #runPipeline(taskId, options) {
    // Declared for both ingest and report modes. Ingest may inspect the
    // review result after its optional analysis branch; it must never throw
    // a scope error when retrieval is partial or cancelled.
    let evidenceReview = null;
    try {
      if (options.mode !== 'report') {
      await this.#pipelineStage(taskId, 'grabber', 'running');
      let grabbed = { added: 0, skipped: 0, errors: [] };
      try {
        grabbed = await this.discoverTaskSources({
          taskId,
          perProvider: 100,
          minSimilarity: 0.3,
          autoAnalyze: false,
        });
      } catch (error) {
        grabbed = { added: 0, skipped: 0, errors: [{ message: errorMessage(error) }] };
      }
      await this.#pipelineStage(taskId, 'grabber', 'done', {
        added: grabbed.added || 0,
        skipped: grabbed.skipped || 0,
      });

      await this.#pipelineStage(taskId, 'analysis', 'running');
      let analyzeError = null;
      try {
        await this.startExplore({ taskId });
        await this.#waitForJob(taskId);
      } catch (error) {
        analyzeError = errorMessage(error);
      }
      await this.#pipelineStage(taskId, 'analysis', 'done', { error: analyzeError });

      await this.#pipelineStage(taskId, 'reviewer', 'running');
      evidenceReview = null;
      try {
        evidenceReview = await this.reviewTaskArtifact({ taskId, kind: 'evidence', focus: options.focus });
      } catch (error) {
        evidenceReview = { approved: false, unavailable: true, summary: errorMessage(error) };
      }
      await this.#pipelineStage(taskId, 'reviewer', 'done', {
        approved: evidenceReview.approved,
        score: evidenceReview.score,
        summary: evidenceReview.summary,
      });
      const cardOps = await this.#applyCardOps(taskId, evidenceReview);
      await this.#setPipeline(taskId, { cardOps });
      }

      if (options.mode === 'ingest') {
        await this.#setPipeline(taskId, {
          status: evidenceReview && evidenceReview.unavailable ? 'needs_human' : 'done',
          stage: evidenceReview && evidenceReview.unavailable ? 'reviewer-unavailable' : 'knowledge',
          finishedAt: nowIso(),
          message: evidenceReview && evidenceReview.unavailable ? evidenceReview.summary : 'Router ingest completed: knowledge cards updated.',
        });
        await this.store.update((draft) => {
          draft.router = {
            ...(draft.router || {}),
            status: 'idle',
            lastRunAt: nowIso(),
            taskId,
            message: evidenceReview && evidenceReview.unavailable ? evidenceReview.summary : 'Knowledge base updated',
          };
        });
        return;
      }

      await this.#pipelineStage(taskId, 'writer', 'running');
      let suggestions = null;
      let report = null;
      if (options.mode !== 'report') {
        try {
          suggestions = await this.createSuggestions({
            taskId,
            count: options.count || 4,
            experimentBrief: options.focus,
          });
        } catch (error) {
          suggestions = { returned: 0, error: errorMessage(error) };
        }
      }
      try {
        report = await this.createReport({ taskId, focus: options.focus, unreviewed: true });
      } catch (error) {
        report = { error: errorMessage(error) };
      }
      await this.#pipelineStage(taskId, 'writer', 'done', {
        proposals: suggestions && suggestions.returned ? suggestions.returned : 0,
        reportId: report && report.id ? report.id : null,
      });

      await this.#pipelineStage(taskId, 'writer-review', 'running');
      let writerReview = null;
      if (report && report.id && report.mode !== 'fallback') {
        try {
          writerReview = await this.reviewTaskArtifact({
            taskId,
            kind: 'writer',
            reportId: report.id,
            focus: options.focus,
          });
        } catch (error) {
          writerReview = { approved: false, unavailable: true, summary: errorMessage(error) };
        }
      } else {
        writerReview = { approved: false, score: 0, summary: '没有生成可审核的稿件。' };
      }
      await this.#pipelineStage(taskId, 'writer-review', 'done', {
        approved: writerReview.approved,
        score: writerReview.score,
        summary: writerReview.summary,
        issues: writerReview.issues || [],
      });

      await this.#setPipeline(taskId, {
        status: writerReview && writerReview.unavailable ? 'needs_human' : 'done',
        stage: writerReview && writerReview.unavailable ? 'writer-unavailable' : 'done',
        finishedAt: nowIso(),
        writerReview,
      });
    } catch (error) {
      await this.#setPipeline(taskId, {
        status: 'failed',
        error: errorMessage(error),
        finishedAt: nowIso(),
      });
    } finally {
      this.pipelineRunning.delete(taskId);
    }
  }

  async deleteSuggestion(args) {
    const state = this.state();
    const id = asString(args.suggestionId || args.id, 80);
    const row = (state.suggestions || []).find((item) => item.id === id);
    if (!row) throw new Error('找不到这条实验建议。');
    await this.store.update((draft) => {
      draft.suggestions = (draft.suggestions || []).filter((item) => item.id !== id);
      this.#touch(draft, row.taskId);
    });
    return { deleted: true, suggestionId: id };
  }
}
