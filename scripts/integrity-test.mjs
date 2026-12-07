import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promises as fsPromises } from 'node:fs';
import { compileLatexPdf } from '../lib/pdf.js';
import { normalizeAnalysis, auditReport, limitBibliographyToCitations, repairReportContent } from '../lib/analysis.js';
import { renderLatexReport } from '../lib/latex.js';
import { normalizeDoi } from '../lib/discovery.js';
import { registerResearchTools } from '../lib/tools.js';

// Pure integration checks: no real research store, no external network, no
// teardown of the installed plugin, no preview browser.
await (async () => {
  const dir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'sci-pdf-fail-'));
  const abs = path.join(dir, 'bad.exe');
  await fsPromises.writeFile(abs, '@echo fail\r\nexit /b 1\r\n');
  const old = process.env.DSH_SCISIDEBAND_LATEX_ENGINE;
  if (process.platform === 'win32') process.env.DSH_SCISIDEBAND_LATEX_ENGINE = abs;
  try {
    await assert.rejects(compileLatexPdf('\\documentclass{article}\\begin{document}bad\\end{document}'));
  } finally {
    if (old === undefined) delete process.env.DSH_SCISIDEBAND_LATEX_ENGINE;
    else process.env.DSH_SCISIDEBAND_LATEX_ENGINE = old;
    const stale = (await fsPromises.readdir(os.tmpdir())).find((name) => name.startsWith('dsh-sci-pdf-') && name.length > 30);
    if (stale) await fsPromises.rm(path.join(os.tmpdir(), stale), { recursive: true, force: true }).catch(() => {});
    await fsPromises.rm(dir, { recursive: true, force: true });
  }
})();

const analysis = normalizeAnalysis({
  problem: 'test',
  method: 'm',
  cards: [{ kind: 'experiment', title: 'retention', claim: 'measured', data: { label: 'retention', value: 82, unit: '%' } }],
}, { mode: 'model' });
assert.ok(analysis.dataPoints.some((point) => point.label === 'retention' && Number(point.value) === 82), 'card metric reaches evidence rows');

const report = {
  title: 'test', abstract: 'claim with rationale',
  sections: [{ heading: '1. 引言', paragraphs: ['证据[1]与引用[5]，错误[20]。'] }],
  references: Array.from({ length: 8 }, (_, i) => ({ label: `[${i + 1}]`, text: `Source ${i + 1}` })),
  figures: [{ label: '图1', caption: 'x', localFile: '../../secret.pdf', imageUrl: '' }],
};
const pruned = limitBibliographyToCitations(report);
assert.deepEqual(pruned.references.map((row) => row.label), ['[1]', '[2]']);
assert.match(pruned.sections[0].paragraphs[0], /证据\[1\]与引用\[2\]/);
assert.equal(auditReport(pruned).errors.some((e) => e.includes('超出')), true, 'malformed source references remain a hard QA error');
const repaired = repairReportContent(report);
assert.equal(repaired.figures.length, 0, 'unsafe model path is excluded');
assert.equal(auditReport(report).ok, false, 'out-of-range citation blocks QA');

const latex = renderLatexReport({ title: 'test', abstract: 'a', sections: [{ heading: '1', paragraphs: ['body'] }], figures: [], tables: [], references: [] });
assert.equal(latex.includes('\\input{secret}'), false);

for (const bad of [' some/path', 'C:/secret', 'https://example.org/a.png']) {
  assert.equal(latex.includes(bad), false);
}

assert.equal(normalizeDoi(' https://doi.org/10.1000/abc '), '10.1000/abc');
assert.equal(normalizeDoi('doi:10.1000/ABC'), '10.1000/ABC');

const registrations = [];
const lab = { async run() { return []; } };
registerResearchTools({ register(definition) { registrations.push(definition); return () => {}; } }, lab);
assert.equal(registrations.length, 9);
for (const definition of registrations) {
  assert.ok(Array.isArray(definition.output.schema.oneOf), 'tool output uses host-supported oneOf');
  assert.equal(definition.output.schema.type, undefined);
}

console.log(JSON.stringify({ ok: true, tools: registrations.length, cardMetrics: analysis.dataPoints.length, citations: pruned.references.length, qaGuards: true, pdfFailureCleanup: true }, null, 2));
