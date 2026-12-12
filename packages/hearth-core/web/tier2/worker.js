import { drawWasm4Rect, rgbaFrame } from './framebuffer.js';
let stopped=true,canvas=null,context=null,memory=null,instance=null,frame=0,input=0,timer=0,lastInput=0,pendingText=[];const MAX_INPUT_PER_SECOND=24;
const te=new TextEncoder();
async function sha256(bytes){const hash=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');}
function readText(pointer){const bytes=new Uint8Array(memory.buffer);let end=pointer;while(end<bytes.length&&end-pointer<256&&bytes[end]!==0)end++;return new TextDecoder('ascii').decode(bytes.subarray(pointer,end));}
function paletteColor(index){return new DataView(memory.buffer).getUint32(4+Math.max(0,Math.min(3,index-1))*4,true)&0xffffff;}
async function start(data){
 stopped=false;canvas=data.canvas;context=canvas.getContext('2d',{alpha:false});if(!context)throw new Error('OffscreenCanvas 2D context unavailable');canvas.width=160;canvas.height=160;
 const wasm=new Uint8Array(data.wasm);const actual=await sha256(wasm);if(actual!==data.receipt?.artifactSha256||data.receipt?.result!=='PASS'||data.receipt?.sizeBytes!==wasm.length)throw new Error('worker-side SHA-256 receipt check failed');
 memory=new WebAssembly.Memory({initial:1,maximum:1});const env={memory,
  rect:(x,y,w,h)=>drawWasm4Rect(new Uint8Array(memory.buffer),x,y,w,h),
  text:(pointer,x,y)=>pendingText.push({text:readText(pointer),x,y}),
  tone:(frequency,duration,volume,flags)=>postMessage({type:'tone',frequency,duration,volume,flags}),
  blit:()=>{},blitSub:()=>{},line:()=>{},hline:()=>{},vline:()=>{},oval:()=>{},textUtf8:(p,x,y)=>pendingText.push({text:readText(p),x,y}),textUtf16:(p,x,y)=>pendingText.push({text:readText(p),x,y}),diskr:()=>0,diskw:()=>0,trace:()=>{},traceUtf8:()=>{},traceUtf16:()=>{},tracef:()=>{}
 };
 const result=await WebAssembly.instantiate(wasm,{env});instance=result.instance;postMessage({type:'ready',isolation:'Dedicated Worker · separate origin · COOP/COEP · CSP'});tick();
}
function tick(){if(stopped)return;const started=performance.now();pendingText=[];try{instance.exports.update();const bytes=new Uint8Array(memory.buffer);const pixels=rgbaFrame(bytes);const image=new ImageData(pixels,160,160);context.putImageData(image,0,0);context.font='8px monospace';context.textBaseline='top';for(const item of pendingText){context.fillStyle=`#${paletteColor(4).toString(16).padStart(6,'0')}`;context.fillText(item.text,item.x,item.y,160);}frame++;const ms=performance.now()-started;postMessage({type:'frame',frame,ms,input});}catch(error){stopped=true;postMessage({type:'error',message:String(error?.message??error)});return;}timer=setTimeout(tick,Math.max(0,1000/60-(performance.now()-started)));}
self.onmessage=event=>{
 const data=event.data??{};
 if(data.type==='start'){start(data).catch(error=>{stopped=true;postMessage({type:'error',message:String(error?.message??error)});});return;}
 if(data.type==='input'){
  const now=Date.now();if(now-lastInput<1000/MAX_INPUT_PER_SECOND)return;lastInput=now;
  if(Number.isInteger(data.value)&&data.value>=0&&data.value<=255){input=data.value;if(memory)new DataView(memory.buffer).setUint8(0x16,input);}
  return;
 }
 if(data.type==='stop'){stopped=true;clearTimeout(timer);postMessage({type:'stopped'});}
};
