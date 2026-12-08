import fs from 'node:fs/promises';
import path from 'node:path';
import { assessEvidenceReadiness } from './analysis.js';
import { createResearchPlan, gateSnapshot, makeJob, readingState } from './research-job.js';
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
    this.originalCancel = lab.cancelReportRun.bind(lab);
    lab.cancelReportRun = async (args) => {
      const result = await this.originalCancel(args);
      const controller = this.controllers.get(args.taskId);
      controller?.abort();
      await this.stage(args.taskId, 'cancelled', {
        status: 'cancelled',
        blockers: ['用户取消了自动综述；未将未完成的报告作为最终产物。'],
      });
      return result;
    };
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
    if (existing) {
      const job = existing.researchJob;
      if (job.status === 'running' || job.status === 'done' || this.controllers.has(existing.id)) return { job, task: existing };
      const progress = this.progress(existing.id);
      await this.lab.store.updateTask(existing.id, (task) => {
        task.researchJob = {
          ...task.researchJob,
          status: 'running',
          stage: 'resuming',
          blockers: [],
          finishedAt: null,
          resumeCount: (task.researchJob?.resumeCount || 0) + 1,
          previousFailure: task.researchJob?.blockers?.slice(-2) || [],
          progress: { ...progress, decision: null, message: '' },
        };
      });
      const task = this.lab.store.getState().tasks.find((row) => row.id === existing.id);
      void this.run(existing.id).catch(async (error) => {
        await this.stage(existing.id, 'failed', { status: 'failed', blockers: [String(error.message || error)] });
      });
      return { job: task.researchJob, task };
    }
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

  progress(taskId) {
    const state = this.lab.store.getState();
    const sources = state.sources.filter((row) => row.taskId === taskId);
    const analyzed = sources.filter((row) => row.analysis);
    return {
      discovered: sources.length,
      analyzed: analyzed.length,
      capturedEvidenceRows: state.extractions.filter((row) => row.taskId === taskId).length,
      classifications: state.cards.filter((row) => row.taskId === taskId).length,
      reading: sources.reduce((summary, source) => {
        const state = readingState(source);
        if (state === 'critical_analysis_completed' || state === 'full_text_parsed') summary.fullText += 1;
        if (state === 'abstract_only') summary.abstract += 1;
        if (state === 'metadata_only') summary.metadata += 1;
        if (state === 'critical_analysis_completed') summary.critical += 1;
        return summary;
      }, { fullText: 0, abstract: 0, metadata: 0, critical: 0 }),
    };
  }

  refreshProgress(taskId) {
    const before = this.#job(taskId)?.progress || {};
    const next = this.progress(taskId);
    if (['discovered', 'analyzed', 'capturedEvidenceRows', 'classifications'].every((key) => before[key] === next[key])
      && JSON.stringify(before.reading || {}) === JSON.stringify(next.reading || {})) return false;
    return this.stage(taskId, this.#job(taskId).stage, { progress: { ...before, ...next } });
  }

  async stage(taskId, stage, patch = {}) {
    await this.lab.store.updateTask(taskId, (row) => {
      const requestedStatus = patch.status || (['failed', 'cancelled', 'needs_human', 'interrupted', 'done'].includes(stage) ? stage : 'running');
      row.researchJob = {
        ...row.researchJob,
        ...patch,
        status: requestedStatus,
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
      const resuming = Boolean((this.#job(taskId)?.resumeCount || 0) > 0);
      return after > before || before > 0 && resuming;
    } catch (error) {
      const resumingWithStoredSources = before > 0 && (this.#job(taskId)?.resumeCount || 0) > 0;
      await this.stage(taskId, 'literature-discovery', {
        status: resumingWithStoredSources ? 'running' : 'needs_human',
        blockers: [String(error.message || error)],
      });
      // A restore may continue from sources already read. A fresh job may not
      // pretend to restore a corpus that it never had.
      return resumingWithStoredSources;
      return false;
    }
  }

  async run(taskId) {
    const controller = new AbortController();
    this.controllers.set(taskId, controller);
    const timeout = setTimeout(() => controller.abort(), 2 * 60 * 60 * 1000);
    this.lab.reportAbort?.delete(taskId);
    this.lab.reportControllers?.set(taskId, controller);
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
        await this.refreshProgress(taskId);
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      await this.refreshProgress(taskId);
      let readiness = assessEvidenceReadiness(
        this.lab.store.getState().sources.filter((row) => row.taskId === taskId),
        this.lab.store.getState().cards.filter((row) => row.taskId === taskId),
        this.lab.store.getState().extractions.filter((row) => row.taskId === taskId),
      );
      const retrievalAttempts = (this.#job(taskId).retrievalAttempts || 0);
      if (!readiness.ok && retrievalAttempts < 2) {
        await this.stage(taskId, 'citation-discovery', {
          blockers: [`证据条件暂未达到：${readiness.message}。自动进行引用回溯。`],
          retrievalAttempts: retrievalAttempts + 1,
        });
        const analyzed = this.lab.store.getState().sources.filter((row) => row.taskId === taskId && row.analysis);
        if (analyzed.length) {
          let retrieved = null;
          let error = null;
          try {
            retrieved = await this.lab.deepenTaskSources({
              taskId,
              sourceIds: analyzed.map((row) => row.id).slice(0, 8),
              perSource: 4,
              maxTotal: Math.min(24, Math.max(6, analyzed.length)),
              autoAnalyze: true,
            });
          } catch (failure) {
            error = String(failure.message || failure);
          }
          if (controller.signal.aborted) return;
          await this.stage(taskId, 'paper-analysis', {
            blockers: [retrieved && retrieved.added > 0
              ? `引用回溯新增 ${retrieved.added} 篇候选论文，继续阅读。`
              : error ? `引用回溯失败：${error}` : retrieved && retrieved.errors?.length
                ? `引用服务未完成：${retrieved.errors.map((row) => row.message || `${row.channel}: ${row.error}`).join('；')}`
                : '引用回溯没有新增可阅读论文；未改写研究覆盖状态。'],
          });
        }
        await this.lab.startExplore({ taskId });
        const resumeAt = Date.now();
        while (this.lab.exploreStatus({ taskId }).status === 'running') {
          if (controller.signal.aborted || Date.now() - resumeAt > 60 * 60 * 1000) return;
          await this.refreshProgress(taskId);
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
        await this.refreshProgress(taskId);
        readiness = assessEvidenceReadiness(
          this.lab.store.getState().sources.filter((row) => row.taskId === taskId),
          this.lab.store.getState().cards.filter((row) => row.taskId === taskId),
          this.lab.store.getState().extractions.filter((row) => row.taskId === taskId),
        );
      }
      if (!readiness.ok) {
        await this.stage(taskId, 'needs_human', { status: 'needs_human', blockers: [readiness.message] });
        return;
      }
      const run = await this.lab.startReportRun({ taskId });
      const reportController = this.lab.reportControllers?.get(taskId);
      if (reportController && reportController !== controller) {
        if (controller.signal.aborted) reportController.abort();
        else controller.signal.addEventListener('abort', () => reportController.abort(), { once: true });
      }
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

  async export({ taskId, reportId }) {
    const task = this.lab.store.getState().tasks.find((row) => row.id === taskId);
    const job = task?.researchJob;
    if (!job) throw new Error('找不到这个自动综述任务。');
    const reports = this.lab.store.getState().reports.filter((row) => row.taskId === taskId);
    const report = reportId ? reports.find((row) => row.id === reportId) : reports.find((row) => row.id === job.progress?.reportId) || reports[0];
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
    const tasks = this.lab.store.getState().tasks.filter((task) => task.researchJob?.status === 'running');
    if (!tasks.length) return;
    for (const current of tasks) {
      await this.lab.store.updateTask(current.id, (task) => {
        task.researchJob.recovered = true;
        task.researchJob.status = 'needs_human';
        task.researchJob.stage = 'interrupted';
        task.researchJob.finishedAt = new Date().toISOString();
        task.researchJob.blockers = [...(task.researchJob.blockers || []), '进程重启中断了自动综述，未将其作为已完成工作。'];
      });
    }
  }
}
