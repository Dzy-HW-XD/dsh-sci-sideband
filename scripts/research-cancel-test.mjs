import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';
const directory = await fs.mkdtemp(path.join(os.tmpdir(),'sci-research-cancel-'));
const lab = new ResearchLab({}, { dataDir: directory });
await lab.ready();
const task = await lab.createTask({ title:'Cancel regression', field:'Testing', objective:'Cancellation stops an autonomous research job safely.' });
lab.discoverTaskSources = async () => {
  await lab.store.update((draft) => {
    for (let index = 0; index < 12; index += 1) {
      const sourceId = `src_${index}`;
      draft.sources.push({ id:sourceId,taskId:task.id,title:`Paper ${index}`,analysis:{ claims:[] },abstract:'x' });
    }
    for (let index = 0; index < 24; index += 1) {
      draft.cards.push({ id:`card_${index}`,taskId:task.id,kind:index < 6 ? 'experiment' : 'conclusion',claim:'observed test value' });
      draft.extractions.push({ id:`ex_${index}`,taskId:task.id,label:'x',sourceId:`src_${index % 12}` });
    }
  });
};
lab.startExplore = async () => ({ status:'done' });
lab.startReportRun = async () => {
  await lab.store.update((draft) => {
    draft.tasks.find(row => row.id === task.id).reportRun = { status:'running', stage:'reviewer-1', reviews:[], decision:null };
  });
  return { status:'running',stage:'writer' };
};
try {
  const started = await lab.run('research.start',{ domain:'Testing', researchQuestions:'How does cancellation propagate through a research job?' });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const snapshot = await lab.run('research.get',{ taskId:started.task.id });
    if (snapshot.stage === 'writer-review') break;
    await new Promise(resolve => setTimeout(resolve,15));
  }
  await lab.run('report.cancel',{ taskId:started.task.id });
  await new Promise(resolve => setTimeout(resolve,120));
  const result = await lab.run('research.get',{ taskId:started.task.id });
  assert.equal(result.status,'cancelled','cancellation must not be overwritten with needs_human or a fallback');
  assert.equal(result.stage,'cancelled');
  assert.equal(result.gate,undefined,'an aborted workflow has not passed publication audits');
  console.log(JSON.stringify({ok:true,status:result.status,stage:result.stage,reports:result.reports.length},null,2));
} finally {
  await fs.rm(directory,{ recursive:true,force:true });
}
