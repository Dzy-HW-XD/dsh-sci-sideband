import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function runPython(python, scriptPath, signal) {
  let child = null;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { child?.kill(); } catch { /* best effort */ }
      reject(new Error('DOCX export timed out'));
    }, 60000);
    child = spawn(python, [scriptPath], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      signal,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => {
      clearTimeout(timer);
      child = null;
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`python-docx failed (${code}): ${String(stderr || stdout).slice(-1500)}`));
    });
  });
}

export async function createReviewDocx({ report, outputPath, python = '', signal }) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const bundledPython = path.join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe');
  const interpreter = python || process.env.DSH_SCI_SIDEBAND_PYTHON || await fs.access(bundledPython).then(() => bundledPython).catch(() => 'python');
  const script = `import json\nfrom docx import Document\nfrom docx.shared import Pt\nfrom docx.enum.text import WD_ALIGN_PARAGRAPH\nfrom docx.oxml import OxmlElement\nfrom docx.oxml.ns import qn\nsource=json.loads(${JSON.stringify(JSON.stringify({
    title: report.title || 'Research Review',
    abstract: report.abstract || '',
    sections: report.sections || [],
    references: report.references || [],
    meta: 'Sci Sideband generated manuscript; review article and evidence should be fact-checked against original sources.',
  }))})\ndoc=Document()\ndoc.core_properties.title=source['title']
for style_name in ('Normal', 'Title', 'Heading 1', 'Heading 2'):\n    style=doc.styles[style_name]\n    style.font.name='Microsoft YaHei'\n    style.element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), 'Microsoft YaHei')\ndoc.core_properties.author='DSH Sci Sideband'\ndoc.add_heading(source['title'],0)\ndoc.add_paragraph(source['meta'])\ndoc.add_heading('摘要',level=1)\ndoc.add_paragraph(source['abstract'])\nfor section in source['sections']:\n    doc.add_heading(section.get('heading','Section'),level=1)\n    for text in section.get('paragraphs',[]):\n        doc.add_paragraph(text)\ndoc.add_heading('参考文献',level=1)\nfor ref in source['references']:\n    doc.add_paragraph(str(ref.get('label',''))+' '+str(ref.get('text','')))\ndoc.save(${JSON.stringify(outputPath)})`;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sci-docx-'));
  const scriptPath = path.join(dir, 'make_docx.py');
  try {
    await fs.writeFile(scriptPath, script, 'utf8');
    await runPython(interpreter, scriptPath, signal);
    const stat = await fs.stat(outputPath);
    if (stat.size < 1024) throw new Error('DOCX 文件过小，不可能包含完整综述。');
    return { path: outputPath, bytes: stat.size };
  } finally {
    await fs.rm(dir, { force: true, recursive: true }).catch(() => {});
  }
}
