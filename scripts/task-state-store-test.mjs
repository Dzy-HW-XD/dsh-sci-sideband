import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Store } from '../lib/store.js';

const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sci-task-state-'));
try {
  const store=new Store(dir);
  await store.init();
  const body='正文与不可伪造证据的完整原文。'.repeat(5000);
  await store.update((draft)=>{
    draft.tasks.push({ id:'task_alpha',title:'Domain status',objective:'question',researchJob:{id:'rjob_12345678',stage:'literature-discovery',status:'running',plan:{}} });
    draft.tasks.push({ id:'task_other',title:'Keep other',objective:'unchanged' });
    draft.sources.push({id:'src_original',taskId:'task_alpha',content:body});
    draft.reports.push({id:'rpt_original',taskId:'task_alpha',generationHistory:[{round:1,decision:'rebuttal'},{round:2,decision:'accept'}]});
  });
  const sourceBefore=store.getState().sources[0];
  const reportBefore=store.getState().reports[0];
  const beforeFile=(await fs.readFile(path.join(dir,'data.json'),'utf8')).length;
  const elapsed=[];
  for(let index=0;index<12;index++){
    const start=performance.now();
    await store.updateTask('task_alpha',(row)=>{
      row.researchJob.stage='paper-analysis';
      row.researchJob.progress={analyzed:index+1};
    });
    elapsed.push(performance.now()-start);
  }
  const afterFile=(await fs.readFile(path.join(dir,'data.json'),'utf8')).length;
  assert.equal(afterFile,beforeFile,'progress patches should not rewrite the full data file');
  assert.equal(store.getState().sources[0].content,sourceBefore.content);
  assert.equal(store.getState().reports[0].generationHistory.length,2);
  await store.update((draft)=>{
    draft.router={status:'idle'};
  });
  const beforeFailure=JSON.stringify(store.getState());
  await store.updateTask('task_alpha',()=>{throw new Error('unpersistable mutator');}).then(()=>assert.fail('mutator failed but was reported successful'),()=>{});
  assert.equal(store.getState().tasks[0].researchJob.progress.analyzed,12);
  assert.equal(JSON.stringify(store.getState().sources[0]),JSON.stringify(sourceBefore));
  await Promise.all(Array.from({length:4},(_,index)=>store.updateTask('task_alpha',(row)=>{row.counter=(row.counter||0)+1;})));
  await store.updateTask('task_other',(row)=>{row.counter=10;});
  assert.equal(store.getState().tasks[0].counter,4,'concurrent snapshots are serialized without lost counters');
  assert.equal(store.getState().tasks[1].counter,10,'other tasks are unaffected');
  const saved=JSON.parse(await fs.readFile(path.join(dir,'data.json'),'utf8'));
  assert.equal(saved.sources[0].content,sourceBefore.content,'later full commits retain the source');
  assert.equal(saved.reports[0].generationHistory.length,2,'later full commits retain review history');
  assert.equal(saved.tasks[0].researchJob.progress.analyzed,12,'latest task state is merged into the canonical record');
  const loaded=new Store(dir);
  await loaded.init();
  assert.deepEqual(loaded.getState(),store.getState(),'reload must be equivalent to the current canonical state');
  await loaded.deleteTaskSnapshot('task_alpha');
  await loaded.update((draft)=>{
    draft.tasks=draft.tasks.filter(row=>row.id!=='task_alpha');
    draft.sources=draft.sources.filter(row=>row.taskId!=='task_alpha');
    draft.reports=draft.reports.filter(row=>row.taskId!=='task_alpha');
  });
  const cleared=new Store(dir);
  await cleared.init();
  assert.equal(cleared.getState().tasks.some(row=>row.id==='task_alpha'),false);
  await store.update((draft)=>{draft.router = { refreshed: true };});
  const merged = JSON.parse(await fs.readFile(path.join(dir, 'data.json')));
  assert.equal(merged.tasks[0].counter,4);
  assert.equal(merged.tasks[1].counter,10);
  assert.deepEqual(merged.sources[0],sourceBefore);
  assert.deepEqual(merged.reports[0],reportBefore);
  assert.equal(merged.tasks[0].researchJob.progress.analyzed,12);
  console.log(JSON.stringify({ok:true,documentBytes:beforeFile,updateTaskMs:+(elapsed.reduce((a,b)=>a+b,0)/elapsed.length).toFixed(2),restored:true,reviewHistoryPreserved:true},null,2));
} finally {
  await fs.rm(dir,{recursive:true,force:true});
}
