import fs from 'node:fs/promises';
import path from 'node:path';
import { assessEvidenceReadiness } from './analysis.js';
import { createResearchPlan, gateSnapshot, makeJob } from './research-job.js';
import { bibliographyTex, claimEvidenceRows, jobDirectory, sourceMetadata } from './job-artifacts.js';
import { createReviewDocx } from '../scripts/docx-export.mjs';

/** Coordinates the existing research pipeline without owning or replacing any
 * Writer or Independent Reviewer. One input produces one persistent domain job.
 * It remains a very small coordinator over ResearchLab's existing action layer.
 */
export class ResearchOrchestrator {
  constructor(lab) {
    this.lab = lab;
    this.controllers = new Map();
    this.starting = new Map();
  }

  get(taskId) {
    const store = this.lab.store.getState();
    const task = store.tasks.find((row) => row.id === taskId);
    if (!task) throw new Error('找不到这个科研项目。');
    if (!task.researchJob) throw new Error('这个项目还没有自动综述任务。');
    return {
      job: task.researchJob,
      reports: store.reports.filter((report) => report.taskId === taskId),
    };
  }

  async start({ domain, researchQuestions }) {
    const plan = createResearchPlan(String(domain || '').trim(), String(researchQuestions || '').trim());
    const key = `${plan.domain.toLowerCase()}\n${plan.objective}`;
    if (this.starting.has(key)) return this.starting.get(key);
    const task = this.startOne(domain, plan).finally(() => this.starting.delete(key));
    this.starting.set(key, task);
    return task;
  }

  async startOne(domain, plan) {
    const key = `${plan.domain.toLowerCase()}\n${plan.objective}`;
    const existing = this.lab.store.getState().tasks.find((task) =>
      task.researchJob && `${task.researchJob.domain.toLowerCase()}\n${task.researchJob.objective}` === key
    );
    if (existing) return { job: existing.researchJob, task: existing };
    const task = await this.lab.createTask({ title: plan.domain.slice(0, 180), field: plan.domain, objective: plan.objective, autoScan: false });
    const job = makeJob(task, plan);
    await this.lab.store.update((draft) => {

      draft.tasks.find((row) => row.id === task.id).researchJob = job;
    });
    void this.run(task.id).catch(async (error) => {
      await this.stage(task.id, 'failed', { status: 'failed', blockers: [String(error.message || error)] });
    });
    return { job: this.#job(task.id), task };
  }

  #job(taskId) {
    return this.lab.store.getState().tasks.find((row) => row.id === taskId)?.researchJob || null;
  }

  async stage(taskId, stage, patch = {}) {
    await this.lab.store.update((draft) => {
      const row = draft.tasks.find((task) => task.id === taskId);
      if (!row) return;
      row.researchJob = {
        ...row.researchJob,
        ...patch,
        stage,
        updatedAt: new Date().toISOString(),
        ...(patch.status && patch.status !== 'running' ? { finishedAt: new Date().toISOString() } : {}),
      };
    });
  }

  async discover(taskId) {
    const before = this.lab.store.getState().sources.filter((row) => row.taskId === taskId).length;
    await this.stage(taskId, 'literature-discovery');
    try {
      await this.lab.discoverTaskSources({ taskId, perProvider: 50, autoAnalyze: true });
      const after = this.lab.store.getState().sources.filter((row) => row.taskId === taskId).length;
      if (after > before) return true;
      return false;
    } catch (error) {
      // Record real discovery failure. It is not evidence completeness.
      await this.stage(taskId, 'literature-discovery', {
        status: 'needs_human', blockers: [String(error.message || error)],
      });
      return false;
    }
  }

  async run(taskId) {
    const controller = new AbortController();
    this.controllers.set(taskId, controller);
    const timeout = setTimeout(() => controller.abort(), 2 * 60 * 60 * 1000);
    try {
      const discoveryDone = await this.discover(taskId);
      if (!discoveryDone) {
        await this.stage(taskId, 'needs_human', { blockers: ['检索没有新增可阅读的论文，未达到研究覆盖条件。'] });
        return;
      }
      await this.stage(taskId, 'paper-analysis');
      await this.lab.startExplore({ taskId });
      const waitMs = 60 * 60 * 1000;
      const startedAt = Date.now();
      while (this.lab.exploreStatus({ taskId }).status === 'running') {
        if (controller.signal.aborted || Date.now() - startedAt > waitMs) {
          await this.stage(taskId, 'needs_human', { blockers: ['分析任务已取消或超时，未进入写作。'] });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      const readiness = assessEvidenceReadiness(
        this.lab.store.getState().sources.filter((row) => row.taskId === taskId),
        this.lab.store.getState().cards.filter((row) => row.taskId === taskId),
        this.lab.store.getState().extractions.filter((row) => row.taskId === taskId),
      );
      if (!readiness.ok) {
        await this.stage(taskId, 'needs_human', { blockers: [readiness.message] });
        return;
      }
      const run = await this.lab.startReportRun({ taskId });
      if (run.status === 'blocked') {
        await this.stage(taskId, 'needs_human', { blockers: [run.message] });
        return;
      }
      const reportStartedAt = Date.now();
      await this.stage(taskId, 'writer-review');
      let activeRun = null;
      for (;;) {
        activeRun = this.lab.store.getState().tasks.find((row) => row.id === taskId)?.reportRun;
        if (activeRun && activeRun.status !== 'running') break;
        if (controller.signal.aborted || Date.now() - reportStartedAt > 2 * 60 * 60 * 1000) {
          await this.stage(taskId, 'cancelled', { status: 'cancelled', blockers: ['写作与评审任务已取消或超时。'] });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      const report = this.lab.store.getState().reports.find((row) => row.id === activeRun.reportId);
      const state = gateSnapshot({
        plan: this.#job(taskId).plan,
        sources: this.lab.store.getState().sources.filter((row) => row.taskId === taskId),
        extractions: this.lab.store.getState().extractions.filter((row) => row.taskId === taskId),
        report,
        readiness,
      });
      const complete = activeRun.decision === 'accept' && state.finalPublicationAudit.pass;
      let artifacts = null;
      if (complete) {
        artifacts = await this.export({ taskId });
      }
      await this.stage(taskId, 'final-quality-audit', {
        status: complete ? 'done' : 'needs_human',
        gate: state,
        artifacts,
        progress: {
          ...this.#job(taskId).progress,
          discovered: this.lab.store.getState().sources.filter((row) => row.taskId === taskId).length,
          analyzed: this.lab.store.getState().sources.filter((row) => row.taskId === taskId && row.analysis).length,
          capturedEvidenceRows: this.lab.store.getState().extractions.filter((row) => row.taskId === taskId).length,
          classifications: this.lab.store.getState().cards.filter((row) => row.taskId === taskId).length,
          decision: activeRun.decision,
          reportId: activeRun.reportId,
          message: activeRun.message || '',
        },
        blockers: complete ? [] : [activeRun.message || '未达到综述质量门槛。'],
      });
    } finally {
      clearTimeout(timeout);
      this.controllers.delete(taskId);
    }
  }

  async export({ taskId }) {
    const task = this.lab.store.getState().tasks.find((row) => row.id === taskId);
    const job = task?.researchJob;
    if (!job) throw new Error('找不到这个自动综述任务。');
    const reports = this.lab.store.getState().reports.filter((row) => row.taskId === taskId);
    const report = reports.find((row) => row.id === job.progress?.reportId) || reports[0];
    if (!report) throw new Error('报告尚未生成，不能导出完整研究包。');
    const dir = jobDirectory(this.lab.dir, job.id);
    const sources = this.lab.store.getState().sources.filter((row) => row.taskId === taskId);
    const extractions = this.lab.store.getState().extractions.filter((row) => row.taskId === taskId);
    const review = report.reviewPanel || {};
    const files = {
      'planning/research_questions.json': job.plan,
      'literature/paper_registry.json': sourceMetadata(sources),
      'analysis/claim_evidence.json': claimEvidenceRows(taskId, extractions),
      'analysis/taxonomy.json': report.plan || { note: '此版本没有独立的结构化分类结果。' },
      'analysis/historical_timeline.json': report.timeline || [],
      'review/reviewer_1.json': (review.reviews || []).find((row) => row.reviewer === 1) || null,
      'review/reviewer_2.json': (review.reviews || []).find((row) => row.reviewer === 2) || null,
      'review/reviewer_3.json': (review.reviews || []).find((row) => row.reviewer === 3) || null,
      'review/meta_review.json': review,
      'review/revision_history.json': report.generationHistory || [],
      'audit/quality_report.json': report.qa,
      'artifacts/final_review.md': report.markdown || '',
      'artifacts/final_review.tex': report.latex || '',
      'artifacts/references.bib': bibliographyTex(report.references || []),
    };
    for (const [name, value] of Object.entries(files)) {
      const file = path.join(dir, name);
      await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => {});
      await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2), 'utf8');
    }
    const pdf = await this.lab.getReportPdf({ reportId: report.id });
    const pdfPath = path.join(dir, 'artifacts/final_review.pdf');
    await fs.writeFile(pdfPath, Buffer.from(pdf.pdfBase64, 'base64'));
    let docxError = null;
    try {
      await createReviewDocx({ report, outputPath: path.join(dir, 'artifacts/final_review.docx') });
    } catch (error) { docxError = String(error.message || error); }
    return {
      directory: dir,
      markdown: path.join(dir, 'artifacts/final_review.md'),
      pdf: pdfPath,
      docx: docxError ? null : path.join(dir, 'artifacts/final_review.docx'),
      docxError,
      bibliography: path.join(dir, 'artifacts/references.bib'),
      metadata: path.join(dir, 'literature/paper_registry.json'),
      claims: path.join(dir, 'analysis/claim_evidence.json'),
    };
  }

  async recover() {
    await this.lab.store.update((draft) => {
      for (const task of draft.tasks) {
        if (task.researchJob?.status === 'running') {
          task.researchJob.status = 'needs_human';
          task.researchJob.stage = 'interrupted';
          task.researchJob.finishedAt = new Date().toISOString();
          task.researchJob.blockers = [...(task.researchJob.blockers || []), '进程重启中断了自动综述，未将其作为已完成工作。'];
        }
      }
    });
  }
}
