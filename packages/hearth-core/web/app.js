import { canonicalJson, verifyReceipt } from '../src/wasm4-check.js';

const $=selector=>document.querySelector(selector);const canvasNode=$('#screen');let worker=null,lastBeat=0,watchdog=0,frames=0,overBudget=0,audio=null,inputValue=0,inputTimes=[];let canvas=canvasNode;
$('#isolated').textContent=String(globalThis.crossOriginIsolated===true);
function log(text){const item=document.createElement('li');item.textContent=`${new Date().toLocaleTimeString()} · ${text}`;$('#events').prepend(item);while($('#events').children.length>24)$('#events').lastChild.remove();}
function setState(value){$('#worker-state').textContent=value;}
function rebuildCanvas(){const next=document.createElement('canvas');next.id='screen';next.width=160;next.height=160;next.setAttribute('aria-label','Hearth Ember preview');canvas.replaceWith(next);canvas=next;}
function sendInput(value){if(!worker)return;const now=Date.now();inputTimes=inputTimes.filter(t=>now-t<1000);if(inputTimes.length>=24){log('input rate cap: update dropped');return;}inputTimes.push(now);inputValue=value;worker.postMessage({type:'input',value});}
function audioTone(data){try{audio??=new AudioContext();const osc=audio.createOscillator(),gain=audio.createGain();osc.frequency.value=Math.max(80,Math.min(1800,Number(data.frequency)||440));gain.gain.value=Math.max(0,Math.min(.18,(Number(data.volume)||25)/500));osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+Math.min(.15,Math.max(.025,(Number(data.duration)||4)/60)));}catch{log('WebAudio unavailable');}}
async function start(){
 if(worker)return;
 try{
  const [wasmResponse,receiptResponse]=await Promise.all([fetch('/cart/hearth-ember.wasm',{cache:'no-store'}),fetch('/cart/hearth-ember.receipt.json',{cache:'no-store'})]);
  if(!wasmResponse.ok||!receiptResponse.ok)throw new Error('local cart or receipt could not be loaded');
  const bytes=new Uint8Array(await wasmResponse.arrayBuffer());const receipt=await receiptResponse.json();
  const verified=await verifyReceipt(receipt,bytes,{toolkitHead:receipt.toolkitHead,recorderPrincipal:receipt.recorderPrincipal});
  if(!verified.ok||receipt.result!=='PASS')throw new Error('local receipt does not match these cartridge bytes');
  $('#receipt').textContent=`PASS · ${receipt.artifactSha256.slice(0,12)}… (local receipt)`;
  const offscreen=canvas.transferControlToOffscreen();const origin=document.querySelector('meta[name="sandbox-origin"]').content;
  worker=new Worker(`${origin}/worker.js`,{type:'module',credentials:'omit'});lastBeat=Date.now();frames=0;overBudget=0;setState('starting · receipt-verified preview');
  worker.onmessage=event=>{
   const data=event.data??{};
   if(data.type==='ready'){setState('running · Dedicated Worker');log('cart instantiated after worker-side SHA-256 match');}
   if(data.type==='frame'){frames=data.frame;$('#frames').textContent=String(frames);$('#frame-ms').textContent=`${data.ms.toFixed(2)} ms`;lastBeat=Date.now();if(data.ms>120)overBudget++;else overBudget=0;if(overBudget>=3){log('frame budget exceeded three times; terminating worker');stop();}}
   if(data.type==='tone')audioTone(data);
   if(data.type==='error'){log(`worker error: ${data.message}`);stop();}
   if(data.type==='stopped')log('worker stopped');
  };
  worker.onerror=event=>{log(`worker failure: ${event.message||'unknown error'}`);stop();};
  worker.postMessage({type:'start',canvas:offscreen,wasm:bytes.buffer,receipt},[offscreen,bytes.buffer]);
  watchdog=setInterval(()=>{if(worker&&Date.now()-lastBeat>1200){log('worker heartbeat timed out; terminating worker');stop();}},250);
  $('#start').disabled=true;$('#stop').disabled=false;sendInput(inputValue);
 }catch(error){$('#receipt').textContent='FAIL · local receipt check';setState('stopped');log(error.message);if(worker)stop();}
}
function stop(){if(watchdog)clearInterval(watchdog);watchdog=0;if(worker){worker.postMessage({type:'stop'});worker.terminate();worker=null;}setState('stopped · Worker terminated');$('#start').disabled=false;$('#stop').disabled=true;inputTimes=[];rebuildCanvas();}
function mapKey(key){if(key==='ArrowLeft')return 16;if(key==='ArrowRight')return 32;if(key==='x'||key==='X'||key===' ')return 1;return 0;}
const pressed=new Set();function refreshInput(){let value=0;for(const key of pressed)value|=mapKey(key);sendInput(value);}
window.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight',' ','x','X'].includes(event.key)){event.preventDefault();pressed.add(event.key);refreshInput();}});
window.addEventListener('keyup',event=>{if(pressed.delete(event.key))refreshInput();});
for(const [id,key] of [['left','ArrowLeft'],['right','ArrowRight'],['score','x']]){const button=$(`#${id}`);button.addEventListener('pointerdown',event=>{event.preventDefault();pressed.add(key);refreshInput();});for(const type of ['pointerup','pointerleave','pointercancel'])button.addEventListener(type,()=>{pressed.delete(key);refreshInput();});}
$('#start').addEventListener('click',start);$('#stop').addEventListener('click',stop);$('#left').addEventListener('click',()=>{pressed.add('ArrowLeft');refreshInput();setTimeout(()=>{pressed.delete('ArrowLeft');refreshInput();},150);});$('#right').addEventListener('click',()=>{pressed.add('ArrowRight');refreshInput();setTimeout(()=>{pressed.delete('ArrowRight');refreshInput();},150);});
