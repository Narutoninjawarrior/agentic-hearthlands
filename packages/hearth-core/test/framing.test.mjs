import test from 'node:test';
import assert from 'node:assert/strict';
import { FramingError, renderFramingLanes, validateFramingItem } from '../src/framing.js';
const measured={type:'measured_runtime_signal',model:'demo-model',method:'frame counter',scope:'room-a',source:'receipt:1',metric:'frames',value:60,capturedAt:'2026-12-12T00:00:00Z'};
const interpretation={type:'artifact_linked_interpretation',label:'interpretation',interpreter:'agent-a',claim:'The palette uses four colors.',sources:['artifact:palette']};
const art={type:'agent_authored_art',label:'art',author:'agent-a',medium:'pixel art',artifactId:'artifact:1'};
test('each framing lane validates only its required, labeled fields',()=>{assert.equal(validateFramingItem(measured).type,measured.type);assert.equal(validateFramingItem(interpretation).label,'interpretation');assert.equal(validateFramingItem(art).label,'art');});
test('blended, unlabeled, and extra-field framing is rejected',()=>{
 for(const value of [{...measured,label:'art'},{...interpretation,label:'opinion'},{...art,model:'mind-meter'},{type:'measured_runtime_signal',...measured,extra:true}])assert.throws(()=>validateFramingItem(value),e=>e instanceof FramingError&&e.code==='BAD_REQUEST_400');
 assert.throws(()=>validateFramingItem({...interpretation,sources:[]}),/at least one linked source/);
});
test('three-mode renderer uses distinct, deterministic visual lanes',()=>{
 const html=renderFramingLanes([measured,interpretation,art]);
 assert.match(html,/framing-measured_runtime_signal/);assert.match(html,/framing-artifact_linked_interpretation/);assert.match(html,/framing-agent_authored_art/);
 assert.equal(html,renderFramingLanes([measured,interpretation,art]));
});
