import fs from 'node:fs';
import {
  asString,
  htmlToText,
  normalizeConfidence,
  normalizeRelevance,
  parseJsonObject,
  truncate,
  toStringArray,
} from './util.js';

function loadSkill(relativePath) {
  try {
    return fs.readFileSync(new URL(relativePath, import.meta.url), 'utf8').trim();
  } catch {
    return '';
  }
}

const WRITER_SKILLS = [
  ['academic-review-writing', '../skills/academic-review-writing/SKILL.md'],
  ['research-writing-zlanqing', '../skills/research-writing-zlanqing/SKILL.md'],
  ['k-dense-scientific-writing', '../skills/k-dense-scientific-writing/SKILL.md'],
  ['scientific-synthesis', '../skills/scientific-synthesis/SKILL.md'],
  ['academic-polish', '../skills/academic-polish/SKILL.md'],
  ['latex-manuscript', '../skills/latex-manuscript/SKILL.md'],
  ['academic-humanizer', '../skills/academic-humanizer/SKILL.md'],
];

const REVIEW_SKILLS = [
  ['k-dense-peer-review', '../skills/k-dense-peer-review/SKILL.md'],
  ['academic-review-writing', '../skills/academic-review-writing/SKILL.md'],
  ['latex-manuscript', '../skills/latex-manuscript/SKILL.md'],
  ['academic-polish', '../skills/academic-polish/SKILL.md'],
  ['academic-humanizer', '../skills/academic-humanizer/SKILL.md'],
];

export const REVIEW_DIMENSIONS = ['review', 'figures', 'exploration', 'feasibility', 'writing', 'latex'];

export const REVIEWER_ROLES = [
  {
    id: 1,
    name: 'Technical & Scientific Rigor',
    focus: 'technical accuracy, taxonomy validity, literature coverage, comparative depth, evidence-to-claim support, and scientific rigor',
  },
  {
    id: 2,
    name: 'Research Innovation & Exploration',
    focus: 'originality of the review frame, cross-path connections, research-gap identification, novelty and value of future directions, and whether the review creates a new research agenda',
  },
  {
    id: 3,
    name: 'Presentation & Reproducibility',
    focus: 'narrative architecture, section progression, figure/table explanatory value, actionability and experimental design, LaTeX correctness, citations, symbols, and reproducibility',
  },
];

function skillEnabled(id) {
  try {
    const raw = fs.readFileSync(new URL('../skills/registry.json', import.meta.url), 'utf8');
    const registry = JSON.parse(raw);
    const row = (Array.isArray(registry.skills) ? registry.skills : []).find((item) => item.id === id);
    return !row || row.enabled !== false;
  } catch {
    return true;
  }
}

function managedSkills(definitions) {
  return definitions
    .filter(([id]) => skillEnabled(id))
    .map(([, relative]) => loadSkill(relative))
    .filter(Boolean)
    .join('\n\n');
}

function writerSkills() {
  return managedSkills(WRITER_SKILLS);
}

function reviewerSkills() {
  return managedSkills(REVIEW_SKILLS);
}

const ANALYSIS_SYSTEM = `You are the evidence analyst for a high-impact review article. The project's goal is not to summarize papers; it is to answer the project's stated research question with graded evidence.
Extract only what the supplied paper actually says. Never invent authors, numbers, methods, formulas, or citations.
For every quantitative claim, capture the metric, numerator/denominator, sample size, uncertainty, workload/model, experimental setting, hardware/software, and intervention/injection level. If a field is absent, mark it "原文未报告"; never infer it from another field.
Classify each item as DIRECT evidence (direct measurement/experiment/injection that answers the project question under the relevant setting), ADJACENT evidence (a related mechanism, proxy, or different setting that cannot be transferred directly), or BACKGROUND. Never present adjacent evidence as direct proof.
Preserve conflicts, counter-evidence, negative results, and boundary conditions; do not smooth them into a consensus.
Only mark a figure card when there is a real image URL and the caption identifies axes, units, and the comparison shown. Never use a decorative image or invent a plot.
Return exactly one JSON object and no markdown fence or commentary.`;

const REPORT_SYSTEM = `You are the senior author of a review article for a top conference. Your job is to answer the project's research question with a defensible evidence hierarchy, not to enumerate papers.
The review must state, in the abstract and conclusion: (1) the substantive thesis, (2) how strong the evidence is, (3) the main conflict or gap, and (4) what would change the answer. A thesis of "cannot determine" is not enough: when direct evidence is missing, state what the available history does support (for example, a difference in research construct, corpus, measurement tradition, or mechanism) and why the stronger claim remains untested. The body must separate DIRECT evidence, ADJACENT evidence, and BACKGROUND relative to the project question; every comparison must state the metric, denominator/sample size, setting, and uncertainty, or explicitly say "原文未报告".
You may use only supplied facts, numbers, images, and sources. Never invent data, citations, figures, tables, or author claims. Never turn an untested hypothesis into a measured result.
Do not treat the review's source collection as the boundary of the field. Distinguish "not verifiable in the supplied/online evidence set" from "no evidence exists in the field"; use the former, and state what would need to be checked.
Every quantitative claim must be traceable to a source and a condition. Never merge numbers with different denominators, experimental conditions, workloads, or metrics into a single ordering.
If a prior issue is marked resolved, do not regress it while fixing a new issue. Preserve previously corrected tables, figures, citations, and LaTeX mechanics.
Tables are allowed only through the structured "tables" field; never put a table into a figure, caption, or paragraph. Figures are allowed only when a real imageUrl is supplied; never create an empty figure, a fake plot, or a decorative diagram. Cite every figure/table in the text before it appears.
Write in precise Chinese academic prose. Avoid AI filler ("值得注意的是", "综上所述", "赋能", "范式"), unexplained English jargon, and overclaiming. One paragraph = one testable claim, then evidence, then boundary.
Use short, direct section headings (4-12 Chinese characters), e.g. "直接证据", "排序冲突", "位位置", not long soft labels like "关于……的进一步探讨". Do not begin paragraphs with "本文" or "本项目"; begin with the claim itself. Each section must open with its answer, then evidence, then boundary, and must explicitly connect to the previous section's unresolved question.
The article is about the research topic, not about the corpus. Never open the abstract or introduction with "材料能回答……", "现有材料……", "语料……", or a discussion of source collection. Start with the phenomenon/question; put evidence limitations in Methods/Limitations or as a later qualification.
Figure/table captions are single Chinese statements that identify the object, data source, comparison, and missing statistics; never paste an English source caption or repeat the figure number in the title.
Return exactly one JSON object and no markdown fence or commentary.`;

const SUGGESTION_SYSTEM = `You are a research proposal writer and experimental-design advisor embedded in a research sideband.
Write concise, hypothesis-driven research proposals in the structure used by scientific funding applications: research question/objectives, hypothesis, approach and experimental design, variables and controls, readouts and success criteria, resources and timeline, risks and mitigation, expected outcomes.
You never claim an experiment was performed, never invent results, and never present a guess as a measured fact.
Every proposal must be traceable to the supplied sources or explicitly labelled as an untested hypothesis.
Return exactly one JSON object and no markdown fence or commentary.`;

const METRIC_UNITS =
  '%|‰|mg|g|kg|µg|μg|ng|ml|mL|L|μl|µL|μmol|µmol|mmol|mol|nm|μm|µm|um|mm|cm|km|m|ms|s|min|h|d|K|°C|Pa|kPa|MPa|GPa|eV|Hz|kHz|MHz|GHz|V|mV|mA|A|W|kW|J|kJ|cal|kcal|Da|kDa|bp|kb|rpm|×|x';

function service(lab, name) {
  try {
    return lab.pickService(name);
  } catch {
    return undefined;
  }
}

function reportCancelled(message) {
  const error = new Error(message || '报告生成已取消。');
  error.name = 'ReportCancelledError';
  error.cancelled = true;
  error.code = 'CANCELLED';
  return error;
}

function modelOptions(lab, options = {}) {
  const hasSignal = lab && lab.reportControllers instanceof Map;
  const signal = options.signal || (hasSignal && lab.reportControllers.get(options.taskId)?.signal);
  if (signal?.aborted) throw reportCancelled();
  return signal ? { signal } : {};
}

function normalizeProvider(row) {
  if (!row) return null;
  const provider = asString(row.provider || row.id, 120);
  if (!provider) return null;
  return { provider, name: asString(row.displayName || row.name, 160) || provider };
}

async function resolveModel(lab) {
  const configured = lab && typeof lab.state === 'function'
    ? (lab.state().settings && lab.state().settings.model) || null
    : null;
  if (configured && configured.provider && configured.model) {
    return {
      provider: asString(configured.provider, 120),
      model: asString(configured.model, 160),
      reasoningEffort: asString(configured.reasoningEffort, 40) || undefined,
      source: 'settings',
    };
  }

  const defaults = service(lab, 'agentDefaultModel');
  if (defaults && typeof defaults.currentSelection === 'function') {
    try {
      const selection = defaults.currentSelection();
      if (selection && selection.provider && selection.model) {
        return {
          provider: asString(selection.provider, 120),
          model: asString(selection.model, 160),
          reasoningEffort: selection.reasoningEffort,
          source: 'default',
        };
      }
    } catch {
      /* fall through to provider discovery */
    }
  }

  const llm = service(lab, 'llm');
  if (!llm) throw new Error('宿主没有 llm 服务，无法调用模型。');

  let providers = [];
  if (typeof llm.listConfigurableProviders === 'function') {
    try {
      providers = (await llm.listConfigurableProviders()).map(normalizeProvider).filter(Boolean);
    } catch {
      /* try the runtime registry below */
    }
  }
  if (!providers.length && typeof llm.listProviders === 'function') {
    providers = (await llm.listProviders()).map(normalizeProvider).filter(Boolean);
  }

  const problems = [];
  for (const provider of providers) {
    try {
      const models = await llm.listModels(provider.provider);
      const first = (models || [])[0];
      if (first && first.id) {
        return { provider: provider.provider, model: asString(first.id, 160), source: 'discovered' };
      }
    } catch (error) {
      problems.push(`${provider.provider}: ${error && error.message ? error.message : error}`);
    }
  }

  throw new Error(
    `没有可用的对话模型。请到「设置 → 模型」配置提供方和模型后重试。${
      problems.length ? `（${problems.join('；')}）` : ''
    }`,
  );
}

/**
 * Canonical reasoning-effort ladder, cheapest first. Hosts only accept the effort
 * ids a route declares, so the plugin negotiates against the route instead of
 * assuming one specific level exists.
 */
const REASONING_EFFORT_RANK = { off: 0, minimal: 1, low: 2, medium: 3, high: 4, max: 5 };

function effortId(row) {
  if (typeof row === 'string') return asString(row, 40);
  if (row && typeof row === 'object') return asString(row.id || row.name, 40);
  return '';
}

function isUnsupportedReasoningEffort(error) {
  const message = String((error && error.message) || error || '');
  const code = String((error && error.code) || '');
  return (
    code === 'UNSUPPORTED_REASONING_EFFORT' ||
    /UNSUPPORTED_REASONING_EFFORT/i.test(message) ||
    /does not support reasoning effort/i.test(message) ||
    /不支持[^。；\n]{0,12}推理(?:档位|强度|级别)/.test(message)
  );
}

/**
 * Ask the host which reasoning efforts this exact route declares.
 * Returns null when the host cannot answer (older host, unregistered route, throw),
 * which means "no negotiation possible: send the preference and rely on the retry".
 */
async function resolveReasoningCapability(llm, model) {
  if (!llm || typeof llm.resolveModelInfo !== 'function') return null;
  if (!reasoningCapabilityCache.has(llm)) reasoningCapabilityCache.set(llm, new Map());
  const cache = reasoningCapabilityCache.get(llm);
  const route = `${model.provider}/${model.model}`;
  if (cache.has(route)) return cache.get(route);
  const pending = (async () => {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        // Some Host compatibility layers omit the optional `signal` argument.
        // A race still bounds the lookup rather than leaving all paper workers
        // waiting forever on a provider's stalled capability resolution.
        resolve(null);
      }, 8000);
    });
    let info;
    try {
      info = await Promise.race([llm.resolveModelInfo(model.provider, model.model, controller.signal), timeout]);
      if (!info || typeof info !== 'object') return null;
      const reasoning = info.reasoning;
      const efforts = [...new Set((reasoning && Array.isArray(reasoning.efforts) ? reasoning.efforts : []).map(effortId).filter(Boolean))];
      return {
        declared: Boolean(reasoning),
        efforts,
        defaultEffort: reasoning ? effortId(reasoning.defaultEffort) : '',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  cache.set(route, pending);
  try {
    return await pending;
  } finally {
    if (cache.get(route) === pending) cache.delete(route);
  }
}

const reasoningCapabilityCache = new WeakMap();


function negotiateReasoningEffort(preferred, capability) {
  const wanted = asString(preferred, 40);
  if (!wanted) return '';
  // Unanswerable capability: send the preference and let the retry path fix it.
  if (!capability) return wanted;
  const efforts = capability.efforts || [];
  // The route declares no reasoning levels at all (custom gateway model).
  if (!efforts.length) return '';
  if (efforts.includes(wanted)) return wanted;
  const target = REASONING_EFFORT_RANK[wanted] ?? REASONING_EFFORT_RANK.medium;
  let best = '';
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const effort of efforts) {
    const distance = Math.abs((REASONING_EFFORT_RANK[effort] ?? REASONING_EFFORT_RANK.medium) - target);
    if (distance < bestDistance) {
      best = effort;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * A transport failure is never an academic verdict: the model never produced a
 * review. Tagging it here lets the reviewer ladder (F7) retry it with a bigger
 * token budget or a slimmer payload instead of recording an abstain.
 */
function transportFailure(kind, message, code) {
  const error = new Error(message);
  error.retryable = true;
  error.transport = kind;
  if (code) error.code = String(code);
  return error;
}

async function streamOnce(llm, model, options) {
  const { system, prompt, maxTokens, timeoutMs, reasoningEffort, temperature } = options;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let text = '';
  let blockText = '';
  let reasoning = '';
  let finish = null;
  try {
    const stream = llm.stream({
      provider: model.provider,
      model: model.model,
      ...(reasoningEffort ? { reasoningEffort } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      system,
      maxTokens,
      signal: controller.signal,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    });
    for await (const chunk of stream) {
      if (!chunk) continue;
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text;
      else if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string') reasoning += chunk.text;
      else if (chunk.type === 'block-end') {
        const block = chunk.block;
        if (block && block.type === 'text' && typeof block.text === 'string') blockText += block.text;
      } else if (chunk.type === 'finish') finish = chunk.reason || null;
    }
  } finally {
    clearTimeout(timer);
    if (options.signal) options.signal.removeEventListener('abort', onAbort);
  }

  if (!text && blockText) text = blockText;
  // A task cancellation outranks transport failures. Never turn an explicit
  // user stop into a timeout retry, an unavailable-reviewer abstention, or an
  // evidence-assembly manuscript.
  if (options.signal?.aborted) throw reportCancelled();
  if (finish && (finish.kind === 'error' || finish.kind === 'aborted')) {
    const failure = finish.failure || {};
    const detail = [failure.message, failure.code, failure.status].filter(Boolean).join(' / ');
    const aborted = finish.kind === 'aborted';
    throw transportFailure(
      aborted ? 'aborted' : 'error',
      `${aborted ? '模型调用被中止' : '模型调用失败'}：${detail || '宿主没有给出原因'}`,
      failure.code,
    );
  }
  if (options.signal?.aborted) {
    const error = new Error('报告生成已取消。');
    error.cancelled = true;
    throw error;
  }
  if (!text.trim()) {
    const kind = finish && finish.kind ? finish.kind : 'none';
    const exhausted = kind === 'max-tokens';
    throw transportFailure(
      exhausted ? 'max-tokens' : 'empty',
      `模型没有返回正文（finish=${kind}，推理 ${reasoning.length} 字，输出上限 ${maxTokens}）。` +
        (exhausted
          ? '推理占满了输出预算；请降低推理强度或提高输出上限后重试。'
          : '可能推理占满了输出预算；请换一个模型或在「设置 → 模型」里降低推理强度后重试。'),
    );
  }
  return { text: text.trim(), reasoning, finish: finish && finish.kind ? finish.kind : 'stop' };
}

/**
 * Call the configured model. `reasoningEffort` is a *preference*, never a fixed
 * requirement: the route's declared levels decide what is actually sent, and an
 * UNSUPPORTED_REASONING_EFFORT reply triggers exactly one retry without any
 * explicit effort. A reasoning-level mismatch must never surface as a failed call.
 */
/**
 * Reasoning preference for review-style calls.
 *
 * Reviewers and Self-Review only need to emit one JSON object, so the cheapest
 * declared level is the right default. A user who explicitly chose a level in
 * 「设置 → 模型」 overrides that default; an empty setting must not silently
 * inherit the route's most expensive default, because a reasoning model can then
 * spend the whole output budget before writing any candidate text.
 */
function reviewReasoningEffort(lab) {
  try {
    const configured = lab && typeof lab.state === 'function'
      ? (lab.state().settings && lab.state().settings.model && lab.state().settings.model.reasoningEffort) || ''
      : '';
    return asString(configured, 40) || 'off';
  } catch {
    return 'off';
  }
}

export async function llmComplete(lab, { taskId, system, prompt, maxTokens = 8000, timeoutMs = 240000, reasoningEffort, temperature, retryMaxTokens = true, signal, ...options }) {
  const llm = service(lab, 'llm');
  if (!llm || typeof llm.stream !== 'function') throw new Error('宿主没有可用的 llm.stream，无法调用模型。');
  const model = await resolveModel(lab);
  signal = modelOptions(lab, { taskId, ...options, signal }).signal;

  const capability = await resolveReasoningCapability(llm, model);
  const preferredEffort = reasoningEffort !== undefined ? reasoningEffort : model.reasoningEffort;
  let effort = negotiateReasoningEffort(preferredEffort, capability);
  let budget = Math.max(1, Number(maxTokens) || 8000);
  let tokenRetries = 0;

  let result;
  for (;;) {
    try {
      result = await streamOnce(llm, model, { system, prompt, maxTokens: budget, timeoutMs, temperature, reasoningEffort: effort, signal });
      break;
    } catch (error) {
      if (signal?.aborted) throw reportCancelled();
      if (retryMaxTokens && error && error.transport === 'max-tokens' && tokenRetries < 2 && budget < 96000) {
        // A reasoning model can spend its whole output budget before emitting
        // any candidate text. Grow the budget once/twice instead of turning
        // that transport fact into an "unavailable reviewer" verdict.
        budget = Math.min(96000, Math.max(budget * 2, budget + 16000));
        tokenRetries += 1;
        continue;
      }
      const canRetry = tokenRetries === 0 && Boolean(effort) && isUnsupportedReasoningEffort(error);
      if (!canRetry) throw error;
      // The route rejects this level even though it was negotiated: drop the
      // explicit effort and try once more. Never fail the caller over a level.
      effort = '';
    }
  }

  return {
    text: result.text,
    model,
    finish: result.finish,
    reasoningEffort: effort,
    reasoningChars: result.reasoning.length,
    // Diagnostics only: the reviewer payload budget (F6) is enforced on the
    // manuscript JSON, so the exact request size must stay observable.
    promptChars: String(prompt || '').length,
    maxTokens: budget,
  };
}

export async function llmStatus(lab) {
  try {
    const llm = service(lab, 'llm');
    if (!llm) return { available: false, reason: '宿主没有 llm 服务' };
    const model = await resolveModel(lab);
    return { available: true, provider: model.provider, model: model.model, source: model.source };
  } catch (error) {
    return { available: false, reason: String((error && error.message) || error) };
  }
}

export async function listModelRoutes(lab) {
  const llm = service(lab, 'llm');
  if (!llm) return { providers: [], models: {}, error: '宿主没有 llm 服务' };
  let providers = [];
  if (typeof llm.listConfigurableProviders === 'function') {
    try {
      providers = (await llm.listConfigurableProviders()).map(normalizeProvider).filter(Boolean);
    } catch {
      /* fall through */
    }
  }
  if (!providers.length && typeof llm.listProviders === 'function') {
    try {
      providers = (await llm.listProviders()).map(normalizeProvider).filter(Boolean);
    } catch {
      /* no routes */
    }
  }
  const models = {};
  const modelErrors = {};
  await Promise.all(providers.map(async (provider) => {
    try {
      const rows = typeof llm.listModels === 'function' ? await llm.listModels(provider.provider) : [];
      models[provider.provider] = (Array.isArray(rows) ? rows : [])
        .map((row) => ({
          id: asString(row && (row.id || row.model || row.name), 200),
          name: asString(row && (row.name || row.id || row.model), 200),
          reasoning: Boolean(row && row.reasoning),
        }))
        .filter((row) => row.id);
    } catch (error) {
      models[provider.provider] = [];
      modelErrors[provider.provider] = String((error && error.message) || error);
    }
  }));
  return { providers, models, modelErrors };
}

function stripForFetch(result) {
  if (!result || typeof result !== 'object') return { text: '', html: '', status: 0, truncated: false };
  const body = result.body || {};
  const content = typeof body.content === 'string' ? body.content : '';
  const html = body.kind === 'html' ? content : '';
  const text = body.kind === 'html' ? htmlToText(content) : content.trim();
  return { text, html, status: Number(result.statusCode) || 0, truncated: Boolean(result.truncated) };
}

function resolveAssetUrl(src, baseUrl) {
  const raw = String(src || '').trim();
  if (!raw || /^(data:|javascript:)/i.test(raw)) return '';
  try {
    return new URL(raw, baseUrl || 'https://arxiv.org').href;
  } catch {
    return '';
  }
}

export function extractFigureAssets(html, baseUrl = '') {
  const source = String(html || '');
  const assets = [];
  const seen = new Set();
  const isJunk = (url) => /(?:logo|icon|design-system|static\.arxiv\.org\/static|smileybones|spinner|favicon)/i.test(url);
  const blocks = source.match(/<figure[\s\S]*?<\/figure>/gi) || [];
  for (const block of blocks) {
    const img = block.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (!img) continue;
    const url = resolveAssetUrl(img[1], baseUrl);
    if (!url || isJunk(url) || seen.has(url)) continue;
    const captionMatch = block.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i);
    const altMatch = block.match(/<img[^>]+alt=["']([^"']*)["']/i);
    const caption = htmlToText(captionMatch ? captionMatch[1] : '').trim();
    const alt = asString(altMatch ? altMatch[1] : '', 500);
    assets.push({ url, caption: caption || alt, alt });
    seen.add(url);
    if (assets.length >= 16) break;
  }
  if (!assets.length) {
    const imgs = source.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi) || [];
    for (const tag of imgs) {
      const src = /src=["']([^"']+)["']/i.exec(tag);
      const alt = /alt=["']([^"']*)["']/i.exec(tag);
      const url = resolveAssetUrl(src ? src[1] : '', baseUrl);
      if (!url || isJunk(url) || !/\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(url) || seen.has(url)) continue;
      assets.push({ url, caption: asString(alt ? alt[1] : '', 500), alt: asString(alt ? alt[1] : '', 500) });
      seen.add(url);
      if (assets.length >= 16) break;
    }
  }
  return assets;
}

export async function fetchSourceContent(lab, source) {
  const web = service(lab, 'web');
  if (!web || typeof web.fetch !== 'function') throw new Error('宿主没有 web 服务，无法抓取论文页面。');
  const url = asString(source.url, 2000) || (source.doi ? `https://doi.org/${encodeURIComponent(source.doi)}` : '');
  if (!url) throw new Error('这条科研内容没有 URL 或 DOI，无法抓取；请直接粘贴原文。');

  const candidates = [];
  const add = (candidate) => {
    if (candidate && !candidates.includes(candidate)) candidates.push(candidate);
  };
  const arxivId = url.match(/arxiv\.org\/(?:abs|pdf|html)\/([^?#]+)/i);
  if (arxivId) {
    const id = arxivId[1].replace(/\.pdf$/i, '');
    add(`https://arxiv.org/html/${id}`);
    add(`https://ar5iv.labs.arxiv.org/html/${id}`);
    add(`https://arxiv.org/pdf/${id}`);
  }
  add(url);
  if (source.doi && !/^https?:\/\//i.test(source.doi)) add(`https://doi.org/${encodeURIComponent(source.doi)}`);
  if (/\/abs\//i.test(url)) add(url.replace(/\/abs\//i, '/pdf/'));

  let best = { text: '', html: '', status: 0, url, fullTextReached: false };
  let lastError = null;
  const abstractLength = asString(source.abstract, 20000).length;
  for (const candidate of candidates.slice(0, 5)) {
    try {
      const result = await web.fetch({ url: candidate });
      const { text, html, status } = stripForFetch(result);
      if (status && (status < 200 || status >= 300)) throw new Error(`HTTP ${status}`);
      if (!text || text.length < 80 || /^%PDF-/i.test(text)) throw new Error('返回的不是可读 HTML 正文');
      const fullTextReached = text.length >= Math.max(4000, abstractLength * 2);
      if (text.length > best.text.length) best = { text, html, status, url: candidate, fullTextReached };
      if (fullTextReached) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!best.text) {
    throw new Error(`没有抓到全文：${String((lastError && lastError.message) || '所有候选地址都失败')}`);
  }
  return {
    content: best.text,
    html: best.html,
    url: best.url,
    status: best.status,
    fullTextReached: best.fullTextReached,
    figures: extractFigureAssets(best.html, best.url),
  };
}

function paperHeading(source) {
  const lines = [];
  lines.push(`标题：${asString(source.title, 400) || '(未命名)'}`);
  if (source.authors) lines.push(`作者：${asString(source.authors, 400)}`);
  if (source.year) lines.push(`年份：${asString(source.year, 20)}`);
  if (source.venue) lines.push(`期刊/会议：${asString(source.venue, 300)}`);
  if (source.doi) lines.push(`DOI：${asString(source.doi, 200)}`);
  if (source.url) lines.push(`URL：${asString(source.url, 2000)}`);
  if (source.abstract) lines.push(`摘要：${asString(source.abstract, 5000)}`);
  return lines.join('\n');
}

function topicLines(topics) {
  const rows = (topics || [])
    .map((topic) => `- ${asString(topic.title, 200)}${topic.question ? `：${asString(topic.question, 500)}` : ''}`)
    .filter(Boolean);
  return rows.length ? rows.join('\n') : '- （无需预先拆题；围绕研究兴趣、已有成果与来源内容提取可核查证据）';
}

export function buildAnalysisPrompt(task, topics, source) {
  const body = source.content || '';
  return [
    '【科研项目】',
    `标题：${asString(task.title, 300)}`,
    `研究兴趣 / 目的：${asString(task.objective, 6000)}`,
    task.currentState ? `已有成果 / 当前进展：${asString(task.currentState, 6000)}` : '',
    task.field ? `领域：${asString(task.field, 200)}` : '',
    '',
    '【分析焦点（可选，用户未拆题时围绕总目标提取）】',
    topicLines(topics),
    '',
    '【待分析内容（论文 / 报告 / 项目页等）】',
    paperHeading(source),
    '',
    '【正文（可能被截断）】',
    body || '(没有正文，只能依据标题与摘要)',
    '',
    '请输出严格符合以下结构的 JSON：',
    '{',
    '  "problem": "这篇论文要解决的具体问题（1-3句）",',
    '  "method": "论文提出的核心方法/技术路线（1-3句）",',
    '  "achievements": ["关键成果/主要发现，最多 5 条；有数字就保留"],',
    '  "critique": ["批判性思考与局限：假设、边界、复现性、资源、外部效度等，最多 4 条"],',
    '  "keyFormulas": [{"formula": "论文中的关键公式（LaTeX 或原文符号）", "meaning": "这个公式在方法中起什么作用"}],',
    '  "cards": [',
    '    {"kind": "experiment", "title": "实验/测量名称", "claim": "这条数据说明什么", "data": {"label": "指标", "value": "数值", "unit": "单位", "context": "条件/对照/样本量"}},',
    '    {"kind": "conclusion", "title": "结论标题", "claim": "作者结论或可核查结论", "strength": "high|medium|low", "tags": ["主题"]},',
    '    {"kind": "figure", "title": "图/表标题", "claim": "该图支持的结论", "figure": {"caption": "图注/坐标轴/单位", "interpretation": "趋势、对照、误差、样本量", "dataNeeded": "缺失或需核对的数据"}}',
    '  ]',
    '}',
    'cards 是长期知识库卡片，必须来自论文真实内容：实验数据、结论、实验图各尽量 1-4 张；',
    '如果原文没有图或没有数据，明确写“原文未报告/未提供”，不要编造数值、坐标轴或样本量。',
    '不要输出摘要、关键词、相关性、数据表或其他字段。没有关键公式就给空数组。',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

export function normalizeCards(raw, fallback = {}) {
  const mapKind = (value) => {
    const text = String(value || '').toLowerCase();
    if (/figure|fig|chart|plot|table|图|表/.test(text)) return 'figure';
    if (/experiment|measurement|metric|data|实验|测量|数据/.test(text)) return 'experiment';
    return 'conclusion';
  };
  const normalize = (item, index) => {
    if (!item || typeof item !== 'object') return null;
    const kind = mapKind(item.kind || item.type);
    const title = asString(item.title || item.label || item.name, 300) || `知识卡 ${index + 1}`;
    const claim = asString(item.claim || item.conclusion || item.text || item.insight, 1600);
    if (!claim && !item.data && !item.figure) return null;
    return {
      kind,
      title,
      claim,
      data:
        item.data && typeof item.data === 'object'
          ? {
              label: asString(item.data.label || item.data.metric, 300),
              value: item.data.value === null || item.data.value === undefined ? '' : String(item.data.value).trim().slice(0, 200),
              unit: asString(item.data.unit, 80),
              context: asString(item.data.context || item.data.condition, 800),
            }
          : undefined,
      figure:
        item.figure && typeof item.figure === 'object'
          ? {
              caption: asString(item.figure.caption || item.figure.legend, 1200),
              interpretation: asString(item.figure.interpretation || item.figure.analysis, 1600),
              dataNeeded: asString(item.figure.dataNeeded || item.figure.missing, 800),
            }
          : undefined,
      tags: toStringArray(item.tags, 8, 60),
      strength: ['high', 'medium', 'low'].includes(String(item.strength || '').toLowerCase())
        ? String(item.strength).toLowerCase()
        : 'medium',
      theme: asString(item.theme || item.category, 160),
    };
  };

  const cards = (Array.isArray(raw && raw.cards) ? raw.cards : [])
    .map(normalize)
    .filter(Boolean)
    .slice(0, 24);
  if (cards.length) return cards;

  const derived = [];
  for (const point of fallback.dataPoints || []) {
    derived.push({
      kind: 'experiment',
      title: point.label || '实验数据',
      claim: point.context || point.label || '',
      data: { label: point.label || '', value: point.value || '', unit: point.unit || '', context: point.context || '' },
      tags: [],
      strength: point.confidence || 'medium',
      theme: '',
    });
  }
  for (const finding of fallback.findings || []) {
    derived.push({
      kind: 'conclusion',
      title: asString(finding.claim, 120) || '结论',
      claim: finding.claim || '',
      tags: [],
      strength: 'medium',
      theme: '',
    });
  }
  for (const achievement of fallback.achievements || []) {
    derived.push({
      kind: 'conclusion',
      title: asString(achievement, 120) || '成果',
      claim: achievement,
      tags: [],
      strength: 'medium',
      theme: '',
    });
  }
  return derived.filter((card) => card.claim).slice(0, 24);
}

export function normalizeAnalysis(raw, meta) {
  const dataPoints = Array.isArray(raw && raw.dataPoints)
    ? raw.dataPoints
        .map((point) => ({
          label: asString(point && (point.label || point.name), 300),
          value: point && point.value !== null && point.value !== undefined ? String(point.value).slice(0, 200) : point && point.result !== null && point.result !== undefined ? String(point.result).slice(0, 200) : '',
          unit: asString(point && point.unit, 50),
          context: asString(point && (point.context || point.condition), 800),
          confidence: normalizeConfidence(point && point.confidence),
        }))
        .filter((point) => point.label || point.value)
        .slice(0, 24)
    : [];
  const findings = Array.isArray(raw && raw.findings)
    ? raw.findings
        .map((finding) => ({
          claim: asString(finding && (finding.claim || finding.text), 1000),
          evidence: asString(finding && finding.evidence, 1500),
          quote: asString(finding && (finding.quote || finding.quotation), 600),
        }))
        .filter((finding) => finding.claim)
        .slice(0, 12)
    : [];
  const achievements = toStringArray(raw && raw.achievements, 5, 600);
  const critique = toStringArray(raw && raw.critique, 4, 700);
  const problem = asString(raw && (raw.problem || raw.researchQuestion || raw.summary || raw.abstract), 2000);
  const method = asString(raw && (raw.method || (Array.isArray(raw.methods) ? raw.methods.join('；') : '')), 2000);
  const keyFormulas = (Array.isArray(raw && raw.keyFormulas) ? raw.keyFormulas : [])
    .map((item) => {
      if (item && typeof item === 'object') {
        return {
          formula: asString(item.formula || item.equation || item.text, 1000),
          meaning: asString(item.meaning || item.note, 500),
        };
      }
      return { formula: asString(item, 1000), meaning: '' };
    })
    .filter((item) => item.formula)
    .slice(0, 5);
  const summary =
    asString(raw && raw.summary, 4000) ||
    [problem, method, ...achievements].filter(Boolean).join(' ').slice(0, 3000) ||
    '';
  const cards = normalizeCards(raw, { problem, method, achievements, critique, dataPoints, findings });
  // Keep quantitative evidence even when the model only returned cards. The
  // evidence table is the Writer's source of truth; cards alone must not silently
  // discard a measured metric merely because `dataPoints` was omitted.
  for (const card of cards) {
    if (card.kind !== 'experiment' || !card.data) continue;
    const data = card.data;
    if (!data.label && !data.value) continue;
    if (dataPoints.some((point) => point.label === data.label && point.value === data.value && point.unit === data.unit)) continue;
    dataPoints.push({
      label: data.label,
      value: data.value,
      unit: data.unit,
      context: data.context || card.claim || '',
      confidence: card.strength || 'medium',
    });
  }
  const derivedFindings =
    findings.length || !achievements.length
      ? findings
      : achievements.map((claim) => ({ claim, evidence: '', quote: '' }));
  return {
    problem,
    method,
    achievements,
    critique,
    keyFormulas,
    cards,
    summary,
    researchQuestion: asString(raw && (raw.researchQuestion || raw.question), 1000) || problem,
    methods: Array.isArray(raw && raw.methods) ? toStringArray(raw.methods, 10, 400) : method ? [method] : [],
    findings: derivedFindings,
    dataPoints,
    limitations: (Array.isArray(raw && raw.limitations) ? toStringArray(raw.limitations, 8, 600) : []).length
      ? toStringArray(raw.limitations, 8, 600)
      : critique,
    relevance: normalizeRelevance(raw && raw.relevance),
    relevanceNote: asString(raw && (raw.relevanceNote || raw.relevance_note), 2000),
    topics: toStringArray(raw && raw.topics, 8, 200),
    mode: meta.mode,
    model: meta.model || null,
    analyzedAt: meta.analyzedAt,
    note: meta.note || '',
  };
}

const SENTENCE_SPLIT = /(?<=[。！？!?；;])\s*|(?<=\.)\s+(?=[A-Z0-9])/u;

function sentencesOf(text) {
  return String(text || '')
    .split(SENTENCE_SPLIT)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter((sentence) => sentence.length >= 18)
    .slice(0, 4000);
}

function keywordHits(task, topics, text) {
  const words = new Set();
  for (const value of [task.title, task.field, ...(topics || []).map((topic) => `${topic.title} ${topic.question || ''}`)]) {
    String(value || '')
      .split(/[\s,，、;；:：/|()（）\[\]【】]+/u)
      .map((word) => word.trim())
      .filter((word) => word.length >= 2 && word.length <= 24)
      .forEach((word) => words.add(word.toLowerCase()));
  }
  const haystack = text.toLowerCase();
  let hits = 0;
  for (const word of words) if (haystack.includes(word)) hits += 1;
  return { hits, total: words.size };
}

/** Deterministic, clearly-labelled extraction used when no model is available. */
export function heuristicAnalysis(task, topics, source) {
  const text = `${source.abstract || ''}\n${source.content || ''}`.trim();
  const sentences = sentencesOf(text);
  const metric = new RegExp(`(${METRIC_UNITS})`, 'i');
  const numeric = /\b\d+(?:[.,]\d+)?\s*(?:%|‰|mg|g|kg|µg|μg|ng|ml|mL|L|μl|µL|μmol|µmol|mmol|mol|nm|μm|µm|um|mm|cm|km|m|ms|s|min|h|K|°C|Pa|kPa|MPa|GPa|eV|Hz|kHz|MHz|GHz|V|mV|mA|A|W|kW|J|kJ|cal|kcal|Da|kDa|bp|kb|rpm|×|x)\b/i;

  const findings = [];
  const dataPoints = [];
  const methods = [];
  const limitations = [];
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    if (dataPoints.length < 12 && numeric.test(sentence)) {
      const match = numeric.exec(sentence);
      dataPoints.push({
        label: truncate(sentence.replace(numeric, '').replace(/\s+/g, ' ').trim(), 160) || '观测指标',
        value: match ? match[0] : '',
        unit: match && metric.test(match[0]) ? '' : '',
        context: sentence,
        confidence: 'low',
      });
    }
    if (findings.length < 8 && /(we (found|show|demonstrate|report|observe)|results? (show|indicate|suggest)|our (study|results)|表明|发现|显示|证实)/i.test(lower)) {
      findings.push({ claim: truncate(sentence, 400), evidence: sentence, quote: '' });
    }
    if (methods.length < 6 && /(we (used|applied|developed|propose)|method|approach|dataset|采用|方法|模型|实验)/i.test(lower)) {
      methods.push(truncate(sentence, 300));
    }
    if (limitations.length < 5 && /(limitation|caveat|future work|further stud|局限|不足|未来|有待)/i.test(lower)) {
      limitations.push(truncate(sentence, 300));
    }
  }

  const { hits, total } = keywordHits(task, topics, text);
  const ratio = total ? hits / total : 0;
  const relevance = ratio >= 0.35 ? 'high' : ratio >= 0.15 ? 'medium' : 'low';
  return normalizeAnalysis(
    {
      summary: truncate(source.abstract || sentences.slice(0, 3).join(' ') || text, 1800),
      problem: truncate(sentences[0] || source.abstract || '', 800),
      method: truncate(methods.slice(0, 3).join(' '), 1200),
      achievements: findings.slice(0, 5).map((row) => row.claim),
      critique: limitations.slice(0, 4),
      keyFormulas: [],
      researchQuestion: truncate(sentences[0] || '', 500),
      methods,
      findings,
      dataPoints,
      limitations,
      relevance,
      relevanceNote: `未配置模型，使用本地规则抽取（关键词命中 ${hits}/${total}）。请人工核对后再引用。`,
      topics: [],
    },
    { mode: 'heuristic', model: null, analyzedAt: new Date().toISOString(), note: '本地规则抽取，未调用模型' },
  );
}

export async function analyzeSource(lab, task, topics, source) {
  let content = source.content || '';
  let figures = Array.isArray(source.figures) ? source.figures : [];
  const suppliedFullText = source.readingMode === 'full_text' || (
    (source.content || '').length >= 4000
    && source.content !== source.abstract
    && !String(source.analysis?.note || '').includes('改用摘要分析')
  );
  let fullTextRetrieved = suppliedFullText;
  let fetchError = '';
  if (!content && (source.url || source.doi)) {
    try {
      const fetched = await fetchSourceContent(lab, source);
      content = fetched.content;
      fullTextRetrieved = fetched.fullTextReached === true;
      figures = fetched.figures || [];
    } catch (error) {
      fetchError = `全文抓取失败，已改用摘要分析：${String((error && error.message) || error)}`;
    }
  }
  if (!content && source.abstract) content = source.abstract;
  if (!content) {
    throw new Error(
      fetchError
        ? `没有可直接分析的正文，且摘要为空。${fetchError}`
        : '没有正文或摘要可分析：请粘贴原文，或提供一个可抓取的 URL/DOI。',
    );
  }

  const llm = service(lab, 'llm');
  if (!llm) {
    const heuristic = heuristicAnalysis(task, topics, { ...source, content });
    if (fetchError) heuristic.note = `${heuristic.note}；${fetchError}`;
    return { analysis: heuristic, content, mode: 'heuristic', figures, readingMode: fullTextRetrieved ? 'full_text' : 'abstract' };
  }

  try {
    const result = await llmComplete(lab, { taskId: task && task.id,
      system: ANALYSIS_SYSTEM,
      prompt: buildAnalysisPrompt(task, topics, { ...source, content }),
      maxTokens: 8000,
    });
    const parsed = parseJsonObject(result.text);
    if (!parsed) {
      throw new Error(
        `模型返回的内容不是可解析的 JSON（finish=${result.finish}，长度=${result.text.length}）：${truncate(result.text, 400)}`,
      );
    }
    return {
      analysis: normalizeAnalysis(parsed, {
        mode: 'model',
        model: `${result.model.provider}/${result.model.model}`,
        analyzedAt: new Date().toISOString(),
        note: fetchError,
      }),
      content,
      figures,
      readingMode: fullTextRetrieved ? 'full_text' : 'abstract',
      mode: 'model',
    };
  } catch (error) {
    if (!content || error?.cancelled || error?.code === 'CANCELLED' || error?.name === 'ReportCancelledError') throw error;
    const fallback = heuristicAnalysis(task, topics, { ...source, content });
    fallback.note = `模型分析失败，已退回本地规则抽取：${String((error && error.message) || error)}${fetchError ? `；${fetchError}` : ''}`;
    return { analysis: fallback, content, mode: 'heuristic-fallback', figures, readingMode: fullTextRetrieved ? 'full_text' : 'abstract' };
  }
}

function sourceReference(source, index, withLabel = false) {
  const authors = asString(source.authors, 300) || '未知作者';
  const year = asString(source.year, 20) || 'n.d.';
  const venue = asString(source.venue, 300);
  const title = asString(source.title, 500) || '未命名文献';
  const link = asString(source.url, 2000) || (source.doi ? `https://doi.org/${asString(source.doi, 200)}` : '');
  return `${withLabel ? `[${index}] ` : ''}${authors} (${year}). ${title}.${venue ? ` ${venue}.` : ''}${link ? ` ${link}` : ''}`;
}

function evidenceForSource(source, extractions) {
  return (extractions || []).filter((row) => row.sourceId === source.id);
}

function evidenceLine(row) {
  const value = `${row.value || ''}${row.unit ? ` ${row.unit}` : ''}`.trim();
  const context = row.context ? `（${row.context}）` : '';
  const quote = row.quote ? `（原文：${row.quote}）` : '';
  if (row.kind === 'metric') return `- [指标] ${row.label}${value ? `：${value}` : ''}${context}`;
  if (row.kind === 'finding') return `- [结论] ${row.label}${context}${quote}`;
  if (row.kind === 'method') return `- [方法] ${row.label}${context}`;
  if (row.kind === 'limitation') return `- [局限] ${row.label}${context}`;
  return `- [备注] ${row.label}${context}`;
}

export function extractFigureCards(content) {
  const text = String(content || '');
  const rows = [];
  const pattern = /(?:^|\n)\s*(?:figure|fig\.?|图)\s*([0-9]{1,3})\s*[:：.]?\s*([^\n]{20,500})/gi;
  let match;
  while ((match = pattern.exec(text)) && rows.length < 8) {
    const caption = asString(match[2], 700);
    if (!caption) continue;
    rows.push({
      kind: 'figure',
      title: `图 ${match[1]}`,
      claim: caption,
      figure: {
        caption,
        interpretation: '从图注自动提取；正文尚未提供模型解释，需结合正文/图表核对趋势、对照与误差。',
        dataNeeded: '图注未报告的坐标轴、单位、样本量、误差线或显著性。',
      },
      tags: ['figure'],
      strength: 'low',
      theme: '',
    });
  }
  return rows;
}

function knowledgeBlock(cards) {
  const list = Array.isArray(cards) ? cards : [];
  if (!list.length) return '';
  const lines = ['【长期知识库卡片（analysis / evidence reviewer 已分类合并）】'];
  for (const card of list) {
    const data = card.data && (card.data.label || card.data.value)
      ? ` | 数据：${[card.data.label, card.data.value, card.data.unit].filter(Boolean).join(' ')}${card.data.context ? `（${card.data.context}）` : ''}`
      : '';
    const figure = card.figure
      ? ` | 图表：${[card.figure.caption, card.figure.interpretation, card.figure.dataNeeded].filter(Boolean).join('；')}${card.figure.imageUrl ? ` | 图像：${card.figure.imageUrl}` : ''}`
      : '';
    lines.push(
      `- [${card.kind || 'conclusion'}] ${card.theme ? `【${card.theme}】` : ''}${card.title || ''}：${card.claim || ''}${data}${figure}`,
    );
  }
  return lines.join('\n');
}

function buildReportCorpus(task, topics, sources, extractions, cards = []) {
  const blocks = [];
  blocks.push('【科研项目】');
  blocks.push(`标题：${asString(task.title, 300)}`);
  blocks.push(`研究兴趣 / 目的：${asString(task.objective, 6000)}`);
  if (task.currentState) blocks.push(`已有成果 / 当前进展：${asString(task.currentState, 6000)}`);
  if (task.field) blocks.push(`领域：${asString(task.field, 200)}`);
  blocks.push('');
  blocks.push('【分析焦点（可选）】');
  blocks.push(topicLines(topics));
  blocks.push('');
  const knowledge = knowledgeBlock(cards);
  if (knowledge) {
    blocks.push(knowledge);
    blocks.push('');
  }
  blocks.push('【已分析内容与证据表】');

  let index = 0;
  for (const source of sources) {
    index += 1;
    const analysis = source.analysis || {};
    const rows = evidenceForSource(source, extractions);
    blocks.push('');
    blocks.push(`内容 [${index}]：${asString(source.title, 400)}`);
    blocks.push(sourceReference(source, index, true));
    if (source.year) blocks.push(`年份：${source.year}`);
    blocks.push(`摘要：${asString(analysis.summary, 20000) || '(无)'}`);
    if (analysis.methods && analysis.methods.length) blocks.push(`方法（分析摘要）：${analysis.methods.join('；')}`);
    if (rows.length) {
      blocks.push('证据表（这是本任务最终采信的证据，包含人工修正）：');
      for (const row of rows) blocks.push(evidenceLine(row));
    } else {
      if (analysis.findings && analysis.findings.length) {
        blocks.push('结论（未进入证据表，按分析原文使用）：');
        for (const finding of analysis.findings) {
          blocks.push(`- ${finding.claim}${finding.quote ? `（原文：${finding.quote}）` : ''}`);
        }
      }
      if (analysis.dataPoints && analysis.dataPoints.length) {
        blocks.push('数据点（未进入证据表，按分析原文使用）：');
        for (const point of analysis.dataPoints) {
          blocks.push(`- ${point.label}：${point.value}${point.unit ? ` ${point.unit}` : ''}${point.context ? `（${point.context}）` : ''}`);
        }
      }
    }
    const limitationRows = rows.filter((row) => row.kind === 'limitation');
    const limitations = [
      ...(analysis.limitations || []),
      ...limitationRows.map((row) => row.label),
    ];
    if (limitations.length) blocks.push(`局限：${limitations.join('；')}`);
    blocks.push(`相关性：${analysis.relevance || 'low'}${analysis.relevanceNote ? `（${analysis.relevanceNote}）` : ''}`);
  }

  const sourceIds = new Set(sources.map((source) => source.id));
  const unassigned = (extractions || []).filter((row) => !row.sourceId || !sourceIds.has(row.sourceId));
  if (unassigned.length) {
    blocks.push('');
    blocks.push('【未归属到具体内容的证据 / 用户手工补充】');
    for (const row of unassigned.slice(0, 30)) blocks.push(evidenceLine(row));
  }

  return blocks.join('\n');
}

function reviewMemory(history) {
  const rounds = Array.isArray(history) ? history : [];
  if (!rounds.length) return '';
  const decisions = rounds.map((round) => {
    const arbitration = round.arbitration || {};
    const average = arbitration.average ? arbitration.average.overall : '';
    const counts = arbitration.counts
      ? `A${arbitration.counts.accept}/R${arbitration.counts.rebuttal}/X${arbitration.counts.reject}`
      : '';
    return `Round ${round.round || '?'}: ${round.decision || arbitration.decision || '?'}${average ? ` (${average})` : ''}${counts ? ` ${counts}` : ''}`;
  });
  const issues = [];
  const seen = new Set();
  for (const round of rounds) {
    for (const review of round.reviews || []) {
      for (const issue of review.issues || []) {
        const text = asString(issue, 500);
        const key = text.toLowerCase().replace(/\s+/g, ' ').trim();
        if (!text || seen.has(key)) continue;
        seen.add(key);
        issues.push(`R${round.round || '?'} · Reviewer ${review.reviewer}: ${text}`);
      }
    }
  }
  return [
    '【全部历史评审（不是只看上一轮）】',
    ...decisions,
    '',
    '【累计未解决/待核查问题（去重，按出现轮次）】',
    ...issues.slice(0, 80),
  ].join('\n');
}

export function buildReportPrompt(task, topics, sources, extractions, focus = '', cards = [], plan = null, feedback = '', reviewHistory = []) {
  const corpus = buildReportCorpus(task, topics, sources, extractions, cards);
  const prior = reviewMemory(reviewHistory);
  return [
    corpus,
    '',
    '【用户定向问题 / 关注点】',
    focus || '未指定；围绕研究目的写，但不要泛泛复述背景。',
    '',
    feedback ? `【Handling Reviewer 整理后的修改 brief（必须逐条处理；已解决项不要重复改）】\n${feedback}` : '',
    prior,
    '',
    planBlock(plan),
    '',
    '【科研写作与图表 skill】',
    writerSkills(),
    '',
    '请基于以上材料，写一篇完整、连贯、可读的中文科研综述（不是材料罗列）。要求：',
    '0. 先写清本项目要回答什么：从【项目】【研究目的】和【定向问题】中提炼一个具体研究问题；全文必须回答这个问题，而不是泛泛介绍主题背景。',
    '0a. 全文围绕一个可证伪的中心论点；摘要和结论必须直接给出答案、证据强度、主要冲突/空白，以及什么结果会推翻该答案。',
    '0b. 明确区分 DIRECT（直接测量/实验/注入等能直接回答本问题的证据）、ADJACENT（只能类比、外推或不同设置的证据）和 BACKGROUND；禁止把 ADJACENT 当作 DIRECT 证据。',
    '0c. 每个关键数字都必须带指标定义、分母/样本量、条件与不确定性；缺失时写“原文未报告”，不得用定性描述替代，也不得把不同分母、实验条件、工作负载的数字并成一个排序。',
    '0d. 按写作计划组织 3–6 个主题；讨论按主题与证据层级，不按论文顺序；每段只做一个判断：主张 → 证据 → 边界。',
    '0e. 图表只允许两种真实对象：有 imageUrl 的图，以及 tables 字段中的结构化表格。没有 imageUrl 不得创建 figure；不得输出空的 figure、虚构绘图或把表格塞进 figure/caption。',
    '0f. 每个图/表必须有 sectionIndex，并在正文先以（图N）/（表N）引用；图注/表注只解释对象，不重复正文。图号、表号全篇唯一；正文没有引用就先删除该图/表，禁止文末堆图。',
    '0g. 不要为了“图文并茂”塞入装饰图、logo、通用架构图；没有可核验的图就不放图，没有可核验的数值就不造表。只保留正文明确引用、且直接支撑所在节主张的图；不能仅凭主题词相关就保留。',
    '0h. sections 只写自然语言，禁止把 \\begin、\\end、\\caption、\\tabular 等 LaTeX 环境放进段落；公式只写简单 $...$。',
    '0i. 首次出现的英文术语/缩写必须给中文解释（如“生产机群（fleet）”）；避免“值得注意的是/综上所述/首先其次最后/赋能/范式”等 AI 套话。',
    '0j. 最后必须给出针对证据空白的可执行 Suggestion；每条建议只写一段话，包含：空白、建议、最小执行方式，不得长篇大论。',
    '0k. 如果定向问题包含格式/venue 要求（例如 IEEE），必须遵守该格式：Index Terms、编号章节、References；不得逐篇罗列摘要，必须按主题综合、比较与论证。',
    '0l. 时间轴只放在附录；第1节末必须有一句正文引用“文末时间轴……”，否则不要输出 timeline。不得在时间轴里堆正文没有讨论的条目。',
    '0m. 小标题必须是 4–12 字的直接名词短语（如“直接证据”“排序冲突”“位位置”），禁止“关于…的进一步探讨/相关研究概述/本文主要讨论…”这类冗长柔性标题。',
    '0n. 段首直接写可证伪判断，禁止用“本文/本项目/我们认为/可以看出”开头；每节首段先回答本节问题，再说证据和边界，并与上一节未解决问题显式衔接。',
    '0o. 图注/表注只写一句中文陈述，包含对象、数据来源/比较和缺失统计；不要粘贴英文原图注，不要在图题里重复图号。',
    '0p. 语言必须是自然的中文学术散文：段首直接给答案，再展开证据；禁止“可核查证据目前不支持……能支持的只有两点”“本文给出的答案是”这类程序化铺垫，也禁止把论证拆成“只有两点/三点”的清单式句子。',
    '0q. 避免名词化堆叠和大词（可核查性/可检验性/证据边界/机制层面/系统性差异），改用具体主语和动词；避免连续使用“不是A，而是B”“一方面……另一方面”“不仅……而且”等模板；一段只做一个判断。',
    '0r. 文章必须围绕项目主题本身展开：摘要和引言第一段直接进入研究对象、现象和问题，禁止以“材料能回答什么/现有材料/语料/数据能回答/本文材料”等元话语开头；材料或证据限制只写在方法、讨论局限或结论限定中。',
    '0s. 不要把“检索/来源/卡片/材料覆盖”写成文章主题；这些属于方法或附录，不属于引言。引言的每一句都应能归入“研究对象—已有认识—缺口—本文问题”这条链。',
    '0t. 正文按问题史递进组织：最早由谁/哪项工作提出，随后谁推进并新增了什么认识，当前有哪些技术路径，最后才是冲突与空白；不要只按论文逐篇摘要，也不要只给年份列表。',
    '0u. 禁止“答案是：”“会推翻本答案的结果很具体：”“本综述给出的答案是”这类元话语和答题式段落；用陈述句直接写结论、证据与边界，句子要朴素、短、连续。',
    '0v. 不得把“当前提供的材料/参考文献”当成整个领域的边界。写“在本文可核验范围内未见”，而不是“领域没有/现有研究不能支持”；同时说明还需要检索哪些数据库、关键词或时间范围。',
    '0w. 摘要第一句必须给出实质性中心论点，不能只写“目前不能判定/证据不足/无法回答”。若直接比较不足，论点应落在可支持的内容上：研究构念、语料、测量传统、主导技术路径或机制差异；再用一句话说明更强结论为何尚未被检验。',
    '0x. 先从历史谱系提炼判断：问题最早如何被提出，后来哪条路径成为主流、哪条被边缘化；摘要和引言要体现这个判断，而不是只报“有几篇来源、几条证据”。',
    '0y. 如果是修订轮：必须逐条回应上轮 Handling Reviewer 的每个 issue，并在 revisionResponse 中给出 issueId、action（fixed/partially/rejected）、修改位置和结果；禁止只写“已修改”。',
    '1. 只使用以上材料中的事实与数字；用 [1]、[2] 这样的编号引用文献，参考文献只能来自材料。',
    '2. 结构至少包含：摘要、引言、相关研究、证据与方法、结果与讨论、结论；证据层级和冲突必须显式出现。',
    '3. 摘要 200-300 字；正文 1200-2000 字；最多 8 节；不要逐篇复述摘要；需要分层时用 2.1/2.2 子节标题。',
    '4. 明确指出证据之间的分歧、空白和局限，不要夸大结论；不要把“未报告”改写成确定结论。',
    '5. 输出严格 JSON；正文写作按 LaTeX 综述模板组织，公式用 LaTeX 记法，最终由模板渲染为 .tex：',
    '{',
    '  "title": "文章标题",',
    '  "abstract": "摘要（答案+证据强度+空白）",',
    '  "keywords": ["关键词，3-6 个"],',
    '  "timeline": [{"year": "2021", "label": "阶段名", "event": "该阶段发生了什么", "branches": [{"title": "研究方向", "detail": "…", "children": [{"title": "子方向", "detail": "…"}]}]}],',
    '  "sections": [{"heading": "1. 引言", "paragraphs": ["段落1", "段落2"]}],',
    '  "figures": [{"label": "图1", "title": "标题", "caption": "图注", "imageUrl": "来自材料的真实 URL", "sourceIndex": 1, "sectionIndex": 4, "role": "这张图在论证中起什么作用", "takeaway": "读者应看到的结论"}],',
    '  "tables": [{"label": "表1", "title": "证据对照", "caption": "表注（指标/条件/缺失值）", "sectionIndex": 4, "columns": ["来源", "格式", "指标", "样本量", "关键数值", "不确定性"], "rows": [["[1]", "FP8", "...", "...", "...", "原文未报告"]]}],',
    '  "suggestions": [{"title": "建议标题", "gap": "现有成果留下的空白", "proposal": "建议做什么", "minimalExecution": "用最小资源如何执行"}],',
    '  "revisionResponse": [{"issueId": "R1-01", "action": "fixed|partially|rejected", "location": "§3 p2", "result": "具体改了什么；未解决则说明原因"}],',
    '  "references": [{"label": "[1]", "text": "文献信息"}]',
    '}',
  ].join('\n');
}

const REPORT_PLAN_SYSTEM = `You are the planning editor for a review article that must answer the project's stated research question, not merely describe the topic.
Return exactly one JSON object. Do not write the article yet.
Choose one substantive, falsifiable thesis with a mechanism and a scope. "Cannot determine" may qualify the thesis, but must not be the whole thesis: if direct evidence is missing, state what the historical record does support (e.g. a shift in construct, corpus, measurement tradition, or dominant technical path).
Build a lineage for the body: who first framed the question, which work extended it, and which distinct technical paths exist now. A lineage entry must name the source and the specific advance, not just a year.
Build 3-5 themes around evidence relationships, not around papers: direct evidence, adjacent evidence, boundary/conflict, mechanisms, implications. A theme is a claim, not a paper.
The timeline must explain how the field's ability to answer the question changed, not just list years.
For each theme, name the experiment cards that support or challenge it, and mark which are DIRECT vs ADJACENT where possible.`;

function buildPlanPrompt(task, focus, cards, sources) {
  const experiments = (cards || []).filter((card) => card.kind === 'experiment').slice(0, 80).map((card) => ({
    id: card.id,
    title: card.title,
    claim: card.claim,
    data: card.data,
    source: card.sourceTitle,
  }));
  const conclusions = (cards || []).filter((card) => card.kind === 'conclusion').slice(0, 100).map((card) => ({
    id: card.id,
    title: card.title,
    claim: card.claim,
    theme: card.theme,
    source: card.sourceTitle,
  }));
  return [
    `【项目】${task.title || ''}`,
    `【研究目的】${task.objective || ''}`,
    `【定向问题】${focus || task.experimentBrief || '未指定'}`,
    '',
    '【实验卡】',
    JSON.stringify(experiments, null, 2),
    '',
    '【结论卡】',
    JSON.stringify(conclusions, null, 2),
    '',
    '【可用文献编号】',
    sources.map((source, index) => `[${index + 1}] ${source.title || ''}`).join('\n'),
    '',
    '输出严格 JSON：',
    '{"thesis":"一句可证伪的中心论点，直接回答定向问题","lineage":[{"stage":"最早提出/关键推进/当前路径","source":"[1]","who":"作者或群体","advance":"该工作新增了什么认识","question":"留下的问题"}],"timeline":[{"year":"2021","label":"阶段名","event":"该阶段的关键变化","branches":[{"title":"研究方向","detail":"该方向做了什么","children":[{"title":"子方向","detail":"..."}]}]}],"themes":[{"title":"主题名","claim":"该主题的单一主张","experimentCardIds":["card id"],"sourceIndexes":[1,2]}],"tension":"最强的反证或证据冲突"}',
    '不要罗列文献；不要写摘要；不要输出 Markdown。',
  ].join('\n');
}

async function planReport(lab, task, focus, cards, sources) {
  try {
    const result = await llmComplete(lab, { taskId: task && task.id,
      system: REPORT_PLAN_SYSTEM,
      prompt: buildPlanPrompt(task, focus, cards, sources),
      maxTokens: 8000,
      reasoningEffort: 'off',
      temperature: 0,
      timeoutMs: 120000,
    });
    const parsed = parseJsonObject(result.text);
    if (!parsed) return null;
    const thesis = asString(parsed.thesis, 1200);
    const timeline = (Array.isArray(parsed.timeline) ? parsed.timeline : [])
      .map((item) => ({
        year: asString(item && item.year, 40),
        label: asString(item && item.label, 200),
        event: asString(item && item.event, 1000),
        branches: normalizeBranches(item && item.branches),
        sourceIndexes: Array.isArray(item && item.sourceIndexes)
          ? item.sourceIndexes.map((index) => Number(index)).filter((index) => Number.isInteger(index))
          : [],
      }))
      .filter((item) => item.year || item.label || item.event)
      .slice(0, 12);
    const themes = (Array.isArray(parsed.themes) ? parsed.themes : [])
      .map((theme) => ({
        title: asString(theme && theme.title, 200),
        claim: asString(theme && theme.claim, 800),
        experimentCardIds: Array.isArray(theme && theme.experimentCardIds)
          ? theme.experimentCardIds.map((id) => asString(id, 80)).filter(Boolean)
          : [],
        sourceIndexes: Array.isArray(theme && theme.sourceIndexes)
          ? theme.sourceIndexes.map((index) => Number(index)).filter((index) => Number.isInteger(index))
          : [],
      }))
      .filter((theme) => theme.title && theme.claim)
      .slice(0, 8);
    const lineage = (Array.isArray(parsed.lineage) ? parsed.lineage : [])
      .map((item) => ({
        stage: asString(item && item.stage, 80),
        source: asString(item && item.source, 80),
        who: asString(item && item.who, 200),
        advance: asString(item && item.advance, 800),
        question: asString(item && item.question, 500),
      }))
      .filter((item) => item.advance || item.who)
      .slice(0, 12);
    if (!thesis || !themes.length) return null;
    return { thesis, lineage, themes, timeline, tension: asString(parsed.tension, 1000) };
  } catch {
    return null;
  }
}

function branchLines(branches, depth = 1) {
  return (branches || []).flatMap((branch) => [
    `${'  '.repeat(depth)}- ${branch.title}${branch.detail ? `：${branch.detail}` : ''}`,
    ...branchLines(branch.children, depth + 1),
  ]);
}

function planBlock(plan) {
  if (!plan) return '';
  return [
    '【写作计划（必须遵守）】',
    `中心论点：${plan.thesis}`,
    ...(plan.lineage || []).length
      ? [
          '研究谱系（正文按“最早提出 → 关键推进 → 当前技术路径”递进，不要写成论文列表）：',
          ...plan.lineage.map((item) => `- ${item.stage} ${item.source} ${item.who}：${item.advance}${item.question ? ` 留下的问题：${item.question}` : ''}`),
        ]
      : [],
    ...(plan.timeline || []).length
      ? [
          '时间轴与研究方向分支：',
          ...plan.timeline.flatMap((item) => [
            `- ${item.year || '?'} ${item.label || ''}：${item.event || ''}`,
            ...branchLines(item.branches, 1),
          ]),
        ]
      : [],
    ...plan.themes.map((theme, index) =>
      `${index + 1}. ${theme.title} | 主张：${theme.claim}${theme.experimentCardIds.length ? ` | 实验卡：${theme.experimentCardIds.join(', ')}` : ''}${theme.sourceIndexes.length ? ` | 文献：${theme.sourceIndexes.map((n) => `[${n}]`).join(' ')}` : ''}`,
    ),
    plan.tension ? `必须讨论的反证/冲突：${plan.tension}` : '',
  ].filter(Boolean).join('\n');
}

function cleanSectionText(value) {
  return String(value || '')
    .replace(/\\begin\{(?:table|tabular|figure|algorithm)\*?\}[\s\S]*?\\end\{(?:table|tabular|figure|algorithm)\*?\}/gi, '')
    .replace(/\\caption\{([^{}]*)\}/gi, '$1')
    .replace(/(图|表)\s*\1\s*(\d+)/g, '$1$2')
    .replace(/Table\s*表\s*(\d+)/gi, '表$1')
    .trim();
}

function normalizeSections(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((section) => ({
      heading: asString(section && (section.heading || section.title), 200),
      paragraphs: Array.isArray(section && section.paragraphs)
        ? section.paragraphs.map((paragraph) => cleanSectionText(paragraph)).filter(Boolean)
        : asString(section && (section.content || section.text), 12000)
          ? [cleanSectionText(asString(section.content || section.text, 12000))]
          : [],
    }))
    .filter((section) => section.heading && section.paragraphs.length)
    .slice(0, 16);
}

function normalizeTables(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      label: asString(item && item.label, 40),
      title: asString(item && item.title, 240).replace(/^\s*表\s*\d+[:：.\s-]*/u, ''),
      caption: asString(item && (item.caption || item.note), 1200).replace(/^\s*表\s*\d+[:：.\s-]*/u, ''),
      columns: Array.isArray(item && item.columns) ? item.columns.map((column) => asString(column, 160)).filter(Boolean) : [],
      rows: Array.isArray(item && item.rows)
        ? item.rows
            .filter((row) => Array.isArray(row))
            .map((row) => row.map((cell) => asString(cell, 500)))
            .filter((row) => row.length)
        : [],
      sectionIndex: Number(item && (item.sectionIndex ?? item.section)) || null,
    }))
    .filter((item) => item.columns.length && item.rows.length);
}

function stripObjectPrefix(value, kind) {
  const prefix = kind === 'table' ? '(?:表|Table|TABLE)' : '(?:图|Figure|FIGURE|Fig\\.?)';
  return asString(value, 1600).replace(new RegExp(`^\\s*(?:${prefix}\\s*\\d+\\s*[:：.\\-]?\\s*)+`, 'i'), '');
}

function renumberReportObjects(sections, figures, tables) {
  const sortedFigures = [...(figures || [])].sort((a, b) => (Number(a.sectionIndex) || 0) - (Number(b.sectionIndex) || 0));
  const sortedTables = [...(tables || [])].sort((a, b) => (Number(a.sectionIndex) || 0) - (Number(b.sectionIndex) || 0));
  const figureMap = new Map();
  const tableMap = new Map();
  const nextFigures = sortedFigures.map((row, index) => {
    const old = String(row.label || '').match(/\d+/);
    const label = `图${index + 1}`;
    if (old) figureMap.set(old[0], label);
    return {
      ...row,
      label,
      title: stripObjectPrefix(row.title || '', 'figure'),
      caption: stripObjectPrefix(row.caption || '', 'figure'),
    };
  });
  const nextTables = sortedTables.map((row, index) => {
    const old = String(row.label || '').match(/\d+/);
    const label = `表${index + 1}`;
    if (old) tableMap.set(old[0], label);
    return {
      ...row,
      label,
      title: stripObjectPrefix(row.title || '', 'table'),
      caption: stripObjectPrefix(row.caption || '', 'table'),
    };
  });
  const replaceRefs = (text, map, kind) => {
    let value = String(text || '');
    if (!map.size) return value;
    const tokens = new Map();
    let index = 0;
    const labelPattern = kind === 'FIG' ? '(?:图|Figure|Fig\\.?)' : '(?:表|Table)';
    for (const oldNumber of [...map.keys()].sort((a, b) => b.length - a.length)) {
      const token = `@@${kind}${index}@@`;
      const pattern = new RegExp(`(${labelPattern}\\s*)${oldNumber}(?!\\d)`, 'gi');
      value = value.replace(pattern, `$1${token}`);
      tokens.set(token, map.get(oldNumber));
      index += 1;
    }
    for (const [token, replacement] of tokens) value = value.split(token).join(replacement);
    return value;
  };
  return {
    figures: nextFigures,
    tables: nextTables,
    sections: (sections || []).map((section) => ({
      ...section,
      paragraphs: (section.paragraphs || []).map((paragraph) => cleanSectionText(replaceRefs(paragraph, figureMap, 'FIG'))),
    })).map((section) => ({
      ...section,
      paragraphs: section.paragraphs.map((paragraph) => cleanSectionText(replaceRefs(paragraph, tableMap, 'TAB'))),
    })),
  };
}

export function assessEvidenceReadiness(sources, cards, extractions) {
  const analyzed = (Array.isArray(sources) ? sources : []).filter((source) => source && source.analysis);
  const cardRows = Array.isArray(cards) ? cards : [];
  const experiments = cardRows.filter((card) => card && card.kind === 'experiment');
  const evidenceRows = Array.isArray(extractions) ? extractions : [];
  const requirements = {
    analyzedSources: 12,
    cards: 24,
    experimentCards: 6,
    evidenceRows: 12,
  };
  const counts = {
    analyzedSources: analyzed.length,
    cards: cardRows.length,
    experimentCards: experiments.length,
    evidenceRows: evidenceRows.length,
  };
  if (process.env.DSH_SCISIDEBAND_SKIP_EVIDENCE_GATE === '1') {
    return { ok: true, counts, requirements, reasons: [], message: '' };
  }
  const reasons = [];
  if (counts.analyzedSources < requirements.analyzedSources) reasons.push(`已分析来源 ${counts.analyzedSources}/${requirements.analyzedSources}`);
  if (counts.cards < requirements.cards) reasons.push(`知识卡 ${counts.cards}/${requirements.cards}`);
  if (counts.experimentCards < requirements.experimentCards) reasons.push(`实验卡 ${counts.experimentCards}/${requirements.experimentCards}`);
  if (counts.evidenceRows < requirements.evidenceRows) reasons.push(`证据行 ${counts.evidenceRows}/${requirements.evidenceRows}`);
  return {
    ok: reasons.length === 0,
    counts,
    requirements,
    reasons,
    message: reasons.length ? `证据不足，暂不撰写：${reasons.join('；')}。请先检索并分析更多来源（至少达到上述数量）。` : '',
  };
}

export function repairReportContent(report) {
  const sections = normalizeSections(report && report.sections);
  const figures = normalizeFigures(report && report.figures).filter((figure) => figure.imageUrl || figure.localFile);
  const tables = normalizeTables(report && report.tables);
  const normalized = renumberReportObjects(sections, figures, tables);
  const citationMap = limitBibliographyToCitations({
    references: Array.isArray(report && report.references) ? report.references : [],
    sections: normalized.sections,
    tables: normalized.tables,
  });
  return {
    ...report,
    sections: citationMap.sections,
    figures: normalized.figures,
    tables: citationMap.tables,
    references: citationMap.references,
  };
}

/**
 * Keep a generated bibliography in the same citation-number space as the
 * manuscript. Every imported source receives a number before the writer runs,
 * but the writer normally cites only a subset. Renumber those cited entries
 * and remap bracket citations in the prose, instead of shipping a misleading
 * 200-entry bibliography whose mapping reviewers cannot reconstruct.
 */
export function limitBibliographyToCitations(report, options = {}) {
  const dropUncited = options.dropUncited !== false;
  const references = Array.isArray(report && report.references) ? report.references : [];
  const body = (Array.isArray(report && report.sections) ? report.sections : [])
    .flatMap((section) => Array.isArray(section.paragraphs) ? section.paragraphs : [])
    .join('\n');
  const cited = [...new Set([...body.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1])))]
    .filter((index) => index > 0 && index <= references.length)
    .sort((a, b) => a - b);
  if (!cited.length || !dropUncited) return { ...report };
  if (cited.length === references.length) return { ...report };
  const remap = new Map(cited.map((oldIndex, index) => [oldIndex, index + 1]));
  const replace = (text) => String(text || '').replace(/\[(\d+)\]/g, (whole, index) => {
    const next = remap.get(Number(index));
    return next ? `[${next}]` : whole;
  });
  return {
    ...report,
    sections: (Array.isArray(report.sections) ? report.sections : []).map((section) => ({
      ...section,
      paragraphs: (Array.isArray(section.paragraphs) ? section.paragraphs : []).map(replace),
    })),
    tables: (Array.isArray(report.tables) ? report.tables : []).map((table) => ({
      ...table,
      rows: (table.rows || []).map((row) => (Array.isArray(row) ? row.map(replace) : row)),
    })),
    references: cited.map((oldIndex, index) => ({
      label: `[${index + 1}]`,
      text: String(references[oldIndex - 1].text || references[oldIndex - 1].label || '').replace(/^\s*\[\d+\]\s*/u, ''),
    })),
  };
}

export function auditReport(report) {
  const errors = [];
  const warnings = [];
  const sections = Array.isArray(report && report.sections) ? report.sections : [];
  const figures = Array.isArray(report && report.figures) ? report.figures : [];
  const tables = Array.isArray(report && report.tables) ? report.tables : [];
  const body = sections.map((section) => (section.paragraphs || []).join('\n')).join('\n');
  if (!String(report && report.title || '').trim()) errors.push('缺少标题');
  if (!String(report && report.abstract || '').trim()) errors.push('缺少摘要');
  const abstract = String(report && report.abstract || '');
  if (/(?:不能判定|无法判断|证据不足|不足以回答)/.test(abstract)
    && !/(?:但|然而|实质|构念|测量传统|研究传统|技术路径|机制|差异表现为|主导路径)/.test(abstract)) {
    errors.push('摘要只有“无法判定”结论，缺少实质性中心论点');
  }
  if (!sections.length) errors.push('没有有效章节');
  const firstParagraph = String((sections[0] && sections[0].paragraphs && sections[0].paragraphs[0]) || '').trim();
  if (/^(?:现有|本文|当前)?(?:材料|语料|数据)(?:能|可以|只能|可)/.test(firstParagraph)) {
    errors.push('引言以“材料/语料/数据能回答什么”开头，偏离文章主题');
  }
  if (/答案是[：:]|会推翻本答案|本综述给出的答案是/.test(body)) {
    errors.push('正文使用答题式元话语（答案是/会推翻本答案）');
  }
  for (const figure of figures) {
    if (!figure.imageUrl && !figure.localFile) errors.push(`图 ${figure.label || '?'} 没有真实图片`);
    if (!String(figure.caption || '').trim()) warnings.push(`图 ${figure.label || '?'} 缺少图注`);
    if (!String(figure.label || '').match(/\d+/)) errors.push('图缺少编号');
  }
  for (const table of tables) {
    if (!Array.isArray(table.columns) || !table.columns.length) errors.push(`表 ${table.label || '?'} 没有列`);
    if ((table.rows || []).some((row) => row.length !== (table.columns || []).length)) {
      errors.push(`表 ${table.label || '?'} 的行列数不一致`);
    }
  }
  const citedFigures = new Set([...body.matchAll(/(?:图|Figure)\s*(\d+)/gi)].map((match) => match[1]));
  const citedTables = new Set([...body.matchAll(/(?:表|Table)\s*(\d+)/gi)].map((match) => match[1]));
  for (const figure of figures) {
    const number = String(figure.label || '').match(/\d+/)?.[0];
    if (number && !citedFigures.has(number)) errors.push(`图 ${figure.label} 未被正文引用`);
  }
  for (const table of tables) {
    const number = String(table.label || '').match(/\d+/)?.[0];
    if (number && !citedTables.has(number)) errors.push(`表 ${table.label} 未被正文引用`);
  }
  if (/图\s*图\s*\d|表\s*表\s*\d/.test(body)) errors.push('正文存在重复的图/表前缀');
  if (/\\begin\{|\\cite\{|\\ref\{/.test(body)) errors.push('正文包含裸 LaTeX 命令');
  const referenceCount = Array.isArray(report && report.references) ? report.references.length : 0;
  for (const match of body.matchAll(/\[(\d+)\]/g)) {
    if (Number(match[1]) > referenceCount) errors.push(`引用 [${match[1]}] 超出参考文献范围`);
  }
  const usedReferences = new Set([...body.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1])));
  if (referenceCount >= 8 && usedReferences.size / referenceCount < 0.25) {
    errors.push(`参考文献 ${referenceCount} 条中仅正文引用 ${usedReferences.size} 条，引用映射未建立`);
  }
  for (const section of sections) {
    if (String(section.heading || '').length > 28) warnings.push(`小标题偏长：${section.heading}`);
  }
  return {
    ok: errors.length === 0,
    errors: [...new Set(errors)].slice(0, 30),
    warnings: [...new Set(warnings)].slice(0, 20),
    checkedAt: new Date().toISOString(),
  };
}

function normalizeFigures(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      label: asString(item && item.label, 40),
      title: asString(item && item.title, 200).replace(/^\s*图\s*\d+[:：.\s-]*/u, ''),
      question: asString(item && item.question, 300),
      encoding: asString(item && item.encoding, 80),
      caption: asString(item && item.caption, 1200).replace(/^\s*图\s*\d+[:：.\s-]*/u, ''),
      imageUrl: asString(item && (item.imageUrl || item.image), 2000),
      localFile: /^[a-f0-9]{16}\.(?:png|jpe?g|webp|gif)$/i.test(asString(item && item.localFile, 500)) ? asString(item && item.localFile, 500) : '',
      sourceIndex: Number(item && item.sourceIndex) || null,
      sectionIndex: Number(item && (item.sectionIndex ?? item.section)) || null,
      role: asString(item && item.role, 300),
      takeaway: asString(item && (item.takeaway || item.interpretation), 800),
      interpretation: asString(item && item.interpretation, 1600),
      dataNeeded: asString(item && item.dataNeeded, 500),
    }))
    .filter((item) => item.title || item.caption || item.imageUrl);
}

function normalizeBranches(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      title: asString(item && (item.title || item.label), 240),
      detail: asString(item && (item.detail || item.description || item.summary), 1200),
      sourceIndexes: Array.isArray(item && item.sourceIndexes)
        ? item.sourceIndexes.map((index) => Number(index)).filter((index) => Number.isInteger(index))
        : [],
      children: normalizeBranches(item && item.children),
    }))
    .filter((item) => item.title || item.detail)
    .slice(0, 12);
}

function normalizeTimeline(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      year: asString(item && item.year, 40),
      label: asString(item && item.label, 200),
      event: asString(item && item.event, 1200),
      branches: normalizeBranches(item && item.branches),
      sourceIndexes: Array.isArray(item && item.sourceIndexes)
        ? item.sourceIndexes.map((index) => Number(index)).filter((index) => Number.isInteger(index))
        : [],
    }))
    .filter((item) => item.year || item.label || item.event);
}

function normalizeSuggestions(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      title: asString(item && item.title, 200),
      gap: asString(item && (item.gap || item.blank), 800),
      proposal: asString(item && (item.proposal || item.suggestion || item.action), 1200),
      minimalExecution: asString(item && (item.minimalExecution || item.minimal || item.execution), 1000),
    }))
    .filter((item) => item.title || item.proposal);
}

export function reportMarkdown({ title, abstract, keywords, timeline, sections, figures, tables, suggestions, references, meta }) {
  const lines = [`# ${title}`, ''];
  if (meta) lines.push(`> ${meta}`, '');
  if (abstract) lines.push('## 摘要', '', abstract, '');
  if (keywords && keywords.length) lines.push(`**关键词：** ${keywords.join('；')}`, '');
  if (timeline && timeline.length) {
    lines.push('## 时间轴', '');
    for (const item of timeline) {
      lines.push(`- **${item.year || '?'}** ${item.label || ''}：${item.event || ''}`, '');
      if (item.branches && item.branches.length) lines.push(...branchLines(item.branches, 1), '');
    }
  }
  for (const [index, section] of sections.entries()) {
    lines.push(`## ${section.heading}`, '');
    for (const paragraph of section.paragraphs) lines.push(paragraph, '');
    for (const figure of (figures || []).filter((item) => item.sectionIndex === index + 1)) {
      lines.push(`### ${figure.label || '图'} ${figure.title}`.trim(), '');
      if (figure.imageUrl) lines.push(`![${figure.caption || figure.title || 'figure'}](${figure.imageUrl})`, '');
      if (figure.caption) lines.push(`- Caption：${figure.caption}`);
      if (figure.takeaway || figure.interpretation) lines.push(`- 解释：${figure.takeaway || figure.interpretation}`);
      if (figure.dataNeeded) lines.push(`- 数据需求：${figure.dataNeeded}`);
      lines.push('');
    }
    for (const table of (tables || []).filter((item) => item.sectionIndex === index + 1)) {
      lines.push(`### ${table.label || '表'} ${table.title}`.trim(), '');
      lines.push(`| ${table.columns.join(' | ')} |`, `| ${table.columns.map(() => '---').join(' | ')} |`);
      for (const row of table.rows) lines.push(`| ${row.join(' | ')} |`);
      if (table.caption) lines.push('', `- 表注：${table.caption}`);
      lines.push('');
    }
  }
  if (suggestions && suggestions.length) {
    lines.push('## 建议', '');
    for (const item of suggestions) {
      lines.push(`### ${item.title}`, '');
      lines.push(`${item.proposal}${item.gap ? ` 空白依据：${item.gap}` : ''}${item.minimalExecution ? ` 最小执行：${item.minimalExecution}` : ''}`, '');
    }
  }
  if (references && references.length) {
    lines.push('## 参考文献', '');
    for (const reference of references) lines.push(`${reference.label} ${reference.text}`, '');
  }
  return lines.join('\n').trim();
}

function fallbackReport(task, topics, sources, extractions) {
  const analyzed = sources.filter((source) => source.analysis);
  const evidenceBySource = analyzed.map((source, index) => ({
    source,
    index: index + 1,
    rows: evidenceForSource(source, extractions),
  }));

  const allFindings = evidenceBySource.flatMap(({ source, index, rows }) => {
    const fromTable = rows
      .filter((row) => row.kind === 'finding')
      .slice(0, 3)
      .map((row) => ({ claim: row.label, evidence: row.context, quote: row.quote, index }));
    if (fromTable.length) return fromTable;
    return (source.analysis.findings || []).slice(0, 3).map((finding) => ({ ...finding, index }));
  });
  const allPoints = evidenceBySource.flatMap(({ source, index, rows }) => {
    const fromTable = rows
      .filter((row) => row.kind === 'metric')
      .slice(0, 6)
      .map((row) => ({ label: row.label, value: row.value, unit: row.unit, context: row.context, index }));
    if (fromTable.length) return fromTable;
    return (source.analysis.dataPoints || []).slice(0, 6).map((point) => ({ ...point, index }));
  });
  const allLimitations = evidenceBySource.flatMap(({ source, rows }) => {
    const fromTable = rows
      .filter((row) => row.kind === 'limitation')
      .slice(0, 2)
      .map((row) => ({ text: row.label, title: source.title }));
    const fromAnalysis = (source.analysis.limitations || []).slice(0, 2).map((text) => ({ text, title: source.title }));
    return [...fromTable, ...fromAnalysis].slice(0, 3);
  });

  const refs = analyzed.map((source, index) => ({ label: `[${index + 1}]`, text: sourceReference(source, index + 1) }));
  const objective = asString(task.objective, 3000);
  const abstracts = analyzed
    .map((source, index) => `内容 [${index + 1}]（${asString(source.title, 200) || '未命名'}）${asString(source.analysis.summary, 600)}`)
    .join('\n\n');
  const otherEvidence = (extractions || [])
    .filter((row) => row.kind === 'method' || row.kind === 'note' || !row.sourceId)
    .slice(0, 8)
    .map((row) => `${row.label}${row.value ? `：${row.value}${row.unit ? ` ${row.unit}` : ''}` : ''}${row.context ? `（${row.context}）` : ''}`);

  const sections = [
    {
      heading: '1. 引言',
      paragraphs: [
        `本研究围绕“${asString(task.title, 300)}”展开。${objective ? `研究兴趣/目的是：${objective}` : ''}`,
        task.currentState ? `已有成果/当前进展：${asString(task.currentState, 2000)}` : '',
        topics.length
          ? `为拆解这一目标，边带登记了 ${topics.length} 个题目：${topics.map((topic) => asString(topic.title, 120)).filter(Boolean).join('、')}。以下论述依据这些题目组织证据。`
          : '未预拆题目，按研究兴趣、已有成果与证据表直接组织。',
      ].filter(Boolean),
    },
    {
      heading: '2. 相关研究',
      paragraphs: abstracts ? [abstracts] : ['尚无已分析的内容。'],
    },
    {
      heading: '3. 研究方法与证据',
      paragraphs: [
        analyzed.length
          ? `本论述综合了 ${analyzed.length} 条已分析内容，采信了 ${allPoints.length} 条指标证据。内容采用的方法包括：${analyzed.flatMap((source) => source.analysis.methods || []).slice(0, 12).join('；') || '原文未明确说明'}。`
          : '尚无已分析内容，无法形成方法层面的综合。',
        allPoints.length
          ? allPoints
              .map(
                (point) =>
                  `- ${point.label}：${point.value}${point.unit ? ` ${point.unit}` : ''}${point.context ? `（${point.context}）` : ''} [${point.index}]`,
              )
              .join('\n')
          : '暂无可核查的指标证据。',
        otherEvidence.length ? `其他证据记录：${otherEvidence.join('；')}。` : '',
      ].filter(Boolean),
    },
    {
      heading: '4. 结果与讨论',
      paragraphs: allFindings.length
        ? allFindings.map((finding) => `${finding.claim} [${finding.index}]${finding.evidence ? ` 证据：${finding.evidence}` : ''}${finding.quote ? `（原文：${finding.quote}）` : ''}`)
        : ['已分析内容没有给出可引用的结论。'],
    },
    {
      heading: '5. 结论与展望',
      paragraphs: [
        analyzed.length
          ? `围绕“${asString(task.title, 200)}”，现有证据覆盖了 ${analyzed.length} 条内容。综合来看，${allFindings.slice(0, 3).map((finding) => finding.claim).join('；') || '证据仍不足以形成稳定结论'}。`
          : '当前证据不足，建议先补充科研内容并完成后台分析。',
        allLimitations.length
          ? `需要正视的局限包括：${allLimitations.map((row) => `${row.text}（${asString(row.title, 120)}）`).join('；')}。后续工作应优先补齐这些空白。`
          : '后续工作应补充更多独立来源，并对关键证据做交叉核对。',
      ],
    },
  ];

  return {
    title: `${asString(task.title, 200) || '科研项目'}：研究现状与证据综合`,
    abstract: `本报告围绕“${asString(task.title, 200)}”，整合了 ${analyzed.length} 条已分析内容与 ${allPoints.length} 条指标证据。${
      allFindings[0] ? `主要证据显示：${allFindings[0].claim}` : '现有证据尚不足以形成稳定结论。'
    }报告同时列出证据空白与局限，供后续实验设计参考。`,
    keywords: [asString(task.field, 60), '文献综述', '证据综合'].filter(Boolean),
    sections,
    references: refs,
    mode: 'fallback',
    note: '未使用模型：按证据表确定性拼装。',
  };
}

export async function composeReport(lab, task, topics, sources, extractions, focus = '', cards = [], feedback = '', reviewHistory = []) {
  const analyzed = sources.filter((source) => source.analysis);
  if (!analyzed.length) throw new Error('还没有已分析的文献：先添加科研内容并完成一次后台探索。');
  const readiness = assessEvidenceReadiness(analyzed, cards, extractions);
  if (!readiness.ok) throw new Error(readiness.message);

  const llm = service(lab, 'llm');
  if (llm) {
    try {
      const plan = await planReport(lab, task, focus, cards, analyzed);
      const result = await llmComplete(lab, { taskId: task && task.id,
        system: REPORT_SYSTEM,
        prompt: buildReportPrompt(task, topics, analyzed, extractions, focus, cards, plan, feedback, reviewHistory),
        maxTokens: 100000,
        // Preference only: llmComplete downgrades/omits it to a level the route
        // declares (many custom gateways expose only "off").
        reasoningEffort: 'low',
        timeoutMs: 300000,
      });
      const parsed = parseJsonObject(result.text);
      if (!parsed) throw new Error('模型返回的内容不是可解析的 JSON');
      const sections = normalizeSections(parsed.sections);
      if (!sections.length) throw new Error('模型没有给出有效的章节');
      let figures = normalizeFigures(parsed.figures);
      const tables = normalizeTables(parsed.tables);
      if (!figures.some((figure) => figure.imageUrl)) {
        const fallback = (cards || [])
          .filter((card) => card.kind === 'figure' && card.figure && card.figure.imageUrl)
          .slice(0, 6)
          .map((card, index) => ({
            label: `图${index + 1}`,
            title: card.title || '关键图表',
            caption: card.figure.caption || card.claim || '',
            imageUrl: card.figure.imageUrl,
            sectionIndex: Math.min(sections.length, 4),
            role: card.figure.role || '',
            takeaway: card.figure.takeaway || card.figure.interpretation || card.claim || '',
            dataNeeded: card.figure.dataNeeded || '',
          }))
          .filter((figure) => figure.imageUrl);
        if (fallback.length) figures.push(...fallback);
      }
      const bodyText = sections.map((section) => (section.paragraphs || []).join('\n')).join('\n');
      const citedFigures = new Set([...bodyText.matchAll(/(?:图|Figure)\s*(\d+)/gi)].map((match) => match[1]));
      const citedTables = new Set([...bodyText.matchAll(/(?:表|Table)\s*(\d+)/gi)].map((match) => match[1]));
      figures = figures.filter((figure) => {
        const number = String(figure.label || '').match(/(\d+)/);
        return !number || citedFigures.has(number[1]);
      });
      const keptTables = tables.filter((table) => {
        const number = String(table.label || '').match(/(\d+)/);
        return !number || citedTables.has(number[1]);
      });
      const normalizedObjects = renumberReportObjects(sections, figures, keptTables);
      const normalizedSections = normalizedObjects.sections;
      const normalizedFigures = normalizedObjects.figures;
      const normalizedTables = normalizedObjects.tables;
      const suggestions = normalizeSuggestions(parsed.suggestions);
      const revisionResponse = (Array.isArray(parsed.revisionResponse) ? parsed.revisionResponse : [])
        .map((row) => ({
          issueId: asString(row && row.issueId, 80),
          action: ['fixed', 'partially', 'rejected'].includes(row && row.action) ? row.action : 'partially',
          location: asString(row && row.location, 300),
          result: asString(row && (row.result || row.note), 1200),
        }))
        .filter((row) => row.issueId)
        .slice(0, 80);
      const timeline = normalizeTimeline(parsed.timeline).length
        ? normalizeTimeline(parsed.timeline)
        : normalizeTimeline(plan && plan.timeline);
      const title = asString(parsed.title, 300) || `${asString(task.title, 200)}：研究现状与证据综合`;
      const abstract = asString(parsed.abstract, 3000);
      const keywords = toStringArray(parsed.keywords, 8, 40);
      const citationMap = limitBibliographyToCitations({
        references: analyzed.map((source, index) => ({ label: `[${index + 1}]`, text: sourceReference(source, index + 1) })),
        sections: normalizedSections,
        tables: normalizedTables,
      });
      const finalSections = citationMap.sections;
      const finalTables = citationMap.tables;
      const references = citationMap.references;
      const meta = `由科研探索边带生成 · ${new Date().toISOString().slice(0, 10)} · 模型 ${result.model.provider}/${result.model.model} · ${analyzed.length} 篇文献`;
      return {
        title,
        abstract,
        keywords,
        timeline,
        sections: finalSections,
        figures: normalizedFigures,
        tables: finalTables,
        suggestions,
        plan,
        revisionResponse,
        references,
        markdown: reportMarkdown({ title, abstract, keywords, timeline, sections: finalSections, figures: normalizedFigures, tables: finalTables, suggestions, references, meta }),
        mode: 'model',
        model: `${result.model.provider}/${result.model.model}`,
        note: '',
      };
    } catch (error) {
      if (error.cancelled) throw error;
      const fallback = fallbackReport(task, topics, analyzed, extractions);
      fallback.note = `模型生成失败，已退回证据拼装：${String((error && error.message) || error)}`;
      fallback.markdown = reportMarkdown({
        ...fallback,
        meta: `由科研探索边带生成 · ${new Date().toISOString().slice(0, 10)} · 证据拼装模式`,
      });
      return fallback;
    }
  }

  const fallback = fallbackReport(task, topics, analyzed, extractions);
  fallback.markdown = reportMarkdown({
    ...fallback,
    meta: `由科研探索边带生成 · ${new Date().toISOString().slice(0, 10)} · 证据拼装模式`,
  });
  return fallback;
}

function normalizeSuggestion(raw, index, sources) {
  if (!raw || typeof raw !== 'object') return null;
  const title = asString(raw.title, 300);
  const question = asString(raw.question || raw.objective || raw.aim || raw.specificAim, 240);
  const hypothesis = asString(raw.hypothesis || raw.question, 320);
  if (!title && !hypothesis) return null;
  const variablesRaw = raw.variables && typeof raw.variables === 'object' && !Array.isArray(raw.variables) ? raw.variables : {};
  const approach = toStringArray(raw.approach || raw.steps || raw.methods || raw.procedure, 6, 160);
  const design = asString(raw.design || raw.protocol, 500) || approach.join('；');
  const citations = new Set();
  for (const value of Array.isArray(raw.citations) ? raw.citations : []) {
    const match = String(value).match(/\[(\d+)\]/);
    if (match) {
      const n = Number(match[1]);
      if (n >= 1 && n <= sources.length) citations.add(`[${n}]`);
    }
  }
  const evidence = (Array.isArray(raw.evidence) ? raw.evidence : [])
    .map((row) => {
      const label = asString(row && (row.label || row.title || row.source), 300);
      const quote = asString(row && (row.quote || row.evidence), 800);
      const match = label.match(/\[(\d+)\]/);
      if (match) {
        const n = Number(match[1]);
        if (n >= 1 && n <= sources.length) citations.add(`[${n}]`);
      }
      return { label, quote };
    })
    .filter((row) => row.label || row.quote)
    .slice(0, 6);
  const priority = ['high', 'medium', 'low'].includes(String(raw.priority || '').toLowerCase())
    ? String(raw.priority).toLowerCase()
    : 'medium';
  return {
    title: title || `实验建议 ${index + 1}`,
    question,
    hypothesis: hypothesis || '待验证假设（需要人工细化）',
    rationale: asString(raw.rationale || raw.reason, 260),
    approach,
    design,
    resources: asString(raw.resources || raw.resourcesNeeded || raw.constraints, 220),
    timeline: asString(raw.timeline || raw.duration, 80),
    expectedOutcome: asString(raw.expectedOutcome || raw.outcome || raw.successCriteria, 240),
    variables: {
      independent: asString(variablesRaw.independent || variablesRaw.factor || raw.independent, 300),
      dependent: asString(variablesRaw.dependent || variablesRaw.outcome || raw.dependent, 300),
      controls: asString(variablesRaw.controls || variablesRaw.control || raw.controls, 360),
    },
    readouts: toStringArray(raw.readouts || raw.measurements, 3, 160),
    risks: toStringArray(raw.risks || raw.caveats, 2, 200),
    priority,
    citations: [...citations],
    evidence,
  };
}

function buildSuggestionPrompt(task, topics, sources, extractions, count, experimentBrief) {
  const corpus = buildReportCorpus(task, topics, sources, extractions);
  return [
    corpus,
    '',
    '【用户定向问题 / 关注点】',
    experimentBrief || '用户未指定；请围绕项目研究目的，提出一个最值得优先验证的关键问题。',
    '',
    `请提出 ${count} 个互补、可执行的科研 proposal。优先围绕上面的“用户定向问题”设计；如果用户问题较宽，拆成互补的子问题。按资助申请书的结构写，但只保留一页以内的核心内容。`,
    '每条 proposal 必须包含：研究问题/目标、可证伪假设、方法与 3–4 步设计、变量与对照、读端/成功标准、资源与时间线、风险与备选、预期结果。',
    '1. 这是设计建议，不是实验执行；不要声称已经做过实验，不要编造结果或数值。',
    '2. “question”字段必须直接回应用户的定向问题；项目研究目的只作为背景，不要简单复述。',
    '3. 如果用户同时写了机器/数据/时间限制，把它们写进 resources 与 timeline；没有写就明确资源假设。',
    '4. 文字精简：每节 1–3 句或 2–4 个短条目；单条 proposal 约 300–450 中文字，避免重复背景。',
    '5. 优先填补证据空白、解决分歧、验证边界条件；区分“已有证据支持”与“待验证假设”。',
    '6. 输出严格 JSON：',
    '{',
    '  "items": [{',
    '    "title": "一句话 proposal 标题",',
    '    "question": "直接回应用户定向问题的研究问题/目标，≤60字",',
    '    "hypothesis": "可证伪假设，≤80字",',
    '    "rationale": "为什么值得做，引用 [n]，≤100字",',
    '    "approach": ["步骤1", "步骤2", "步骤3"],',
    '    "variables": {"independent": "自变量", "dependent": "因变量", "controls": "对照与混杂控制"},',
    '    "readouts": ["2-3 个主要/次要读端或成功标准"],',
    '    "resources": "需要的 GPU/数据/人员，结合用户约束，≤70字",',
    '    "timeline": "预计周期，例如 2 周 / 3 个实验批次",',
    '    "risks": ["1-2 个主要风险及备选"],',
    '    "expectedOutcome": "可观察的预期结果/决策价值，≤80字",',
    '    "priority": "high|medium|low",',
    '    "citations": ["[1]"],',
    '    "evidence": [{"label": "[1] 论文短名", "quote": "原文或摘要依据"}]',
    '  }]',
    '}',
  ].join('\n');
}

function fallbackSuggestions(task, topics, sources, extractions, count, experimentBrief) {
  const analyzed = sources.filter((source) => source.analysis);
  const findings = analyzed.flatMap((source, index) =>
    (source.analysis.findings || []).slice(0, 4).map((finding) => ({
      ...finding,
      index: index + 1,
      source,
    })),
  );
  const limitations = analyzed.flatMap((source, index) =>
    (source.analysis.limitations || []).slice(0, 3).map((text) => ({ text, index: index + 1, source })),
  );
  const baseTopics = topics.length ? topics : [{ title: task.title, question: task.objective }];
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const topic = baseTopics[i % baseTopics.length];
    const finding = findings.length ? findings[i % findings.length] : null;
    const limitation = limitations.length ? limitations[i % limitations.length] : null;
    const citation = finding ? `[${finding.index}]` : '';
    const approach = [
      '设置处理组与未处理对照，随机分配并控制批次/环境',
      `针对「${limitation ? asString(limitation.text, 100) : '关键边界条件'}」设置分层或敏感性分析`,
      '先做功效分析，再按预注册方案采集主要读端',
    ];
    items.push({
      title: `验证「${asString(topic.title, 100) || '核心假设'}」的对照实验`,
      question: asString(experimentBrief, 160) || asString(topic.question || task.objective, 160) || asString(task.title, 160),
      hypothesis: `在控制混杂因素后，${asString(topic.title, 140) || asString(task.title, 140)} 会对预先指定的主要结局产生可检测的影响。`,
      rationale: finding
        ? `已有证据：${asString(finding.claim, 160)}${citation ? ` ${citation}` : ''}`
        : '来自研究目的与已有成果的待验证假设；当前证据尚不足以给出方向性结论。',
      approach,
      design: approach.join('；'),
      resources: asString(experimentBrief, 300) || '需明确可用 GPU/数据/时间；建议先按现有资源做最小可行实验。',
      timeline: '先做 1 周预实验，再做 2–3 周主实验（按资源调整）',
      expectedOutcome: '得到主要结局的效应量、置信区间与可复现性证据，用于决定是否扩大实验。',
      variables: {
        independent: asString(topic.title, 160),
        dependent: '预先注册的主要结局指标',
        controls: '同批次样本、同环境、随机化与阴性对照',
      },
      readouts: ['主要结局的效应量与 95% 置信区间', '次要结局/安全性', '与已有报告的一致性'],
      risks: [
        limitation ? `证据边界：${asString(limitation.text, 140)}` : '现有证据不足以确定效应大小',
        '样本量与统计功效需要先做功效分析；需伦理审查与预注册',
      ],
      priority: i === 0 ? 'high' : i < 2 ? 'medium' : 'low',
      citations: citation ? [citation] : [],
      evidence: finding
        ? [{ label: `${citation} ${asString(finding.source.title, 160)}`, quote: asString(finding.quote || finding.evidence, 240) }]
        : [],
    });
  }
  return {
    items,
    mode: 'fallback',
    model: null,
    note: '未使用模型：按研究目的、已有成果、证据局限与用户资源约束生成确定性建议，需人工设计、预注册与伦理审查。',
  };
}

const EVIDENCE_REVIEWER_SYSTEM = `You are the evidence editor for a review that must answer the project's stated research question.
You have no conversation memory; judge only the supplied cards, evidence table, and sources.
Build a usable evidence base, not a summary:
- keep cards that contain a measured result, a mechanism, a boundary condition, or a direct counterexample relevant to the project question;
- classify every card as DIRECT, ADJACENT, or BACKGROUND; never present adjacent evidence as direct proof;
- merge duplicates only when claim, setting, metric, and source are compatible; never merge different denominators or experimental settings into one card;
- preserve conflicts, negative results, and missing-data flags; do not delete a card merely because a number is marked "原文未报告";
- for figures, keep real experimental images; delete only logos/icons/decorative diagrams/no-image cards;
- do not invent evidence or require experiments that are not in the corpus.
Return exactly one JSON object and no markdown fence.`;

const REVIEWER_SYSTEM = `You are an independent scientific proposal reviewer.
You have no conversation history and no memory of the user; judge only the material in this prompt.
You review whether each proposal directly answers the stated user focus, follows the required proposal structure, cites real supplied papers, avoids fabricated results, and is feasible under the stated constraints.
Be strict but fair. Return exactly one JSON object and no markdown fence.`;

function buildReviewPrompt(task, focus, items, sources) {
  const sourceList = sources
    .map((source, index) => `[${index + 1}] ${source.title || ''} (${source.year || 'n.d.'}) ${source.doi || source.url || ''}`)
    .join('\n');
  return [
    '【科研写作与审稿 skill】',
    reviewerSkills(),
    '',
    `【用户定向问题】${focus || task.objective || task.title}`,
    '',
    '【可用论文引用】',
    sourceList || '（无）',
    '',
    '【待审核 proposal】',
    JSON.stringify(items, null, 2),
    '',
    '审核标准：',
    '1. 是否直接回答用户定向问题，而不是只复述项目目的；',
    '2. 是否包含研究问题、可证伪假设、方法/步骤、变量与对照、读端、资源与时间线、风险、预期结果；',
    '3. 引用编号是否来自可用论文列表，且与 proposal 的主张相关；',
    '4. 是否编造实验结果、数值或论文结论；',
    '5. 在给定资源/时间下是否可执行，风险是否有备选；',
    '6. 是否足够精简、没有空话。',
    '',
    '返回 JSON：',
    '{"summary":"一句话总体结论","items":[{"index":0,"approved":true,"score":8.5,"issues":["需要修改的点"],"citationIssues":["引用问题"]}]}',
  ].join('\n');
}

async function reviewSuggestions(lab, task, focus, items, sources) {
  try {
    const result = await llmComplete(lab, { taskId: task && task.id,
      system: REVIEWER_SYSTEM,
      prompt: buildReviewPrompt(task, focus, items, sources),
      maxTokens: 4000,
      reasoningEffort: 'off',
      temperature: 0,
      timeoutMs: 120000,
    });
    const parsed = parseJsonObject(result.text);
    if (!parsed) throw new Error('reviewer returned non-JSON');
    const rows = Array.isArray(parsed.items) ? parsed.items : [];
    const byIndex = new Map();
    for (const row of rows) {
      const index = Number(row && row.index);
      if (!Number.isInteger(index) || index < 0 || index >= items.length) continue;
      const score = Math.max(0, Math.min(10, Number(row.score) || 0));
      byIndex.set(index, {
        approved: row.approved === true || (row.approved === undefined && score >= 6),
        score,
        issues: Array.isArray(row.issues) ? row.issues.map((value) => asString(value, 300)).filter(Boolean).slice(0, 5) : [],
        citationIssues: Array.isArray(row.citationIssues)
          ? row.citationIssues.map((value) => asString(value, 300)).filter(Boolean).slice(0, 3)
          : [],
      });
    }
    // A reply with no usable per-item verdicts is a reviewer protocol failure,
    // not an academic rejection: never turn it into "all proposals rejected".
    if (!byIndex.size) {
      return {
        items: items.map(() => ({ approved: true, score: null, issues: [], citationIssues: [] })),
        summary: asString(parsed.summary, 500),
        mode: 'unavailable',
        model: null,
        temperature: 0,
        note: 'reviewer 没有返回逐条结论，本次未过滤建议。',
      };
    }
    return {
      items: items.map((_, index) =>
        byIndex.get(index) || { approved: false, score: 0, issues: ['reviewer 未返回该条结论'], citationIssues: [] },
      ),
      summary: asString(parsed.summary, 500),
      mode: 'model',
      model: result.model ? `${result.model.provider}/${result.model.model}` : null,
      temperature: 0,
    };
  } catch (error) {
    return {
      items: items.map(() => ({ approved: true, score: null, issues: [], citationIssues: [] })),
      summary: '',
      mode: 'unavailable',
      model: null,
      temperature: 0,
      note: `reviewer 不可用，未过滤：${String((error && error.message) || error)}`,
    };
  }
}

export async function reviewArtifact(lab, task, kind, payload, focus = '') {
  const result = await llmComplete(lab, { taskId: task && task.id,
    system: EVIDENCE_REVIEWER_SYSTEM,
    prompt: [
      '【科研写作与审稿 skill】',
      reviewerSkills(),
      '',
      `【任务】${task.title || ''}`,
      `【研究目的】${task.objective || ''}`,
      `【用户定向问题】${focus || '未指定'}`,
      `【审核对象】${kind === 'report' ? '综述/报告' : '证据表 + 知识卡'}`,
      JSON.stringify(payload, null, 2),
      '',
      '审核要求：',
      '- 证据：合并重复、删除无关或弱证据、指出缺失证据；每条操作给出目标 id 和理由。',
      '- 知识卡：把 analysis 产出的卡片按主题分类；合并同一结论/同一实验的重复卡；保留来源 id 与证据出处；删除与当前研究问题无关的卡。',
      '- 报告：检查研究问题/意义、证据覆盖与缺口、引用是否全部对应真实论文、结论是否越界、可行性、预期结果。',
      '返回严格 JSON：{"approved":true,"score":8,"summary":"...","evidenceOps":[{"op":"keep|merge|delete|add","id":"...","targetId":"...","reason":"..."}],"cardOps":{"classify":[{"id":"...","theme":"...","tags":["..."]}],"merge":[{"ids":["..."],"title":"...","claim":"...","theme":"...","tags":["..."],"reason":"..."}],"delete":[{"id":"...","reason":"..."}]},"reportIssues":["..."],"citationIssues":["..."],"requiredFixes":["..."]}',
    ].join('\n'),
    maxTokens: 5000,
    reasoningEffort: 'off',
    temperature: 0,
    timeoutMs: 120000,
  });
  const parsed = parseJsonObject(result.text);
  if (!parsed) throw new Error('reviewer 返回的不是可解析 JSON');
  return {
    approved: parsed.approved === true,
    score: Math.max(0, Math.min(10, Number(parsed.score) || 0)),
    summary: asString(parsed.summary, 500),
    evidenceOps: Array.isArray(parsed.evidenceOps) ? parsed.evidenceOps.slice(0, 30) : [],
    cardOps: parsed.cardOps && typeof parsed.cardOps === 'object' ? parsed.cardOps : {},
    reportIssues: Array.isArray(parsed.reportIssues) ? parsed.reportIssues.slice(0, 10) : [],
    citationIssues: Array.isArray(parsed.citationIssues) ? parsed.citationIssues.slice(0, 10) : [],
    requiredFixes: Array.isArray(parsed.requiredFixes) ? parsed.requiredFixes.slice(0, 10) : [],
    model: result.model ? `${result.model.provider}/${result.model.model}` : null,
    temperature: 0,
    mode: 'model',
  };
}

/** Hard ceiling on the manuscript JSON handed to a reviewer (F6). */
export const REVIEWER_PAYLOAD_LIMIT = 60000;
/** How many references a reviewer sees before the list is elided. */
const REVIEWER_REFERENCE_LIMIT = 40;
/** How much of the rendered LaTeX a reviewer sees instead of the whole file. */
const REVIEWER_LATEX_PREVIEW = 2000;

/** How much of the rendered markdown a reviewer sees (G1). */
const REVIEWER_MARKDOWN_LIMIT = 8000;

function compiledStatus(report) {
  const pdf = report && report.pdf;
  if (pdf && typeof pdf === 'object' && pdf.ok === true) return 'compiled';
  if (report && report.pdfHash) return 'compiled';
  return 'not-compiled';
}

/**
 * The `latex` dimension used to be scored against the full `.tex` source, which
 * is what pushed a single reviewer request past 700k characters. The reviewer
 * only needs the shape of the document: how much there is, how many floats and
 * citations it carries, whether it compiles, and a readable opening.
 */
export function buildLatexSummary(report) {
  const latex = String((report && report.latex) || '');
  const sections = Array.isArray(report && report.sections) ? report.sections : [];
  const body = sections.map((section) => (section.paragraphs || []).join('\n')).join('\n');
  const citations = new Set();
  for (const match of body.matchAll(/\[(\d+)\]/g)) citations.add(match[1]);
  for (const match of latex.matchAll(/\\cite\{([^}]*)\}/g)) {
    for (const key of String(match[1] || '').split(',')) if (key.trim()) citations.add(key.trim());
  }
  const figures = Array.isArray(report && report.figures) ? report.figures.length : 0;
  const tables = Array.isArray(report && report.tables) ? report.tables.length : 0;
  return {
    chars: latex.length,
    figures,
    tables,
    citations: citations.size,
    referenceCount: Array.isArray(report && report.references) ? report.references.length : 0,
    compileStatus: compiledStatus(report),
    firstChars: latex.slice(0, REVIEWER_LATEX_PREVIEW),
  };
}

function compactReference(reference) {
  if (!reference || typeof reference !== 'object') return { label: '', text: asString(reference, 400) };
  return { label: asString(reference.label, 40), text: asString(reference.text, 600) };
}

/**
 * Build the reviewer payload under a hard character budget (F6).
 *
 * `sections` / `timeline` / `suggestions` carry the argument and are kept in
 * full. `latex` is replaced by a summary, and `references` is capped at 40 rows
 * with a `referenceCount`; both are elided rather than dropped so the reviewer
 * knows what it is missing. Only if the result still exceeds the budget do we
 * trim further, in the documented order: latex → references → timeline →
 * suggestions.
 */
export function buildReviewerPayload(report, options = {}) {
  const limit = Number(options.limit) > 0 ? Number(options.limit) : REVIEWER_PAYLOAD_LIMIT;
  const minimal = options.minimal === true;
  const includeMarkdown = options.includeMarkdown === true;
  const source = report || {};
  const references = Array.isArray(source.references) ? source.references : [];
  const elided = [];

  const payload = {
    title: asString(source.title, 400),
    abstract: asString(source.abstract, 6000),
    keywords: Array.isArray(source.keywords) ? source.keywords.slice(0, 12) : [],
    latexSummary: buildLatexSummary(source),
    sections: Array.isArray(source.sections) ? source.sections : [],
    figures: Array.isArray(source.figures) ? source.figures : [],
    tables: Array.isArray(source.tables) ? source.tables : [],
    revisionResponse: Array.isArray(source.revisionResponse) ? source.revisionResponse : [],
  };

  // `markdown` is the rendered whole article and can be hundreds of KB on its
  // own; it is a legacy field, so it is only sent when explicitly asked for and
  // is capped here rather than shipped whole (G1).
  if (includeMarkdown) {
    const markdown = String(source.markdown || '');
    if (markdown) {
      payload.markdown = truncate(markdown, REVIEWER_MARKDOWN_LIMIT);
      payload.markdownChars = markdown.length;
      if (markdown.length > REVIEWER_MARKDOWN_LIMIT) {
        elided.push(`markdown: 只保留前 ${REVIEWER_MARKDOWN_LIMIT} / ${markdown.length} 字符`);
      }
    }
  }

  if (!minimal) {
    payload.timeline = Array.isArray(source.timeline) ? source.timeline : [];
    payload.suggestions = Array.isArray(source.suggestions) ? source.suggestions : [];
    const kept = references.slice(0, REVIEWER_REFERENCE_LIMIT).map(compactReference);
    payload.references = kept;
    payload.referenceCount = references.length;
    if (references.length > kept.length) {
      elided.push(`references: 只列出前 ${kept.length} / ${references.length} 条，其余用 referenceCount 表示`);
    }
  } else {
    // Second retry tier (F7): argument only. The reviewer is told explicitly so
    // it can flag the missing material instead of inventing it.
    payload.referenceCount = references.length;
    elided.push('timeline/suggestions/references: 重试时被省略，只保留 title/abstract/sections/latexSummary');
  }

  const measure = () => JSON.stringify(payload).length;
  if (measure() <= limit) return { payload, elided, chars: measure() };

  // Trim order is fixed by the task brief: latex → references → timeline →
  // suggestions. Each step records an elision only when it actually removed
  // something, so the reviewer is never told about a cut that did not happen.
  const before = measure();
  if (payload.latexSummary && payload.latexSummary.firstChars) {
    payload.latexSummary = {
      ...payload.latexSummary,
      firstChars: '',
      note: 'LaTeX 全文因长度被截断，只保留统计信息。',
    };
    if (measure() < before) elided.push('latex: 只保留统计信息（chars/figures/tables/citations/compileStatus）');
  }
  if (measure() <= limit) return { payload, elided, chars: measure() };

  if (Array.isArray(payload.references) && payload.references.length > 10) {
    const total = references.length;
    payload.references = payload.references.slice(0, 10);
    replaceElision(elided, 'references', `references: 只列出前 10 / ${total} 条，其余用 referenceCount 表示`);
  }
  if (measure() <= limit) return { payload, elided, chars: measure() };

  if (Array.isArray(payload.timeline) && payload.timeline.length > 3) {
    payload.timelineCount = payload.timeline.length;
    payload.timeline = payload.timeline.slice(0, 3);
    replaceElision(elided, 'timeline', `timeline: 只保留前 3 / ${payload.timelineCount} 条`);
  }
  if (measure() <= limit) return { payload, elided, chars: measure() };

  if (Array.isArray(payload.suggestions) && payload.suggestions.length > 2) {
    payload.suggestionCount = payload.suggestions.length;
    payload.suggestions = payload.suggestions.slice(0, 2).map((item) => ({
      title: asString(item && item.title, 200),
      proposal: asString(item && (item.proposal || item.gap), 300),
    }));
    replaceElision(elided, 'suggestions', `suggestions: 只保留前 2 / ${payload.suggestionCount} 条`);
  }
  if (measure() <= limit) return { payload, elided, chars: measure() };

  // The hard cap wins over "keep sections in full": a 400k-character argument
  // cannot be shipped at all. Keep every heading and table of contents so the
  // structure is still reviewable, then share the remaining budget evenly
  // across paragraphs instead of dropping whole sections.
  payload.figures = (payload.figures || []).slice(0, 8);
  payload.tables = (payload.tables || []).slice(0, 4);
  payload.abstract = truncate(payload.abstract, 1500);
  const sectionRows = Array.isArray(payload.sections) ? payload.sections : [];
  let paragraphCount = 0;
  for (const section of sectionRows) {
    paragraphCount += Array.isArray(section && section.paragraphs) ? section.paragraphs.length : 0;
  }
  if (paragraphCount) {
    const overhead = measure() - sectionTextLength(sectionRows);
    const share = Math.max(120, Math.floor(((limit - overhead) * 0.92) / paragraphCount));
    payload.sections = sectionRows.map((section) => ({
      heading: asString(section && section.heading, 200),
      paragraphs: (Array.isArray(section && section.paragraphs) ? section.paragraphs : [])
        .map((paragraph) => truncate(String(paragraph || ''), share)),
    }));
    replaceElision(elided, 'sections', `sections: ${sectionRows.length} 节 / ${paragraphCount} 段全部保留标题，每段截断到约 ${share} 字符`);
  }
  if (measure() > limit) {
    // Still over after proportional truncation: keep headings only.
    payload.sections = sectionRows.map((section) => ({ heading: asString(section && section.heading, 200), paragraphs: [] }));
    replaceElision(elided, 'sections', 'sections: 只保留小节标题，段落因长度被省略');
  }
  return { payload, elided, chars: measure() };
}

function sectionTextLength(sections) {
  let total = 0;
  for (const section of Array.isArray(sections) ? sections : []) {
    for (const paragraph of Array.isArray(section && section.paragraphs) ? section.paragraphs : []) {
      total += String(paragraph || '').length;
    }
  }
  return total;
}

/** Keep one elision line per category: the last (most severe) one wins. */
function replaceElision(elided, key, line) {
  const prefix = `${key}:`;
  const index = elided.findIndex((row) => row.startsWith(prefix));
  if (index >= 0) elided[index] = line;
  else elided.push(line);
}

function reviewerPayloadBlock(report, options) {
  const { payload, elided, chars } = buildReviewerPayload(report, options);
  const text = [
    '【稿件】',
    ...(elided.length
      ? [
          '⚠ 以下内容因长度被截断，请基于可见部分评审并指出缺失：',
          ...elided.map((row) => `- ${row}`),
          '',
        ]
      : []),
    JSON.stringify(payload, null, 2),
    '',
    `（稿件 JSON 共 ${chars} 字符；LaTeX 已用 latexSummary 代替全文，latex 维度请依据 compileStatus、统计信息、正文公式与交叉引用评分。）`,
  ].join('\n');
  return { text, chars, elided };
}

/**
 * Assemble a reviewer prompt so the *whole request* stays under
 * `REVIEWER_PROMPT_LIMIT`. The manuscript budget is what is left after the
 * fixed scaffolding, so the ceiling holds for the real gateway request rather than
 * only for the JSON object inside it.
 */
function fitReviewerPrompt({ head, tail, report, options = {} }) {
  const fixed = [...head, ...tail].join('\n').length + 512;
  const minimal = options.minimal === true;
  const includeMarkdown = options.includeMarkdown === true;
  let budget = Math.max(2000, Math.min(REVIEWER_PAYLOAD_LIMIT, REVIEWER_PROMPT_LIMIT - fixed));
  let block = reviewerPayloadBlock(report, { limit: budget, minimal, includeMarkdown });
  let prompt = [...head, block.text, ...tail].join('\n');
  for (let guard = 0; guard < 3 && prompt.length > REVIEWER_PROMPT_LIMIT; guard += 1) {
    budget = Math.max(1500, budget - (prompt.length - REVIEWER_PROMPT_LIMIT) - 512);
    block = reviewerPayloadBlock(report, { limit: budget, minimal, includeMarkdown });
    prompt = [...head, block.text, ...tail].join('\n');
  }
  return { prompt, payloadChars: block.chars, elided: block.elided };
}

/**
 * Reviewer request ceiling (F6). The budget covers the whole user prompt, not
 * just the manuscript JSON, because that is what the gateway actually receives.
 */
export const REVIEWER_PROMPT_LIMIT = 60000;

/** Reviewer token budget and its retry escalation ceiling (F7). */
const REVIEWER_MAX_TOKENS = 32000;
const REVIEWER_MAX_TOKENS_CEILING = 96000;
/** The single-reviewer audit is a lighter call than a full three-reviewer pass. */
const REVIEWER_AUDIT_MAX_TOKENS = 5000;
const REVIEWER_TIMEOUT_DEFAULT = 300000;
const REVIEWER_TIMEOUT_MIN = 60000;
const REVIEWER_TIMEOUT_MAX = 900000;

/**
 * Reviewer timeout (F7): 300s by default, overridable through
 * `DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS` and clamped to 60s–900s so a typo can
 * neither disable the timeout nor make a single review run for hours.
 */
export function reviewerTimeoutMs() {
  const raw = Number(process.env.DSH_SCISIDEBAND_REVIEWER_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.max(REVIEWER_TIMEOUT_MIN, Math.min(REVIEWER_TIMEOUT_MAX, Math.round(raw)));
  }
  return REVIEWER_TIMEOUT_DEFAULT;
}

function escalatedTokens(maxTokens) {
  return Math.min(REVIEWER_MAX_TOKENS_CEILING, Math.round(maxTokens * 1.5));
}

export async function reviewWriterDraftAs(lab, task, report, focus = '', reviewerIndex = 1, options = {}) {
  const role = REVIEWER_ROLES[Math.max(0, Math.min(REVIEWER_ROLES.length - 1, reviewerIndex - 1))];
  const maxAttempts = Math.max(1, Math.min(3, Number(options.attempts) || 3));
  const startTier = Math.max(0, Math.min(2, Number(options.tier) || 0));
  const timeoutMs = reviewerTimeoutMs();
  let result = null;
  let parsed = null;
  let lastError = null;
  let maxTokens = REVIEWER_MAX_TOKENS;
  let tier = startTier;
  let assembleChars = 0;
  let elidedSections = [];

  const head = [
    '【Reviewer role】',
    `Reviewer ${reviewerIndex}: ${role.name}`,
    `Focus: ${role.focus}`,
    '',
    '【科研论文审稿 skill】',
    reviewerSkills(),
    '',
    `【研究目的】${task.objective || ''}`,
    `【定向问题】${focus || '未指定'}`,
    '',
    '【作者 Point-by-Point Response】（只用于核查修改，不得因回复而直接给分；必须对照当前稿件验证）',
    JSON.stringify(report.revisionResponse || [], null, 2),
    '',
  ];
  const tail = [
    '',
    'Review independently. Six dimensions (0–10):',
    '- review: whether the review is built around one research question; taxonomy is explanatory; literature coverage and technical comparison are adequate; claims are supported;',
    '- figures: whether figures/tables explain architecture, taxonomy, evolution, comparison, or gaps; whether they are cited and readable; empty/fake tables-in-figures are disqualifying;',
    '- exploration: originality of the review frame, cross-path connections, contradictions and gaps, and whether it opens a defensible research agenda;',
    '- feasibility: whether future directions give concrete problems, limitations of current methods, proposed path, testable hypothesis, experimental design, and metrics;',
    '- writing: narrative progression, section-level argument, abstract thesis, paragraph clarity, and absence of template/signposted prose;',
    '- latex: compileability, citation correctness, figure/table numbering and cross-references, symbol/abbreviation consistency, and academic presentation.',
    '',
    'Scoring anchors: 1–3 severe, 4–5 major, 6 basic but insufficient, 7 publishable, 8 strong, 9 excellent, 10 field benchmark.',
    'The program, not the reviewer, applies the final acceptance gate: all six dimensions ≥ 7 and overall ≥ 8 from all three reviewers, plus no fundamental reject.',
    'Recommendation: accept / rebuttal / reject. Use reject only for a fundamental scientific error, invalid research frame, or systematic citation fraud that cannot be fixed locally.',
    'For every major concern provide: location, problem, evidence, requiredChange, priority (P0/P1/P2). Also list minor concerns and missing research opportunities.',
  ];
  const retryHint = '上一次输出不是可解析 JSON。这次只输出一个 JSON 对象，不要 Markdown、不要解释。';
  const schema = '返回严格 JSON：';
  const schemaBody = '{"reviewer":1,"role":"Technical & Scientific Rigor","overallAssessment":{"overallScore":8.1,"recommendation":"accept|rebuttal|reject","summary":"总体评价"},"scores":{"review":8,"figures":7,"exploration":8,"feasibility":7,"writing":8,"latex":7,"overall":8.1},"dimensionNotes":{"review":"理由","figures":"理由","exploration":"理由","feasibility":"理由","writing":"理由","latex":"理由"},"majorConcerns":[{"location":"§3 p2 / 图2","problem":"问题","evidence":"证据/缺失内容","requiredChange":"必须修改什么","priority":"P0|P1|P2"}],"minorConcerns":["..."],"missingResearchOpportunities":["..."],"finalRecommendation":"当前版本为什么不能达到发表标准，以及下一轮必须满足什么"}';

  const composePrompt = (slim, retrying) =>
    fitReviewerPrompt({
      head,
      tail: [...tail, retrying ? retryHint : '', schema, schemaBody].filter(Boolean),
      report,
      options: { minimal: slim },
    });

  const attemptedShapes = new Set();
  for (let attempt = 1; attempt <= maxAttempts && !parsed; attempt += 1) {
    // A retry that changes nothing about the request (same payload tier, same
    // token budget) cannot produce a different outcome; stop instead of paying
    // another full timeout for it.
    const shape = `${tier}:${maxTokens}`;
    if (attemptedShapes.has(shape)) break;
    attemptedShapes.add(shape);
    const assembled = composePrompt(tier >= 2, attempt > 1);
    assembleChars = assembled.payloadChars;
    elidedSections = assembled.elided;
    try {
      result = await llmComplete(lab, { taskId: task && task.id,
        system: `You are Reviewer #${reviewerIndex}, responsible for ${role.name}: ${role.focus}.
You are an independent senior reviewer for a high-level review/survey paper. You have no conversation memory and must not assume, infer, or reference another reviewer's score or opinion. Judge only the manuscript, the author's point-by-point response, and the supplied evidence context.
Do not demand data that the supplied corpus does not contain. Ask for narrowing, explicit uncertainty, or removal of unsupported claims instead of invented results.
Be strict, fair, and specific. Every deduction must point to a concrete section, paragraph, figure, table, citation, or missing item.
Return exactly one JSON object and no markdown fence or commentary.`,
        prompt: assembled.prompt,
        maxTokens,
        reasoningEffort: reviewReasoningEffort(lab),
        temperature: 0,
        timeoutMs,
        retryMaxTokens: false,
      });
      parsed = parseJsonObject(result.text);
      if (!parsed) lastError = new Error(`writer reviewer #${reviewerIndex} 返回的不是可解析 JSON`);
    } catch (error) {
      if (error.cancelled) throw error;
      lastError = error;
      // Only transport failures (timeout, abort, empty or max-tokens reply) are
      // retried; a real programming error must surface instead of burning the
      // attempts. `aborted` is what our own timeout produces, and a timeout is a
      // size problem: slim the payload immediately instead of spending a round
      // on a bigger output budget. `max-tokens` is the opposite — the model
      // needed more room to finish — so raise the budget first (×1.5, capped at
      // 32000) and slim the payload only if that fails too. Once the payload is
      // already slim, the only lever left is the output budget.
      if (!error || !error.retryable) throw error;
      if (error.transport === 'aborted' || error.transport === 'timeout') {
        if (tier < 2) tier = 2;
        else maxTokens = escalatedTokens(maxTokens);
      } else {
        maxTokens = escalatedTokens(maxTokens);
        tier = Math.min(2, tier + 1);
      }
    }
  }
  if (!parsed) throw lastError || new Error(`writer reviewer #${reviewerIndex} 没有返回可解析 JSON`);
  const scores = parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {};
  const overallAssessment = parsed.overallAssessment && typeof parsed.overallAssessment === 'object' ? parsed.overallAssessment : {};
  const score = (key) => Math.max(0, Math.min(10, Number(scores[key] ?? (key === 'overall' ? overallAssessment.overallScore : undefined)) || 0));
  const notes = parsed.dimensionNotes && typeof parsed.dimensionNotes === 'object' ? parsed.dimensionNotes : {};
  const dimensionNotes = {};
  for (const key of REVIEW_DIMENSIONS) dimensionNotes[key] = asString(notes[key], 400);
  const rawDecision = String(overallAssessment.recommendation || parsed.decision || '').toLowerCase();
  const decision = ['accept', 'rebuttal', 'reject'].includes(rawDecision) ? rawDecision : 'rebuttal';
  const normalizeConcern = (row) => ({
    location: asString(row && row.location, 300),
    problem: asString(row && (row.problem || row.issue || row.text), 1200),
    evidence: asString(row && (row.evidence || row.quote), 800),
    requiredChange: asString(row && (row.requiredChange || row.fix || row.action), 800),
    priority: ['P0', 'P1', 'P2'].includes(row && row.priority) ? row.priority : 'P1',
  });
  const majorConcerns = (Array.isArray(parsed.majorConcerns) ? parsed.majorConcerns : Array.isArray(parsed.issues) ? parsed.issues : [])
    .map((row) => (typeof row === 'string' ? normalizeConcern({ problem: row }) : normalizeConcern(row)))
    .filter((row) => row.problem)
    .slice(0, 16);
  const minorConcerns = (Array.isArray(parsed.minorConcerns) ? parsed.minorConcerns : [])
    .map((value) => asString(value, 500))
    .filter(Boolean)
    .slice(0, 16);
  const missingResearchOpportunities = (Array.isArray(parsed.missingResearchOpportunities) ? parsed.missingResearchOpportunities : Array.isArray(parsed.suggestions) ? parsed.suggestions : [])
    .map((value) => asString(value, 800))
    .filter(Boolean)
    .slice(0, 12);
  return {
    reviewer: reviewerIndex,
    role: role.name,
    reviewerRole: role.focus,
    scores: {
      review: score('review'),
      figures: score('figures'),
      exploration: score('exploration'),
      feasibility: score('feasibility'),
      writing: score('writing'),
      latex: score('latex'),
      overall: score('overall'),
    },
    dimensionNotes,
    overallAssessment: {
      overallScore: score('overall'),
      recommendation: decision,
      summary: asString(overallAssessment.summary || parsed.reason, 1200),
    },
    decision,
    majorConcerns,
    minorConcerns,
    missingResearchOpportunities,
    finalRecommendation: asString(parsed.finalRecommendation || parsed.reason, 1200),
    reason: asString(overallAssessment.summary || parsed.reason, 1200),
    issues: majorConcerns.map((row) => `${row.location ? `[${row.location}] ` : ''}${row.problem}`),
    suggestions: majorConcerns.map((row) => row.requiredChange).filter(Boolean),
    threshold: { accept: 'all six dimensions >= 7 and overall >= 8 from all three reviewers', rebuttal: 'otherwise', reject: 'fundamental defect only' },
    model: result && result.model ? `${result.model.provider}/${result.model.model}` : null,
    // Diagnostics (F6/F7): exactly what the reviewer was asked with.
    promptChars: result ? result.promptChars : 0,
    payloadChars: assembleChars,
    maxTokens: result ? result.maxTokens : maxTokens,
    truncated: elidedSections.length > 0,
    mode: 'model',
  };
}

export function evaluateReviewGate(reviews, qa = { ok: true }) {
  const allRows = Array.isArray(reviews) ? reviews : [];
  const rows = allRows.filter((row) => row.decision !== 'abstain');
  const valid = rows.filter((row) => row.scores && REVIEW_DIMENSIONS.every((key) => Number.isFinite(Number(row.scores[key]))));
  const reviewerIds = [...new Set(valid.map((row) => Number(row.reviewer)))].sort((a, b) => a - b);
  const uniqueReviewers = reviewerIds.length === 3 && reviewerIds[0] === 1 && reviewerIds[1] === 2 && reviewerIds[2] === 3;
  const reviewerPass = valid.map((row) => ({
    reviewer: row.reviewer,
    overall: Number(row.scores.overall) || 0,
    minDimension: Math.min(...REVIEW_DIMENSIONS.map((key) => Number(row.scores[key]) || 0)),
    allDimensions: REVIEW_DIMENSIONS.every((key) => Number(row.scores[key]) >= 7),
    overallPass: Number(row.scores.overall) >= 8,
    recommendation: row.decision,
  }));
  const allDimensions = uniqueReviewers && reviewerPass.every((row) => row.allDimensions);
  const allOverall = uniqueReviewers && reviewerPass.every((row) => row.overallPass);
  const hasReject = rows.some((row) => row.decision === 'reject');
  const hasUnavailable = allRows.some((row) => row.reviewerError || row.decision === 'abstain');
  const hasNonAccept = rows.some((row) => row.decision !== 'accept');
  const majorConcerns = rows.flatMap((row) => row.majorConcerns || []);
  const hasBlockingMajor = majorConcerns.some((concern) => concern.priority === 'P0' || concern.priority === 'P1');
  const missingFields = majorConcerns.some((concern) => !concern.location || !concern.evidence || !concern.requiredChange);
  const accepted = Boolean(
    qa && qa.ok
    && uniqueReviewers
    && reviewerPass.length === 3
    && allDimensions
    && allOverall
    && !hasReject
    && !hasUnavailable
    && !hasNonAccept
    && !hasBlockingMajor
    && !missingFields,
  );
  const decision = hasReject ? 'reject' : hasUnavailable ? 'needs_human' : accepted ? 'accept' : 'rebuttal';
  return {
    decision,
    tie: false,
    accept: accepted ? 3 : 0,
    reject: rows.filter((row) => row.decision === 'reject').length,
    counts: {
      accept: rows.filter((row) => row.decision === 'accept').length,
      rebuttal: rows.filter((row) => row.decision === 'rebuttal').length,
      reject: rows.filter((row) => row.decision === 'reject').length,
      // H2: `rows` has already dropped every abstain, so counting there could
      // never report a single unavailable reviewer. Count the full panel.
      needsHuman: allRows.filter((row) => row.reviewerError || row.decision === 'abstain').length,
    },
    average: {
      review: averageOf(rows, 'review'),
      figures: averageOf(rows, 'figures'),
      exploration: averageOf(rows, 'exploration'),
      feasibility: averageOf(rows, 'feasibility'),
      writing: averageOf(rows, 'writing'),
      latex: averageOf(rows, 'latex'),
      overall: averageOf(rows, 'overall'),
    },
    reviewerPass,
    gate: {
      accepted,
      allDimensions,
      allOverall,
      noReject: !hasReject,
      blockingP0: majorConcerns.some((concern) => concern.priority === 'P0'),
      blockingMajor: hasBlockingMajor,
      missingFields,
      reviewerIds,
      uniqueReviewers,
      hasUnavailable,
      validReviewers: valid.length,
      requiredReviewers: 3,
      qaOk: Boolean(qa && qa.ok),
      minDimension: reviewerPass.length ? Math.min(...reviewerPass.map((row) => row.minDimension)) : 0,
    },
    reasons: rows.map((row) => ({ reviewer: row.reviewer, decision: row.decision, reason: row.overallAssessment ? row.overallAssessment.summary : row.reason })),
    feedback: rows.flatMap((row) => (row.majorConcerns || []).flatMap((concern) => [concern.problem, concern.requiredChange].filter(Boolean))).filter(Boolean).join('\n'),
  };
}

function averageOf(rows, key) {
  const values = rows.map((row) => Number(row.scores && row.scores[key]) || 0).filter((value) => value > 0);
  return values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)) : 0;
}

export function arbitrateReviews(reviews, qa = { ok: true }) {
  return evaluateReviewGate(reviews, qa);
}

export async function synthesizeRevisionPlan(lab, task, report, focus, reviews, history = [], previousLedger = []) {
  const system = `You are the handling reviewer for a top-conference review article. You do not write the manuscript. Your job is to turn three independent Reviewer reports into ONE revision plan for the writer.
You have no conversation memory; use only the supplied manuscript, reviews, prior ledger, and project question.
Rules:
- Link every prior issue to this round: mark it RESOLVED only when the current manuscript visibly addresses it; otherwise keep it CARRIED.
- Add NEW issues only when they appear in this round's reviews. Do not invent requirements or demand data absent from the corpus.
- De-duplicate overlapping comments; prioritize blocking issues (evidence validity, unsupported claims, broken tables/figures/citations/LaTeX) before style.
- Preserve the exact numeric/evidence constraints in the review; never weaken them into vague advice.
- The writerBrief must be a self-contained ordered revision brief: what changed, what remains, what to do next. It must explicitly say which prior IDs are resolved and which are carried.
Return exactly one JSON object and no markdown fence.`;
  const compactHistory = (history || []).slice(-4).map((round) => ({
    round: round.round,
    decision: round.decision || (round.arbitration && round.arbitration.decision),
    average: round.arbitration && round.arbitration.average,
    issues: (round.reviews || []).flatMap((review) => review.issues || []).slice(0, 12),
  }));
  try {
    const result = await llmComplete(lab, { taskId: task && task.id,
      system,
      prompt: [
        `【项目问题】${task.objective || focus || task.title || ''}`,
        `【定向问题】${focus || '未指定'}`,
        '',
        '【上一轮建议台账（必须逐条给出 resolved/carried）】',
        JSON.stringify(previousLedger || [], null, 2),
        '',
        '【最近几轮摘要】',
        JSON.stringify(compactHistory, null, 2),
        '',
        '【本轮三位 Reviewer 报告】',
        JSON.stringify(reviews, null, 2),
        '',
        '【当前稿件结构】',
        JSON.stringify({
          title: report.title,
          abstract: report.abstract,
          sections: report.sections,
          tables: report.tables,
          figures: report.figures,
          qa: report.qa,
        }, null, 2),
        '',
        '返回严格 JSON：',
        '{"summary":"本轮整合结论","resolved":[{"id":"R1-01","reason":"..."}],"carried":[{"id":"R1-02","text":"...","priority":"blocking|major|minor"}],"new":[{"text":"...","priority":"blocking|major|minor"}],"writerBrief":"给 writer 的完整修订 brief，含 resolved/carried/new 与优先级","ledger":[{"id":"R1-01","text":"...","sourceRound":1,"status":"resolved|carried","priority":"blocking|major|minor"}]}',
      ].join('\n'),
      maxTokens: 12000,
      reasoningEffort: 'off',
      temperature: 0,
      timeoutMs: 180000,
    });
    const parsed = parseJsonObject(result.text);
    if (!parsed) throw new Error('review synthesizer 返回的不是可解析 JSON');
    const ledger = (Array.isArray(parsed.ledger) ? parsed.ledger : [])
      .map((row) => ({
        id: asString(row && row.id, 80),
        text: asString(row && row.text, 1200),
        sourceRound: Number(row && row.sourceRound) || null,
        status: row && row.status === 'resolved' ? 'resolved' : 'carried',
        priority: ['blocking', 'major', 'minor'].includes(row && row.priority) ? row.priority : 'major',
      }))
      .filter((row) => row.text);
    const writerBrief = asString(parsed.writerBrief, 12000) || arbitrationFallbackBrief(reviews, previousLedger);
    return {
      summary: asString(parsed.summary, 1200),
      resolved: Array.isArray(parsed.resolved) ? parsed.resolved : [],
      carried: Array.isArray(parsed.carried) ? parsed.carried : [],
      new: Array.isArray(parsed.new) ? parsed.new : [],
      writerBrief,
      ledger,
      mode: 'model',
    };
  } catch (error) {
    return {
      summary: '整合评审不可用，退回按本轮评审意见修改。',
      resolved: [],
      carried: previousLedger || [],
      new: [],
      writerBrief: arbitrationFallbackBrief(reviews, previousLedger),
      ledger: previousLedger || [],
      mode: 'fallback',
      note: String((error && error.message) || error),
    };
  }
}

function arbitrationFallbackBrief(reviews, previousLedger = []) {
  const carried = (previousLedger || []).filter((row) => row.status !== 'resolved');
  return [
    '【上一轮仍未解决项】',
    ...carried.map((row) => `- ${row.id || ''} ${row.text}`),
    '【本轮评审意见】',
    ...(reviews || []).flatMap((review) => [
      `Reviewer ${review.reviewer} (${review.decision})：${review.reason || ''}`,
      ...(review.issues || []),
      ...(review.suggestions || []),
    ]),
  ].filter(Boolean).join('\n');
}

export async function selfReviewDraft(lab, task, report, qa) {
  if (qa && qa.ok === false) {
    return { ready: false, scores: null, issues: qa.errors || [], summary: '格式 QA 未通过，Writer 自审不通过。', mode: 'qa' };
  }
  try {
    const result = await llmComplete(lab, { taskId: task && task.id,
      system: 'You are the author completing a mandatory self-review before submitting a review article. Be skeptical of your own draft. Check the six dimensions below and return one JSON object only.',
      prompt: [
        '【科研综述写作 skill】',
        writerSkills(),
        '',
        `【研究目的】${task.objective || ''}`,
        `【稿件】${JSON.stringify({
          title: report.title,
          abstract: report.abstract,
          sections: report.sections,
          figures: report.figures,
          tables: report.tables,
          suggestions: report.suggestions,
          latex: report.latex,
        }, null, 2)}`,
        '',
        '逐项自审 0–10 分：review（问题/分类/覆盖/证据）、figures（图表解释力/引用/可读性）、exploration（原创性/联系/空白）、feasibility（研究方向的可执行性/假设/实验/指标）、writing（叙事/论点/语言）、latex（编译/引用/编号/符号）。',
        '不要用篇幅、引用数量或图表数量代替深度；不要给自己虚构分数。',
        '返回 JSON：',
        '{"scores":{"review":8,"figures":7,"exploration":8,"feasibility":7,"writing":8,"latex":8,"overall":8},"issues":[{"dimension":"figures","problem":"...","fix":"..."}],"summary":"一句话自审结论"}',
      ].join('\n'),
      maxTokens: 24000,
      reasoningEffort: reviewReasoningEffort(lab),
      temperature: 0,
      timeoutMs: 180000,
    });
    const parsed = parseJsonObject(result.text);
    if (!parsed) throw new Error('self-review returned non-JSON');
    const scores = parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {};
    const score = (key) => Math.max(0, Math.min(10, Number(scores[key]) || 0));
    const dimensions = REVIEW_DIMENSIONS.map((key) => score(key));
    const overall = score('overall');
    const issues = (Array.isArray(parsed.issues) ? parsed.issues : [])
      .map((row) => (typeof row === 'string'
        ? { dimension: '', problem: asString(row, 500), fix: '' }
        : { dimension: asString(row && row.dimension, 40), problem: asString(row && row.problem, 500), fix: asString(row && row.fix, 500) }))
      .filter((row) => row.problem)
      .slice(0, 12);
    return {
      ready: dimensions.every((value) => value >= 7) && overall >= 8 && issues.length === 0,
      scores: {
        review: score('review'),
        figures: score('figures'),
        exploration: score('exploration'),
        feasibility: score('feasibility'),
        writing: score('writing'),
        latex: score('latex'),
        overall,
      },
      issues,
      summary: asString(parsed.summary, 800),
      mode: 'model',
    };
  } catch (error) {
    return { ready: false, scores: null, issues: [{ dimension: 'review', problem: `自审模型不可用：${String((error && error.message) || error)}`, fix: '重试 Self-Review 或检查模型连接' }], summary: 'Self-Review 未能完成，禁止提交给 Reviewer。', mode: 'fallback' };
  }
}

/**
 * Single-reviewer audit of the manuscript, used by the pipeline's `writer-review`
 * stage and by `report.review`.
 *
 * It is a reviewer call like any other, so it shares the F6 payload budget and
 * the F7 retry ladder: the manuscript is slimmed through `buildReviewerPayload`
 * (including `markdown`, which is the rendered whole article), the timeout comes
 * from `reviewerTimeoutMs()`, and a `max-tokens` / timeout reply is retried once
 * with a bigger output budget before it is reported as a failure (G1).
 */
export async function reviewWriterDraft(lab, task, report, focus = '', options = {}) {
  const maxAttempts = Math.max(1, Math.min(3, Number(options.attempts) || 2));
  const timeoutMs = reviewerTimeoutMs();
  const system =
    'You are a senior journal reviewer for a research article. You have no conversation memory; judge only the manuscript and supplied context. Be strict about evidence, citations, novelty, and academic writing.';

  const head = [
    '【科研论文审稿 skill】',
    reviewerSkills(),
    '',
    `【研究目的】${task.objective || ''}`,
    `【定向问题】${focus || '未指定'}`,
    '',
  ];
  const tail = [
    '',
    '按科研论文标准审核：',
    '1. 研究问题、贡献与意义是否清楚且不夸大；',
    '2. 相关工作与证据是否覆盖，是否存在只引不用；',
    '3. 方法、实验设计、变量/读端、可行性是否自洽；',
    '4. 每个引用是否对应真实论文，结论是否超出证据；',
    '5. 结构、论证、段落衔接、术语与可读性是否达到投稿水平；',
    '6. 局限性、失败模式与伦理/安全边界是否交代。',
    '返回严格 JSON：{"approved":true,"score":8,"summary":"...","issues":["..."],"citationIssues":["..."],"requiredFixes":["..."],"publishable":false}',
  ];

  let result = null;
  let parsed = null;
  let lastError = null;
  let maxTokens = REVIEWER_AUDIT_MAX_TOKENS;
  let tier = 0;
  const attemptedShapes = new Set();

  for (let attempt = 1; attempt <= maxAttempts && !parsed; attempt += 1) {
    const shape = `${tier}:${maxTokens}`;
    if (attemptedShapes.has(shape)) break;
    attemptedShapes.add(shape);
    const assembled = fitReviewerPrompt({
      head,
      tail,
      report,
      options: { minimal: tier >= 2, includeMarkdown: true },
    });
    try {
      result = await llmComplete(lab, { taskId: task && task.id,
        system,
        prompt: assembled.prompt,
        maxTokens,
        reasoningEffort: reviewReasoningEffort(lab),
        temperature: 0,
        timeoutMs,
        retryMaxTokens: false,
      });
      parsed = parseJsonObject(result.text);
      if (!parsed) lastError = new Error('writer reviewer 返回的不是可解析 JSON');
    } catch (error) {
      lastError = error;
      if (!error || !error.retryable) throw error;
      // Same ladder as the three-reviewer path: a timeout is a size problem, a
      // max-tokens reply is a budget problem.
      if (error.transport === 'aborted' || error.transport === 'timeout') {
        if (tier < 2) tier = 2;
        else maxTokens = escalatedTokens(maxTokens);
      } else {
        maxTokens = escalatedTokens(maxTokens);
        tier = Math.min(2, tier + 1);
      }
    }
  }
  if (!parsed) throw lastError || new Error('writer reviewer 返回的不是可解析 JSON');
  return {
    approved: parsed.approved === true,
    score: Math.max(0, Math.min(10, Number(parsed.score) || 0)),
    summary: asString(parsed.summary, 500),
    issues: Array.isArray(parsed.issues) ? parsed.issues.slice(0, 10) : [],
    citationIssues: Array.isArray(parsed.citationIssues) ? parsed.citationIssues.slice(0, 10) : [],
    requiredFixes: Array.isArray(parsed.requiredFixes) ? parsed.requiredFixes.slice(0, 10) : [],
    publishable: parsed.publishable === true,
    model: result && result.model ? `${result.model.provider}/${result.model.model}` : null,
    // Diagnostics: the audit request is subject to the same 60k ceiling (G1).
    promptChars: result ? result.promptChars : 0,
    maxTokens: result ? result.maxTokens : maxTokens,
    temperature: 0,
    mode: 'model',
  };
}

export async function reviewFigureCards(lab, task, cards, focus = '') {
  const payload = (cards || []).map((card) => ({
    id: card.id,
    kind: card.kind,
    title: card.title,
    claim: card.claim,
    theme: card.theme,
    sourceTitle: card.sourceTitle,
    imageUrl: card.figure && card.figure.imageUrl,
    caption: card.figure && card.figure.caption,
    interpretation: card.figure && card.figure.interpretation,
    dataNeeded: card.figure && card.figure.dataNeeded,
  }));
  const result = await llmComplete(lab, { taskId: task && task.id,
    system:
      'You are the figure editor of a top-conference review. You have no conversation memory. Keep figures only when they carry measured evidence or explain a mechanism central to the project question. Delete logos, icons, headers, decorative screenshots, generic architecture diagrams, and near-duplicates. Keep real experimental images even if some metadata is missing; do not invent a plot or delete a figure solely because a caption is incomplete. Return strictly one JSON object.',
    prompt: [
      `【研究目的】${task.objective || ''}`,
      `【定向问题】${focus || task.experimentBrief || task.title || ''}`,
      '',
      '【候选图表】',
      JSON.stringify(payload, null, 2),
      '',
      '审核规则：',
      '1. 删除 logo、图标、页眉页脚、装饰性截图、与主题无关的通用架构图。',
      '2. 同一实验/同一结论的重复图只保留信息量最高的一张。',
      '3. 保留能支撑或反驳当前论点的实验图、结果图、关键机制图；只要 imageUrl 是真实实验图就优先保留，宁可少删，不要删掉真实结果图。',
      '4. 每张保留图必须指定 theme、它在文章中的 role（例如“支撑位宽非单调”“说明误差放大机制”），以及一句 takeaway。',
      '5. 不要因为图好看而保留；没有数值/机制/对照信息的图优先删除。',
      '返回严格 JSON：',
      '{"summary":"...","keep":[{"id":"...","theme":"...","role":"...","takeaway":"..."}],"delete":[{"id":"...","reason":"..."}],"merge":[{"ids":["..."],"theme":"...","role":"...","takeaway":"..."}]}',
    ].join('\n'),
    maxTokens: 12000,
    reasoningEffort: 'off',
    temperature: 0,
    timeoutMs: 180000,
  });
  const parsed = parseJsonObject(result.text);
  if (!parsed) throw new Error('figure reviewer 返回的不是可解析 JSON');
  const norm = (row) => ({
    id: asString(row && row.id, 80),
    theme: asString(row && row.theme, 160),
    role: asString(row && row.role, 300),
    takeaway: asString(row && row.takeaway, 600),
    reason: asString(row && row.reason, 500),
  });
  return {
    summary: asString(parsed.summary, 800),
    keep: (Array.isArray(parsed.keep) ? parsed.keep : []).map(norm).filter((row) => row.id),
    delete: (Array.isArray(parsed.delete) ? parsed.delete : []).map(norm).filter((row) => row.id),
    merge: (Array.isArray(parsed.merge) ? parsed.merge : [])
      .map((row) => ({
        ids: Array.isArray(row && row.ids) ? row.ids.map((id) => asString(id, 80)).filter(Boolean) : [],
        theme: asString(row && row.theme, 160),
        role: asString(row && row.role, 300),
        takeaway: asString(row && row.takeaway, 600),
      }))
      .filter((row) => row.ids.length >= 2),
    model: result.model ? `${result.model.provider}/${result.model.model}` : null,
    mode: 'model',
  };
}

export function agentBlueprint() {
  return [
    {
      id: 'router',
      name: 'Router',
      kind: 'orchestrator',
      system: '',
      context: ['任务设置：autoScan、scanHours、channels', '上一轮 router 状态、未处理来源数、pipeline 锁'],
      output: '决定是否触发 grabber / analysis / evidence reviewer；不做模型写作。',
      note: '无对话模型 system prompt，纯调度逻辑。',
    },
    {
      id: 'grabber',
      name: 'Grabber',
      kind: 'tool',
      system: '',
      context: ['项目 objective、channels、perProvider、minSimilarity', '已有来源的 DOI/标题/URL 去重集合'],
      output: 'arXiv / OpenAlex / Crossref / Europe PMC / DOAJ / Semantic Scholar 候选来源。',
      note: '无对话模型 system prompt；检索与引用扩散由 provider API 完成。',
    },
    {
      id: 'analysis',
      name: 'Analysis',
      kind: 'model',
      system: ANALYSIS_SYSTEM,
      skills: [],
      context: [
        '任务标题、objective、field',
        '单篇来源的标题、作者、年份、venue、URL/DOI',
        '摘要与可用全文；不含其他项目的卡片',
        '输出 schema：problem / method / findings / critique / keyFormulas / dataPoints',
      ],
      output: '单篇论文的结构化分析 + 长期知识卡候选。',
      temperature: 0,
    },
    {
      id: 'evidence',
      name: 'Evidence Reviewer',
      kind: 'model',
      system: EVIDENCE_REVIEWER_SYSTEM,
      skills: REVIEW_SKILLS.map(([id]) => id),
      context: [
        '当前任务 objective / focus',
        '证据表与全部知识卡（id、claim、theme、sourceId）',
        '来源清单与编号；图卡审核使用 imageUrl、caption、interpretation',
        '审核动作 schema：classify / merge / delete，以及 figure keep/merge/delete',
      ],
      output: '卡片去重、分类、删除；图卡保留/合并/删除；更新 knowledgeReviewedAt。',
      temperature: 0,
    },
    {
      id: 'writer',
      name: 'Writer',
      kind: 'model',
      system: REPORT_SYSTEM,
      skills: WRITER_SKILLS.map(([id]) => id),
      context: [
        '任务标题、objective、focus',
        '全部已分析来源的标题/摘要/发现/数据点',
        'evidence reviewer 整理后的知识卡与实验卡',
        'report plan：中心论点、主题树、反证',
        '上一轮 Reviewer 1 整合要求 + 全部历史 issues/分数',
        '排版约束：JSON sections、结构化 tables、真实 figures，不写裸 LaTeX 环境',
      ],
      output: 'title / abstract / sections / figures / tables / timeline / suggestions / references。',
      temperature: 0,
    },
    {
      id: 'writerViewer',
      name: 'Reviewer ×3',
      kind: 'model',
      system: 'You are an independent reviewer for a high-level review article. Reviewer 1 judges technical and scientific rigor; Reviewer 2 judges innovation, connections, and research gaps; Reviewer 3 judges narrative, figures, actionability, and LaTeX/reproducibility. You have no conversation memory and must not see other reviewers’ scores. Return JSON only.',
      skills: REVIEW_SKILLS.map(([id]) => id),
      context: [
        '任务 objective、focus',
        '完整稿件：title / abstract / sections / figures / suggestions / LaTeX / references',
        '本轮三位 Reviewer 的独立报告、分数、major concerns',
        '六个维度：review / figures / exploration / feasibility / writing / latex',
        '必须检查上一轮问题是否真的修复',
      ],
      output: '分数、dimensionNotes、issues、suggestions、accept/rebuttal/reject。',
      temperature: 0,
    },
    {
      id: 'synthesizer',
      name: 'Handling Reviewer',
      kind: 'model',
      system: 'You are the handling reviewer for a top-conference review article. Turn three independent Reviewer reports into one revision plan. Link every prior issue to resolved/carried, add only new issues present in this round, deduplicate, prioritize blocking evidence/table/figure/citation/LaTeX problems, and write a self-contained brief for the writer. Do not invent requirements or demand data absent from the corpus. Return JSON only.',
      skills: REVIEW_SKILLS.map(([id]) => id),
      context: [
        '项目 objective / focus',
        '上一轮建议台账（id、text、status、priority）',
        '本轮三位 Reviewer 的 decision、scores、issues、suggestions',
        '最近几轮 decision 与平均分',
        '当前稿件：标题、摘要、章节、tables、figures',
      ],
      output: 'summary、resolved、carried、new、writerBrief、更新后的 ledger。',
      temperature: 0,
    },
    {
      id: 'arbitration',
      name: 'Arbitration',
      kind: 'deterministic',
      system: '',
      context: ['3 位 Reviewer 的 decision', '六维分数与 overall', '历史轮次分数、issues、停滞计数'],
      output: 'accept / rebuttal / reject；三审硬门槛（六维≥7、Overall≥8、无 P0）全部满足才 accept。',
      note: '无模型 system prompt，纯规则计算。',
    },
  ];
}

export async function composeSuggestions(lab, task, topics, sources, extractions, count = 4, experimentBrief = '') {
  const analyzed = sources.filter((source) => source.analysis);
  if (!analyzed.length) throw new Error('还没有已分析的科研内容：先完成一次后台探索。');
  const llm = service(lab, 'llm');
  if (llm) {
    try {
      const result = await llmComplete(lab, { taskId: task && task.id,
        system: SUGGESTION_SYSTEM,
        prompt: buildSuggestionPrompt(task, topics, analyzed, extractions, count, experimentBrief),
        maxTokens: 24000,
        // Preference only; negotiated against the route's declared levels.
        reasoningEffort: 'low',
        timeoutMs: 300000,
      });
      const parsed = parseJsonObject(result.text);
      if (!parsed) throw new Error('模型返回的内容不是可解析的 JSON');
      const rawItems = Array.isArray(parsed.items)
        ? parsed.items
        : Array.isArray(parsed.suggestions)
          ? parsed.suggestions
          : Array.isArray(parsed.experiments)
            ? parsed.experiments
            : [];
      const items = rawItems
        .map((item, index) => normalizeSuggestion(item, index, analyzed))
        .filter(Boolean)
        .slice(0, count);
      if (!items.length) throw new Error('模型没有给出可用的实验建议');
      const review = await reviewSuggestions(lab, task, experimentBrief, items, analyzed);
      const reviewed = items.map((item, index) => ({
        ...item,
        review: review.items[index] || { approved: true, score: null, issues: [], citationIssues: [] },
      }));
      const approved = reviewed.filter((item) => item.review.approved !== false);
      if (!approved.length) {
        const failure = new Error(
          `Reviewer 未通过任何 proposal：${review.summary || review.note || '请调整“想探究的问题”或补充证据后重试。'}`,
        );
        failure.code = 'REVIEW_REJECTED';
        throw failure;
      }
      return {
        items: approved,
        review,
        mode: 'model',
        model: `${result.model.provider}/${result.model.model}`,
        note: review.note || '',
      };
    } catch (error) {
      if (error && error.code === 'REVIEW_REJECTED') throw error;
      const fallback = fallbackSuggestions(task, topics, analyzed, extractions, count, experimentBrief);
      fallback.note = `模型生成失败，已退回模板建议：${String((error && error.message) || error)}`;
      return fallback;
    }
  }
  return fallbackSuggestions(task, topics, analyzed, extractions, count, experimentBrief);
}
