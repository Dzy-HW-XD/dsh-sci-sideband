import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ResearchLab } from '../lib/lab.js';

const directory=await fs.mkdtemp(path.join(os.tmpdir(),'sci-research-backtracking-'));
const labs = [];
async function waitFor(lab,taskId) {
  for(let index=0;index<300;index++){
    const status=await lab.run('research.get',{taskId});
    if(status.status!=='running')return status;
    if(status.status === 'failed')throw new Error(status.blockers?.join('; ') || 'unexpected job failure');
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw new Error('research boundary did not terminate');
}
try {
  {
    const lab=new ResearchLab({}, {dataDir:path.join(directory,'empty')});
    await lab.ready();
    labs.push(lab);
    lab.discoverTaskSources=async ()=>({added:0,errors:[]});
    lab.startReportRun=async ()=>{throw new Error('writing should not start');};
    const started=await lab.run('research.start',{domain:'Nonexistent specialty',researchQuestions:'Should no-found-sources force creation of a review?'});
    const result=await waitFor(lab,started.task.id);
    assert.equal(result.status,'needs_human');
    assert.equal(result.reports.length,0);
    assert.equal(lab.store.getState().jobs[started.task.id],undefined);
    assert.equal(result.progress.analyzed,0);
  }
  {
    const lab=new ResearchLab({}, {dataDir:path.join(directory,'retry')});
    await lab.ready();
    labs.push(lab);
    let discovery=0;
    let deepening=0;
    lab.discoverTaskSources=async ()=>{
      discovery+=1;
      await lab.store.update((draft)=>{
        for(let index=0;index<12;index++){
          draft.sources.push({id:`src_retry_${discovery}_${index}`,taskId:draft.tasks[0].id,title:`Source ${index}`,readingStatus:'critical_analysis_completed',readingMode:'full_text',analysis:{mode:'model'}});
          draft.cards.push({id:`card_${index}`,taskId:draft.tasks[0].id,kind:'experiment'});
          draft.extractions.push({id:`ex_${discovery}_${index}`,taskId:draft.tasks[0].id,sourceId:`src_retry_${index}`,label:'Observation'});
        }
      });
    };
    lab.startExplore=async ()=>({status:'done'});
    lab.deepenTaskSources=async ()=>{
      deepening+=1;
      await lab.store.update((draft)=>{
        for(let index=0;index<12;index++)draft.cards.push({id:`expanded_${index}`,taskId:draft.tasks[0].id,kind:'conclusion'});
      });
      return {added:2,errors:[]};
    };
    lab.startReportRun=async ()=>({status:'blocked',message:'Intentional QA gate holds publication.'});
    const started=await lab.run('research.start',{domain:'Coverage regression',researchQuestions:'Will insufficient cards use an actual citation backtracking step?'});
    const result=await waitFor(lab,started.task.id);
    assert.equal(discovery,1);
    assert.equal(deepening,1,'insufficient evidence should enter citation exploration');
    assert.equal(result.retrievalAttempts,1);
    assert.equal(result.stage,'needs_human');
    assert.equal(result.progress.analyzed,12);
    assert.ok(result.blockers.some(row=>row.includes('QA gate')));
    const resumed=await lab.run('research.start',{domain:'Coverage regression',researchQuestions:'Will insufficient cards use an actual citation backtracking step?'});
    assert.equal(resumed.job.id,result.id,'retry belongs to the same Research Job');
    const afterResume=await waitFor(lab,started.task.id);
    assert.equal(afterResume.resumeCount,1);
    assert.equal(afterResume.progress.analyzed,24, 'new distinct source documents on resume are counted once');
    assert.equal(deepening,1,'resume must not enter an unbounded evidence retry loop');
  }
  console.log(JSON.stringify({ok:true,zeroSourcesStops:true,citationBacktrackingInvoked:true},null,2));
} finally {
  await Promise.all(labs.map((lab) => lab.store.idle()));
  await fs.rm(directory,{recursive:true,force:true});
}
