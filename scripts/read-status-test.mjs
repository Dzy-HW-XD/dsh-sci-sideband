import assert from 'node:assert/strict';
import { analyzeSource } from '../lib/analysis.js';
import { readingState, gateSnapshot } from '../lib/research-job.js';

function context(urlContent) {
  return {
    pickService(name) {
      if (name === 'web') return { async fetch() {
        return { statusCode: 200, body: { kind: 'html', content: `<html><body>${urlContent}</body></html>` } };
      } };
      if (name === 'llm') return {
        async resolveModelInfo() { return null; },
        stream() {
          return (async function*() {
            const body = { problem: 'problem', method: 'method', summary: 'summary', critique: ['limits'], cards: [{kind:'experiment',title:'metric',claim:'value',data:{label:'metric',value:'1.0',unit:'%'}}] };
            yield { type:'text-delta', index:0, text:JSON.stringify(body) };
            yield { type:'finish', reason:{kind:'stop'} };
          })();
        },
      };
      return undefined;
    },
    state() { return { settings:{model:{}},tasks:[] }; },
  };
}
const task={id:'task_read_status',title:'Full text analysis state',objective:'Validate that the parser uses a real body, not just an abstract.'};
const abstractPaper=await analyzeSource(context('Short abstract, not complete full text.'),task,[],{id:'abstract_1',title:'abstract',abstract:'Short abstract',url:'https://example.org/paper'});
const completePaper=await analyzeSource(context('<p>'+ 'A full research paper with methods, evidence and measurements. '.repeat(100)+'</p>'),task,[],{id:'full_1',title:'full text',abstract:'Short abstract',url:'https://example.org/paper'});
assert.equal(abstractPaper.readingMode,'abstract');
assert.equal(completePaper.readingMode,'full_text');
assert.equal(readingState({ ...abstractPaper,readingStatus:undefined }), 'abstract_only');
const gate=gateSnapshot({
  plan:{domain:'Field',questions:[{id:'RQ1'}]},
  sources:[{readingStatus:'abstract_only',analysis:{}},{readingStatus:'critical_analysis_completed',analysis:{}}],
  extractions:[],
  report:{mode:'model',qa:{ok:true},reviewPanel:{finalDecision:'accept'}},
  readiness:{ok:false},
});
assert.equal(gate.fullTextAnalysis.abstractOnly,1);
assert.equal(gate.fullTextAnalysis.criticalAnalysisCompleted,1);
assert.equal(gate.fullTextAnalysis.pass,true, 'half of analyzed papers actually based on body can satisfy the disclosed minimum reading ratio');
assert.equal(gate.finalPublicationAudit.pass,false,'insufficient full-text and evidence must stop accept');
console.log(JSON.stringify({ok:true,abstract:abstractPaper.readingMode,fullText:completePaper.readingMode},null,2));
