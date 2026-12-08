/**
 * Sci Sideband — browser half.
 *
 * Registers a sidebar panel icon and the matching keyed `main` panel, following
 * the same central-panel pattern as the host's built-in panels. Data travels over
 * the authenticated Connection fetch route registered by index.js:
 *   ctx.get('connection').rpc.call('/api', 'sci-sideband/call', { action, args })
 *
 * Plain AMD-style module, no build step: the platform supplies React.
 */
window.__ModuleLoader__.load({
  id: 'dsh-sci-sideband',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useCallback, useRef } = React;

    const PANEL_ID = 'sci-sideband';
    const ENDPOINT = 'sci-sideband/call';
    const CHANNEL = '/api';
    const NS = 'sci-sideband';
    const DISCOVERY_CHANNELS = [
      { id: 'arxiv', label: 'arXiv', access: 'open' },
      { id: 'openalex', label: 'OpenAlex', access: 'open' },
      { id: 'crossref', label: 'Crossref', access: 'meta' },
      { id: 'europepmc', label: 'Europe PMC', access: 'open' },
      { id: 'doaj', label: 'DOAJ', access: 'open' },
      { id: 'semanticscholar', label: 'Semantic Scholar', access: 'open' },
    ];
    const DEFAULT_CHANNEL_IDS = DISCOVERY_CHANNELS.map((channel) => channel.id);

    /* ------------------------------------------------------------------ i18n */

    const ZH = {
      'panel.title': '科研探索边带',
      'panel.subtitle': '给出兴趣 · 自动发现源 · 沉淀证据 · 建议实验',
      'panel.refresh': '刷新',
      'panel.newTask': '新建科研项目',
      'panel.editTask': '编辑项目',
      'panel.model': '模型',
      'panel.modelUnknown': '模型待解析',
      'panel.modelUnavailable': '模型不可用',
      'panel.dataDir': '数据目录',
      'panel.noTask': '左侧还没有科研项目。新建一个项目，写下研究兴趣与已有成果；边带会从默认开放源自动发现相关论文并后台分析，不需要先拆题目。',
      'panel.loading': '正在读取科研边带…',
      'rail.tasks': '科研项目',
      'rail.new': '新建',
      'rail.empty': '还没有项目',
      'task.status.active': '进行中',
      'task.status.paused': '已暂停',
      'task.status.done': '已完成',
      'task.counts': '{sources} 内容 · {analyzed} 已分析 · {suggestions} 建议',
      'task.objectiveEmpty': '还没有写研究兴趣/目的。',
      'task.currentStateEmpty': '还没有记录已有成果/当前进展。',
      'task.edit': '编辑',
      'tabs.overview': '概览',
      'tabs.topics': '题目（可选）',
      'tabs.sources': '科研内容',
      'tabs.knowledge': '知识库',
      'knowledge.empty': '还没有沉淀的知识卡片：先分析论文，evidence reviewer 会分类合并。',
      'knowledge.data': '数据',
      'knowledge.figure': '图表',
      'knowledge.source': '来源',
      'tabs.data': '证据与结果',
      'tabs.experiments': '实验建议',
      'tabs.reports': '综述论述',
      'tabs.skills': '技能管理',
      'tabs.settings': '设置',
      'settings.channels': '文献源管理',
      'settings.model': '模型设置',
      'settings.modelHint': '选择插件用于检索分析、写作和评审的默认模型；留空则跟随 DSH 当前默认模型。',
      'settings.globalHint': '这些是插件的全局设置，不再属于某一个科研项目。',
      'settings.provider': '模型提供方',
      'settings.modelName': '模型',
      'settings.reasoning': '推理档位',
      'settings.modelAuto': '跟随默认',
      'settings.modelActive': '当前生效',
      'settings.modelUnavailable': '模型不可用；保存前请检查提供方配置。',
      'settings.loading': '加载全局设置…',
      'settings.saved': '全局设置已保存。',
      'settings.diagram': 'Subagent 调用逻辑',
      'settings.diagramHint': 'Router 调度各阶段的插件内调用，不是独立进程。',
      'diagram.router': '定时 / 手动触发',
      'diagram.grabber': '检索 + 引用扩散',
      'diagram.analysis': '全文分析 / 卡片',
      'diagram.evidence': '分类合并 / 图卡审核',
      'diagram.writer': '综述 + LaTeX',
      'diagram.writerViewer': 'Reviewer ×3（技术严谨 / 创新探索 / 表达复现）',
      'diagram.reviewer': '顶会评分 / 建议',
      'diagram.arbitration': '票数 + 分数 + 无进展检测',
      'diagram.synthesis': '整理三份独立评审 / 关联上轮建议',
      'diagram.loopLogic': 'Loop 逻辑',
      'diagram.loopDone': '保存并结束；可下载 LaTeX/PDF',
      'diagram.loopRevise': '同一 report ID 重写；Handling Reviewer 先整理并带上前轮台账',
      'diagram.loopTie': '三位 Reviewer 独立评分；任一硬门槛未过则进入修订',
      'diagram.loopLimit': '16 轮仍未 accept → needs_human，停止自动循环',
      'settings.channelsHint': '选择用于自动发现与分析的开放文献源。',
      'settings.automation': '自动化',
      'settings.automationHint': '控制 Router 何时发现新论文并触发分析。',
      'settings.autoScan': '自动扫描新论文',
      'settings.autoScanHint': 'Router 会按间隔检查并触发 grabber → analysis → evidence reviewer。',
      'settings.skills': '技能管理',
      'settings.skillsHint': '查看写作/审稿技能的版本、来源与上游更新。',
      'settings.title': '设置',
      'settings.hint': '全局模型、文献源、自动化与科研技能的集中配置。',
      'settings.syncHint': '保存会同步更新现有 {n} 个项目的来源与自动扫描设置。',
      'settings.scanHours': '扫描间隔',
      'settings.save': '保存设置',
      'settings.saving': '保存中…',
      'skills.title': '科研技能与版本',
      'skills.check': '检查更新',
      'skills.checking': '检查中…',
      'skills.available': '有更新',
      'skills.upToDate': '已是最新',
      'skills.local': '本地技能',
      'skills.missing': '文件缺失',
      'skills.version': '版本',
      'skills.checked': '上次检查',
      'skills.empty': '没有登记技能。',
      'skills.add': '添加技能',
      'skills.adding': '添加中…',
      'skills.name': '名称',
      'skills.path': '目录（skills/…）',
      'skills.enabled': '已启用',
      'skills.disabled': '已停用',
      'skills.delete': '删除',
      'skills.deleteHint': '删除这个 skill 并移除其目录？',
      'common.add': '添加',
      'common.cancel': '取消',
      'common.save': '保存',
      'common.delete': '删除',
      'common.close': '关闭',
      'common.retry': '重试',
      'common.copy': '复制 Markdown',
      'common.copied': '已复制',
      'common.download': '下载 .md',
      'common.analyze': '开始分析',
      'common.reanalyze': '重新分析',
      'common.analyzing': '分析中…',
      'common.expand': '展开分析',
      'common.collapse': '收起',
      'common.optional': '可选',
      'common.none': '无',
      'common.loading': '加载中…',
      'common.confirm': '确认',
      'common.back': '返回',
      'common.viewAll': '查看全部',
      'status.new': '待探索',
      'status.fetching': '抓取中',
      'status.ready': '已就绪',
      'status.analyzing': '分析中',
      'status.analyzed': '已分析',
      'status.failed': '失败',
      'mode.model': '模型分析',
      'mode.heuristic': '本地规则',
      'mode.fallback': '规则兜底',
      'mode.evidence': '证据拼装',
      'relevance.high': '高',
      'relevance.medium': '中',
      'relevance.low': '低',
      'overview.objective': '研究兴趣 / 目的',
      'overview.currentState': '已有成果 / 当前进展',
      'overview.stats.topics': '题目',
      'overview.stats.sources': '科研内容',
      'overview.stats.analyzed': '已分析',
      'overview.stats.extractions': '证据',
      'overview.stats.suggestions': '实验建议',
      'overview.stats.reports': '报告',
      'overview.topics': '题目',
      'overview.recent': '最近科研内容',
      'overview.empty': '这个任务还是空的。',
      'job.running': '后台探索进行中',
      'job.done': '本轮探索完成',
      'job.failed': '本轮探索失败',
      'job.interrupted': '上次探索被中断',
      'job.resume': '继续探索',
      'job.resuming': '正在恢复探索…',
      'job.progress': '{done}/{total}',
      'job.current': '正在处理：{title}',
      'job.errors': '{n} 篇失败',
      'job.idle': '还没有运行过探索',
      'job.restart': '重新开始',
      'job.note': '分析在插件后台运行，关闭面板不会中断；完成后回到这里刷新即可。',
      'topics.hint': '把总目标拆成可回答的子问题。分析论文时会围绕这些题目提取证据。',
      'topics.addTitle': '题目名称',
      'topics.addQuestion': '这个题目要回答什么？',
      'topics.add': '添加题目',
      'topics.empty': '还没有题目。先加一个，分析会更有针对性。',
      'topics.status.open': '待研究',
      'topics.status.focus': '聚焦',
      'topics.status.done': '已覆盖',
      'topics.question': '待回答',
      'topics.deleteHint': '删除这个题目？',
      'sources.hint': '无需先拆题目。给出研究兴趣/目的后，可直接从默认开放源检索相关论文并加入科研内容，随后后台分析；也可以手动贴 URL/DOI 或粘贴原文。',
      'sources.validation': '请至少填写 URL、DOI 或粘贴正文其中一项。',
      'pipeline.run': '运行完整研究流程',
      'pipeline.running': '研究流程运行中…',
      'pipeline.status': '流程状态',
      'sources.discoverHint': '从所选开放源检索，每源最多取所选深度（20/50/100）条候选；只有与目的/检索短语相似度达到阈值的记录才加入。开放获取抓全文；付费墙只取元数据/摘要。',
      'sources.discover': '从默认源发现并分析',
      'sources.discoverShort': '发现',
      'sources.discovering': '正在检索默认开放源…',
      'sources.deepen': '按引用深度探索',
      'sources.deepenRunning': '正在追踪参考文献/引用…',
      'sources.deepenSummary': '引用探索：从 {targets} 篇出发，新增 {added} 条，{errors} 个错误。',
      'sources.deepenHint': '对已分析内容追踪其参考文献和被引文献，再分析一层；适合从一篇关键论文扩散。',
      'sources.channels': '默认检索源',
      'sources.discoverySummary': '发现 {added} 条，跳过 {skipped} 条重复；{errors} 个源失败。',
      'sources.discoveryEmpty': '没有发现新的可加入内容；可以换关键词、勾选更多源，或手动添加 URL/DOI。',
      'sources.allFailed': '所有源都失败：{detail}',
      'sources.partialEmpty': '没有新增内容；{n} 个源失败：{detail}',
      'sources.query': '检索式：{query}',
      'sources.queryExpanded': '已扩写',
      'sources.autoScan': '自动扫描',
      'sources.scanEvery': '每 {h} 小时',
      'sources.autoAnalyze': '加入后立即分析',
      'sources.perProvider': '每源检索深度',
      'sources.minSimilarity': '相似度阈值',
      'sources.similarity': '匹配度 {n}',
      'sources.providerStat': '{channel}: {candidates} 候选 / {accepted} 通过',
      'sources.autoDiscover': '创建后自动从默认源发现并分析',
      'sources.access.open': '开放全文',
      'sources.access.meta': '元数据/摘要',
      'sources.relation.reference': '参考文献',
      'sources.relation.citation': '被引文献',
      'sources.add': '添加科研内容',
      'sources.count': '{n} 篇',
      'sources.addTitle': '论文标题（留空则尝试从正文首行推断）',
      'sources.url': 'URL',
      'sources.doi': 'DOI',
      'sources.raw': '粘贴原文（论文 / 报告 / 项目页）',
      'sources.authors': '作者（用分号分隔）',
      'sources.year': '年份',
      'sources.venue': '期刊 / 会议',
      'sources.abstract': '摘要',
      'sources.type': '类型',
      'sources.auto': '加入后立即在后台探索',
      'sources.addOnly': '仅保存',
      'sources.empty': '还没有科研内容。',
      'sources.analyzeAll': '后台探索全部待分析文献',
      'sources.summary': '摘要与结论',
      'sources.methods': '方法',
      'sources.findings': '可引用结论',
      'sources.dataPoints': '提取的证据',
      'sources.limitations': '局限',
      'sources.relevance': '与本研究的相关性',
      'sources.noAnalysis': '还没有分析结果。',
      'sources.problem': '解决的问题',
      'sources.method': '提出的方法',
      'sources.achievements': '关键成果',
      'sources.critique': '批判性思考 / 局限',
      'sources.keyFormulas': '关键公式',
      'sources.error': '上次失败原因',
      'sources.meta': '{authors} · {year} · {venue}',
      'sources.pasteHint': '如果 URL 需要登录或抓不到正文，直接把 PDF 里的正文粘贴到这里最可靠。',
      'sources.analyzeHint': '分析会调用当前模型；没有可用模型时自动退回本地规则抽取，并明确标注。',
      'sources.deleteHint': '删除这条科研内容及其证据？',
      'sources.progress': '{analyzed}/{total} 已分析',
      'sources.chars': '{n} 字符',
      'data.hint': '从已分析内容中沉淀的可核查证据（指标、结论、条件、引文），以及手工补充的记录。生成综述与实验建议时会把它们作为依据；这里不处理原始实验数据。',
      'data.add': '手工添加证据',
      'data.label': '指标 / 结论',
      'data.value': '数值',
      'data.unit': '单位',
      'data.context': '条件 / 上下文',
      'data.source': '来源文献',
      'data.confidence': '置信度',
      'data.kind': '类型',
      'data.empty': '还没有证据记录。运行一次后台探索，或手工添加。',
      'data.manual': '手工',
      'data.auto': '自动',
      'data.edited': '已人工修正',
      'data.deleteHint': '删除这条证据？',
      'data.kind.metric': '指标',
      'data.kind.finding': '结论',
      'data.kind.method': '方法',
      'data.kind.limitation': '局限',
      'data.kind.note': '备注',
      'data.edit': '编辑证据',
      'data.quote': '原文引文',
      'confidence.high': '高',
      'confidence.medium': '中',
      'confidence.low': '低',
      'reports.hint': '把研究兴趣、已有成果、已分析内容与证据组合成一篇连贯的综述论述。没有可用模型时会退回“证据拼装”模式，仍会生成可编辑的 Markdown。',
      'reports.generate': '生成报告',
      'reports.generating': '正在综合证据并撰写…',
      'reports.stop': '停止生成',
      'reports.stopping': '正在停止…',
      'reports.empty': '还没有生成过综述。',
      'reports.abstract': '摘要',
      'reports.keywords': '关键词',
      'reports.references': '参考文献',
      'reports.figures': '图表计划',
      'reports.timeline': '发展时间轴',
      'reports.suggestions': '建议',
      'reports.latex': '下载 LaTeX',
      'reports.runStatus': '当前运行状态',
      'reports.currentVersion': '当前展示稿 · 第 {n} 版（以下为该版本对应的评审）',
      'reports.reviewProcess': '三审过程',
      'reports.generation': '生成过程',
      'reports.threshold': '判定：三个 Reviewer 的六个维度全部 ≥ 7，且三人的 Overall 全部 ≥ 8，且无根本性 reject 才 accept；否则 rebuttal；原则性缺陷才 reject。',
      'reports.handlingReview': 'Handling Reviewer 整理',
      'reports.planCarried': 'Carried over',
      'reports.planNew': 'New',
      'reports.planResolved': 'Resolved',
      'reports.dim.review': '综述',
      'reports.dim.figures': '图表',
      'reports.dim.exploration': '探索性',
      'reports.dim.feasibility': '可执行',
      'reports.dim.writing': '写作',
      'reports.dim.latex': 'LaTeX/图表',
      'reports.stage': '阶段',
      'reports.stage.writer': 'writer 写作',
      'reports.stage.reviewers': '三位 reviewer 评审',
      'reports.stage.reviewer-1': 'Reviewer 1 评审',
      'reports.stage.reviewer-2': 'Reviewer 2 评审',
      'reports.stage.reviewer-3': 'Reviewer 3 评审',
      'reports.stage.revision': 'Reviewer 1 整合意见，writer 修改',
      'reports.stage.final-reviewer-1': '终审 Reviewer 1',
      'reports.stage.final-reviewer-2': '终审 Reviewer 2',
      'reports.stage.final-reviewer-3': '终审 Reviewer 3',
      'reports.stage.done': '完成',
      'reports.pdf': '下载 PDF',
      'reports.repair': '修复格式',
      'reports.qaOk': '格式 QA 通过',
      'reports.qaBlocked': '格式 QA 阻断',
      'reports.evidenceBlocked': '证据不足，暂不生成综述。',
      'reports.recheckEvidence': '补充后重新检查',
      'reports.meta': '{sources} 条内容 · {points} 条证据 · {mode}',
      'reports.sourceCount': '{n} 条内容',
      'reports.dataCount': '{n} 条证据',
      'reports.mode.model': '模型撰写',
      'reports.mode.fallback': '证据拼装',
      'reports.modelUnavailable': '证据拼装稿 · 模型不可用',
      'reports.modelUnavailableHint': '这份稿件由证据表确定性拼装，没有经过模型撰写，也没有进入 Self-Review 与三审；下面的分数、accept/reject 结论对它不适用。可点「修复格式」整理排版，或配置可用的模型后重新生成。',
      'reports.modelUnavailableList': '模型不可用',
      'reports.notReviewed': '未评审',
      'reports.reviewerUnavailable': '评审不可用',
      'reports.reviewerUnavailableRow': '评审不可用 · {reason}',
      'reports.reviewerUnavailableBanner': '评审模型不可用，未对论文作出评价。请检查模型设置后重试。',
      'reports.reviewerUnavailableRegenerate': '重新生成',
      'reports.reviewerUnavailableList': '评审模型不可用：{list}',
      'reports.selectHint': '点击一份综述查看全文。',
      'reports.deleteHint': '删除这份综述？',
      'reports.downloadName': '科研综述',
      'experiments.hint': '基于研究兴趣、已有成果和已分析内容，提出可检验的实验设计建议。边带只做设计建议，不执行实验、不处理原始实验数据。',
      'experiments.generate': '生成实验建议',
      'experiments.generating': '正在把证据转成实验设计…',
      'experiments.empty': '还没有实验建议。先完成内容分析，再生成一版设计建议。',
      'experiments.brief': '实验条件',
      'experiments.focus': '想探究的问题',
      'experiments.briefHint': '例如：只有 1 台 A100 80GB，每周 20 GPU 小时；无湿实验条件；数据集只有 10 万条。生成建议时会按这些约束设计。',
      'experiments.objective': '研究目的（来自项目）',
      'experiments.resources': '资源与时间线',
      'experiments.count': '生成数量',
      'experiments.priority.high': '高优先级',
      'experiments.priority.medium': '中优先级',
      'experiments.priority.low': '低优先级',
      'experiments.hypothesis': '待验证假设',
      'experiments.question': '研究问题与目标',
      'experiments.approach': '方法与步骤',
      'experiments.expectedOutcome': '预期结果',
      'experiments.evidence': '查看原文依据',
      'experiments.reviewed': '已审核',
      'experiments.reviewScore': '审核 {score}/10',
      'experiments.reviewIssues': '审核意见',
      'experiments.references': '引用论文',
      'experiments.rationale': '依据',
      'experiments.design': '建议设计',
      'experiments.variables': '变量与读端',
      'experiments.independent': '自变量',
      'experiments.dependent': '因变量',
      'experiments.controls': '对照 / 混杂控制',
      'experiments.readouts': '读端指标',
      'experiments.risks': '风险与边界',
      'experiments.citations': '证据',
      'experiments.deleteHint': '删除这条实验建议？',
      'experiments.requiresEvidence': '先完成至少一条科研内容的分析，才能生成实验建议。',
      'experiments.note': '这些是设计建议，不是实验结果；执行前需人工论证、预注册与伦理审查。',
      'experiments.mode.template': '模板建议',
      'experiments.returned': '请求 {requested} 条，实际返回 {returned} 条。',
      'modal.createTask': '新建科研项目',
      'modal.editTask': '编辑科研项目',
      'modal.confirm': '请确认',
      'modal.deleteTask': '删除科研项目',
      'modal.deleteTaskHint': '删除这个项目及其全部题目、科研内容、证据、实验建议和综述？此操作不可撤销。',
      'form.title': '项目标题',
      'form.objective': '研究兴趣 / 核心问题',
      'form.currentState': '已有成果 / 当前进展',
      'form.currentStateHint': '记录已经做过的实验、已有数据、结论或资源限制；生成建议时会参考。',
      'form.field': '领域',
      'form.status': '状态',
      'form.hint': '研究兴趣写得越具体，后台提取与实验建议越有针对性。',
      'form.required': '此项必填',
      'form.objectiveRequired': '请填写研究兴趣/目的（至少 8 个字符）。',
      'errors.connection': '面板无法连接宿主：连接服务尚未就绪。请稍后刷新，或重启 Harness。',
      'errors.load': '读取科研库失败',
      'errors.loadHint': '请确认 Harness 仍在运行，然后重试；已保存的数据不会被清空。',
      'errors.action': '操作失败',
      'source.type.paper': '期刊论文',
      'source.type.preprint': '预印本',
      'source.type.report': '报告 / 白皮书',
      'source.type.dataset': '数据集',
      'source.type.project': '项目页 / 研究主页',
      'source.type.patent': '专利',
      'source.type.blog': '博客 / 技术文章',
      'source.type.other': '其他网页 / 内容',
    };

    const EN = {
      'panel.title': 'Sci Sideband',
      'panel.subtitle': 'Give an interest · auto-discover sources · capture evidence · suggest experiments',
      'panel.refresh': 'Refresh',
      'panel.newTask': 'New research project',
      'panel.editTask': 'Edit project',
      'panel.model': 'Model',
      'panel.modelUnknown': 'Model resolved on demand',
      'panel.modelUnavailable': 'Model unavailable',
      'panel.dataDir': 'Data folder',
      'panel.noTask': 'No research project yet. Create one with the interest and current results; the sideband discovers relevant papers from open sources and analyzes them in the background. No topics are needed.',
      'panel.loading': 'Reading the sideband…',
      'rail.tasks': 'Research projects',
      'rail.new': 'New',
      'rail.empty': 'No projects',
      'task.status.active': 'Active',
      'task.status.paused': 'Paused',
      'task.status.done': 'Done',
      'task.counts': '{sources} sources · {analyzed} analyzed · {suggestions} ideas',
      'task.objectiveEmpty': 'No objective yet.',
      'task.currentStateEmpty': 'No current results recorded yet.',
      'task.edit': 'Edit',
      'tabs.overview': 'Overview',
      'tabs.topics': 'Topics (optional)',
      'tabs.sources': 'Content',
      'tabs.knowledge': 'Knowledge',
      'knowledge.empty': 'No knowledge cards yet: analyze papers; the evidence reviewer will classify and merge them.',
      'knowledge.data': 'Data',
      'knowledge.figure': 'Figure',
      'knowledge.source': 'Source',
      'tabs.data': 'Evidence',
      'tabs.experiments': 'Experiment ideas',
      'tabs.reports': 'Reviews',
      'tabs.skills': 'Skills',
      'tabs.settings': 'Settings',
      'settings.channels': 'Literature sources',
      'settings.model': 'Model settings',
      'settings.modelHint': 'Choose the default provider/model for discovery, analysis, writing, and review. Leave blank to use the DSH default.',
      'settings.globalHint': 'These are plugin-global settings, not project-specific settings.',
      'settings.provider': 'Provider',
      'settings.modelName': 'Model',
      'settings.reasoning': 'Reasoning effort',
      'settings.modelAuto': 'Use default',
      'settings.modelActive': 'Active',
      'settings.modelUnavailable': 'Model unavailable; check provider configuration before saving.',
      'settings.loading': 'Loading global settings…',
      'settings.saved': 'Global settings saved.',
      'settings.diagram': 'Subagent call flow',
      'settings.diagramHint': 'Router orchestrates in-plugin stages; these are not separate processes.',
      'diagram.router': 'timer / manual trigger',
      'diagram.grabber': 'search + citation expansion',
      'diagram.analysis': 'full-text analysis / cards',
      'diagram.evidence': 'merge cards / review figures',
      'diagram.writer': 'review + LaTeX',
      'diagram.writerViewer': 'Reviewer ×3 (rigor / innovation / presentation)',
      'diagram.reviewer': 'conference score / advice',
      'diagram.arbitration': 'votes + score + stall detection',
      'diagram.synthesis': 'merge three independent reviews / carry prior advice',
      'diagram.loopLogic': 'Loop logic',
      'diagram.loopDone': 'save and finish; LaTeX/PDF available',
      'diagram.loopRevise': 'rewrite the same report ID; Handling Reviewer consolidates first',
      'diagram.loopTie': 'three independent reviewers; any unmet hard gate triggers revision',
      'diagram.loopLimit': '16 rounds without accept → needs_human; stop automatic loop',
      'settings.channelsHint': 'Choose the open sources used for automatic discovery and analysis.',
      'settings.automation': 'Automation',
      'settings.automationHint': 'Control when the Router discovers papers and starts analysis.',
      'settings.autoScan': 'Auto-scan for new papers',
      'settings.autoScanHint': 'The Router checks on schedule and runs grabber → analysis → evidence reviewer.',
      'settings.skills': 'Skills',
      'settings.skillsHint': 'Versions, sources, and upstream updates for writing/review skills.',
      'settings.title': 'Settings',
      'settings.hint': 'Global model, sources, automation, and research skills configuration.',
      'settings.syncHint': 'Saving synchronizes source and auto-scan settings for {n} existing projects.',
      'settings.scanHours': 'Scan interval',
      'settings.save': 'Save settings',
      'settings.saving': 'Saving…',
      'skills.title': 'Research skills & versions',
      'skills.check': 'Check updates',
      'skills.checking': 'Checking…',
      'skills.available': 'Update available',
      'skills.upToDate': 'Up to date',
      'skills.local': 'Local skill',
      'skills.missing': 'Missing file',
      'skills.version': 'Version',
      'skills.checked': 'Last checked',
      'skills.empty': 'No skills registered.',
      'skills.add': 'Add skill',
      'skills.adding': 'Adding…',
      'skills.name': 'Name',
      'skills.path': 'Directory (skills/…)',
      'skills.enabled': 'Enabled',
      'skills.disabled': 'Disabled',
      'skills.delete': 'Delete',
      'skills.deleteHint': 'Delete this skill and remove its directory?',
      'common.add': 'Add',
      'common.cancel': 'Cancel',
      'common.save': 'Save',
      'common.delete': 'Delete',
      'common.close': 'Close',
      'common.retry': 'Retry',
      'common.copy': 'Copy Markdown',
      'common.copied': 'Copied',
      'common.download': 'Download .md',
      'common.analyze': 'Analyze',
      'common.reanalyze': 'Analyze again',
      'common.analyzing': 'Analyzing…',
      'common.expand': 'Show analysis',
      'common.collapse': 'Hide',
      'common.optional': 'optional',
      'common.none': 'None',
      'common.loading': 'Loading…',
      'common.confirm': 'Confirm',
      'common.back': 'Back',
      'common.viewAll': 'View all',
      'status.new': 'Pending',
      'status.fetching': 'Fetching',
      'status.ready': 'Ready',
      'status.analyzing': 'Analyzing',
      'status.analyzed': 'Analyzed',
      'status.failed': 'Failed',
      'mode.model': 'Model analysis',
      'mode.heuristic': 'Local rules',
      'mode.fallback': 'Rule fallback',
      'mode.evidence': 'Evidence assembly',
      'relevance.high': 'High',
      'relevance.medium': 'Medium',
      'relevance.low': 'Low',
      'overview.objective': 'Research interest / objective',
      'overview.currentState': 'Current results / progress',
      'overview.stats.topics': 'Topics',
      'overview.stats.sources': 'Content',
      'overview.stats.analyzed': 'Analyzed',
      'overview.stats.extractions': 'Evidence',
      'overview.stats.suggestions': 'Experiment ideas',
      'overview.stats.reports': 'Reports',
      'overview.topics': 'Topics',
      'overview.recent': 'Recent content',
      'overview.empty': 'This task is empty.',
      'job.running': 'Background exploration running',
      'job.done': 'Exploration finished',
      'job.failed': 'Exploration failed',
      'job.interrupted': 'Exploration was interrupted',
      'job.resume': 'Resume exploration',
      'job.resuming': 'Resuming exploration…',
      'job.progress': '{done}/{total}',
      'job.current': 'Working on: {title}',
      'job.errors': '{n} failed',
      'job.idle': 'No exploration has run yet',
      'job.restart': 'Run again',
      'job.note': 'Analysis runs in the plugin background; closing the panel does not stop it.',
      'topics.hint': 'Split the objective into answerable sub-questions. Source analysis extracts evidence against them.',
      'topics.addTitle': 'Topic title',
      'topics.addQuestion': 'What must this topic answer?',
      'topics.add': 'Add topic',
      'topics.empty': 'No topics yet. Add one to focus source analysis.',
      'topics.status.open': 'Open',
      'topics.status.focus': 'Focus',
      'topics.status.done': 'Covered',
      'topics.question': 'Question',
      'topics.deleteHint': 'Delete this topic?',
      'sources.hint': 'No topics are required. Give the research interest/objective and discover relevant papers from default open sources, or add a URL/DOI/pasted text manually.',
      'pipeline.run': 'Run full research pipeline',
      'pipeline.running': 'Research pipeline running…',
      'pipeline.status': 'Pipeline',
      'sources.discoverHint': 'Searches arXiv, OpenAlex, Crossref, Europe PMC, DOAJ, and Semantic Scholar with up to 20 candidates per source. There is no fixed per-source import cap; only records above the similarity threshold are added. Open-access records may include full text; paywalled journals contribute metadata/abstract only.',
      'sources.discover': 'Discover and analyze',
      'sources.discoverShort': 'Discover',
      'sources.discovering': 'Searching default open sources…',
      'sources.deepen': 'Follow citations',
      'sources.deepenRunning': 'Following references and citations…',
      'sources.deepenSummary': 'Citation exploration: from {targets} papers, added {added} records, {errors} errors.',
      'sources.deepenHint': 'Follow references and cited-by papers of analyzed sources one level deeper; good for expanding from one key paper.',
      'sources.channels': 'Discovery channels',
      'sources.discoverySummary': 'Found {added}, skipped {skipped} duplicates; {errors} sources failed.',
      'sources.discoveryEmpty': 'No new records were found. Try different keywords, more channels, or add a URL/DOI manually.',
      'sources.allFailed': 'All sources failed: {detail}',
      'sources.partialEmpty': 'No new records; {n} sources failed: {detail}',
      'sources.query': 'Query: {query}',
      'sources.queryExpanded': 'expanded',
      'sources.autoAnalyze': 'Analyze immediately after adding',
      'sources.autoScan': 'Auto-scan',
      'sources.scanEvery': 'every {h}h',
      'sources.perProvider': 'Retrieval depth / source',
      'sources.minSimilarity': 'Similarity threshold',
      'sources.similarity': 'Match {n}',
      'sources.providerStat': '{channel}: {candidates} candidates / {accepted} passed',
      'sources.autoDiscover': 'Discover and analyze after creating the project',
      'sources.access.open': 'Open full text',
      'sources.access.meta': 'Metadata / abstract',
      'sources.relation.reference': 'Reference',
      'sources.relation.citation': 'Cited by',
      'sources.add': 'Add content',
      'sources.count': '{n} papers',
      'sources.addTitle': 'Paper title (leave blank to infer from the first line)',
      'sources.url': 'URL',
      'sources.doi': 'DOI',
      'sources.raw': 'Paste source text (paper / report / project page)',
      'sources.authors': 'Authors (separated by semicolons)',
      'sources.year': 'Year',
      'sources.venue': 'Journal / venue',
      'sources.abstract': 'Abstract',
      'sources.type': 'Type',
      'sources.auto': 'Start background exploration after adding',
      'sources.addOnly': 'Save only',
      'sources.empty': 'No content yet.',
      'sources.analyzeAll': 'Explore all pending sources',
      'sources.summary': 'Summary and findings',
      'sources.methods': 'Methods',
      'sources.findings': 'Citable findings',
      'sources.dataPoints': 'Captured evidence',
      'sources.limitations': 'Limitations',
      'sources.relevance': 'Relevance to this research',
      'sources.noAnalysis': 'No analysis yet.',
      'sources.problem': 'Problem addressed',
      'sources.method': 'Proposed method',
      'sources.achievements': 'Key achievements',
      'sources.critique': 'Critical assessment / limitations',
      'sources.keyFormulas': 'Key formulas',
      'sources.error': 'Last failure',
      'sources.meta': '{authors} · {year} · {venue}',
      'sources.pasteHint': 'If the URL is behind a login or returns no body, paste the paper text here instead.',
      'sources.analyzeHint': 'Analysis uses the configured chat model; without one it falls back to local rules and labels the result.',
      'sources.deleteHint': 'Delete this content and its evidence?',
      'sources.progress': '{analyzed}/{total} analyzed',
      'sources.chars': '{n} chars',
      'data.hint': 'Traceable evidence captured from analyzed content (metrics, claims, conditions, quotes) plus manual notes. Reviews and experiment suggestions use it as evidence; raw experimental data is out of scope.',
      'data.add': 'Add evidence',
      'data.label': 'Metric / claim',
      'data.value': 'Value',
      'data.unit': 'Unit',
      'data.context': 'Condition / context',
      'data.source': 'Source paper',
      'data.confidence': 'Confidence',
      'data.kind': 'Kind',
      'data.empty': 'No evidence yet. Run exploration or add a row by hand.',
      'data.manual': 'Manual',
      'data.auto': 'Auto',
      'data.edited': 'Edited',
      'data.deleteHint': 'Delete this evidence row?',
      'data.kind.metric': 'Metric',
      'data.kind.finding': 'Finding',
      'data.kind.method': 'Method',
      'data.kind.limitation': 'Limitation',
      'data.kind.note': 'Note',
      'data.edit': 'Edit evidence',
      'data.quote': 'Verbatim quote',
      'confidence.high': 'High',
      'confidence.medium': 'Medium',
      'confidence.low': 'Low',
      'reports.hint': 'Combine the research interest, current results, analyzed content, and captured evidence into a coherent review article. Without a model it falls back to deterministic evidence assembly.',
      'reports.generate': 'Generate report',
      'reports.generating': 'Synthesizing evidence and writing…',
      'reports.stop': 'Stop',
      'reports.stopping': 'Stopping…',
      'reports.empty': 'No report has been generated yet.',
      'reports.abstract': 'Abstract',
      'reports.keywords': 'Keywords',
      'reports.references': 'References',
      'reports.figures': 'Figure plan',
      'reports.timeline': 'Timeline',
      'reports.suggestions': 'Suggestions',
      'reports.latex': 'Download LaTeX',
      'reports.runStatus': 'Run status',
      'reports.currentVersion': 'Displayed draft · revision {n} (reviews below belong to this revision)',
      'reports.reviewProcess': 'Three-reviewer process',
      'reports.generation': 'Generation process',
      'reports.threshold': 'Decision: all three reviewers must give every dimension ≥ 7 and overall ≥ 8; otherwise rebuttal; reject only for a fundamental defect.',
      'reports.handlingReview': 'Handling Reviewer synthesis',
      'reports.planCarried': 'Carried over',
      'reports.planNew': 'New',
      'reports.planResolved': 'Resolved',
      'reports.dim.review': 'Review',
      'reports.dim.figures': 'Figures',
      'reports.dim.exploration': 'Exploration',
      'reports.dim.feasibility': 'Feasibility',
      'reports.dim.writing': 'Writing',
      'reports.dim.latex': 'LaTeX/figures',
      'reports.stage': 'Stage',
      'reports.stage.writer': 'Writer drafting',
      'reports.stage.reviewers': 'Three reviewers',
      'reports.stage.reviewer-1': 'Reviewer 1',
      'reports.stage.reviewer-2': 'Reviewer 2',
      'reports.stage.reviewer-3': 'Reviewer 3',
      'reports.stage.revision': 'Reviewer 1 integrates feedback; writer revises',
      'reports.stage.final-reviewer-1': 'Final reviewer 1',
      'reports.stage.final-reviewer-2': 'Final reviewer 2',
      'reports.stage.final-reviewer-3': 'Final reviewer 3',
      'reports.stage.done': 'Done',
      'reports.pdf': 'Download PDF',
      'reports.repair': 'Repair format',
      'reports.repairing': 'Repairing format…',
      'reports.qaOk': 'Format QA passed',
      'reports.qaBlocked': 'Format QA blocked',
      'reports.evidenceBlocked': 'Evidence is insufficient; no review will be generated.',
      'reports.recheckEvidence': 'Re-check after enrichment',
      'reports.meta': '{sources} sources · {points} evidence rows · {mode}',
      'reports.sourceCount': '{n} sources',
      'reports.dataCount': '{n} evidence rows',
      'reports.mode.model': 'model-written',
      'reports.mode.fallback': 'evidence assembly',
      'reports.modelUnavailable': 'Evidence assembly · model unavailable',
      'reports.modelUnavailableHint': 'This draft was deterministically assembled from the evidence table. No model wrote it, and it never entered self-review or the three-reviewer gate, so the scores and accept/reject verdicts do not apply. Use "Repair format" to tidy the layout, or configure a working model and generate again.',
      'reports.modelUnavailableList': 'Model unavailable',
      'reports.notReviewed': 'Not reviewed',
      'reports.reviewerUnavailable': 'Reviewer unavailable',
      'reports.reviewerUnavailableRow': 'Reviewer unavailable · {reason}',
      'reports.reviewerUnavailableBanner': 'The review model was unavailable, so the paper was not assessed. Check the model settings and try again.',
      'reports.reviewerUnavailableRegenerate': 'Regenerate',
      'reports.reviewerUnavailableList': 'Review model unavailable: {list}',
      'reports.selectHint': 'Select a review to read it.',
      'reports.deleteHint': 'Delete this review?',
      'reports.downloadName': 'research-review',
      'experiments.hint': 'Turn the research interest, current results, and analyzed content into testable experiment designs. The sideband only suggests designs; it does not run experiments or process raw experimental data.',
      'experiments.generate': 'Generate experiment ideas',
      'experiments.generating': 'Turning evidence into experiment designs…',
      'experiments.empty': 'No experiment suggestions yet. Analyze content first, then generate a set.',
      'experiments.brief': 'Lab conditions',
      'experiments.focus': 'What do you want to explore?',
      'experiments.briefHint': 'e.g. one A100 80GB, 20 GPU-hours/week; no wet lab; dataset limited to 100k samples. Suggestions are scoped to these constraints.',
      'experiments.objective': 'Research objective (from project)',
      'experiments.resources': 'Resources & timeline',
      'experiments.count': 'How many',
      'experiments.priority.high': 'High priority',
      'experiments.priority.medium': 'Medium priority',
      'experiments.priority.low': 'Low priority',
      'experiments.hypothesis': 'Hypothesis to test',
      'experiments.question': 'Research question & aim',
      'experiments.approach': 'Approach & steps',
      'experiments.expectedOutcome': 'Expected outcome',
      'experiments.evidence': 'View source evidence',
      'experiments.reviewed': 'Reviewed',
      'experiments.reviewScore': 'Review {score}/10',
      'experiments.reviewIssues': 'Review notes',
      'experiments.references': 'Cited papers',
      'experiments.rationale': 'Rationale',
      'experiments.design': 'Suggested design',
      'experiments.variables': 'Variables & readouts',
      'experiments.independent': 'Independent',
      'experiments.dependent': 'Dependent',
      'experiments.controls': 'Controls / confounders',
      'experiments.readouts': 'Readouts',
      'experiments.risks': 'Risks and limits',
      'experiments.citations': 'Evidence',
      'experiments.deleteHint': 'Delete this experiment suggestion?',
      'experiments.requiresEvidence': 'Analyze at least one content source before generating experiment suggestions.',
      'experiments.note': 'These are design suggestions, not results. Validate, pre-register, and review ethics before running anything.',
      'experiments.mode.template': 'Template suggestion',
      'experiments.returned': 'Requested {requested}, received {returned}.',
      'modal.createTask': 'New research project',
      'modal.editTask': 'Edit research project',
      'modal.confirm': 'Please confirm',
      'modal.deleteTask': 'Delete research project',
      'modal.deleteTaskHint': 'Delete this project with all topics, content, evidence, experiment suggestions, and reviews? This cannot be undone.',
      'form.title': 'Project title',
      'form.objective': 'Research interest / core question',
      'form.currentState': 'Current results / progress',
      'form.currentStateHint': 'Record experiments already done, existing data, conclusions, or resource constraints; suggestions use this.',
      'form.field': 'Field',
      'form.status': 'Status',
      'form.hint': 'The more concrete the interest, the more targeted the extraction and experiment suggestions.',
      'form.required': 'Required',
      'form.objectiveRequired': 'Please enter the research interest/objective (at least 8 characters).',
      'errors.connection': 'The panel cannot reach the host: the connection service is not ready. Refresh later or restart Harness.',
      'errors.load': 'Failed to read the research library',
      'errors.loadHint': 'Make sure Harness is still running, then retry. Saved data is not cleared.',
      'errors.action': 'Action failed',
      'source.type.paper': 'Journal paper',
      'source.type.preprint': 'Preprint',
      'source.type.report': 'Report / white paper',
      'source.type.dataset': 'Dataset',
      'source.type.project': 'Project / lab page',
      'source.type.patent': 'Patent',
      'source.type.blog': 'Blog / technical post',
      'source.type.other': 'Other web content',
    };

    function makeT(ctx) {
      let bound = null;
      try {
        if (ctx.locale && typeof ctx.locale.register === 'function' && typeof ctx.locale.bind === 'function') {
          const register = (locale, dict) => {
            try {
              const dispose = ctx.locale.register(NS, locale, dict);
              if (typeof dispose === 'function' && typeof ctx.effect === 'function') {
                ctx.effect(() => dispose, `sci-sideband locale ${locale}`);
              }
            } catch {
              /* already registered by a hot reload */
            }
          };
          register('zh', ZH);
          register('en', EN);
          bound = ctx.locale.bind(NS);
        }
      } catch {
        bound = null;
      }
      return (key, vars) => {
        let text;
        try {
          const value = bound ? bound(key) : '';
          text = value && value !== key ? value : ZH[key] || key;
        } catch {
          text = ZH[key] || key;
        }
        if (vars && typeof vars === 'object') {
          for (const [name, value] of Object.entries(vars)) {
            text = text.split(`{${name}}`).join(String(value));
          }
        }
        return text;
      };
    }

    function ResearchWorkbench({ task, snap, onResearch, call, run, t }) {
      const [domain, setDomain] = useState(task?.field || task?.title || '');
      const [questions, setQuestions] = useState(task?.objective || '');
      const [busy, setBusy] = useState('');
      const [error, setError] = useState('');
      const [selectedReport, setSelectedReport] = useState(null);
      const [exportState, setExportState] = useState(null);
      const job = task?.researchJob || null;
      const selectedReports = (snap.reports || []).filter((row) => row.taskId === task?.id);
      const exportArtifacts = async (report) => {
        setExportState(report.id);
        try {
          const result = await call('research.export', { taskId: task.id, reportId: report.id });
          setExportState({ ...result, key: `${report.id}:ok` });
        } catch (failure) {
          setExportState({ key: `${report.id}:error`, error: messageOf(failure) });
        }
      };
      const create = async () => {
        if (!domain.trim() || questions.trim().length < 8 || busy) return;
        setBusy('start');
        setError('');
        try {
          await onResearch(domain.trim(), questions.trim());
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setBusy('');
        }
      };

      return h(
        'div',
        { className: 'rw-section' },
        h(
          'div',
          { className: 'rw-card' },
          h('div', { className: 'rw-pagehead' }, h('h2', null, '自动制作学术综述'), h('p', null, '输入研究范围与问题，检索、分析、写作、独立评审和修订自动完成。')),
          h(Field, { label: '研究大领域（Research Domain）' }, h('input', { className: 'rw-input', value: domain, onChange: (event) => setDomain(event.target.value), placeholder: '例如：GPU Architecture and Numerical Computing' })),
          h(Field, { label: '具体研究问题（Research Questions）', hint: '可以逐行列出' }, h('textarea', { className: 'rw-textarea', value: questions, rows: 7, onChange: (event) => setQuestions(event.target.value), placeholder: '1. GPU Tensor Core 的累加机制与误差来源？\n2. 不同 MMA 指令和精度如何影响模型？' })),
          h(
            'div',
            { className: 'rw-row', style: { marginTop: 12 } },
            h(Btn, { variant: 'primary', disabled: busy || !domain.trim() || questions.trim().length < 8, onClick: create }, h(Icon, { name: 'doc', size: 14 }), busy ? '启动中…' : '制作综述'),
            h('span', { className: 'rw-sub' }, '无需选择检索源、关键词、Reviewer 或论文数量。'),
          ),
          error ? h('div', { className: 'rw-error', style: { marginTop: 10 } }, error) : null,
          !job ? h('p', { className: 'rw-sub', style: { marginTop: 10 } }, '一个点击自动创建 Research Job，显示只读研究进度。') : null,
        ),
        job
          ? h(
              'div',
              { className: 'rw-card', role: 'status' },
              h('div', { className: 'rw-card__title' }, `Research Job · ${job.id}`),
              h(
                'div',
                { className: 'rw-row' },
                h(Chip, { tone: job.status === 'done' ? 'ok' : job.status === 'failed' ? 'err' : 'brand' }, job.status === 'running' ? h(Spinner) : null, job.stage || job.status),
                h('span', { className: 'rw-sub' }, job.status),
              ),
              h('p', { className: 'rw-sub' }, `发现 ${job.progress?.discovered || 0} 篇 · 已分析 ${job.progress?.analyzed || 0} 篇 · 证据 ${job.progress?.capturedEvidenceRows || 0} 条 · 技术分类 ${job.progress?.classifications || 0} 组`),
              h('p', { className: 'rw-sub' }, `已阅读正文 ${job.progress?.reading?.fullText || 0} 篇 · 仅摘要 ${job.progress?.reading?.abstract || 0} 篇 · 仅元数据 ${job.progress?.reading?.metadata || 0} 篇`),
              (job.plan?.questions || []).map((rq) => h('div', { key: rq.id, className: 'rw-item rw-card--tight', style: { marginTop: 8 } }, h('strong', null, rq.id), h('span', { className: 'rw-sub' }, rq.statement, ` · ${rq.supportingSourceIds?.length || 0} 篇已分析支持`))),
              job.progress?.decision ? h('p', { className: 'rw-sub' }, `质量审计：${job.progress.decision}${job.progress.message ? ` · ${job.progress.message}` : ''}`) : null,
              (job.blockers || []).length ? h('div', { className: 'rw-error' }, h('span', null, `阻断项：${job.blockers.join('；')}`)) : null,
              (job.artifacts?.directory || exportState?.directory)
                ? h(
                    'div',
                    { className: 'rw-notice' },
                    h('strong', null, job.artifacts ? '综述与配套材料已自动保存' : '研究包已导出'),
                    h('p', null, `目录：${job.artifacts?.directory || exportState.directory}`),
                    h('p', null, `Markdown / LaTeX / PDF${(job.artifacts?.docx || exportState.docx) ? ' / DOCX' : ''} · BibTeX · Claim-Evidence · 三审与 Meta Review · 质量审计`),
                    (job.artifacts?.docxError || exportState.docxError) ? h('p', null, `DOCX 生成失败：${job.artifacts?.docxError || exportState.docxError}`) : null,
                  )
                : exportState?.error ? h('div', { className: 'rw-error' }, exportState.error) : null,
            )
          : null,
        h(
          'div',
          { className: 'rw-card' },
          h('div', { className: 'rw-card__title' }, '综述产物'),
          selectedReports.length
            ? h('div', { className: 'rw-reportlist' }, selectedReports.map((report) => h(
                'div',
                { key: report.id, className: 'rw-reportentry' },
                h('div', { className: 'rw-reportrow', role: 'button', tabIndex: 0, onClick: () => setSelectedReport(selectedReport?.id === report.id ? null : report), onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedReport(report); } } },
                  h('div', { className: 'rw-item__title' }, report.title),
                  h('div', { className: 'rw-row' },
                    h(Chip, { tone: report.mode === 'model' ? 'brand' : 'err' }, report.mode === 'model' ? t('reports.mode.model') : t('reports.mode.fallback')),
                    h('span', { className: 'rw-item__meta' }, `${report.sourceCount || 0} 篇已分析 · ${(report.generationHistory || report.historySummary?.rounds || []).length || report.historySummary?.rounds || 0} 轮评审${report.reviewPanel?.finalDecision ? ` · ${report.reviewPanel.finalDecision}` : ''}`),
                  ),
                ),
                h('div', { className: 'rw-row', style: { marginTop: 8 } },
                  h(Btn, { size: 'small', onClick: () => exportArtifacts(report), disabled: exportState === report.id }, exportState === report.id ? h(Spinner) : h(Icon, { name: 'download', size: 14 }), exportState === report.id ? '正在导出研究包…' : '导出研究包（DOCX / PDF / BibTeX）'),
                ),
                selectedReport?.id === report.id ? h(ReportView, { task, reportId: report.id, call, run, t }) : null,
              )))
            : h('div', { className: 'rw-sub' }, job?.status === 'running' ? '正在进行检索、分析、写作和三审；完成后这里会出现文章。' : '还没有综述产物。'),
        ),
      );
    }

    /* ---------------------------------------------------------------- style */

    const CSS = `
.rw-root{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:"Noto Sans SC","Microsoft YaHei",system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;line-height:1.6;-webkit-font-smoothing:antialiased}
.rw-root *{box-sizing:border-box}
.rw-root *:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:6px}
.rw-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 24px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;background:var(--dsw-alias-bg-base)}
.rw-head__title{display:flex;align-items:center;gap:12px;min-width:0}
.rw-mark{display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-brand-primary);flex:0 0 auto}
.rw-head h1{margin:0;font-size:16px;font-weight:600;letter-spacing:-.01em;line-height:1.3}
.rw-head p{margin:2px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.rw-head__actions{display:flex;align-items:center;gap:8px;flex:0 0 auto;flex-wrap:wrap;justify-content:flex-end}
.rw-body{display:flex;flex:1 1 auto;min-height:0}
.rw-rail{width:280px;flex:0 0 280px;border-right:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-base)}
.rw-rail__head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px 8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}
.rw-rail__list{flex:1 1 auto;overflow:auto;padding:0 8px 12px;display:flex;flex-direction:column;gap:4px}
.rw-task{appearance:none;text-align:left;font:inherit;color:inherit;background:transparent;border:1px solid transparent;border-radius:10px;padding:10px 10px 9px;cursor:pointer;display:flex;flex-direction:column;gap:4px;width:100%}
.rw-task:hover{background:var(--dsw-alias-bg-layer-1)}
.rw-task.is-active{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1)}
.rw-task__top{display:flex;align-items:center;gap:8px;min-width:0}
.rw-task__title{font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto}
.rw-task__meta{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.rw-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:var(--dsw-alias-state-idle-primary)}
.rw-dot.is-running{background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.rw-dot.is-done{background:var(--dsw-alias-state-success-primary)}
.rw-dot.is-paused{background:var(--dsw-alias-state-warn-primary)}
.rw-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;min-height:0}
.rw-taskhead{padding:16px 24px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto}
.rw-taskhead__row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.rw-taskhead h2{margin:0;font-size:18px;font-weight:600;letter-spacing:-.01em;line-height:1.35}
.rw-taskhead__objective{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;white-space:pre-wrap;max-width:900px}
.rw-tabs{display:flex;align-items:center;gap:4px;padding:0 24px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;overflow-x:auto}
.rw-tab{appearance:none;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);background:transparent;border:0;border-bottom:2px solid transparent;padding:10px 10px 9px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:6px}
.rw-tab:hover{color:var(--dsw-alias-label-primary)}
.rw-tab.is-active{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.rw-count{font-size:11px;line-height:1;padding:2px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.rw-content{flex:1 1 auto;overflow:auto;padding:20px 24px 48px;min-height:0}
.rw-section{max-width:1080px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.rw-hint{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;max-width:900px}
.rw-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px}
.rw-card--tight{padding:12px 14px}
.rw-card__title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 8px;font-size:13px;font-weight:600}
.rw-btn{appearance:none;font:inherit;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:8px 12px;cursor:pointer;white-space:nowrap;transition:background .12s ease,border-color .12s ease}
.rw-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.rw-btn:disabled{opacity:.5;cursor:not-allowed}
.rw-btn--primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-weight:600}
.rw-btn--primary:hover{filter:brightness(1.05)}
.rw-btn--ghost{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary)}
.rw-btn--ghost:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.rw-btn--danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l1))}
.rw-btn--small{padding:5px 8px;font-size:12px;border-radius:7px}
.rw-btn--block{width:100%}
.rw-iconbtn{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:4px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.rw-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.rw-input,.rw-textarea,.rw-select{width:100%;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;line-height:1.5}
.rw-textarea{resize:vertical;min-height:84px}
.rw-input::placeholder,.rw-textarea::placeholder{color:var(--dsw-alias-label-secondary);opacity:.75}
.rw-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.rw-field__label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.rw-field__label em{font-style:normal;font-weight:400;opacity:.8}
.rw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.rw-grid--3{grid-template-columns:repeat(3,minmax(0,1fr))}
.rw-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rw-row--end{justify-content:flex-end}
.rw-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.rw-stat{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px}
.rw-stat b{display:block;font-size:22px;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.rw-stat span{display:block;font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.rw-chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;line-height:1;padding:3px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.rw-chip--ok{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1))}
.rw-chip--warn{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,var(--dsw-alias-border-l1))}
.rw-chip--err{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l1))}
.rw-chip--brand{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,var(--dsw-alias-border-l1))}
.rw-list{display:flex;flex-direction:column;gap:8px}
.rw-item{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:6px;min-width:0}
.rw-item__top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;min-width:0}
.rw-item__title{font-weight:600;font-size:13px;min-width:0;overflow-wrap:anywhere}
.rw-item__meta{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.rw-item__body{font-size:13px;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.rw-quote{margin:0;padding:8px 10px;border-left:2px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:0 6px 6px 0;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap}
.rw-proposal{border-left:3px solid var(--dsw-alias-brand-primary);padding-left:11px;display:flex;flex-direction:column;gap:9px;margin-top:7px}
.rw-analysis{border-left:0;padding-left:0;gap:8px;margin-top:2px}
.rw-analysis .rw-proposal__label{color:var(--dsw-alias-label-secondary);font-size:9px;letter-spacing:.06em}
.rw-analysis .rw-proposal__label b{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.rw-proposal__section{min-width:0}
.rw-proposal__label{display:flex;align-items:center;gap:6px;font-size:10px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--dsw-alias-brand-primary)}
.rw-proposal__label b{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);font-size:9px;letter-spacing:0}
.rw-proposal__body{margin:3px 0 0;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.rw-proposal__steps{margin:3px 0 0;padding-left:17px;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.rw-proposal__steps li{margin:1px 0}
.rw-proposal__grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:3px}
.rw-proposal__cell{padding:5px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-1)}
.rw-proposal__cell span{display:block;font-size:9px;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary)}
.rw-proposal__cell strong{display:block;margin-top:2px;font-size:11.5px;font-weight:500;line-height:1.4;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.rw-proposal__vars{margin-top:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;overflow:hidden}
.rw-proposal__var{display:grid;grid-template-columns:92px minmax(0,1fr);gap:10px;padding:7px 10px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.rw-proposal__var:first-child{border-top:0}
.rw-proposal__var>span{font-size:10px;line-height:1.5;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary)}
.rw-proposal__var>div{font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.rw-proposal__readouts{display:grid;grid-template-columns:92px minmax(0,1fr);gap:10px;margin-top:7px}
.rw-proposal__readouts-label{font-size:10px;line-height:1.5;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary)}
.rw-proposal__readouts ul{margin:0;padding-left:16px;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.rw-proposal__readouts li{margin:1px 0}
.rw-proposal__inline{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}
.rw-proposal__details{margin-top:2px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.rw-proposal__details summary{cursor:pointer;color:var(--dsw-alias-brand-primary);font-weight:600}
@media (max-width:560px){.rw-proposal__grid{grid-template-columns:1fr}}
.rw-table{width:100%;border-collapse:collapse;font-size:13px}
.rw-table th,.rw-table td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top}
.rw-table th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);font-weight:600;background:var(--dsw-alias-bg-layer-2)}
.rw-table tr:last-child td{border-bottom:0}
.rw-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;padding:28px 20px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px}
.rw-progress{height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;margin:8px 0 4px}
.rw-progress>i{display:block;height:100%;background:var(--dsw-alias-brand-primary);border-radius:999px;transition:width .3s ease}
.rw-error{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-state-error-primary);border-radius:10px;padding:10px 12px;font-size:12px}
.rw-busy{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);padding:6px 24px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto}
.rw-discoverybar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:9px;padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.rw-discoverybar .rw-sub{flex:1 1 220px;min-width:0;font-size:11px}
.rw-notice{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:7px 10px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.rw-spin{width:13px;height:13px;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);border-radius:50%;display:inline-block;animation:rw-spin .8s linear infinite;flex:0 0 auto}
@keyframes rw-spin{to{transform:rotate(360deg)}}
.rw-modal{position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:24px}
.rw-modal__card{width:min(600px,100%);max-height:min(86vh,820px);overflow:auto;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.28);display:flex;flex-direction:column}
.rw-modal__head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.rw-modal__head h3{margin:0;font-size:15px;font-weight:600}
.rw-modal__body{padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.rw-modal__foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px 16px;border-top:1px solid var(--dsw-alias-border-l1)}
.rw-report{display:flex;flex-direction:column;gap:14px;max-width:900px}
.rw-report h2{margin:0;font-size:20px;line-height:1.35;letter-spacing:-.01em}
.rw-report h3{margin:0;font-size:15px;font-weight:600}
.rw-report p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.rw-report__sections{display:flex;flex-direction:column;gap:14px}
.rw-report__section{display:flex;flex-direction:column;gap:8px;padding-top:4px}
.rw-report__section.is-sub{margin-left:14px;padding-left:12px;border-left:1px solid var(--dsw-alias-border-l1)}
.rw-report__section.is-sub h3{font-size:13.5px;color:var(--dsw-alias-label-secondary)}
.rw-timeline{display:flex;flex-direction:column;gap:0;border-left:2px solid var(--dsw-alias-border-l2);margin:4px 0 4px 68px}
.rw-timeline__item{display:grid;grid-template-columns:56px minmax(0,1fr);gap:12px;position:relative;padding:8px 0 12px}
.rw-timeline__item::before{content:"";position:absolute;left:-7px;top:14px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-brand-primary);border:2px solid var(--dsw-alias-bg-base)}
.rw-timeline__year{font-size:12px;font-weight:700;color:var(--dsw-alias-brand-primary);font-variant-numeric:tabular-nums;text-align:right}
.rw-timeline__body{display:flex;flex-direction:column;gap:2px;min-width:0}
.rw-timeline__body strong{font-size:13px}
.rw-timeline__body p{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.rw-branchlist{display:flex;flex-direction:column;gap:4px;margin-top:6px;border-left:1px solid var(--dsw-alias-border-l2);padding-left:10px}
.rw-branch{display:flex;flex-direction:column;gap:1px;font-size:12px;line-height:1.45}
.rw-branch strong{font-weight:600;color:var(--dsw-alias-label-primary)}
.rw-branch span{color:var(--dsw-alias-label-secondary)}
.rw-branchlist--nested{margin-top:3px;padding-left:14px}
.rw-figure__img{display:block;max-width:100%;height:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:#fff;margin:4px 0}
.rw-figure{display:flex;flex-direction:column;gap:5px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:10px 12px;margin:6px 0}
.rw-figure__caption{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.rw-tablewrap{overflow:auto;margin:4px 0}
.rw-table{font-size:11.5px}
.rw-table th,.rw-table td{padding:5px 7px;white-space:normal;min-width:72px}
.rw-reviewrun{display:flex;flex-direction:column;gap:8px}
.rw-reviewrow{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);padding:8px 10px;display:flex;flex-direction:column;gap:3px}
.rw-reviewrow .rw-item__body{white-space:normal;font-size:12px;line-height:1.5}
.rw-reportentry{display:flex;flex-direction:column;gap:2px}
.rw-generation{border-top:1px dashed var(--dsw-alias-border-l1);padding:4px 8px 8px;margin-top:2px}
.rw-generation summary{cursor:pointer;font-size:11px;color:var(--dsw-alias-label-secondary);padding:4px 0}
.rw-generation__body{display:flex;flex-direction:column;gap:6px;padding:2px 0 4px}
.rw-dimlist{display:flex;flex-direction:column;gap:2px;margin-top:2px}
.rw-dim{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;font-size:11px;line-height:1.4}
.rw-dim b{font-size:10px;color:var(--dsw-alias-label-secondary);font-weight:600}
.rw-dim span{color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.rw-genreason{margin:2px 0 0;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.rw-appendix{margin-top:12px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.rw-appendix summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.rw-flowwrap{padding:16px 18px;overflow:auto}
.rw-settings__fold{padding:0;overflow:hidden}
.rw-settings__fold>summary{list-style:none;cursor:pointer;margin:0;padding:12px 14px;display:flex;align-items:center;justify-content:flex-start;gap:8px}
.rw-settings__fold>summary>div{flex:1 1 auto;min-width:0}
.rw-settings__fold>summary .rw-settings__badge{margin-left:auto;flex:0 0 auto}
.rw-settings__fold>summary::-webkit-details-marker{display:none}
.rw-settings__fold>summary::before{content:'▸';color:var(--dsw-alias-label-tertiary);font-size:11px;margin-right:2px}
.rw-settings__fold[open]>summary::before{content:'▾'}
.rw-settings__foldbody{padding:0 14px 14px}
.rw-flow{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:560px}
.rw-flow__node{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);padding:7px 10px;min-width:100px;text-align:center;display:flex;flex-direction:column;gap:1px}
.rw-flow__node strong{font-size:12px}
.rw-flow__node small{font-size:10px;color:var(--dsw-alias-label-secondary)}
.rw-flow__node.is-clickable{cursor:pointer;font:inherit;color:inherit}
.rw-flow__node.is-clickable:hover{border-color:var(--dsw-alias-brand-primary)}
.rw-flow__node.is-selected{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary)}
.rw-agentinspector{margin-top:12px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;text-align:left}
.rw-agentinspector__grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:14px;margin-top:6px}
.rw-agentprompt{margin:4px 0 0;padding:8px;max-height:220px;overflow:auto;white-space:pre-wrap;font-size:10.5px;line-height:1.5;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:6px}
.rw-agentcontext{margin:4px 0 0;padding-left:16px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-primary)}
.rw-agentcontext li{margin:2px 0}
@media (max-width:720px){.rw-agentinspector__grid{grid-template-columns:1fr}}
.rw-flow__node.is-router{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1))}
.rw-flow__node.is-writer{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1))}
.rw-flow__node.is-evidence{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 6%,var(--dsw-alias-bg-layer-1))}
.rw-flow__node.is-arb{border-style:dashed}
.rw-flow__row{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap}
.rw-flow__row--reviewers .rw-flow__node{min-width:96px}
.rw-flow__grouplabel{font-size:10px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-secondary);margin-top:2px}
.rw-flow__arrow{color:var(--dsw-alias-label-tertiary);font-size:16px;line-height:1}
.rw-flow__arrow--row{font-size:13px}
.rw-flow__loop{font-size:10px;color:var(--dsw-alias-label-secondary);border:1px dashed var(--dsw-alias-border-l1);border-radius:999px;padding:3px 9px;margin-top:3px}
.rw-looplogic{margin-top:10px;width:100%;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px;display:flex;flex-direction:column;gap:3px;text-align:left}
.rw-looplogic__title{font-size:10px;font-weight:650;color:var(--dsw-alias-label-secondary);letter-spacing:.04em}
.rw-looplogic__row{font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.rw-looplogic__row b{color:var(--dsw-alias-label-primary);font-weight:650}
.rw-skilladd{display:flex;flex-direction:column;gap:6px;padding:10px 0}
.rw-skilladd .rw-field{min-width:180px}
.rw-meta{font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.rw-kv{display:flex;flex-wrap:wrap;gap:6px}
.rw-divider{height:1px;background:var(--dsw-alias-border-l1);margin:2px 0}
.rw-sub{font-size:12px;color:var(--dsw-alias-label-secondary)}
.rw-mono{font-family:ui-monospace,Consolas,"Courier New",monospace;font-size:12px}
.rw-link{color:var(--dsw-alias-brand-primary);text-decoration:none;overflow-wrap:anywhere}
.rw-link:hover{text-decoration:underline}
.rw-reportlist{display:flex;flex-direction:column;gap:6px}
.rw-reportrow{appearance:none;font:inherit;text-align:left;color:inherit;background:transparent;border:1px solid transparent;border-radius:9px;padding:9px 10px;cursor:pointer;display:flex;flex-direction:column;gap:3px}
.rw-reportrow:hover{background:var(--dsw-alias-bg-layer-2)}
.rw-reportrow.is-active{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}

/* professional settings */
.rw-content{background:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent),transparent 220px)}
.rw-section{gap:18px}
.rw-card{box-shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent)}
.rw-pagehead{padding:2px 2px 4px}
.rw-pagehead h2{margin:0;font-size:22px;line-height:1.25;font-weight:650;letter-spacing:-.02em}
.rw-pagehead p{margin:5px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px}
.rw-settings{max-width:980px}
.rw-settings__card{padding:0;overflow:hidden}
.rw-settings__head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:16px 18px;border-bottom:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%,transparent)}
.rw-settings__head h3{margin:0;font-size:14px;font-weight:650}
.rw-settings__head p{margin:3px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);max-width:620px}
.rw-settings__badge{font-size:11px;font-variant-numeric:tabular-nums;padding:3px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.rw-sourcegrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:16px 18px}
.rw-sourceoption{display:flex;gap:9px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px 11px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;transition:border-color .12s ease,background .12s ease}
.rw-sourceoption:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,var(--dsw-alias-border-l1))}
.rw-sourceoption.is-on{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-layer-1))}
.rw-sourceoption input{margin:2px 0 0;accent-color:var(--dsw-alias-brand-primary)}
.rw-sourceoption__body{display:flex;flex-direction:column;gap:2px;min-width:0}
.rw-sourceoption__body strong{font-size:12.5px;font-weight:600}
.rw-sourceoption__body small{font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.rw-settings__form{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:center;padding:16px 18px}
.rw-switchrow{display:flex;align-items:flex-start;gap:9px;cursor:pointer}
.rw-switchrow input{margin-top:2px;accent-color:var(--dsw-alias-brand-primary)}
.rw-switchrow span{display:flex;flex-direction:column;gap:2px}
.rw-switchrow strong{font-size:12.5px;font-weight:600}
.rw-switchrow small{font-size:11px;color:var(--dsw-alias-label-secondary)}
.rw-field--inline{flex-direction:row;align-items:center;gap:10px;margin:0}
.rw-field--inline .rw-select{width:110px}
.rw-settings__actions{display:flex;justify-content:flex-end;padding:0 18px 16px}
.rw-settings__skills{padding:14px 18px 18px;display:flex;flex-direction:column;gap:10px}
.rw-settings__skills>.rw-row:first-child{justify-content:flex-end}
@media (max-width:760px){.rw-sourcegrid{grid-template-columns:1fr}.rw-settings__form{grid-template-columns:1fr}}

/* overall polish */
.rw-head{background:color-mix(in srgb,var(--dsw-alias-bg-base) 92%,var(--dsw-alias-bg-layer-2));box-shadow:0 1px 0 color-mix(in srgb,var(--dsw-alias-border-l1) 70%,transparent)}
.rw-rail{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 28%,var(--dsw-alias-bg-base))}
.rw-task{transition:background .12s ease,border-color .12s ease}
.rw-task.is-active{box-shadow:inset 3px 0 0 var(--dsw-alias-brand-primary)}
.rw-taskhead{background:color-mix(in srgb,var(--dsw-alias-bg-base) 96%,var(--dsw-alias-bg-layer-2))}
.rw-tab.is-active{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,transparent);border-radius:7px 7px 0 0}
.rw-stat{position:relative;overflow:hidden;transition:border-color .12s ease,transform .12s ease}
.rw-stat:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,var(--dsw-alias-border-l1));transform:translateY(-1px)}
.rw-stat::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--dsw-alias-brand-primary);opacity:.55}
.rw-item{transition:border-color .12s ease,background .12s ease}
.rw-item:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 20%,var(--dsw-alias-border-l1))}
.rw-card__title{font-size:13.5px;letter-spacing:-.01em}
@media (max-width:900px){
  .rw-stats{grid-template-columns:repeat(3,minmax(0,1fr))}
  .rw-grid,.rw-grid--3{grid-template-columns:1fr}
  .rw-head{padding:12px 16px}
}
@media (prefers-reduced-motion:reduce){.rw-root *{animation:none!important;transition:none!important;transform:none!important}}
@media (max-width:820px){
  .rw-body{flex-direction:column}
  .rw-rail{width:auto;flex:0 0 auto;max-height:190px;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1)}
  .rw-content{padding:16px}
  .rw-taskhead,.rw-tabs,.rw-head{padding-left:16px;padding-right:16px}
}
`;

    /* ------------------------------------------------------------- utilities */

    function cls(...values) {
      return values.filter(Boolean).join(' ');
    }

    function messageOf(error) {
      if (!error) return '';
      if (typeof error === 'string') return error;
      return String(error.message || error);
    }

    function fmtTime(value) {
      if (!value) return '';
      const text = String(value);
      return text.replace('T', ' ').slice(0, 16);
    }

    function safeName(title) {
      return String(title || 'report').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'report';
    }

    function suggestionModeLabel(t, mode) {
      return mode === 'model' ? t('mode.model') : t('experiments.mode.template');
    }

    function createCall(ctx, t) {
      return async function call(action, args) {
        const connection = ctx && typeof ctx.get === 'function' ? ctx.get('connection') : ctx && ctx.connection;
        const rpc = connection && connection.rpc;
        if (!rpc || typeof rpc.call !== 'function') {
          throw new Error(t('errors.connection'));
        }
        let result;
        try {
          result = await rpc.call(CHANNEL, ENDPOINT, { action, args: args || {} });
        } catch (error) {
          throw new Error(messageOf(error) || `action failed: ${action}`);
        }
        if (!result || typeof result !== 'object') throw new Error('host returned no result');
        if (result.ok !== true) {
          const failure = result.error || {};
          throw new Error(failure.message || `action failed: ${action}`);
        }
        return result.value;
      };
    }

    function statusTone(status) {
      if (status === 'analyzed') return 'ok';
      if (status === 'failed' || status === 'interrupted') return 'err';
      if (status === 'analyzing' || status === 'fetching' || status === 'ready') return 'warn';
      if (status === 'running') return 'brand';
      return '';
    }

    function analysisModeLabel(t, mode) {
      if (mode === 'model') return t('mode.model');
      if (mode === 'heuristic') return t('mode.heuristic');
      if (mode === 'heuristic-fallback') return t('mode.fallback');
      if (mode === 'fallback') return t('mode.evidence');
      if (mode === 'manual' || !mode) return t('data.manual');
      return mode;
    }

    /**
     * True when a report is a deterministic evidence-assembly draft rather than a
     * model-written manuscript. Such a draft was never reviewed, so its review
     * panel and any accept/reject verdict must not be presented as a judgement.
     */
    function isReportModelUnavailable(report) {
      if (!report) return false;
      if (report.mode === 'fallback') return true;
      return Boolean(report.reviewPanel && report.reviewPanel.modelUnavailable);
    }

    /**
     * True when the review model never answered for at least one reviewer (F9).
     * That is a provider failure, not a judgement of the paper, so the UI must
     * not render it as `overall 0` with six zeroed dimensions.
     */
    function isReviewUnavailable(review) {
      if (!review) return false;
      return review.decision === 'abstain' || Boolean(review.reviewerError);
    }

    function reviewerUnavailableOf(panel) {
      const rows = panel && Array.isArray(panel.reviewerUnavailable) ? panel.reviewerUnavailable : [];
      return rows.map((value) => Number(value)).filter((value) => Number.isInteger(value));
    }

    /** `avg` must ignore abstentions; counting an unavailable reviewer as 0 is a lie. */
    function roundAverage(reviews, arbitration) {
      const rows = (Array.isArray(reviews) ? reviews : []).filter((review) => !isReviewUnavailable(review));
      if (!rows.length) return {};
      const average = {};
      for (const key of ['review', 'figures', 'exploration', 'feasibility', 'writing', 'latex', 'overall']) {
        const values = rows
          .map((review) => Number(review.scores && review.scores[key]))
          .filter((value) => Number.isFinite(value) && value > 0);
        average[key] = values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)) : '—';
      }
      void arbitration;
      return average;
    }

    function reportDecisionOf(report) {
      if (!report) return '';
      const panel = report.reviewPanel || {};
      const generation = report.generation || {};
      return panel.finalDecision || panel.decision || generation.decision || (generation.arbitration && generation.arbitration.decision) || '';
    }

    /* ---------------------------------------------------------------- icons */

    function Icon({ name, size = 16 }) {
      const paths = {
        plus: ['M8 3v10M3 8h10'],
        refresh: ['M13 8a5 5 0 1 1-1.5-3.5M13 3v3h-3'],
        trash: ['M3 4h10M6 4V3h4v1M5 4l.6 9h4.8L11 4', 'M6.8 6.5v4M9.2 6.5v4'],
        edit: ['M3 13h2l7-7-2-2-7 7v2Z', 'M9.5 5.5l1 1'],
        close: ['M4 4l8 8M12 4l-8 8'],
        play: ['M5 3l8 5-8 5V3Z'],
        doc: ['M4 2h5l3 3v9H4V2Z', 'M9 2v3h3', 'M6 8h4M6 10h4'],
        copy: ['M6 5V3h7v7h-2', 'M3 6h7v7H3V6Z'],
        download: ['M8 2v8M5 7l3 3 3-3', 'M3 13h10'],
        chevron: ['M4 6l4 4 4-4'],
        check: ['M3 8l3 3 7-7'],
        spark: ['M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2'],
        search: ['M7 2a5 5 0 1 0 0 10A5 5 0 0 0 7 2Z', 'M10.5 10.5L14 14'],
        flask: ['M6 2h4', 'M6.5 2v4.2L3.6 12a1.4 1.4 0 0 0 1.2 2h6.4a1.4 1.4 0 0 0 1.2-2L9.5 6.2V2', 'M5 10h6'],
        chevronRight: ['M6 4l4 4-4 4'],
        settings: ['M8 2.5l.6 2.1 2.1.6 1.6-1.5 1.4 1.4-1.5 1.6.6 2.1 2.1.6v2l-2.1.6-.6 2.1 1.5 1.6-1.4 1.4-1.6-1.5-2.1.6-.6 2.1h-2l-.6-2.1-2.1-.6-1.6 1.5-1.4-1.4 1.5-1.6-.6-2.1-2.1-.6v-2l2.1-.6.6-2.1L4.2 5l1.4-1.4 1.6 1.5 2.1-.6.6-2.1h2Z', 'M8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z'],
        alert: ['M8 2l6 11H2L8 2Z', 'M8 6v3M8 11v.5'],
      };
      const data = paths[name] || paths.doc;
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          style: { display: 'block', flex: '0 0 auto' },
        },
        data.map((d, index) => h('path', { key: index, d })),
      );
    }

    function PanelIcon({ size = 20 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        [
          h('path', { key: 'a', d: 'M6 3h6l4 4v14H6V3Z' }),
          h('path', { key: 'b', d: 'M12 3v4h4' }),
          h('path', { key: 'c', d: 'M9 12h4M9 15h6' }),
          h('circle', { key: 'd', cx: 16.5, cy: 16.5, r: 2.5 }),
          h('path', { key: 'e', d: 'M16.5 14v-1.5M16.5 19v1.5M18.5 16.5H20M13 16.5h-1.5' }),
        ],
      );
    }

    function Btn({ children, variant, size, onClick, disabled, title, type = 'button', style }) {
      return h(
        'button',
        {
          type,
          className: cls('rw-btn', variant && `rw-btn--${variant}`, size && `rw-btn--${size}`),
          onClick,
          disabled,
          title,
          style,
        },
        children,
      );
    }

    function Chip({ tone, children }) {
      return h('span', { className: cls('rw-chip', tone && `rw-chip--${tone}`) }, children);
    }

    function Spinner() {
      return h('span', { className: 'rw-spin', 'aria-hidden': 'true' });
    }

    function Field({ label, hint, children }) {
      return h(
        'label',
        { className: 'rw-field' },
        h('span', { className: 'rw-field__label' }, label, hint ? h('em', null, ` ${hint}`) : null),
        children,
      );
    }

    function Modal({ title, children, footer, onClose }) {
      const cardRef = useRef(null);
      const closeRef = useRef(onClose);
      closeRef.current = onClose;

      useEffect(() => {
        const previous = document.activeElement;
        const card = cardRef.current;
        const focusables = () =>
          card
            ? Array.from(
                card.querySelectorAll(
                  'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
                ),
              )
            : [];
        const first = focusables()[0];
        const preferred = (card && card.querySelector('input,textarea,select')) || first;
        if (preferred) preferred.focus();
        const handler = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            closeRef.current();
            return;
          }
          if (event.key !== 'Tab') return;
          const items = focusables();
          if (!items.length) return;
          const firstItem = items[0];
          const lastItem = items[items.length - 1];
          if (event.shiftKey && document.activeElement === firstItem) {
            event.preventDefault();
            lastItem.focus();
          } else if (!event.shiftKey && document.activeElement === lastItem) {
            event.preventDefault();
            firstItem.focus();
          }
        };
        window.addEventListener('keydown', handler);
        return () => {
          window.removeEventListener('keydown', handler);
          if (previous && typeof previous.focus === 'function') previous.focus();
        };
      }, []);

      return h(
        'div',
        {
          className: 'rw-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': title,
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) onClose();
          },
        },
        h(
          'div',
          { className: 'rw-modal__card', ref: cardRef },
          h(
            'div',
            { className: 'rw-modal__head' },
            h('h3', null, title),
            h('button', { type: 'button', className: 'rw-iconbtn', onClick: onClose, 'aria-label': 'Close' }, h(Icon, { name: 'close' })),
          ),
          h('div', { className: 'rw-modal__body' }, children),
          footer ? h('div', { className: 'rw-modal__foot' }, footer) : null,
        ),
      );
    }

    function ConfirmModal({ title, message, confirmLabel, onConfirm, onClose, t }) {
      return h(
        Modal,
        {
          title,
          onClose,
          footer: [
            h(Btn, { key: 'c', onClick: onClose }, t('common.cancel')),
            h(Btn, { key: 'd', variant: 'danger', onClick: onConfirm }, confirmLabel || t('common.delete')),
          ],
        },
        h('p', { className: 'rw-item__body' }, message),
      );
    }

    function Empty({ title, hint, action }) {
      return h(
        'div',
        { className: 'rw-empty' },
        h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)', marginBottom: 4 } }, title),
        hint ? h('div', null, hint) : null,
        action ? h('div', { style: { marginTop: 12 } }, action) : null,
      );
    }

    function StatusChip({ status, t }) {
      return h(Chip, { tone: statusTone(status) }, t(`status.${status}`) || status);
    }

    function JobBanner({ job, t, onResume }) {
      if (!job || !job.status) return null;
      const total = Number(job.total) || 0;
      const done = Number(job.done) || 0;
      const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
      const tone = job.status === 'running' ? 'brand' : job.status === 'failed' ? 'err' : job.status === 'interrupted' ? 'warn' : 'ok';
      const label = t(`job.${job.status}`) || job.status;
      return h(
        'div',
        { className: 'rw-card rw-card--tight', role: 'status', 'aria-live': 'polite' },
        h(
          'div',
          { className: 'rw-row' },
          h(Chip, { tone }, job.status === 'running' ? h(Spinner) : null, label),
          total ? h('span', { className: 'rw-sub' }, t('job.progress', { done, total })) : null,
          job.errors && job.errors.length ? h(Chip, { tone: 'err' }, t('job.errors', { n: job.errors.length })) : null,
        ),
        total
          ? h(
              'div',
              {
                className: 'rw-progress',
                role: 'progressbar',
                'aria-valuemin': 0,
                'aria-valuemax': total,
                'aria-valuenow': done,
                'aria-label': t('job.progress', { done, total }),
                'aria-valuetext': `${percent}%`,
              },
              h('i', { style: { width: `${percent}%` } }),
            )
          : null,
        job.currentTitle ? h('div', { className: 'rw-sub' }, t('job.current', { title: job.currentTitle })) : null,
        job.status === 'running' ? h('div', { className: 'rw-sub', style: { marginTop: 4 } }, t('job.note')) : null,
        job.note ? h('div', { className: 'rw-sub', style: { marginTop: 4 } }, job.note) : null,
        job.errors && job.errors.length
          ? h(
              'ul',
              { className: 'rw-sub', style: { margin: '6px 0 0', paddingLeft: 18 } },
              job.errors.slice(-4).map((row, index) => h('li', { key: index }, `${row.title || row.sourceId || ''} ${row.message}`.trim())),
            )
          : null,
        onResume && (job.status === 'interrupted' || job.status === 'failed')
          ? h(
              'div',
              { className: 'rw-row', style: { marginTop: 8 } },
              h(Btn, { size: 'small', variant: 'primary', onClick: onResume }, t('job.resume')),
            )
          : null,
      );
    }

    /* ------------------------------------------------------------- task form */

    function TaskDialog({ mode, task, onClose, onSubmit, t }) {
      const [title, setTitle] = useState(task ? task.title : '');
      const [objective, setObjective] = useState(task ? task.objective : '');
      const [currentState, setCurrentState] = useState(task ? task.currentState : '');
      const [field, setField] = useState(task ? task.field : '');
      const [status, setStatus] = useState(task ? task.status : 'active');
      const [autoDiscover, setAutoDiscover] = useState(mode !== 'edit');
      const [saving, setSaving] = useState(false);
      const [error, setError] = useState('');

      const submit = async () => {
        if (!title.trim()) {
          setError(t('form.required'));
          return;
        }
        if (objective.trim().length < 8) {
          setError(t('form.objectiveRequired'));
          return;
        }
        setSaving(true);
        setError('');
        try {
          const value = await onSubmit({ title, objective, currentState, field, status, autoDiscover });
          if (value) onClose();
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setSaving(false);
        }
      };

      return h(
        Modal,
        {
          title: mode === 'edit' ? t('modal.editTask') : t('modal.createTask'),
          onClose,
          footer: [
            h(Btn, { key: 'c', onClick: onClose }, t('common.cancel')),
            h(Btn, { key: 's', variant: 'primary', onClick: submit, disabled: saving }, saving ? t('common.loading') : t('common.save')),
          ],
        },
        error ? h('div', { className: 'rw-error' }, error) : null,
        h(Field, { label: t('form.title') }, h('input', { className: 'rw-input', value: title, onChange: (e) => setTitle(e.target.value), autoFocus: true })),
        h(
          Field,
          { label: t('form.objective'), hint: t('form.hint') },
          h('textarea', {
            className: 'rw-textarea',
            rows: 5,
            value: objective,
            onChange: (e) => setObjective(e.target.value),
            placeholder: '例如：固态电解质界面改性对循环寿命的影响；想找到可复现的关键条件。',
          }),
        ),
        h(
          Field,
          { label: t('form.currentState'), hint: t('form.currentStateHint') },
          h('textarea', {
            className: 'rw-textarea',
            rows: 4,
            value: currentState,
            onChange: (e) => setCurrentState(e.target.value),
            placeholder: '例如：已完成 3 组溅射厚度实验，1000 次循环保持率 82%；缺少对照与长循环数据。',
          }),
        ),
        mode !== 'edit'
          ? h(
              'label',
              { className: 'rw-row', style: { cursor: 'pointer', marginTop: 2 } },
              h('input', { type: 'checkbox', role: 'switch', 'aria-checked': autoDiscover, checked: autoDiscover, onChange: (e) => setAutoDiscover(e.target.checked) }),
              h('span', { className: 'rw-sub' }, t('sources.autoDiscover')),
            )
          : null,
        h(
          'div',
          { className: 'rw-grid' },
          h(Field, { label: t('form.field') }, h('input', { className: 'rw-input', value: field, onChange: (e) => setField(e.target.value) })),
          h(
            Field,
            { label: t('form.status') },
            h(
              'select',
              { className: 'rw-select', value: status, onChange: (e) => setStatus(e.target.value) },
              ['active', 'paused', 'done'].map((value) => h('option', { key: value, value }, t(`task.status.${value}`))),
            ),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------- panel */

    function Panel({ ctx, t }) {
      const call = useMemo(() => createCall(ctx, t), [ctx, t]);
      const [snap, setSnap] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState('');
      const [busy, setBusy] = useState('');
      const [taskId, setTaskId] = useState(null);
      const [tab, setTab] = useState('overview');
      const [dialog, setDialog] = useState(null);
      const [confirm, setConfirm] = useState(null);
      const [llmStatus, setLlmStatus] = useState(null);
      const pollFailures = useRef(0);

      const refresh = useCallback(async () => {
        const [next, model] = await Promise.all([
          call('state.get', { overview: tab === 'overview' }),
          call('llm.status').catch((failure) => ({ available: false, reason: messageOf(failure) })),
        ]);
        setSnap(next);
        setLlmStatus(model);
        setTaskId((current) => {
          if (current && next.tasks.some((task) => task.id === current)) return current;
          return next.tasks[0] ? next.tasks[0].id : null;
        });
        return next;
      }, [call, tab]);

      const load = useCallback(async () => {
        // Retain the current project/form while refreshing. A reload is a data
        // update, not a remount: a full-page loading screen hides long tasks and
        // otherwise appears to discard an in-progress edit.
        if (!snap) setLoading(true);
        setError('');
        try {
          await refresh();
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setLoading(false);
        }
      }, [refresh, snap]);

      useEffect(() => {
        void load();
      }, [load]);

      useEffect(() => {
        // `refresh()` also queries this route; do not issue a duplicate lookup
        // that could leave an older model response in the header.
      }, [call]);

      const task = snap && taskId ? snap.tasks.find((row) => row.id === taskId) || null : null;
      const job = task && snap && snap.jobs ? snap.jobs[task.id] : null;

      useEffect(() => {
        const pipelineRunning = task && task.pipeline && task.pipeline.status === 'running';
        const reportRunning = task && task.reportRun && task.reportRun.status === 'running';
        const researchRunning = task && task.researchJob && task.researchJob.status === 'running';
        if ((!job || job.status !== 'running') && !pipelineRunning && !reportRunning && !researchRunning) return undefined;
        const timer = setInterval(() => {
          refresh()
            .then(() => {
              if (pollFailures.current > 0) {
                pollFailures.current = 0;
                setError('');
              }
            })
            .catch((failure) => {
              pollFailures.current += 1;
              if (pollFailures.current >= 2) setError(messageOf(failure));
            });
        }, 2200);
        return () => clearInterval(timer);
      }, [job && job.status, job && job.done, task && task.pipeline && task.pipeline.stage, task && task.pipeline && task.pipeline.status, task && task.reportRun && task.reportRun.stage, task && task.reportRun && task.reportRun.status, task && task.researchJob && task.researchJob.stage, task && task.researchJob && task.researchJob.status, refresh]);

      const attempt = useCallback(
        async (label, operation) => {
          setBusy(label);
          setError('');
          try {
            const value = await operation();
            await refresh();
            return value;
          } catch (failure) {
            const message = messageOf(failure);
            setError(message);
            throw new Error(message);
          } finally {
            setBusy('');
          }
        },
        [refresh],
      );

      const run = useCallback(
        async (label, operation) => {
          try {
            return await attempt(label, operation);
          } catch {
            return undefined;
          }
        },
        [attempt],
      );

      const onCreateTask = useCallback(
        async (fields) => {
          const created = await attempt(t('common.save'), () =>
            call('task.create', {
              title: fields.title,
              objective: fields.objective,
              currentState: fields.currentState,
              field: fields.field,
              status: fields.status,
            }),
          );
          if (created) {
            setTaskId(created.id);
            if (fields.autoDiscover) {
              void run(t('sources.discovering'), () => call('source.discover', { taskId: created.id }));
            }
          }
          return created;
        },
        [attempt, run, call, t],
      );

      const onUpdateTask = useCallback(
        (fields) =>
          attempt(t('common.save'), () =>
            call('task.update', {
              taskId: task.id,
              title: fields.title,
              objective: fields.objective,
              currentState: fields.currentState,
              field: fields.field,
              status: fields.status,
            }),
          ),
        [attempt, call, task, t],
      );

      const onDeleteTask = useCallback(() => {
        setConfirm({
          title: t('modal.deleteTask'),
          message: t('modal.deleteTaskHint'),
          onConfirm: async () => {
            setConfirm(null);
            await run(t('common.delete'), () => call('task.delete', { taskId: task.id }));
          },
        });
      }, [call, run, task, t]);

      const onResearch = useCallback(async (domain, researchQuestions) => {
        const result = await attempt('正在创建自动综述任务', () => call('research.start', { domain, researchQuestions }));
        if (result?.task?.id) setTaskId(result.task.id);
        setTab('overview');
      }, [attempt, call, setTaskId]);

      const refreshModel = useCallback(async () => {
        try {
          setLlmStatus(await call('llm.status'));
        } catch (failure) {
          setLlmStatus({ available: false, reason: messageOf(failure) });
        }
      }, [call]);

      if (loading && !snap) {
        return h(
          'div',
          { className: 'rw-root' },
          h('style', null, CSS),
          h('div', { className: 'rw-empty', style: { margin: 'auto' } }, h(Spinner), ' ', t('panel.loading')),
        );
      }

      if (!snap) {
        return h(
          'div',
          { className: 'rw-root' },
          h('style', null, CSS),
          h(
            'div',
            { className: 'rw-empty', style: { margin: 'auto', maxWidth: 520 }, role: 'alert' },
            h(Icon, { name: 'alert', size: 22 }),
            h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)', margin: '8px 0 4px' } }, error || t('errors.load')),
            h('div', null, t('errors.loadHint')),
            h('div', { style: { marginTop: 12 } }, h(Btn, { variant: 'primary', onClick: load }, h(Icon, { name: 'refresh', size: 14 }), t('common.retry'))),
          ),
        );
      }

      const modelInfo = llmStatus || snap.llm || null;
      const tabs = [
        ['overview', 'tabs.overview', null],
        ['sources', 'tabs.sources', task ? task.counts.sources : 0],
        ['reports', 'tabs.reports', task ? task.counts.reports : 0],
      ];
      const activeTab = tab === 'settings' ? 'settings' : tabs.some(([id]) => id === tab) ? tab : 'overview';

      return h(
        'div',
        { className: 'rw-root' },
        h('style', null, CSS),
        h(
          'header',
          { className: 'rw-head' },
          h(
            'div',
            { className: 'rw-head__title' },
            h('div', { className: 'rw-mark' }, h(PanelIcon, { size: 19 })),
            h('div', null, h('h1', null, t('panel.title')), h('p', null, t('panel.subtitle'))),
          ),
          h(
            'div',
            { className: 'rw-head__actions' },
            h(
              Chip,
              {
                tone: modelInfo && modelInfo.available ? 'brand' : '',
                title: (modelInfo && modelInfo.reason) || '',
              },
              modelInfo && modelInfo.available
                ? `${modelInfo.provider}/${modelInfo.model}`
                : modelInfo && modelInfo.reason
                  ? t('panel.modelUnavailable')
                  : t('panel.modelUnknown'),
            ),
            h(
              Btn,
              {
                size: 'small',
                variant: activeTab === 'settings' ? 'primary' : 'ghost',
                onClick: () => setTab('settings'),
              },
              h(Icon, { name: 'settings', size: 14 }),
              t('tabs.settings'),
            ),
            h(
              Btn,
              {
                size: 'small',
                onClick: load,
              },
              h(Icon, { name: 'refresh', size: 14 }),
              t('panel.refresh'),
            ),
            // Project creation happens through the workbench inputs, not a
            // second button that would bypass the automatic research workflow.
          ),
        ),
        busy
          ? h('div', { className: 'rw-busy', role: 'status', 'aria-live': 'polite' }, h(Spinner), busy)
          : null,
        error
          ? h(
              'div',
              { className: 'rw-busy', role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary)' } },
              h(Icon, { name: 'alert', size: 14 }),
              h('span', { style: { flex: '1 1 auto' } }, error),
              h('button', { type: 'button', className: 'rw-iconbtn', onClick: () => setError(''), 'aria-label': t('common.close') }, h(Icon, { name: 'close', size: 13 })),
            )
          : null,
        h(
          'div',
          { className: 'rw-body' },
          h(
            'aside',
            { className: 'rw-rail' },
            h(
              'div',
              { className: 'rw-rail__head' },
              h('span', null, '科研项目'),
              h('button', { type: 'button', className: 'rw-iconbtn', title: t('rail.new'), 'aria-label': t('rail.new'), onClick: () => setDialog({ type: 'create' }) }, h(Icon, { name: 'plus', size: 15 })),
            ),
            h(
              'div',
              { className: 'rw-rail__list' },
              snap && snap.tasks.length
                ? snap.tasks.map((row) =>
                    h(
                      'button',
                      {
                        key: row.id,
                        type: 'button',
                        className: cls('rw-task', row.id === taskId && 'is-active'),
                        'aria-current': row.id === taskId ? 'page' : undefined,
                        onClick: () => {
                          setTaskId(row.id);
                          setTab('overview');
                        },
                      },
                      h(
                        'span',
                        { className: 'rw-task__top' },
                        h('span', {
                          className: cls(
                            'rw-dot',
                            row.job && row.job.status === 'running' && 'is-running',
                            row.status === 'done' && 'is-done',
                            row.status === 'paused' && 'is-paused',
                          ),
                        }),
                        h('span', { className: 'rw-task__title' }, row.title),
                      ),
                      h(
                        'span',
                        { className: 'rw-task__meta' },
                        t('task.counts', {
                          topics: row.counts.topics,
                          sources: row.counts.sources,
                          analyzed: row.counts.withAnalysis ?? row.counts.analyzed,
                          suggestions: row.counts.suggestions,
                        }),
                      ),
                    ),
                  )
                : h('div', { className: 'rw-sub', style: { padding: '12px 10px' } }, t('rail.empty')),
            ),
          ),
          h(
            'div',
            { className: 'rw-main' },
            activeTab === 'settings'
              ? h(SettingsView, { call, run, t, onSaved: refreshModel })
              : task
              ? [
                  h(
                    'div',
                    { key: 'head', className: 'rw-taskhead' },
                    h(
                      'div',
                      { className: 'rw-taskhead__row' },
                      h(
                        'div',
                        { style: { minWidth: 0 } },
                        h(
                          'div',
                          { className: 'rw-row' },
                          h('h2', null, task.title),
                          h(Chip, { tone: task.status === 'done' ? 'ok' : task.status === 'paused' ? 'warn' : 'brand' }, t(`task.status.${task.status}`)),
                          h(
                            'button',
                            { type: 'button', className: 'rw-iconbtn', title: t('task.edit'), 'aria-label': t('task.edit'), onClick: () => setDialog({ type: 'edit', task }) },
                            h(Icon, { name: 'edit', size: 14 }),
                          ),
                        ),
                        h('p', { className: 'rw-taskhead__objective' }, task.objective || t('task.objectiveEmpty')),
                      ),
                      h(
                        'div',
                        { className: 'rw-row' },
                        h(Btn, { size: 'small', variant: 'ghost', onClick: onDeleteTask }, h(Icon, { name: 'trash', size: 14 }), t('common.delete')),
                      ),
                    ),
                  ),
                  h(
                    'nav',
                    { key: 'tabs', className: 'rw-tabs', role: 'tablist' },
                    tabs.map(([id, label, count]) =>
                      h(
                        'button',
                        {
                          key: id,
                          type: 'button',
                          role: 'tab',
                          id: `rw-tab-${id}`,
                          'aria-controls': `rw-panel-${id}`,
                          'aria-selected': activeTab === id,
                          tabIndex: activeTab === id ? 0 : -1,
                          onKeyDown: (event) => {
                            const index = tabs.findIndex(([value]) => value === id);
                            const forward = event.key === 'ArrowRight';
                            const backward = event.key === 'ArrowLeft';
                            const target = forward || backward || event.key === 'Home' || event.key === 'End';
                            if (!target) return;
                            event.preventDefault();
                            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (forward ? 1 : -1) + tabs.length) % tabs.length;
                            setTab(tabs[next][0]);
                            event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
                          },
                          className: cls('rw-tab', activeTab === id && 'is-active'),
                          onClick: () => setTab(id),
                        },
                        t(label),
                        count ? h('span', { className: 'rw-count' }, count) : null,
                      ),
                    ),
                  ),
                  h(
                    'div',
                    { key: 'content', className: 'rw-content', id: `rw-panel-${activeTab}`, role: 'tabpanel', 'aria-labelledby': `rw-tab-${activeTab}` },
                    activeTab === 'overview'
                      ? h(ResearchWorkbench, {
                          key: task.id,
                          task,
                          snap,
                          onResearch,
                          call,
                          run,
                          t,
                        })
                      : activeTab === 'sources'
                        ? h(SourcesView, { key: task.id, task, snap, job, call, run, attempt, t })
                        : h(ReportsView, { key: task.id, task, snap, call, run, t }),
                  ),
                ]
              : h(
                  'div',
                  { className: 'rw-content' },
                  h(
                    Empty,
                    {
                      title: t('panel.noTask'),
                      action: h(ResearchWorkbench, { task: null, snap, onResearch, call, run, t }),
                      hint: '',
                    },
                  ),
                ),
          ),
        ),
        dialog
          ? h(TaskDialog, {
              mode: dialog.type,
              task: dialog.task || null,
              t,
              onClose: () => setDialog(null),
              onSubmit: dialog.type === 'edit' ? onUpdateTask : onCreateTask,
            })
          : null,
        confirm
          ? h(ConfirmModal, {
              title: confirm.title,
              message: confirm.message,
              onConfirm: confirm.onConfirm,
              onClose: () => setConfirm(null),
              t,
            })
          : null,
      );
    }

    /* ------------------------------------------------------------- overview */

    function Overview({ task, snap, job, t, onTab, onResume, onNewTask }) {
      const sources = snap.sources.filter((row) => row.taskId === task.id);
      const analyzedCount = task.counts.withAnalysis ?? task.counts.analyzed;

      return h(
        'div',
        { className: 'rw-section' },
        h(
          'div',
          { className: 'rw-stats' },
          [
            ['overview.stats.sources', task.counts.sources],
            ['overview.stats.analyzed', analyzedCount],
            ['overview.stats.suggestions', task.counts.suggestions],
            ['overview.stats.reports', task.counts.reports],
          ].map(([label, value]) => h('div', { key: label, className: 'rw-stat' }, h('b', null, value), h('span', null, t(label)))),
        ),
        job ? h(JobBanner, { job, t, onResume }) : null,
        h(
          'div',
          { className: 'rw-grid' },
          h(
            'div',
            { className: 'rw-card' },
            h('div', { className: 'rw-card__title' }, t('overview.objective')),
            h('p', { className: 'rw-item__body' }, task.objective || t('task.objectiveEmpty')),
          ),
          h(
            'div',
            { className: 'rw-card' },
            h('div', { className: 'rw-card__title' }, t('overview.currentState')),
            h('p', { className: 'rw-item__body' }, task.currentState || t('task.currentStateEmpty')),
          ),
        ),
        h(
          'div',
          { className: 'rw-grid' },
          h(
            'div',
            { className: 'rw-card' },
            h(
              'div',
              { className: 'rw-card__title' },
              t('overview.recent'),
              h(Btn, { size: 'small', variant: 'ghost', onClick: () => onTab('sources') }, t('common.viewAll')),
            ),
            sources.length
              ? h(
                  'div',
                  { className: 'rw-list' },
                  sources.slice(0, 5).map((source) =>
                    h(
                      'div',
                      { key: source.id, className: 'rw-item rw-card--tight' },
                      h('div', { className: 'rw-item__top' }, h('div', { className: 'rw-item__title' }, source.title), h(StatusChip, { status: source.status, t })),
                    ),
                  ),
                )
              : h(Empty, { title: t('sources.empty') }),
          ),
        ),
        h('div', { className: 'rw-sub' }, `${t('panel.dataDir')}: ${snap.dataDir}`),
      );
    }

    /* --------------------------------------------------------------- topics */

    function TopicsView({ task, snap, call, run, t }) {
      const [title, setTitle] = useState('');
      const [question, setQuestion] = useState('');
      const topics = snap.topics.filter((row) => row.taskId === task.id);

      const add = async () => {
        if (!title.trim()) return;
        const created = await run(t('topics.add'), () => call('topic.create', { taskId: task.id, title, question }));
        if (created) {
          setTitle('');
          setQuestion('');
        }
      };

      return h(
        'div',
        { className: 'rw-section' },
        h('p', { className: 'rw-hint' }, t('topics.hint')),
        h(
          'div',
          { className: 'rw-card' },
          h(
            'div',
            { className: 'rw-grid' },
            h(Field, { label: t('topics.addTitle') }, h('input', { className: 'rw-input', value: title, onChange: (e) => setTitle(e.target.value), placeholder: '例如：界面改性如何影响离子电导率？' })),
            h(Field, { label: t('topics.addQuestion') }, h('textarea', { className: 'rw-textarea', rows: 2, value: question, onChange: (e) => setQuestion(e.target.value), placeholder: t('common.optional') })),
          ),
          h('div', { className: 'rw-row rw-row--end', style: { marginTop: 10 } }, h(Btn, { variant: 'primary', size: 'small', onClick: add, disabled: !title.trim() }, h(Icon, { name: 'plus', size: 14 }), t('topics.add'))),
        ),
        topics.length
          ? h(
              'div',
              { className: 'rw-list' },
              topics.map((topic) =>
                h(
                  'div',
                  { key: topic.id, className: 'rw-item' },
                  h(
                    'div',
                    { className: 'rw-item__top' },
                    h('div', { className: 'rw-item__title' }, topic.title),
                    h(
                      'div',
                      { className: 'rw-row' },
                      h(Chip, { tone: topic.status === 'done' ? 'ok' : topic.status === 'focus' ? 'brand' : '' }, t(`topics.status.${topic.status}`)),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rw-iconbtn',
                          title: t('common.delete'),
                          onClick: async () => {
                            if (window.confirm(t('topics.deleteHint'))) {
                              await run(t('common.delete'), () => call('topic.delete', { topicId: topic.id }));
                            }
                          },
                        },
                        h(Icon, { name: 'trash', size: 14 }),
                      ),
                    ),
                  ),
                  topic.question ? h('div', { className: 'rw-item__meta' }, `${t('topics.question')}: ${topic.question}`) : null,
                ),
              ),
            )
          : h(Empty, { title: t('topics.empty') }),
      );
    }

    /* -------------------------------------------------------------- sources */

    function SourceDetail({ source, t }) {
      const analysis = source.analysis;
      if (!analysis) return h('p', { className: 'rw-sub' }, t('sources.noAnalysis'));
      const problem = analysis.problem || analysis.researchQuestion || analysis.summary || '';
      const method = analysis.method || (analysis.methods || []).join('；');
      const achievements = analysis.achievements || (analysis.findings || []).map((row) => row.claim).filter(Boolean);
      const critique = analysis.critique || analysis.limitations || [];
      const formulas = analysis.keyFormulas || [];
      return h(
        'div',
        { className: 'rw-proposal rw-analysis' },
        problem
          ? h(
              ProposalSection,
              { no: '01', label: t('sources.problem') },
              h('p', { className: 'rw-proposal__body' }, problem),
            )
          : null,
        method
          ? h(
              ProposalSection,
              { no: '02', label: t('sources.method') },
              h('p', { className: 'rw-proposal__body' }, method),
            )
          : null,
        achievements.length
          ? h(
              ProposalSection,
              { no: '03', label: t('sources.achievements') },
              h(
                'ul',
                { className: 'rw-proposal__steps' },
                achievements.map((item, index) => h('li', { key: index }, item)),
              ),
            )
          : null,
        critique.length
          ? h(
              ProposalSection,
              { no: '04', label: t('sources.critique') },
              h(
                'ul',
                { className: 'rw-proposal__steps' },
                critique.map((item, index) => h('li', { key: index }, item)),
              ),
            )
          : null,
        formulas.length
          ? h(
              ProposalSection,
              { no: '05', label: t('sources.keyFormulas') },
              formulas.map((item, index) =>
                h(
                  'div',
                  { key: index, style: { marginTop: 4 } },
                  h('code', { className: 'rw-mono', style: { display: 'block', whiteSpace: 'pre-wrap' } }, item.formula || item),
                  item.meaning ? h('div', { className: 'rw-sub' }, item.meaning) : null,
                ),
              ),
            )
          : null,
        analysis.note ? h('div', { className: 'rw-sub' }, analysis.note) : null,
      );
    }

    function SourceForm({ task, onCreate, onCancel, t }) {
      const draftKey = `sci-sideband:source-draft:${task.id}`;
      const saved = useMemo(() => {
        try {
          return JSON.parse(window.localStorage.getItem(draftKey) || 'null') || {};
        } catch {
          return {};
        }
      }, [draftKey]);
      const [title, setTitle] = useState(saved.title || '');
      const [url, setUrl] = useState(saved.url || '');
      const [doi, setDoi] = useState(saved.doi || '');
      const [rawText, setRawText] = useState(saved.rawText || '');
      const [authors, setAuthors] = useState(saved.authors || '');
      const [year, setYear] = useState(saved.year || '');
      const [venue, setVenue] = useState(saved.venue || '');
      const [abstract, setAbstract] = useState(saved.abstract || '');
      const [type, setType] = useState(saved.type || 'paper');
      const [autoExplore, setAutoExplore] = useState(saved.autoExplore !== false);
      const [saving, setSaving] = useState(false);
      const [error, setError] = useState('');

      useEffect(() => {
        try {
          window.localStorage.setItem(
            draftKey,
            JSON.stringify({ title, url, doi, rawText, authors, year, venue, abstract, type, autoExplore }),
          );
        } catch {
          /* storage unavailable: the form still works for this mount */
        }
      }, [draftKey, title, url, doi, rawText, authors, year, venue, abstract, type, autoExplore]);

      const clearDraft = () => {
        try {
          window.localStorage.removeItem(draftKey);
        } catch {
          /* ignore */
        }
      };

      const cancel = () => {
        clearDraft();
        onCancel();
      };

      const submit = async (explore) => {
        if (!url.trim() && !doi.trim() && !rawText.trim()) {
          setError(t('sources.validation'));
          return;
        }
        setSaving(true);
        setError('');
        try {
          const created = await onCreate({
            taskId: task.id,
            title,
            url,
            doi,
            rawText,
            authors,
            year,
            venue,
            abstract,
            type,
            autoExplore: explore,
          });
          if (created) {
            clearDraft();
            onCancel();
          }
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setSaving(false);
        }
      };

      return h(
        'div',
        { className: 'rw-card' },
        h('div', { className: 'rw-card__title' }, t('sources.add')),
        error ? h('div', { className: 'rw-error', style: { marginBottom: 10 } }, error) : null,
        h(
          'div',
          { className: 'rw-grid' },
          h(Field, { label: t('sources.addTitle') }, h('input', { className: 'rw-input', value: title, onChange: (e) => setTitle(e.target.value) })),
          h(
            Field,
            { label: t('sources.type') },
            h(
              'select',
              { className: 'rw-select', value: type, onChange: (e) => setType(e.target.value) },
              ['paper', 'preprint', 'report', 'dataset', 'project', 'patent', 'blog', 'other'].map((value) => h('option', { key: value, value }, t(`source.type.${value}`))),
            ),
          ),
          h(Field, { label: t('sources.url') }, h('input', { className: 'rw-input', value: url, onChange: (e) => setUrl(e.target.value), placeholder: 'https://…' })),
          h(Field, { label: t('sources.doi') }, h('input', { className: 'rw-input', value: doi, onChange: (e) => setDoi(e.target.value), placeholder: '10.…' })),
          h(Field, { label: t('sources.authors') }, h('input', { className: 'rw-input', value: authors, onChange: (e) => setAuthors(e.target.value) })),
          h(Field, { label: t('sources.year') }, h('input', { className: 'rw-input', value: year, onChange: (e) => setYear(e.target.value) })),
          h(Field, { label: t('sources.venue') }, h('input', { className: 'rw-input', value: venue, onChange: (e) => setVenue(e.target.value) })),
        ),
        h(
          Field,
          { label: t('sources.abstract') },
          h('textarea', { className: 'rw-textarea', rows: 3, value: abstract, onChange: (e) => setAbstract(e.target.value) }),
        ),
        h(
          Field,
          { label: t('sources.raw'), hint: t('sources.pasteHint') },
          h('textarea', { className: 'rw-textarea', rows: 6, value: rawText, onChange: (e) => setRawText(e.target.value) }),
        ),
        h(
          'label',
          { className: 'rw-row', style: { cursor: 'pointer' } },
          h('input', { type: 'checkbox', checked: autoExplore, onChange: (e) => setAutoExplore(e.target.checked) }),
          h('span', { className: 'rw-sub' }, t('sources.auto')),
        ),
        h('p', { className: 'rw-sub', style: { margin: '4px 0 0' } }, t('sources.analyzeHint')),
        h(
          'div',
          { className: 'rw-row rw-row--end', style: { marginTop: 10 } },
          h(Btn, { onClick: cancel }, t('common.cancel')),
          autoExplore ? h(Btn, { onClick: () => submit(false), disabled: saving }, t('sources.addOnly')) : null,
          h(Btn, { variant: 'primary', onClick: () => submit(autoExplore), disabled: saving }, saving ? t('common.loading') : autoExplore ? t('common.analyze') : t('common.add')),
        ),
      );
    }

    function SourcesView({ task, snap, job, call, run, attempt, t }) {
      const [adding, setAdding] = useState(false);
      const [expanded, setExpanded] = useState({});
      const [channels, setChannels] = useState(() =>
        Array.isArray(task.channels) && task.channels.length ? task.channels : DEFAULT_CHANNEL_IDS,
      );
      const [discovering, setDiscovering] = useState(false);
      const [deepening, setDeepening] = useState(false);
      const [pipelineStarting, setPipelineStarting] = useState(false);
      const [discoverNote, setDiscoverNote] = useState('');
      const [discoverError, setDiscoverError] = useState('');
      const [perProvider, setPerProvider] = useState(100);
      const [minSimilarity, setMinSimilarity] = useState(0.3);
      const [autoAnalyze, setAutoAnalyze] = useState(true);
      const [autoScan, setAutoScan] = useState(task.autoScan === true);
      const [scanHours, setScanHours] = useState(Number(task.scanHours) || 24);
      const sources = snap.sources.filter((row) => row.taskId === task.id);
      const pending = sources.filter((row) => row.status !== 'analyzed');
      const analyzed = sources.filter((row) => row.analysis);

      const add = async (payload) => {
        const created = await attempt(t('sources.add'), () => call('source.create', payload));
        if (created) {
          setAdding(false);
          setExpanded((current) => ({ ...current, [created.id]: true }));
        }
        return created;
      };

      const explore = (sourceIds) =>
        run(t('common.analyze'), () => call('explore.start', { taskId: task.id, sourceIds }));

      const resumeExplore = () =>
        run(t('job.resuming'), () => call('explore.resume', { taskId: task.id }));

      const toggleChannel = (id) => {
        setChannels((current) =>
          current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
        );
      };

      const saveScan = async (nextAuto, nextHours) => {
        setAutoScan(nextAuto);
        setScanHours(nextHours);
        await run(t('common.save'), () =>
          call('task.update', { taskId: task.id, autoScan: nextAuto, scanHours: nextHours }),
        );
      };

      const discover = async () => {
        if (discovering) return;
        setDiscoverError('');
        setDiscoverNote('');
        if (!channels.length) {
          setDiscoverError('至少选择一个文献源。');
          return;
        }
        setDiscovering(true);
        try {
          const result = await run(t('sources.discovering'), () =>
            call('source.discover', { taskId: task.id, channels, perProvider, minSimilarity, autoAnalyze }),
          );
          if (result && Array.isArray(result.channels) && result.channels.length) setChannels(result.channels);
          if (result) {
            const failures = Array.isArray(result.errors) ? result.errors : [];
            const detail = failures.map((row) => typeof row === 'string' ? row : `${row.channel || '源'}: ${row.message || ''}`).join('；');
            if (!result.added && failures.length) {
              setDiscoverNote(failures.length === channels.length
                ? t('sources.allFailed', { detail })
                : t('sources.partialEmpty', { n: failures.length, detail }));
            } else {
              setDiscoverNote(t('sources.discoverySummary', {
                added: result.added || 0,
                skipped: result.skipped || 0,
                errors: failures.length,
              }));
              if (detail) setDiscoverError(detail);
            }
          }
        } catch (failure) {
          setDiscoverError(messageOf(failure));
        } finally {
          setDiscovering(false);
        }
      };

      const deepen = async () => {
        if (deepening || !analyzed.length) return;
        setDeepening(true);
        try {
          await run(t('sources.deepenRunning'), () =>
            call('source.deepen', { taskId: task.id, perSource: 4, autoAnalyze: true }),
          );
        } finally {
          setDeepening(false);
        }
      };

      const startPipeline = async () => {
        if (pipelineStarting || (task.pipeline && task.pipeline.status === 'running')) return;
        setPipelineStarting(true);
        try {
          await run(t('pipeline.running'), () =>
            call('pipeline.start', { taskId: task.id, focus: task.experimentBrief, count: 4 }),
          );
        } finally {
          setPipelineStarting(false);
        }
      };

      return h(
        'div',
        { className: 'rw-section' },
        h(
          'div',
          { className: 'rw-row' },
          h(
            Btn,
            { size: 'small', variant: 'primary', onClick: () => setAdding((value) => !value) },
            h(Icon, { name: 'plus', size: 14 }),
            t('sources.add'),
          ),
          h('span', { className: 'rw-sub' }, t('sources.count', { n: sources.length })),
        ),
        h(
          'div',
          { className: 'rw-discoverybar' },
          h(
            Btn,
            { variant: 'primary', onClick: discover, disabled: discovering || !channels.length },
            discovering ? h(Spinner) : h(Icon, { name: 'search', size: 14 }),
            discovering ? t('sources.discovering') : t('sources.discoverShort'),
          ),
          h('span', { className: 'rw-sub' }, t('sources.discoverHint')),
          h(
            Btn,
            {
              size: 'small',
              onClick: startPipeline,
              disabled: pipelineStarting || !sources.length || (task.pipeline && task.pipeline.status === 'running'),
            },
            pipelineStarting || (task.pipeline && task.pipeline.status === 'running') ? h(Spinner) : h(Icon, { name: 'play', size: 14 }),
            t('pipeline.run'),
          ),
          h(
            'label',
            { className: 'rw-field rw-field--inline' },
            h('span', { className: 'rw-field__label' }, t('sources.perProvider')),
            h(
              'select',
              { className: 'rw-select', value: perProvider, onChange: (e) => setPerProvider(Number(e.target.value)) },
              [20, 50, 100].map((value) => h('option', { key: value, value }, value)),
            ),
          ),
          h(
            'label',
            { className: 'rw-field rw-field--inline' },
            h('span', { className: 'rw-field__label' }, t('sources.similarity')),
            h(
              'select',
              { className: 'rw-select', value: minSimilarity, onChange: (e) => setMinSimilarity(Number(e.target.value)) },
              [0.2, 0.3, 0.4, 0.5, 0.6].map((value) => h('option', { key: value, value }, value)),
            ),
          ),
          analyzed.length
            ? h(
                Btn,
                { size: 'small', onClick: deepen, disabled: deepening },
                deepening ? h(Spinner) : h(Icon, { name: 'chevronRight', size: 14 }),
                deepening ? t('sources.deepenRunning') : t('sources.deepen'),
              )
            : null,
        ),
        discoverNote ? h('div', { className: 'rw-notice' }, discoverNote) : null,
        discoverError ? h('div', { className: 'rw-error' }, discoverError) : null,
        task.pipeline
          ? h(
              'div',
              { className: 'rw-card rw-card--tight', role: 'status' },
              h(
                'div',
                { className: 'rw-row' },
                h(Chip, { tone: task.pipeline.status === 'running' ? 'brand' : task.pipeline.status === 'done' ? 'ok' : task.pipeline.status === 'needs_human' ? 'warn' : 'err' }, task.pipeline.status === 'running' ? h(Spinner) : null, `${t('pipeline.status')} · ${task.pipeline.stage || task.pipeline.status}`),
                h('span', { className: 'rw-sub' }, task.pipeline.message || task.pipeline.error || ''),
              ),
              Array.isArray(task.pipeline.stages) && task.pipeline.stages.length
                ? h('div', { className: 'rw-sub', style: { marginTop: 6 } }, task.pipeline.stages.slice(-4).map((row) => `${row.stage}: ${row.status}${row.summary ? ` · ${row.summary}` : ''}`).join(' → '))
                : null,
            )
          : null,
        adding ? h(SourceForm, { task, onCreate: add, onCancel: () => setAdding(false), t }) : null,
        job ? h(JobBanner, { job, t, onResume: resumeExplore }) : null,
        sources.length
          ? h(
              'div',
              { className: 'rw-list' },
              sources.map((source) => {
                const isOpen = Boolean(expanded[source.id]);
                return h(
                  'div',
                  { key: source.id, className: 'rw-item' },
                  h(
                    'div',
                    { className: 'rw-item__top' },
                    h(
                      'div',
                      { style: { minWidth: 0 } },
                      h('div', { className: 'rw-item__title' }, source.title),
                      h(
                        'div',
                        { className: 'rw-item__meta' },
                        [
                          t(`source.type.${source.type}`),
                          source.authors ? source.authors : '',
                          source.year,
                          source.venue,
                          t('sources.chars', { n: source.contentChars || 0 }),
                        ]
                          .filter(Boolean)
                          .join(' · '),
                      ),
                      source.url
                        ? h(
                            'a',
                            { className: 'rw-link rw-mono', href: source.url, target: '_blank', rel: 'noreferrer' },
                            source.url.length > 90 ? `${source.url.slice(0, 90)}…` : source.url,
                          )
                        : null,
                      source.doi
                        ? h(
                            'a',
                            {
                              className: 'rw-link rw-mono',
                              href: `https://doi.org/${encodeURIComponent(source.doi)}`,
                              target: '_blank',
                              rel: 'noreferrer',
                            },
                            `DOI ${source.doi}`,
                          )
                        : null,
                    ),
                    h(
                      'div',
                      { className: 'rw-row', style: { flex: '0 0 auto' } },
                      h(StatusChip, { status: source.status, t }),
                      source.analysis
                        ? h(Chip, { tone: source.analysis.mode === 'model' ? 'brand' : 'warn' }, analysisModeLabel(t, source.analysis.mode))
                        : null,
                      h(
                        Btn,
                        {
                          size: 'small',
                          onClick: () => explore([source.id]),
                          disabled: job && job.status === 'running',
                        },
                        source.status === 'analyzed' ? t('common.reanalyze') : t('common.analyze'),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rw-iconbtn',
                          title: isOpen ? t('common.collapse') : t('common.expand'),
                          'aria-label': isOpen ? t('common.collapse') : t('common.expand'),
                          onClick: () => setExpanded((current) => ({ ...current, [source.id]: !isOpen })),
                        },
                        h(Icon, { name: isOpen ? 'chevron' : 'chevronRight', size: 14 }),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rw-iconbtn',
                          title: t('common.delete'),
                          'aria-label': t('common.delete'),
                          onClick: async () => {
                            if (window.confirm(t('sources.deleteHint'))) {
                              await run(t('common.delete'), () => call('source.delete', { sourceId: source.id }));
                            }
                          },
                        },
                        h(Icon, { name: 'trash', size: 14 }),
                      ),
                    ),
                  ),
                  source.error ? h('div', { className: 'rw-error' }, `${t('sources.error')}: ${source.error}`) : null,
                  isOpen
                    ? source.analysis
                      ? h(SourceDetail, { source, t })
                      : h('p', { className: 'rw-sub' }, t('sources.noAnalysis'))
                    : null,
                );
              }),
            )
          : h(Empty, { title: t('sources.empty'), action: h(Btn, { variant: 'primary', onClick: () => setAdding(true) }, t('sources.add')) }),
      );
    }

    /* ----------------------------------------------------------------- data */

    function DataEditDialog({ row, sources, onClose, onSubmit, t }) {
      const [label, setLabel] = useState(row.label || '');
      const [value, setValue] = useState(row.value || '');
      const [unit, setUnit] = useState(row.unit || '');
      const [context, setContext] = useState(row.context || '');
      const [quote, setQuote] = useState(row.quote || '');
      const [kind, setKind] = useState(row.kind || 'metric');
      const [confidence, setConfidence] = useState(row.confidence || 'medium');
      const [sourceId, setSourceId] = useState(row.sourceId || '');
      const [saving, setSaving] = useState(false);
      const [error, setError] = useState('');

      const submit = async () => {
        if (!label.trim()) {
          setError(t('form.required'));
          return;
        }
        setSaving(true);
        setError('');
        try {
          const updated = await onSubmit({
            extractionId: row.id,
            label,
            value,
            unit,
            context,
            quote,
            kind,
            confidence,
            sourceId,
          });
          if (updated) onClose();
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setSaving(false);
        }
      };

      return h(
        Modal,
        {
          title: t('data.edit'),
          onClose,
          footer: [
            h(Btn, { key: 'c', onClick: onClose }, t('common.cancel')),
            h(Btn, { key: 's', variant: 'primary', onClick: submit, disabled: saving }, saving ? t('common.loading') : t('common.save')),
          ],
        },
        error ? h('div', { className: 'rw-error' }, error) : null,
        h(
          'div',
          { className: 'rw-grid rw-grid--3' },
          h(Field, { label: t('data.label') }, h('input', { className: 'rw-input', value: label, onChange: (e) => setLabel(e.target.value), autoFocus: true })),
          h(Field, { label: t('data.value') }, h('input', { className: 'rw-input', value, onChange: (e) => setValue(e.target.value) })),
          h(Field, { label: t('data.unit') }, h('input', { className: 'rw-input', value: unit, onChange: (e) => setUnit(e.target.value) })),
        ),
        h(
          'div',
          { className: 'rw-grid rw-grid--3' },
          h(
            Field,
            { label: t('data.kind') },
            h(
              'select',
              { className: 'rw-select', value: kind, onChange: (e) => setKind(e.target.value) },
              ['metric', 'finding', 'method', 'limitation', 'note'].map((item) => h('option', { key: item, value: item }, t(`data.kind.${item}`))),
            ),
          ),
          h(
            Field,
            { label: t('data.confidence') },
            h(
              'select',
              { className: 'rw-select', value: confidence, onChange: (e) => setConfidence(e.target.value) },
              ['high', 'medium', 'low'].map((item) => h('option', { key: item, value: item }, t(`confidence.${item}`))),
            ),
          ),
          h(
            Field,
            { label: t('data.source') },
            h(
              'select',
              { className: 'rw-select', value: sourceId, onChange: (e) => setSourceId(e.target.value) },
              h('option', { value: '' }, t('common.none')),
              sources.map((source) => h('option', { key: source.id, value: source.id }, source.title)),
            ),
          ),
        ),
        h(Field, { label: t('data.context') }, h('textarea', { className: 'rw-textarea', rows: 3, value: context, onChange: (e) => setContext(e.target.value) })),
        h(Field, { label: t('data.quote'), hint: t('common.optional') }, h('textarea', { className: 'rw-textarea', rows: 2, value: quote, onChange: (e) => setQuote(e.target.value) })),
      );
    }

    function DataView({ task, snap, call, run, attempt, t }) {
      const [adding, setAdding] = useState(false);
      const [editing, setEditing] = useState(null);
      const [label, setLabel] = useState('');
      const [value, setValue] = useState('');
      const [unit, setUnit] = useState('');
      const [context, setContext] = useState('');
      const [sourceId, setSourceId] = useState('');
      const [confidence, setConfidence] = useState('medium');
      const rows = snap.extractions.filter((row) => row.taskId === task.id);
      const sources = snap.sources.filter((row) => row.taskId === task.id);
      const sourceName = (id) => {
        const source = sources.find((row) => row.id === id);
        return source ? source.title : '—';
      };

      const add = async () => {
        if (!label.trim()) return;
        const created = await run(t('data.add'), () =>
          call('extraction.add', { taskId: task.id, label, value, unit, context, sourceId, confidence }),
        );
        if (created) {
          setLabel('');
          setValue('');
          setUnit('');
          setContext('');
          setSourceId('');
          setConfidence('medium');
          setAdding(false);
        }
      };

      const save = async (payload) => {
        const updated = await attempt(t('common.save'), () => call('extraction.update', payload));
        if (updated) setEditing(null);
        return updated;
      };

      return h(
        'div',
        { className: 'rw-section' },
        h('p', { className: 'rw-hint' }, t('data.hint')),
        h(
          'div',
          { className: 'rw-row' },
          h(Btn, { variant: 'primary', size: 'small', onClick: () => setAdding((current) => !current) }, h(Icon, { name: 'plus', size: 14 }), t('data.add')),
          h('span', { className: 'rw-sub' }, `${rows.length}`),
        ),
        adding
          ? h(
              'div',
              { className: 'rw-card' },
              h(
                'div',
                { className: 'rw-grid rw-grid--3' },
                h(Field, { label: t('data.label') }, h('input', { className: 'rw-input', value: label, onChange: (e) => setLabel(e.target.value), autoFocus: true })),
                h(Field, { label: t('data.value') }, h('input', { className: 'rw-input', value, onChange: (e) => setValue(e.target.value) })),
                h(Field, { label: t('data.unit') }, h('input', { className: 'rw-input', value: unit, onChange: (e) => setUnit(e.target.value) })),
              ),
              h(
                'div',
                { className: 'rw-grid', style: { marginTop: 10 } },
                h(
                  Field,
                  { label: t('data.source') },
                  h(
                    'select',
                    { className: 'rw-select', value: sourceId, onChange: (e) => setSourceId(e.target.value) },
                    h('option', { value: '' }, t('common.none')),
                    sources.map((source) => h('option', { key: source.id, value: source.id }, source.title)),
                  ),
                ),
                h(
                  Field,
                  { label: t('data.confidence') },
                  h(
                    'select',
                    { className: 'rw-select', value: confidence, onChange: (e) => setConfidence(e.target.value) },
                    ['high', 'medium', 'low'].map((value) => h('option', { key: value, value }, t(`confidence.${value}`))),
                  ),
                ),
              ),
              h(Field, { label: t('data.context') }, h('textarea', { className: 'rw-textarea', rows: 2, value: context, onChange: (e) => setContext(e.target.value) })),
              h(
                'div',
                { className: 'rw-row rw-row--end', style: { marginTop: 10 } },
                h(Btn, { onClick: () => setAdding(false) }, t('common.cancel')),
                h(Btn, { variant: 'primary', onClick: add, disabled: !label.trim() }, t('common.save')),
              ),
            )
          : null,
        rows.length
          ? h(
              'div',
              { className: 'rw-card', style: { padding: 0, overflow: 'hidden' } },
              h(
                'table',
                { className: 'rw-table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', null, t('data.label')),
                    h('th', null, t('data.kind')),
                    h('th', null, t('data.value')),
                    h('th', null, t('data.source')),
                    h('th', null, t('data.context')),
                    h('th', null, t('data.confidence')),
                    h('th', null, ''),
                  ),
                ),
                h(
                  'tbody',
                  null,
                  rows.map((row) =>
                    h(
                      'tr',
                      { key: row.id },
                      h('td', null, h('div', { style: { fontWeight: 600 } }, row.label), h('span', { className: 'rw-sub' }, `${analysisModeLabel(t, row.mode)}${row.edited ? ` · ${t('data.edited')}` : ''}`)),
                      h('td', null, h(Chip, { tone: (row.kind || 'metric') === 'metric' ? 'brand' : '' }, t(`data.kind.${row.kind || 'metric'}`) || row.kind)),
                      h('td', { className: 'rw-mono' }, `${row.value || ''}${row.unit ? ` ${row.unit}` : ''}`),
                      h('td', { className: 'rw-sub', style: { maxWidth: 220 } }, sourceName(row.sourceId)),
                      h('td', { className: 'rw-sub', style: { maxWidth: 300 } }, row.context || ''),
                      h('td', null, h(Chip, { tone: row.confidence === 'high' ? 'ok' : row.confidence === 'low' ? 'warn' : '' }, t(`confidence.${row.confidence || 'medium'}`))),
                      h(
                        'td',
                        null,
                        h(
                          'div',
                          { className: 'rw-row', style: { flexWrap: 'nowrap' } },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rw-iconbtn',
                              title: t('data.edit'),
                              'aria-label': t('data.edit'),
                              onClick: () => setEditing(row),
                            },
                            h(Icon, { name: 'edit', size: 14 }),
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rw-iconbtn',
                              title: t('common.delete'),
                              'aria-label': t('common.delete'),
                              onClick: async () => {
                                if (window.confirm(t('data.deleteHint'))) {
                                  await run(t('common.delete'), () => call('extraction.delete', { extractionId: row.id }));
                                }
                              },
                            },
                            h(Icon, { name: 'trash', size: 14 }),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            )
          : h(Empty, { title: t('data.empty') }),
        editing
          ? h(DataEditDialog, {
              row: editing,
              sources,
              onClose: () => setEditing(null),
              onSubmit: save,
              t,
            })
          : null,
      );
    }

    /* ----------------------------------------------------------- experiments */

    function ProposalSection({ no, label, children }) {
      return h(
        'section',
        { className: 'rw-proposal__section' },
        h('div', { className: 'rw-proposal__label' }, h('b', null, no), label),
        children,
      );
    }

    function ExperimentsView({ task, snap, call, run, t }) {
      const [count, setCount] = useState(4);
      const [focus, setFocus] = useState(task.experimentBrief || '');
      const [generating, setGenerating] = useState(false);
      const [batchNote, setBatchNote] = useState('');
      const suggestions = (snap.suggestions || []).filter((row) => row.taskId === task.id);
      const analyzedSources = snap.sources.filter((row) => row.taskId === task.id && row.analysis);
      const citationTitle = new Map(analyzedSources.map((source, index) => [`[${index + 1}]`, source.title]));
      const canGenerate = (task.counts.withAnalysis ?? task.counts.analyzed) > 0;

      const generate = async () => {
        if (generating) return;
        setGenerating(true);
        setBatchNote('');
        try {
          const result = await run(t('experiments.generating'), () =>
            call('suggestion.generate', { taskId: task.id, count, experimentBrief: focus }),
          );
          if (result && result.returned < result.requested) {
            setBatchNote(t('experiments.returned', { requested: result.requested, returned: result.returned }));
          }
        } finally {
          setGenerating(false);
        }
      };

      const remove = async (row) => {
        if (!window.confirm(t('experiments.deleteHint'))) return;
        await run(t('common.delete'), () => call('suggestion.delete', { suggestionId: row.id }));
      };

      return h(
        'div',
        { className: 'rw-section' },
        h(
          'div',
          { className: 'rw-card' },
          h(
            Field,
            { label: t('experiments.focus') },
            h('textarea', {
              className: 'rw-textarea',
              rows: 2,
              value: focus,
              onChange: (e) => setFocus(e.target.value),
              placeholder: t('experiments.focus'),
            }),
          ),
        ),
        h(
          'div',
          { className: 'rw-card' },
          h(
            'div',
            { className: 'rw-row', style: { justifyContent: 'space-between' } },
            h(
              'div',
              { style: { minWidth: 0 } },
              h('div', { className: 'rw-card__title', style: { margin: 0 } }, t('experiments.generate')),
              h('div', { className: 'rw-sub' }, t('sources.progress', { analyzed: task.counts.withAnalysis ?? task.counts.analyzed, total: task.counts.sources })),
            ),
            h(
              'div',
              { className: 'rw-row' },
              h(
                'label',
                { className: 'rw-row', style: { gap: 6 } },
                h('span', { className: 'rw-sub' }, t('experiments.count')),
                h(
                  'select',
                  { className: 'rw-select', style: { width: 74 }, value: count, onChange: (e) => setCount(Number(e.target.value)) },
                  [1, 2, 3, 4, 5, 6].map((value) => h('option', { key: value, value }, value)),
                ),
              ),
              h(
                Btn,
                { variant: 'primary', onClick: generate, disabled: !canGenerate || generating },
                generating ? h(Spinner) : h(Icon, { name: 'spark', size: 14 }),
                generating ? t('experiments.generating') : t('experiments.generate'),
              ),
            ),
          ),
          !canGenerate ? h('p', { className: 'rw-sub', style: { margin: '8px 0 0' } }, t('experiments.requiresEvidence')) : null,
        ),
        batchNote ? h('p', { className: 'rw-sub' }, batchNote) : null,
        suggestions.length
          ? h(
              'div',
              { className: 'rw-list' },
              suggestions.map((row) =>
                h(
                  'div',
                  { key: row.id, className: 'rw-item' },
                  h(
                    'div',
                    { className: 'rw-item__top' },
                    h(
                      'div',
                      { style: { minWidth: 0 } },
                      h('div', { className: 'rw-item__title' }, row.title),
                      h(
                        'div',
                        { className: 'rw-row', style: { gap: 6, marginTop: 4 } },
                        h(Chip, { tone: row.priority === 'high' ? 'ok' : row.priority === 'low' ? 'warn' : 'brand' }, t(`experiments.priority.${row.priority}`)),
                        h(Chip, { tone: row.mode === 'model' ? 'brand' : 'warn' }, suggestionModeLabel(t, row.mode)),
                        row.review
                          ? h(
                              Chip,
                              { tone: row.review.approved ? 'ok' : 'warn' },
                              row.review.score != null
                                ? t('experiments.reviewScore', { score: Number(row.review.score).toFixed(1) })
                                : t('experiments.reviewed'),
                            )
                          : null,
                        h('span', { className: 'rw-sub' }, fmtTime(row.batchAt || row.createdAt)),
                      ),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'rw-iconbtn',
                        title: t('common.delete'),
                        'aria-label': t('common.delete'),
                        onClick: () => remove(row),
                      },
                      h(Icon, { name: 'trash', size: 14 }),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'rw-proposal' },
                    h(
                      ProposalSection,
                      { no: '01', label: t('experiments.question') },
                      h('p', { className: 'rw-proposal__body' }, row.question || task.objective || '—'),
                    ),
                    h(
                      ProposalSection,
                      { no: '02', label: t('experiments.hypothesis') },
                      h('p', { className: 'rw-proposal__body' }, row.hypothesis),
                    ),
                    h(
                      ProposalSection,
                      { no: '03', label: t('experiments.approach') },
                      row.approach && row.approach.length
                        ? h(
                            'ol',
                            { className: 'rw-proposal__steps' },
                            row.approach.map((step, index) => h('li', { key: index }, step)),
                          )
                        : h('p', { className: 'rw-proposal__body' }, row.design || '—'),
                    ),
                    h(
                      ProposalSection,
                      { no: '04', label: t('experiments.variables') },
                      h(
                        'div',
                        { className: 'rw-proposal__vars' },
                        ['independent', 'dependent', 'controls'].map((key) =>
                          h(
                            'div',
                            { key, className: 'rw-proposal__var' },
                            h('span', null, t(`experiments.${key}`)),
                            h('div', null, (row.variables && row.variables[key]) || '—'),
                          ),
                        ),
                      ),
                      row.readouts && row.readouts.length
                        ? h(
                            'div',
                            { className: 'rw-proposal__readouts' },
                            h('span', { className: 'rw-proposal__readouts-label' }, t('experiments.readouts')),
                            h(
                              'ul',
                              null,
                              row.readouts.map((item, index) => h('li', { key: index }, item)),
                            ),
                          )
                        : null,
                    ),
                    h(
                      ProposalSection,
                      { no: '05', label: t('experiments.resources') },
                      h(
                        'p',
                        { className: 'rw-proposal__body' },
                        [row.resources, row.timeline].filter(Boolean).join(' · ') || '—',
                      ),
                      row.risks && row.risks.length
                        ? h(
                            'ul',
                            { className: 'rw-proposal__steps' },
                            row.risks.map((item, index) => h('li', { key: index }, item)),
                          )
                        : null,
                    ),
                    row.expectedOutcome
                      ? h(
                          ProposalSection,
                          { no: '06', label: t('experiments.expectedOutcome') },
                          h('p', { className: 'rw-proposal__body' }, row.expectedOutcome),
                        )
                      : null,
                    (row.citations && row.citations.length) || (row.evidence && row.evidence.length)
                      ? h(
                          ProposalSection,
                          { no: '07', label: t('experiments.citations') },
                          h(
                            'div',
                            { className: 'rw-row' },
                            (row.citations || []).map((item, index) =>
                              h(Chip, { key: `c${index}`, tone: 'brand', title: citationTitle.get(item) || '' }, item),
                            ),
                          ),
                          row.rationale ? h('p', { className: 'rw-proposal__body' }, row.rationale) : null,
                          row.references && row.references.length
                            ? h(
                                'div',
                                { className: 'rw-proposal__details' },
                                h('div', { className: 'rw-field__label' }, t('experiments.references')),
                                row.references.map((ref, index) =>
                                  h(
                                    'div',
                                    { key: `r${index}`, style: { marginTop: 3 } },
                                    h(
                                      'a',
                                      {
                                        className: 'rw-link',
                                        href: ref.url || (ref.doi ? `https://doi.org/${encodeURIComponent(ref.doi)}` : undefined),
                                        target: '_blank',
                                        rel: 'noreferrer',
                                      },
                                      `${ref.label} ${ref.title}`,
                                    ),
                                  ),
                                ),
                              )
                            : null,
                          row.review && (row.review.issues || []).concat(row.review.citationIssues || []).length
                            ? h(
                                'details',
                                { className: 'rw-proposal__details' },
                                h('summary', null, t('experiments.reviewIssues')),
                                h(
                                  'ul',
                                  { className: 'rw-proposal__steps' },
                                  (row.review.issues || [])
                                    .concat(row.review.citationIssues || [])
                                    .map((item, index) => h('li', { key: `i${index}` }, item)),
                                ),
                              )
                            : null,
                          (row.evidence || []).length
                            ? h(
                                'details',
                                { className: 'rw-proposal__details' },
                                h('summary', null, t('experiments.evidence')),
                                (row.evidence || []).map((item, index) =>
                                  h(
                                    'blockquote',
                                    { key: `e${index}`, className: 'rw-quote', style: { marginTop: 6 } },
                                    `${item.label}${item.quote ? `：${item.quote}` : ''}`,
                                  ),
                                ),
                              )
                            : null,
                        )
                      : null,
                    row.note ? h('div', { className: 'rw-sub' }, row.note) : null,
                  ),
                ),
              ),
            )
          : h(Empty, { title: t('experiments.empty') }),
      );
    }

    /* -------------------------------------------------------------- reports */

    function TimelineView({ timeline }) {
      return h(
        'div',
        { className: 'rw-timeline' },
        (timeline || []).map((item, index) =>
          h(
            'div',
            { key: index, className: 'rw-timeline__item' },
            h('div', { className: 'rw-timeline__year' }, item.year || '—'),
            h(
              'div',
              { className: 'rw-timeline__body' },
              h('strong', null, item.label || ''),
              h('p', null, item.event || ''),
              item.branches && item.branches.length
                ? h(
                    'div',
                    { className: 'rw-branchlist' },
                    item.branches.map((branch, branchIndex) =>
                      h(
                        'div',
                        { key: branchIndex, className: 'rw-branch' },
                        h('strong', null, branch.title || ''),
                        branch.detail ? h('span', null, branch.detail) : null,
                        branch.children && branch.children.length
                          ? h(
                              'div',
                              { className: 'rw-branchlist rw-branchlist--nested' },
                              branch.children.map((child, childIndex) =>
                                h(
                                  'div',
                                  { key: childIndex, className: 'rw-branch' },
                                  h('strong', null, child.title || ''),
                                  child.detail ? h('span', null, child.detail) : null,
                                ),
                              ),
                            )
                          : null,
                      ),
                    ),
                  )
                : null,
            ),
          ),
        ),
      );
    }

    function ReportView({ task, reportId, call, run, t }) {
      const [report, setReport] = useState(null);
      const [error, setError] = useState('');
      const [copied, setCopied] = useState(false);
      const [pdfBusy, setPdfBusy] = useState(false);
      const [repairBusy, setRepairBusy] = useState(false);

      useEffect(() => {
        let alive = true;
        setReport(null);
        setError('');
        call('report.get', { reportId })
          .then((value) => {
            if (alive) setReport(value);
          })
          .catch((failure) => {
            if (alive) setError(messageOf(failure));
          });
        return () => {
          alive = false;
        };
      }, [call, reportId]);

      const copy = async () => {
        if (!report) return;
        try {
          await navigator.clipboard.writeText(report.markdown || '');
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch (failure) {
          setError(messageOf(failure));
        }
      };

      const download = () => {
        if (!report) return;
        const blob = new Blob([report.markdown || ''], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeName(report.title || t('reports.downloadName'))}.md`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      };

      const downloadLatex = () => {
        if (!report) return;
        const blob = new Blob([report.latex || ''], { type: 'text/x-tex;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeName(report.title || t('reports.downloadName'))}.tex`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      };

      const downloadPdf = async () => {
        if (!report || pdfBusy) return;
        setPdfBusy(true);
        setError('');
        try {
          const result = await call('report.pdf', { reportId: report.id });
          const binary = atob(result.pdfBase64 || '');
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
          const blob = new Blob([bytes], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = result.filename || `${safeName(report.title || t('reports.downloadName'))}.pdf`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setPdfBusy(false);
        }
      };

      const repair = async () => {
        if (!report || repairBusy) return;
        setRepairBusy(true);
        setError('');
        try {
          setReport(await call('report.repair', { reportId: report.id }));
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setRepairBusy(false);
        }
      };

      const printPdf = () => {
        if (!report) return;
        const esc = (value) =>
          String(value || '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;');
        const figureHtml = (figure) =>
          `<figure>${figure.imageUrl ? `<img src="${esc(figure.imageUrl)}" alt="${esc(figure.caption || figure.title || 'figure')}">` : ''}<figcaption><strong>${esc(figure.label)} ${esc(figure.title)}</strong><br>${esc(figure.caption || '')}${figure.takeaway || figure.interpretation ? `<br>${esc(figure.takeaway || figure.interpretation)}` : ''}<br><small>${esc(figure.dataNeeded || '')}</small></figcaption></figure>`;
        const sections = (report.sections || [])
          .map(
            (section, index) =>
              `<h2>${esc(section.heading)}</h2>${(section.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}${(report.figures || []).filter((figure) => figure.sectionIndex === index + 1).map(figureHtml).join('')}`,
          )
          .join('');
        const branchHtml = (branches) =>
          (branches || [])
            .map(
              (branch) =>
                `<div class="br"><strong>${esc(branch.title || '')}</strong>${branch.detail ? `：${esc(branch.detail)}` : ''}${branch.children && branch.children.length ? `<div class="brn">${branchHtml(branch.children)}</div>` : ''}</div>`,
            )
            .join('');
        const timeline = (report.timeline || [])
          .map((item) => `<div class="tl"><span>${esc(item.year || '—')}</span><div><strong>${esc(item.label || '')}</strong><p>${esc(item.event || '')}</p>${item.branches && item.branches.length ? `<div class="brs">${branchHtml(item.branches)}</div>` : ''}</div></div>`)
          .join('');
        const references = (report.references || [])
          .map((reference) => `<p class="ref">${esc(reference.label)} ${esc(reference.text)}</p>`)
          .join('');
        const suggestions = (report.suggestions || [])
          .map((item) => `<div class="sugg"><strong>${esc(item.title || '建议')}</strong><p>${esc([item.proposal, item.gap ? `空白依据：${item.gap}` : '', item.minimalExecution ? `最小执行：${item.minimalExecution}` : ''].filter(Boolean).join(' '))}</p></div>`)
          .join('');
        const html = `<style>
@page{size:A4;margin:22mm 20mm}
.sci-print-body{font-family:"Noto Serif SC","Songti SC",Georgia,serif;color:#111;line-height:1.7;font-size:11pt;max-width:760px;margin:auto;padding:18px;background:#fff}
h1{font-size:20pt;line-height:1.25;margin:0 0 8px}
h2{font-size:13pt;margin:20px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px}
h3{font-size:11pt}
p{margin:0 0 9px;text-align:justify}
.abstract{background:#f6f6f4;padding:10px 12px;border-left:3px solid #888;margin:12px 0}
.meta,.ref,figcaption,small{color:#555;font-size:9pt}
figure{border:1px dashed #bbb;padding:8px 10px;margin:10px 0;break-inside:avoid}
figure img{max-width:100%;height:auto;display:block;margin:0 0 6px}
.tl{display:grid;grid-template-columns:48px 1fr;gap:10px;border-left:2px solid #999;margin-left:56px;padding:6px 0}
.tl>span{font-weight:700;color:#555;text-align:right}
.tl p{margin:0;color:#333}
.brs{border-left:1px solid #bbb;padding-left:8px;margin:4px 0}
.br{font-size:9pt;line-height:1.5}
.br strong{color:#222}
.brn{border-left:1px solid #ddd;padding-left:8px;margin-top:2px}
.sugg{border-left:3px solid #555;padding:4px 0 4px 10px;margin:8px 0;break-inside:avoid}
.sugg p{margin:2px 0 0;color:#333}
figure:before{content:"图表";display:block;font-size:8pt;color:#888;text-transform:uppercase;letter-spacing:.08em}
@media print{.sci-print-body{padding:0;max-width:none}}
</style>
<div class="sci-print-body">
<h1>${esc(report.title)}</h1>
<p class="meta">${esc(fmtTime(report.createdAt))} · ${report.sourceCount || 0} 篇文献</p>
${report.abstract ? `<div class="abstract">${esc(report.abstract)}</div>` : ''}
${timeline ? `<h2>发展时间轴</h2>${timeline}` : ''}
${sections}
${suggestions ? `<h2>建议</h2>${suggestions}` : ''}
${references ? `<h2>参考文献</h2>${references}` : ''}
</div>`;
        const root = document.createElement('div');
        root.id = 'sci-print-root';
        root.innerHTML = html;
        const style = document.createElement('style');
        style.textContent = '@media print{body>*:not(#sci-print-root){display:none!important}#sci-print-root{display:block!important;position:static!important;width:auto!important;margin:0!important;padding:0!important}.sci-print-root .toolbar{display:none!important}}#sci-print-root{display:none}';
        document.head.appendChild(style);
        document.body.appendChild(root);
        const cleanup = () => {
          root.remove();
          style.remove();
          window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup, { once: true });
        window.print();
        setTimeout(cleanup, 60000);
      };

      if (error) return h('div', { className: 'rw-error' }, error);
      if (!report) return h('div', { className: 'rw-empty' }, h(Spinner), ' ', t('common.loading'));

      const modelUnavailable = isReportModelUnavailable(report);

      return h(
        'div',
        { className: 'rw-report' },
        h(
          'div',
          { className: 'rw-row', style: { justifyContent: 'space-between' } },
          h(
            'div',
            { className: 'rw-meta' },
            modelUnavailable
              ? h(Chip, { tone: 'err' }, t('reports.modelUnavailable'))
              : h(Chip, { tone: report.mode === 'model' ? 'brand' : 'warn' }, t(report.mode === 'model' ? 'reports.mode.model' : 'reports.mode.fallback')),
            h('span', null, fmtTime(report.createdAt)),
            h('span', null, t('reports.sourceCount', { n: report.sourceCount })),
          ),
          h(
            'div',
            { className: 'rw-row' },
            h(Btn, { size: 'small', onClick: copy }, h(Icon, { name: copied ? 'check' : 'copy', size: 14 }), copied ? t('common.copied') : t('common.copy')),
            h(Btn, { size: 'small', onClick: download }, h(Icon, { name: 'download', size: 14 }), t('common.download')),
            h(Btn, { size: 'small', onClick: downloadLatex }, h(Icon, { name: 'download', size: 14 }), t('reports.latex')),
            h(Btn, { size: 'small', onClick: downloadPdf, disabled: pdfBusy }, pdfBusy ? h(Spinner) : h(Icon, { name: 'doc', size: 14 }), pdfBusy ? t('reports.generating') : t('reports.pdf')),
            h(Btn, { size: 'small', onClick: repair, disabled: repairBusy }, repairBusy ? h(Spinner) : h(Icon, { name: 'refresh', size: 14 }), repairBusy ? t('reports.repairing') : t('reports.repair')),
            h(
              Btn,
              {
                size: 'small',
                variant: 'danger',
                onClick: async () => {
                  if (window.confirm(t('reports.deleteHint'))) {
                    await run(t('common.delete'), () => call('report.delete', { reportId: report.id }));
                  }
                },
              },
              h(Icon, { name: 'trash', size: 14 }),
              t('common.delete'),
            ),
          ),
        ),
        h('h2', null, report.title),
        modelUnavailable ? h('div', { className: 'rw-error' }, h('span', null, t('reports.modelUnavailableHint'))) : null,
        // Reviewer failure is a provider problem, so it is stated as such and
        // kept separate from any academic verdict about the manuscript (F9).
        !modelUnavailable && reviewerUnavailableOf(report.reviewPanel).length
          ? h(
              'div',
              { className: 'rw-error' },
              h('span', null, t('reports.reviewerUnavailableBanner')),
              h('div', { className: 'rw-sub' }, t('reports.reviewerUnavailableList', { list: reviewerUnavailableOf(report.reviewPanel).map((n) => `#${n}`).join('、') })),
            )
          : null,
        report.note ? h('div', { className: 'rw-error' }, report.note) : null,
        report.abstract ? h('div', null, h('h3', null, t('reports.abstract')), h('p', null, report.abstract)) : null,
        report.keywords && report.keywords.length ? h('div', { className: 'rw-row' }, h('span', { className: 'rw-sub' }, t('reports.keywords')), report.keywords.map((keyword, index) => h(Chip, { key: index }, keyword))) : null,
        h('div', { className: 'rw-divider' }),
        h(
          'div',
          { className: 'rw-report__sections' },
          (report.sections || []).map((section, index) =>
            h(
              'div',
              { key: index, className: cls('rw-report__section', /^\d+\.\d+/.test(section.heading || '') && 'is-sub') },
              h('h3', null, section.heading),
              (section.paragraphs || []).map((paragraph, paragraphIndex) => h('p', { key: paragraphIndex }, paragraph)),
              (report.figures || [])
                .filter((figure) => figure.sectionIndex === index + 1)
                .map((figure, figureIndex) =>
                  h(
                    'div',
                    { key: `fig-${figureIndex}`, className: 'rw-figure' },
                    h('div', { className: 'rw-item__title' }, `${figure.label || '图'} ${String(figure.title || '').replace(/^\s*图\s*\d+[:：.\s-]*/u, '')}`.trim()),
                    figure.imageUrl ? h('img', { className: 'rw-figure__img', src: figure.imageUrl, alt: figure.caption || figure.title || 'figure', loading: 'lazy' }) : null,
                    figure.caption ? h('p', { className: 'rw-figure__caption' }, figure.caption) : null,
                    figure.takeaway || figure.interpretation ? h('p', { className: 'rw-sub' }, figure.takeaway || figure.interpretation) : null,
                    figure.dataNeeded ? h('div', { className: 'rw-sub' }, `数据：${figure.dataNeeded}`) : null,
                  ),
                ),
              (report.tables || [])
                .filter((table) => table.sectionIndex === index + 1)
                .map((table, tableIndex) =>
                  h(
                    'div',
                    { key: `tbl-${tableIndex}`, className: 'rw-figure' },
                    h('div', { className: 'rw-item__title' }, `${table.label || '表'} ${String(table.title || '').replace(/^\s*表\s*\d+[:：.\s-]*/u, '')}`.trim()),
                    h(
                      'div',
                      { className: 'rw-tablewrap' },
                      h(
                        'table',
                        { className: 'rw-table' },
                        h('thead', null, h('tr', null, (table.columns || []).map((column, columnIndex) => h('th', { key: columnIndex }, column)))),
                        h('tbody', null, (table.rows || []).map((row, rowIndex) => h('tr', { key: rowIndex }, row.map((cell, cellIndex) => h('td', { key: cellIndex }, cell))))),
                      ),
                    ),
                    table.caption ? h('p', { className: 'rw-figure__caption' }, table.caption) : null,
                  ),
                ),
            ),
          ),
        ),
        report.suggestions && report.suggestions.length
          ? h(
              'div',
              { className: 'rw-report__section' },
              h('h3', null, t('reports.suggestions')),
              report.suggestions.map((item, index) =>
                h(
                  'div',
                  { key: index, className: 'rw-card rw-card--tight' },
                  h('div', { className: 'rw-item__title' }, item.title || `建议 ${index + 1}`),
                  h('p', { className: 'rw-item__body' }, [item.proposal, item.gap ? `空白依据：${item.gap}` : '', item.minimalExecution ? `最小执行：${item.minimalExecution}` : ''].filter(Boolean).join(' ')),
                ),
              ),
            )
          : null,
        report.references && report.references.length
          ? h(
              'div',
              { className: 'rw-report__section' },
              h('h3', null, t('reports.references')),
              h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                report.references.map((reference, index) =>
                  h('div', { key: index, className: 'rw-sub' }, `${reference.label} ${reference.text}`),
                ),
              ),
            )
          : null,
        report.timeline && report.timeline.length
          ? h(
              'details',
              { className: 'rw-appendix' },
              h('summary', null, t('reports.timeline')),
              h(TimelineView, { timeline: report.timeline }),
            )
          : null,
      );
    }

    function ReviewRound({ round, t }) {
      if (!round) return null;
      const reviews = round.reviews || [];
      const arbitration = round.arbitration || {};
      // Abstentions are excluded from the round average: an unavailable reviewer
      // has no score, and counting it as 0 made every failed round read `avg 0`.
      const average = roundAverage(reviews, arbitration);
      const unavailableCount = reviews.filter((review) => isReviewUnavailable(review)).length;
      return h(
        'details',
        { className: 'rw-genround' },
        h(
          'summary',
          null,
          `Round ${round.round || 1} · ${round.decision || arbitration.decision || '—'} · avg ${average.overall ?? '—'} · figs ${average.figures ?? '—'} · latex ${average.latex ?? '—'} · accept ${arbitration.counts ? arbitration.counts.accept : '—'} / rebuttal ${arbitration.counts ? arbitration.counts.rebuttal : '—'} / reject ${arbitration.counts ? arbitration.counts.reject : '—'}${unavailableCount ? ` · ${t('reports.reviewerUnavailable')} ${unavailableCount}/3` : ''}`,
        ),
        round.qa
          ? h(
              'div',
              { className: 'rw-sub', style: { padding: '4px 0' } },
              round.qa.ok
                ? t('reports.qaOk')
                : `${t('reports.qaBlocked')}: ${(round.qa.errors || []).slice(0, 4).join('；')}`,
            )
          : null,
        round.selfReview
          ? h('div', { className: 'rw-sub', style: { padding: '2px 0' } }, `Writer Self-Review: ${round.selfReview.ready ? 'pass' : 'needs revision'} · ${round.selfReview.summary || ''}`)
          : null,
        reviews.map((review) => {
          // An unavailable reviewer gets one red line and nothing else: no
          // `overall 0`, no six zeroed dimensions, no "final recommendation".
          if (isReviewUnavailable(review)) {
            const reason =
              review.unavailableReason
              || (review.dimensionNotes && review.dimensionNotes.review)
              || (review.overallAssessment && review.overallAssessment.summary)
              || review.reason
              || '模型未返回评审结果';
            return h(
              'div',
              { key: review.reviewer, className: 'rw-reviewrow' },
              h(
                'div',
                { className: 'rw-item__top' },
                h('strong', null, `Reviewer ${review.reviewer}${review.role ? ` · ${review.role}` : ''}`),
                h(Chip, { tone: 'err' }, t('reports.reviewerUnavailable')),
              ),
              h('div', { className: 'rw-error', style: { marginTop: 4 } }, t('reports.reviewerUnavailableRow', { reason })),
            );
          }
          return h(
            'div',
            {
              key: review.reviewer,
              className: 'rw-reviewrow',
              title: (review.suggestions || []).join('\n') || '',
            },
            h(
              'div',
              { className: 'rw-item__top' },
              h('strong', null, `Reviewer ${review.reviewer}${review.role ? ` · ${review.role}` : ''}`),
              h(Chip, { tone: review.decision === 'accept' ? 'ok' : review.decision === 'reject' ? 'err' : 'warn' }, review.decision),
              h('span', { className: 'rw-sub' }, `overall ${review.scores.overall || 0}`),
            ),
            h(
              'div',
              { className: 'rw-dimlist' },
              [
                ['review', t('reports.dim.review')],
                ['figures', t('reports.dim.figures')],
                ['exploration', t('reports.dim.exploration')],
                ['feasibility', t('reports.dim.feasibility')],
                ['writing', t('reports.dim.writing')],
                ['latex', t('reports.dim.latex')],
              ].map(([key, label]) =>
                h(
                  'div',
                  { key, className: 'rw-dim' },
                  h('b', null, `${label} ${review.scores[key] || 0}`),
                  h('span', null, (review.dimensionNotes && review.dimensionNotes[key]) || '—'),
                ),
              ),
            ),
            review.decision === 'accept' && review.reason ? h('p', { className: 'rw-genreason' }, review.reason) : null,
            review.finalRecommendation ? h('p', { className: 'rw-genreason' }, `最终建议：${review.finalRecommendation}`) : null,
            (review.majorConcerns || []).length
              ? h(
                  'details',
                  { className: 'rw-genround' },
                  h('summary', null, `重大问题 (${review.majorConcerns.length})`),
                  review.majorConcerns.map((concern, index) =>
                    h(
                      'div',
                      { key: index, className: 'rw-genreason' },
                      `[${concern.priority || 'P1'}] ${concern.location || ''} ${concern.problem || ''}${concern.requiredChange ? ` → ${concern.requiredChange}` : ''}`,
                    ),
                  ),
                )
              : null,
            (review.missingResearchOpportunities || []).length
              ? h('details', { className: 'rw-genround' }, h('summary', null, '遗漏的研究机会'), h('div', { className: 'rw-sub' }, review.missingResearchOpportunities.join('；')))
              : null,
          );
        }),
        round.revisionPlan
          ? h(
              'details',
              { className: 'rw-genround' },
              h('summary', null, `${t('reports.handlingReview')} · ${round.revisionPlan.mode || 'model'}`),
              round.revisionPlan.summary ? h('p', { className: 'rw-genreason' }, round.revisionPlan.summary) : null,
              (round.revisionPlan.carried || []).length
                ? h('div', { className: 'rw-sub' }, `${t('reports.planCarried')}：${(round.revisionPlan.carried || []).map((row) => row.id || row.text).join(' / ')}`)
                : null,
              (round.revisionPlan.new || []).length
                ? h('div', { className: 'rw-sub' }, `${t('reports.planNew')}：${(round.revisionPlan.new || []).map((row) => row.text).join(' / ')}`)
                : null,
              (round.revisionPlan.resolved || []).length
                ? h('div', { className: 'rw-sub' }, `${t('reports.planResolved')}：${(round.revisionPlan.resolved || []).map((row) => row.id).join(' / ')}`)
                : null,
            )
          : null,
      );
    }

    function GenerationPanel({ generation, t }) {
      if (!generation) return null;
      const rounds = generation.history && generation.history.length
        ? generation.history
        : [generation];
      return h(
        'details',
        { className: 'rw-generation' },
        h(
          'summary',
          null,
          `${t('reports.generation')} · ${rounds.length} round${rounds.length > 1 ? 's' : ''} · ${generation.decision || (generation.arbitration && generation.arbitration.decision) || '—'}`,
        ),
        h(
          'div',
          { className: 'rw-generation__body' },
          h('div', { className: 'rw-sub' }, t('reports.threshold')),
          rounds.map((round, index) => h(ReviewRound, { key: round.round || index, round, t })),
        ),
      );
    }

    function ReportsView({ task, snap, call, run, t }) {
      const [reportId, setReportId] = useState(null);
      const [focus, setFocus] = useState(task.experimentBrief || '');
      const [composing, setComposing] = useState(false);
      const reports = snap.reports.filter((row) => row.taskId === task.id);
      const latest = reports.length ? reports[0] : null;
      const reportRun = task.reportRun || null;
      const reportRunning = reportRun && reportRun.status === 'running';

      useEffect(() => {
        if (reportId && !reports.some((row) => row.id === reportId)) setReportId(null);
      }, [reports, reportId]);

      useEffect(() => {
        if (!reportId && latest) setReportId(latest.id);
      }, [latest, reportId]);

      useEffect(() => {
        if (reportRun && reportRun.reportId && reportRun.status === 'done') setReportId(reportRun.reportId);
      }, [reportRun && reportRun.reportId, reportRun && reportRun.status]);

      const compose = async () => {
        if (composing || reportRunning) return;
        setComposing(true);
        try {
          await run(t('reports.generating'), () =>
            call('report.generate', { taskId: task.id, focus }),
          );
        } finally {
          setComposing(false);
        }
      };

      return h(
        'div',
        { className: 'rw-section' },
        h(
          'div',
          { className: 'rw-card' },
          h(
            Field,
            { label: t('experiments.focus') },
            h('textarea', {
              className: 'rw-textarea',
              rows: 2,
              value: focus,
              onChange: (e) => setFocus(e.target.value),
              placeholder: t('experiments.focus'),
            }),
          ),
          h(
            'div',
            { className: 'rw-row', style: { marginTop: 8, justifyContent: 'flex-end' } },
            h(
              Btn,
              { variant: 'primary', onClick: compose, disabled: composing || reportRunning },
              composing || reportRunning ? h(Spinner) : h(Icon, { name: 'doc', size: 14 }),
              composing || reportRunning ? t('reports.generating') : t('reports.generate'),
            ),
            reportRunning
              ? h(
                  Btn,
                  {
                    size: 'small',
                    variant: 'danger',
                    onClick: () => run(t('reports.stopping'), () => call('report.cancel', { taskId: task.id })),
                  },
                  t('reports.stop'),
                )
              : null,
          ),
        ),
        reportRun && !reportRunning
          ? h(
              'div',
              { className: 'rw-notice', style: { borderColor: reportRun.status === 'needs_human' || reportRun.status === 'failed' ? 'var(--dsw-alias-state-warn-primary)' : undefined } },
              `${t('reports.runStatus')}: ${reportRun.status}${reportRun.message ? ` · ${reportRun.message}` : ''}`,
            )
          : null,
        reportRun && reports.length
          ? h('div', { className: 'rw-sub' }, t('reports.currentVersion', { n: (reports[0] && reports[0].revisionRound) || 1 }))
          : null,
        reportRun && reportRun.status === 'blocked'
          ? h(
              'div',
              { className: 'rw-error', style: { marginTop: 8 } },
              reportRun.message || t('reports.evidenceBlocked'),
              h(
                'div',
                { className: 'rw-row', style: { marginTop: 6 } },
                h(Btn, { size: 'small', variant: 'primary', onClick: compose }, t('reports.recheckEvidence')),
              ),
            )
          : null,
        reportRun && (reportRun.stage === 'writer-unavailable' || reportRun.modelUnavailable === true) && reportRun.status !== 'running'
          ? h(
              'div',
              { className: 'rw-error', style: { marginTop: 8 } },
              reportRun.message || t('reports.modelUnavailableHint'),
              h(
                'div',
                { className: 'rw-row', style: { marginTop: 6 } },
                h(Btn, { size: 'small', variant: 'primary', onClick: compose }, t('reports.generate')),
              ),
            )
          : null,
        reportRun && reportRun.status === 'needs_human' && reviewerUnavailableOf(reportRun).length && reportRun.modelUnavailable !== true
          ? h(
              'div',
              { className: 'rw-error', style: { marginTop: 8 } },
              t('reports.reviewerUnavailableBanner'),
              h(
                'div',
                { className: 'rw-sub', style: { marginTop: 4 } },
                t('reports.reviewerUnavailableList', { list: reviewerUnavailableOf(reportRun).map((n) => `#${n}`).join('、') }),
              ),
              reportRun.message
                ? h('div', { className: 'rw-sub', style: { marginTop: 2 } }, reportRun.message)
                : null,
              h(
                'div',
                { className: 'rw-row', style: { marginTop: 6 } },
                h(Btn, { size: 'small', variant: 'primary', onClick: compose }, t('reports.reviewerUnavailableRegenerate')),
              ),
            )
          : null,
        reports.length
          ? h(
              'div',
              { className: 'rw-grid' },
              h(
                'div',
                { className: 'rw-card' },
                h('div', { className: 'rw-card__title' }, `${t('tabs.reports')} (${reports.length})`),
                h(
                  'div',
                  { className: 'rw-reportlist' },
                  reports.map((report) =>
                    h(
                      'div',
                      { key: report.id, className: 'rw-reportentry' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: cls('rw-reportrow', report.id === reportId && 'is-active'),
                          onClick: () => setReportId(report.id),
                        },
                        h('div', { className: 'rw-item__title' }, report.title),
                        h(
                          'div',
                          { className: 'rw-row', style: { gap: 6 } },
                          isReportModelUnavailable(report)
                            ? h(Chip, { tone: 'err' }, t('reports.modelUnavailableList'))
                            : h(Chip, { tone: report.mode === 'model' ? 'brand' : 'warn' }, analysisModeLabel(t, report.mode)),
                          isReportModelUnavailable(report)
                            ? h(Chip, { tone: 'warn' }, t('reports.notReviewed'))
                            : report.unreviewed
                              ? h(Chip, { tone: 'warn' }, '未三审')
                              : null,
                          h(
                            'span',
                            { className: 'rw-item__meta' },
                            `${fmtTime(report.createdAt)} · ${t('reports.sourceCount', { n: report.sourceCount })}`,
                          ),
                        ),
                      ),
                      isReportModelUnavailable(report)
                        ? null
                        : h(GenerationPanel, { generation: report.generation || report.reviewPanel, t }),
                    ),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'rw-card' },
                reportId ? h(ReportView, { task, reportId, call, run, t }) : h(Empty, { title: t('reports.selectHint') }),
              ),
            )
          : h(Empty, { title: t('reports.empty') }),
      );
    }

    function PipelineDiagram({ t, blueprint }) {
      const [selected, setSelected] = useState('writer');
      const agents = (blueprint && blueprint.agents) || [];
      const current = agents.find((agent) => agent.id === selected) || null;
      const node = (key, title, sub, tone = '', agentId = null) =>
        h(
          'button',
          {
            key,
            type: 'button',
            className: cls('rw-flow__node', tone, agentId && 'is-clickable', agentId === selected && 'is-selected'),
            onClick: agentId ? () => setSelected(agentId) : undefined,
            title: agentId ? '查看 system prompt 与上下文' : '',
          },
          h('strong', null, title),
          sub ? h('small', null, sub) : null,
        );
      return h(
        'div',
        { className: 'rw-flowwrap' },
        h(
          'div',
          { className: 'rw-flow' },
          node('router', 'Router', t('diagram.router'), 'is-router', 'router'),
          h('div', { className: 'rw-flow__arrow' }, '↓'),
          h(
            'div',
            { className: 'rw-flow__row' },
            node('grabber', 'Grabber', t('diagram.grabber'), '', 'grabber'),
            h('span', { className: 'rw-flow__arrow rw-flow__arrow--row' }, '→'),
            node('analysis', 'Analysis', t('diagram.analysis'), '', 'analysis'),
          ),
          h('div', { className: 'rw-flow__arrow' }, '↓'),
          node('evidence', 'Evidence Reviewer', t('diagram.evidence'), 'is-evidence', 'evidence'),
          h('div', { className: 'rw-flow__arrow' }, '↓'),
          node('writer', 'Writer', t('diagram.writer'), 'is-writer', 'writer'),
          h('div', { className: 'rw-flow__arrow' }, '↓'),
          h('div', { className: 'rw-flow__grouplabel' }, t('diagram.writerViewer')),
          h(
            'div',
            { className: 'rw-flow__row rw-flow__row--reviewers' },
            [1, 2, 3].map((n) => node(`r${n}`, `Reviewer ${n}`, t('diagram.reviewer'), '', 'writerViewer')),
          ),
          h('div', { className: 'rw-flow__arrow' }, '↓'),
          node('arbitration', 'Arbitration', t('diagram.arbitration'), 'is-arb', 'arbitration'),
          h('div', { className: 'rw-flow__arrow' }, '↓'),
          node('synthesizer', 'Handling Reviewer', t('diagram.synthesis'), 'is-evidence', 'synthesizer'),
          h('div', { className: 'rw-flow__loop' }, '↺  rebuttal  →  Handling Reviewer → Writer 修改同一篇；三审 3/3 达标才 accept'),
          h(
            'div',
            { className: 'rw-looplogic' },
            h('div', { className: 'rw-looplogic__title' }, t('diagram.loopLogic')),
            h('div', { className: 'rw-looplogic__row' }, h('b', null, 'accept'), ' → ', t('diagram.loopDone')),
            h('div', { className: 'rw-looplogic__row' }, h('b', null, 'rebuttal'), ' → ', t('diagram.loopRevise')),
            h('div', { className: 'rw-looplogic__row' }, h('b', null, 'reject'), ' → 结束，不再重写'),
            h('div', { className: 'rw-looplogic__row' }, h('b', null, '3-reviewer gate'), ' → ', t('diagram.loopTie')),
            h('div', { className: 'rw-looplogic__row' }, h('b', null, '16 rounds'), ' → ', t('diagram.loopLimit')),
          ),
        ),
        current
          ? h(
              'div',
              { className: 'rw-agentinspector' },
              h(
                'div',
                { className: 'rw-row', style: { justifyContent: 'space-between' } },
                h('strong', null, `${current.name} · system prompt / context`),
                h(Chip, { tone: current.kind === 'model' ? 'brand' : 'warn' }, current.kind),
              ),
              h(
                'div',
                { className: 'rw-agentinspector__grid' },
                h(
                  'div',
                  null,
                  h('div', { className: 'rw-proposal__label' }, 'SYSTEM PROMPT'),
                  h('pre', { className: 'rw-agentprompt' }, current.system || '(无模型 system prompt)'),
                ),
                h(
                  'div',
                  null,
                  h('div', { className: 'rw-proposal__label' }, 'CONTEXT'),
                  h('ul', { className: 'rw-agentcontext' }, (current.context || []).map((item, index) => h('li', { key: index }, item))),
                  (Array.isArray(current.skills) ? current.skills : current.skills ? [current.skills] : []).length
                    ? h('div', { className: 'rw-sub' }, `skills: ${(Array.isArray(current.skills) ? current.skills : [current.skills]).join(' / ')}`)
                    : null,
                  current.output ? h('div', { className: 'rw-sub' }, `output: ${current.output}`) : null,
                  current.note ? h('div', { className: 'rw-sub' }, current.note) : null,
                ),
              ),
            )
          : null,
      );
    }

    function SettingsFold({ title, hint, badge, children, open = false }) {
      return h(
        'details',
        { className: 'rw-card rw-settings__card rw-settings__fold', open },
        h(
          'summary',
          { className: 'rw-settings__head' },
          h('div', null, h('h3', null, title), hint ? h('p', null, hint) : null),
          badge ? h('span', { className: 'rw-settings__badge' }, badge) : null,
        ),
        h('div', { className: 'rw-settings__foldbody' }, children),
      );
    }

    function SettingsView({ call, run, t, onSaved }) {
      const [data, setData] = useState(null);
      const [channels, setChannels] = useState(DEFAULT_CHANNEL_IDS);
      const [autoScan, setAutoScan] = useState(true);
      const [scanHours, setScanHours] = useState(24);
      const [provider, setProvider] = useState('');
      const [model, setModel] = useState('');
      const [reasoningEffort, setReasoningEffort] = useState('');
      const [saving, setSaving] = useState(false);
      const [error, setError] = useState('');
      const [saved, setSaved] = useState('');
      const [blueprint, setBlueprint] = useState(null);

      const apply = (payload) => {
        const settings = (payload && payload.settings) || {};
        setData(payload || null);
        setChannels(Array.isArray(settings.channels) && settings.channels.length ? settings.channels : DEFAULT_CHANNEL_IDS);
        setAutoScan(settings.autoScan !== false);
        setScanHours(Number(settings.scanHours) || 24);
        setProvider((settings.model && settings.model.provider) || '');
        setModel((settings.model && settings.model.model) || '');
        setReasoningEffort((settings.model && settings.model.reasoningEffort) || '');
      };

      useEffect(() => {
        let alive = true;
        Promise.all([
          call('settings.get'),
          call('agents.blueprint').catch(() => ({ agents: [] })),
        ])
          .then(([settings, nextBlueprint]) => {
            if (!alive) return;
            apply(settings);
            setBlueprint(nextBlueprint);
          })
          .catch((err) => {
            if (alive) setError(String((err && err.message) || err));
          });
        return () => {
          alive = false;
        };
      }, [call]);

      const toggle = (id) => {
        setChannels((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
      };

      const models = data && data.models && data.models[provider] ? data.models[provider] : [];
      const providers = (data && data.providers) || [];

      const save = async () => {
        if (saving || !channels.length) return;
        setSaving(true);
        setError('');
        setSaved('');
        try {
          await run(t('settings.saving'), () =>
            call('settings.update', {
              channels,
              autoScan,
              scanHours,
              model: { provider, model, reasoningEffort },
            }),
          );
          apply(await call('settings.get'));
          setSaved(t('settings.saved'));
          if (typeof onSaved === 'function') await onSaved();
        } catch (err) {
          setError(String((err && err.message) || err));
        } finally {
          setSaving(false);
        }
      };

      if (!data && !error) {
        return h('div', { className: 'rw-section rw-settings' }, h('div', { className: 'rw-empty' }, h(Spinner), ' ', t('settings.loading')));
      }

      return h(
        'div',
        { className: 'rw-section rw-settings' },
        h(
          'div',
          { className: 'rw-pagehead' },
          h('h2', null, t('settings.title')),
          h('p', null, t('settings.hint')),
          h('p', { className: 'rw-sub' }, t('settings.globalHint')),
        ),
        error ? h('div', { className: 'rw-error' }, error) : null,
        saved ? h('div', { className: 'rw-notice', role: 'status', 'aria-live': 'polite' }, saved) : null,
        h(
          SettingsFold,
          { title: t('settings.model'), hint: t('settings.modelHint'), open: true, badge: provider ? `${provider}/${model || '—'}` : t('settings.modelAuto') },
          h(
            'div',
            { className: 'rw-settings__form' },
            h(
              'label',
              { className: 'rw-field rw-field--inline' },
              h('span', { className: 'rw-field__label' }, t('settings.provider')),
              h(
                'select',
                {
                  className: 'rw-select',
                  value: provider,
                  onChange: (e) => {
                    const next = e.target.value;
                    setProvider(next);
                    const nextModels = (data && data.models && data.models[next]) || [];
                    if (!nextModels.some((row) => row.id === model)) setModel(nextModels[0] ? nextModels[0].id : '');
                  },
                },
                h('option', { value: '' }, t('settings.modelAuto')),
                providers.map((row) => h('option', { key: row.provider, value: row.provider }, row.name || row.provider)),
              ),
            ),
            h(
              'label',
              { className: 'rw-field rw-field--inline' },
              h('span', { className: 'rw-field__label' }, t('settings.modelName')),
              h(
                'select',
                {
                  className: 'rw-select',
                  value: model,
                  disabled: !provider,
                  onChange: (e) => setModel(e.target.value),
                },
                h('option', { value: '' }, t('settings.modelAuto')),
                models.map((row) => h('option', { key: row.id, value: row.id }, row.name || row.id)),
              ),
            ),
            h(
              'label',
              { className: 'rw-field rw-field--inline' },
              h('span', { className: 'rw-field__label' }, t('settings.reasoning')),
              h(
                'select',
                { className: 'rw-select', value: reasoningEffort, onChange: (e) => setReasoningEffort(e.target.value) },
                h('option', { value: '' }, t('settings.modelAuto')),
                ['off', 'low', 'medium', 'high'].map((value) => h('option', { key: value, value }, value)),
              ),
            ),
            data && data.llm
              ? h('p', { className: 'rw-sub' }, data.llm.available ? `${t('settings.modelActive')}: ${data.llm.provider}/${data.llm.model}` : `${t('settings.modelUnavailable')} ${data.llm.reason || ''}`)
              : null,
            data && data.modelError ? h('p', { className: 'rw-sub' }, data.modelError) : null,
          ),
        ),
        h(
          SettingsFold,
          { title: t('settings.diagram'), hint: t('settings.diagramHint') },
          h('div', { className: 'rw-flowwrap' }, h(PipelineDiagram, { t, blueprint })),
        ),
        h(
          SettingsFold,
          {
            title: t('settings.channels'),
            hint: t('settings.channelsHint'),
            badge: `${channels.length}/${DISCOVERY_CHANNELS.length}`,
          },
          h(
            'div',
            { className: 'rw-sourcegrid' },
            DISCOVERY_CHANNELS.map((channel) =>
              h(
                'label',
                { key: channel.id, className: cls('rw-sourceoption', channels.includes(channel.id) && 'is-on') },
                h('input', {
                  type: 'checkbox',
                  checked: channels.includes(channel.id),
                  onChange: () => toggle(channel.id),
                }),
                h('span', { className: 'rw-sourceoption__body' }, h('strong', null, channel.label), h('small', null, channel.access === 'open' ? 'Open access' : 'Metadata / abstract')),
              ),
            ),
          ),
        ),
        h(
          SettingsFold,
          { title: t('settings.automation'), hint: t('settings.automationHint') },
          h(
            'div',
            { className: 'rw-settings__form' },
            h(
              'label',
              { className: 'rw-switchrow' },
              h('input', { type: 'checkbox', role: 'switch', 'aria-checked': autoScan, checked: autoScan, onChange: (e) => setAutoScan(e.target.checked) }),
              h('span', null, h('strong', null, t('settings.autoScan')), h('small', null, t('settings.autoScanHint'))),
            ),
            h(
              'label',
              { className: 'rw-field rw-field--inline' },
              h('span', { className: 'rw-field__label' }, t('settings.scanHours')),
              h(
                'select',
                { className: 'rw-select', value: scanHours, onChange: (e) => setScanHours(Number(e.target.value)) },
                [12, 24, 72, 168].map((value) => h('option', { key: value, value }, `${value} h`)),
              ),
            ),
          ),
        ),
        h(
          SettingsFold,
          { title: t('settings.skills'), hint: t('settings.skillsHint') },
          h(SkillsView, { call, t, embedded: true }),
        ),
        h(
          'div',
          { className: 'rw-settings__actions', style: { position: 'sticky', bottom: 0, background: 'var(--dsw-alias-bg-base)', padding: '12px 0' } },
          h('span', { className: 'rw-sub' }, t('settings.syncHint', { n: (data && data.projectCount) || 0 })),
          h(
            Btn,
            { variant: 'primary', onClick: save, disabled: saving || !channels.length },
            saving ? h(Spinner) : null,
            saving ? t('settings.saving') : t('settings.save'),
          ),
        ),
      );
    }

    function KnowledgeView({ task, snap, t }) {
      const cards = (snap.cards || []).filter((card) => card.taskId === task.id);
      if (!cards.length) return h(Empty, { title: t('knowledge.empty') });
      const groups = new Map();
      for (const card of cards) {
        const key = card.theme || (card.kind === 'figure' ? '图表' : card.kind === 'experiment' ? '实验数据' : '结论');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(card);
      }
      return h(
        'div',
        { className: 'rw-section' },
        [...groups.entries()].map(([theme, rows]) =>
          h(
            'div',
            { key: theme, className: 'rw-card' },
            h('div', { className: 'rw-card__title' }, `${theme} (${rows.length})`),
            rows.map((card) =>
              h(
                'div',
                { key: card.id, className: 'rw-item', style: { marginTop: 8 } },
                h(
                  'div',
                  { className: 'rw-item__top' },
                  h('div', { className: 'rw-item__title' }, card.title || card.claim),
                  h(Chip, { tone: card.kind === 'figure' ? 'brand' : card.kind === 'experiment' ? 'warn' : 'ok' }, card.kind),
                ),
                card.claim ? h('div', { className: 'rw-item__body' }, card.claim) : null,
                card.data && (card.data.label || card.data.value)
                  ? h('div', { className: 'rw-sub' }, `${t('knowledge.data')}: ${[card.data.label, card.data.value, card.data.unit].filter(Boolean).join(' ')}${card.data.context ? ` · ${card.data.context}` : ''}`)
                  : null,
                card.figure
                  ? h('div', { className: 'rw-sub' }, `${t('knowledge.figure')}: ${[card.figure.caption, card.figure.interpretation, card.figure.dataNeeded].filter(Boolean).join('；')}`)
                  : null,
                card.sourceTitle ? h('div', { className: 'rw-sub' }, `${t('knowledge.source')}: ${card.sourceTitle}`) : null,
              ),
            ),
          ),
        ),
      );
    }

    function SkillsView({ call, t, embedded = false }) {
      const [data, setData] = useState(null);
      const [checking, setChecking] = useState(false);
      const [busy, setBusy] = useState('');
      const [adding, setAdding] = useState(false);
      const [draft, setDraft] = useState({ id: '', name: '', path: '' });
      const [error, setError] = useState('');

      useEffect(() => {
        let alive = true;
        call('skills.list')
          .then((value) => {
            if (alive) setData(value);
          })
          .catch((failure) => {
            if (alive) setError(messageOf(failure));
          });
        return () => {
          alive = false;
        };
      }, [call]);

      const check = async () => {
        setChecking(true);
        setError('');
        try {
          setData(await call('skills.check'));
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setChecking(false);
        }
      };

      const toggle = async (skill) => {
        if (busy) return;
        setBusy(skill.id);
        setError('');
        try {
          setData(await call('skills.toggle', { id: skill.id, enabled: skill.enabled === false }));
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setBusy('');
        }
      };

      const remove = async (skill) => {
        if (busy || !window.confirm(t('skills.deleteHint'))) return;
        setBusy(skill.id);
        setError('');
        try {
          setData(await call('skills.delete', { id: skill.id, removeFiles: true }));
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setBusy('');
        }
      };

      const add = async () => {
        if (busy) return;
        setBusy('add');
        setError('');
        try {
          setData(await call('skills.add', draft));
          setDraft({ id: '', name: '', path: '' });
          setAdding(false);
        } catch (failure) {
          setError(messageOf(failure));
        } finally {
          setBusy('');
        }
      };

      return h(
        'div',
        { className: embedded ? 'rw-settings__skills' : 'rw-section' },
        h(
          'div',
          { className: 'rw-row', style: { justifyContent: 'space-between' } },
          embedded
            ? h('div', { className: 'rw-sub' }, data && data.checkedAt ? `${t('skills.checked')}: ${fmtTime(data.checkedAt)}` : '')
            : h(
                'div',
                null,
                h('div', { className: 'rw-card__title', style: { margin: 0 } }, t('skills.title')),
                data && data.checkedAt ? h('div', { className: 'rw-sub' }, `${t('skills.checked')}: ${fmtTime(data.checkedAt)}`) : null,
              ),
          h(
            'div',
            { className: 'rw-row' },
            h(Btn, { size: 'small', onClick: () => setAdding((value) => !value) }, h(Icon, { name: 'plus', size: 14 }), t('skills.add')),
            h(
              Btn,
              { size: 'small', variant: 'primary', onClick: check, disabled: checking },
              checking ? h(Spinner) : h(Icon, { name: 'refresh', size: 14 }),
              checking ? t('skills.checking') : t('skills.check'),
            ),
          ),
        ),
        adding
          ? h(
              'div',
              { className: 'rw-card rw-skilladd' },
              h(Field, { label: 'id' }, h('input', { className: 'rw-input', value: draft.id, onChange: (e) => setDraft({ ...draft, id: e.target.value }), placeholder: 'my-writing-skill' })),
              h(Field, { label: t('skills.name') }, h('input', { className: 'rw-input', value: draft.name, onChange: (e) => setDraft({ ...draft, name: e.target.value }) })),
              h(Field, { label: t('skills.path') }, h('input', { className: 'rw-input', value: draft.path, onChange: (e) => setDraft({ ...draft, path: e.target.value }), placeholder: 'skills/my-writing-skill' })),
              h(
                'div',
                { className: 'rw-row', style: { justifyContent: 'flex-end', marginTop: 6 } },
                h(Btn, { variant: 'primary', size: 'small', onClick: add, disabled: busy === 'add' || !draft.id }, busy === 'add' ? t('skills.adding') : t('skills.add')),
              ),
            )
          : null,
        error ? h('div', { className: 'rw-error' }, error) : null,
        data && data.skills && data.skills.length
          ? h(
              'div',
              { className: 'rw-list' },
              data.skills.map((skill) =>
                h(
                  'div',
                  { key: skill.id, className: 'rw-item' },
                  h(
                    'div',
                    { className: 'rw-item__top' },
                    h(
                      'div',
                      { style: { minWidth: 0 } },
                      h('div', { className: 'rw-item__title' }, skill.name || skill.id),
                      h(
                        'div',
                        { className: 'rw-item__meta' },
                        `${t('skills.version')} ${skill.version || '—'} · ${skill.license || '—'}${skill.commit ? ` · ${String(skill.commit).slice(0, 7)}` : ''}${skill.role ? ` · ${skill.role}` : ''}${skill.priority ? ` · P${skill.priority}` : ''}`,
                      ),
                    ),
                    h(
                      'div',
                      { className: 'rw-row' },
                      skill.available
                        ? h(Chip, { tone: 'warn' }, t('skills.available'))
                        : skill.repo
                          ? h(Chip, { tone: 'ok' }, t('skills.upToDate'))
                          : h(Chip, null, t('skills.local')),
                      !skill.installed ? h(Chip, { tone: 'err' }, t('skills.missing')) : null,
                    ),
                  ),
                  h(
                    'div',
                    { className: 'rw-row', style: { justifyContent: 'space-between' } },
                    h(
                      'label',
                      { className: 'rw-switchrow' },
                      h('input', {
                        type: 'checkbox',
                        checked: skill.enabled !== false,
                        disabled: Boolean(busy),
                        onChange: () => toggle(skill),
                      }),
                      h('span', null, h('strong', null, skill.enabled === false ? t('skills.disabled') : t('skills.enabled'))),
                    ),
                    h(
                      Btn,
                      { size: 'small', variant: 'danger', onClick: () => remove(skill), disabled: Boolean(busy) },
                      h(Icon, { name: 'trash', size: 14 }),
                      t('skills.delete'),
                    ),
                  ),
                  skill.source
                    ? h(
                        'a',
                        { className: 'rw-link rw-mono', href: skill.source, target: '_blank', rel: 'noreferrer' },
                        skill.source,
                      )
                    : null,
                  skill.latest && skill.latest.date
                    ? h(
                        'div',
                        { className: 'rw-sub' },
                        `latest ${String(skill.latest.commit || '').slice(0, 7)} · ${fmtTime(skill.latest.date)}`,
                      )
                    : null,
                  skill.error ? h('div', { className: 'rw-sub' }, skill.error) : null,
                ),
              ),
            )
          : h(Empty, { title: t('skills.empty') }),
      );
    }

    /* ---------------------------------------------------------------- apply */

    class PanelBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      componentDidCatch(error, info) {
        try {
          console.error('[sci-sideband] panel render failed', error, info);
        } catch {
          /* ignore */
        }
      }

      render() {
        if (!this.state.error) return this.props.children;
        return h(
          'div',
          { className: 'rw-section', style: { padding: 24 } },
          h('h2', null, '科研探索边带加载失败'),
          h('p', { className: 'rw-sub' }, String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)),
          h(
            Btn,
            { variant: 'primary', onClick: () => window.location.reload() },
            '重新加载',
          ),
        );
      }
    }

    function apply(ctx) {
      const t = makeT(ctx);
      let slots = null;
      try {
        slots = ctx && typeof ctx.get === 'function' ? ctx.get('slots') : ctx && ctx.slots;
      } catch {
        slots = null;
      }
      if (!slots || typeof slots.register !== 'function' || typeof slots.inject !== 'function') {
        console.error('[sci-sideband] slots service is unavailable; panel not registered');
        return;
      }

      function MainPanel() {
        return h(PanelBoundary, null, h(Panel, { ctx, t }));
      }

      const keep = (disposer) => {
        if (typeof disposer !== 'function') return;
        try {
          if (typeof ctx.effect === 'function') ctx.effect(() => disposer, 'sci-sideband client slot');
        } catch {
          /* the inject itself owns the registration in most builds */
        }
      };

      keep(
        slots.inject('sidebar.panellist', () =>
          slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 43, label: () => t('panel.title') },
            PanelIcon,
          ),
        ),
      );
      keep(
        slots.inject('main', () =>
          slots.register({ name: 'main', key: PANEL_ID }, MainPanel),
        ),
      );
    }

    return {
      inject: ['slots'],
      apply,
    };
  },
});
