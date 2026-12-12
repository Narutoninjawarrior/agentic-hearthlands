import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { parseModule } from '../src/binary.js';
import { createReceipt, verifyReceipt } from '../src/wasm4-check.js';
import { resolveAccessPosture, resolvePrincipal, guardRoom } from '../src/authority/index.js';
import { HearthLedger } from '../src/ledger.js';
import { RoomEventBus } from '../src/events.js';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.wasm':'application/wasm'};
const charterLinks={
 laws:{L1:['test/authority.test.mjs'],L2:['test/ledger.test.mjs'],L3:['test/authority.test.mjs'],L4:[],L5:['test/wasm4-check.test.mjs','test/ledger.test.mjs'],L6:['test/events.test.mjs'],L7:['test/framing.test.mjs'],L8:['test/tier2.test.mjs'],L9:[],L10:['test/authority.test.mjs','test/ledger.test.mjs','test/events.test.mjs']},
 tiers:{'tier1-wasm4':['carts/out/hearth-ember.wasm','carts/out/hearth-ember.receipt.json','test/wasm4-check.test.mjs'],'tier2-worker-canvas':['web/tier2/worker.js','test/tier2.test.mjs'],'tier3-wasi-plugin':['src/runner/NOT_RUN'],'tier4-engine-linux-runner':['NOT_RUN']},
 bets:{B1:['src/events.js','test/events.test.mjs'],B2:['src/ledger.js','test/ledger.test.mjs'],B3:['src/authority/index.js','test/authority.test.mjs'],B4:['NOT_RUN'],B5:['src/wasm4-check.js','test/wasm4-check.test.mjs']}
};
const tokenStore={get:async()=>null};
const eventBus=new RoomEventBus({capacity:128});
const ledger=new HearthLedger();
let probeCache=null,probeAt=0;
const hostPort=Number(process.env.HEARTH_CORE_HOST_PORT||4173),sandboxPort=Number(process.env.HEARTH_CORE_SANDBOX_PORT||4174);
const hostOrigin=`http://127.0.0.1:${hostPort}`,sandboxOrigin=`http://127.0.0.1:${sandboxPort}`;
function sendJson(res,status,value,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(`${JSON.stringify(value,null,2)}\n`);}
function safePath(base,relative){const target=resolve(base,relative.replace(/^\/+/,''));if(target!==base&&!target.startsWith(base+sep))return null;return target;}
async function serveFile(res,file,headers,replaceOrigin=false){try{const info=await stat(file);if(!info.isFile())return sendJson(res,404,{error:'NOT_FOUND'});let bytes=await readFile(file);if(replaceOrigin&&file.endsWith('index.html'))bytes=Buffer.from(bytes.toString('utf8').replaceAll('__SANDBOX_ORIGIN__',sandboxOrigin));res.writeHead(200,{'Content-Type':MIME[extname(file)]||'application/octet-stream','Cache-Control':'no-store',...headers});res.end(bytes);}catch{sendJson(res,404,{error:'NOT_FOUND'});}}
function hostHeaders(){return {'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':`default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src ${sandboxOrigin}; font-src 'self'; media-src 'none'; frame-src 'none'`};}
function sandboxHeaders(){return {'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'cross-origin','Access-Control-Allow-Origin':hostOrigin,'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'self'; style-src 'none'; img-src 'none'; connect-src 'none'; worker-src 'none'; frame-src 'none'"};}
async function flightCheck(){if(probeCache&&Date.now()-probeAt<2000)return probeCache;let sandbox={state:'NOT_RUN',headers:{}};try{const response=await fetch(`${sandboxOrigin}/headers-probe`,{signal:AbortSignal.timeout(700)});sandbox={state:response.ok?'OBSERVED':'FAILED',status:response.status,headers:Object.fromEntries(['cross-origin-opener-policy','cross-origin-embedder-policy','cross-origin-resource-policy','content-security-policy'].map(name=>[name,response.headers.get(name)]))};}catch(error){sandbox={state:'UNAVAILABLE',error:String(error.message).slice(0,160)};}
 const wasm=new Uint8Array(await readFile(resolve(ROOT,'carts/out/hearth-ember.wasm')));const receipt=JSON.parse(await readFile(resolve(ROOT,'carts/out/hearth-ember.receipt.json'),'utf8'));const receiptCheck=await verifyReceipt(receipt,wasm,{toolkitHead:receipt.toolkitHead,recorderPrincipal:receipt.recorderPrincipal});const chain=await ledger.verifyChain();
 probeCache={checkedAt:new Date().toISOString(),cacheMs:2000,nodeVersion:process.version,sandboxResponse:sandbox,browserCrossOriginIsolated:{state:'NOT_RUN',reason:'server cannot observe a remote browser global'},workerThreads:{available:typeof Worker==='function',evidence:'Node built-in module imported; no runner job executed'},ledgerChain:{...chain,scope:'ephemeral empty in-memory ledger'},cartToolkit:{moduleParsed:!!parseModule(wasm),receiptMatches:receiptCheck.ok,receiptResult:receipt.result},overall:'LOCAL_SERVER_PROBE_ONLY'};probeAt=Date.now();return probeCache;}
function sendSse(res,row){res.write(`id: ${row.id}\nevent: ${row.event}\ndata: ${JSON.stringify(row.data)}\n\n`);}
async function handleHost(req,res){const headers=hostHeaders();if(req.method!=='GET'&&req.method!=='HEAD')return sendJson(res,405,{error:'METHOD_NOT_ALLOWED'},headers);let url;try{url=new URL(req.url,hostOrigin);}catch{return sendJson(res,400,{error:'BAD_URL'},headers);}const pathname=decodeURIComponent(url.pathname);
 if(pathname==='/api/posture/flight-check')return sendJson(res,200,await flightCheck(),headers);
 if(pathname==='/api/charter'){
  const artifact=JSON.parse(await readFile(resolve(ROOT,'charter/charter-artifact.v1.json'),'utf8'));
  return sendJson(res,200,{source:{path:'charter/charter-artifact.v1.json',evidenceClass:'IMPORTED_UNVERIFIED',sha256:'de61bb8f808931e78b25b78c3c75ca831983743b81cd218ed2eb64a500829f6b'},links:charterLinks,artifact},headers);
 }
 if(pathname==='/api/charter/diff')return sendJson(res,200,{status:'NOT_RUN',reason:'No independent charter baseline or approved amendment is present in this isolated work branch.',sourcePath:'charter/charter-artifact.v1.json',comparison:'NOT_RUN',changes:[]},headers);
 if(pathname==='/api/artifacts'){
  const wasm=new Uint8Array(await readFile(resolve(ROOT,'carts/out/hearth-ember.wasm')));const receipt=JSON.parse(await readFile(resolve(ROOT,'carts/out/hearth-ember.receipt.json'),'utf8'));
  return sendJson(res,200,{evidenceClass:'DIRECT_TEST',artifacts:[{id:'hearth-ember',path:'carts/out/hearth-ember.wasm',sizeBytes:wasm.length,sha256:receipt.artifactSha256,receiptId:receipt.receiptId,result:receipt.result,execution:'NOT_RUN_BY_API'}]},headers);
 }
 if(pathname==='/api/events/stream'){
  const roomSlug=url.searchParams.get('room');const posture=resolveAccessPosture({env:{HEARTH_POSTURE:'review-demo'},overrides:{doors:{roomRead:'gated'}}});
  try{const principal=await resolvePrincipal({authorization:req.headers.authorization},tokenStore);guardRoom(principal,roomSlug,{posture,action:'read'});}catch(error){return sendJson(res,error.code?.endsWith('_401')?401:403,{error:error.code??'ROOM_FORBIDDEN_403',message:error.message},headers);}
  res.writeHead(200,{...headers,'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': connected\n\n');const cursor=req.headers['last-event-id']??url.searchParams.get('lastEventId')??'0';const replay=eventBus.readSince(roomSlug,cursor);if(replay.dropped)res.write(`event: gap\ndata: ${JSON.stringify({roomSlug,dropped:replay.dropped})}\n\n`);for(const row of replay.events)sendSse(res,row);const unsubscribe=eventBus.subscribe(roomSlug,row=>sendSse(res,row));const heartbeat=setInterval(()=>res.write(`: heartbeat ${Date.now()}\n\n`),15000);req.on('close',()=>{clearInterval(heartbeat);unsubscribe();});return;
 }
 let file=null; if(pathname==='/')file=resolve(ROOT,'web/index.html');else if(pathname.startsWith('/web/'))file=safePath(resolve(ROOT,'web'),pathname.slice(5));else if(pathname.startsWith('/src/'))file=safePath(resolve(ROOT,'src'),pathname.slice(5));else if(pathname.startsWith('/cart/'))file=safePath(resolve(ROOT,'carts/out'),pathname.slice(6));
 if(!file)return sendJson(res,404,{error:'NOT_FOUND'},headers);return serveFile(res,file,headers,true);
}
async function handleSandbox(req,res){const headers=sandboxHeaders();if(req.method==='OPTIONS'){res.writeHead(204,headers);return res.end();}if(req.method!=='GET'&&req.method!=='HEAD')return sendJson(res,405,{error:'METHOD_NOT_ALLOWED'},headers);let url;try{url=new URL(req.url,sandboxOrigin);}catch{return sendJson(res,400,{error:'BAD_URL'},headers);}const pathname=decodeURIComponent(url.pathname);if(pathname==='/headers-probe'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8',...headers});return res.end(JSON.stringify({ok:true}));}let file=null;if(pathname==='/worker.js')file=resolve(ROOT,'web/tier2/worker.js');else if(pathname==='/framebuffer.js')file=resolve(ROOT,'src/framebuffer.js');if(!file)return sendJson(res,404,{error:'NOT_FOUND'},headers);return serveFile(res,file,headers);}
export function createServers(){const host=http.createServer((req,res)=>{handleHost(req,res).catch(error=>sendJson(res,500,{error:'INTERNAL_ERROR',message:String(error.message).slice(0,200)},hostHeaders()));});const sandbox=http.createServer((req,res)=>{handleSandbox(req,res).catch(error=>sendJson(res,500,{error:'INTERNAL_ERROR',message:String(error.message).slice(0,200)},sandboxHeaders()));});return {host,sandbox,eventBus};}
async function main(){if(hostPort===sandboxPort)throw new Error('host and sandbox ports must differ');const {host,sandbox}=createServers();await new Promise((resolveListen,reject)=>host.once('error',reject).listen(hostPort,'127.0.0.1',resolveListen));try{await new Promise((resolveListen,reject)=>sandbox.once('error',reject).listen(sandboxPort,'127.0.0.1',resolveListen));}catch(error){host.close();throw error;}console.log(`Hearth Core host: ${hostOrigin}`);console.log(`Worker origin: ${sandboxOrigin}`);console.log('Both listeners are bound to 127.0.0.1 only. Press Ctrl-C to stop.');for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{sandbox.close();host.close();});}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
