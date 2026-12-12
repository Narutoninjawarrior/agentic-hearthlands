(() => {
  'use strict';
  const ROOM = 'demo-room';
  const $ = id => document.getElementById(id);
  const state = { scene: null, selectedNode: null, azimuth: 0.82, elevation: 0.52, zoom: 1, dragging: false, last: null, lastReceiptId: null, stream: null, eventCount: 0 };
  const canvas = $('world');
  const ctx = canvas.getContext('2d');
  const tokenFor = action => window.KAEL_LOCAL_TEST_CAPABILITIES?.[action] ?? (action === 'read' ? window.KAEL_LOCAL_TEST_CAPABILITY : null);
  const sameOriginPath = path => new URL(path, location.origin).origin === location.origin ? path : null;
  const headers = action => ({ Accept: 'application/json', ...(tokenFor(action) ? { Authorization: `Bearer ${tokenFor(action)}` } : {}) });

  function colorRgb(hex) { return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)); }
  function shade(hex, factor) { const rgb = colorRgb(hex).map(channel => Math.max(0, Math.min(255, Math.round(channel * factor)))); return `rgb(${rgb.join(',')})`; }
  function rotated(point, degrees = [0, 0, 0]) {
    const [rx, ry, rz] = degrees.map(value => value * Math.PI / 180);
    let [x, y, z] = point;
    let nextY = y * Math.cos(rx) - z * Math.sin(rx); let nextZ = y * Math.sin(rx) + z * Math.cos(rx); y = nextY; z = nextZ;
    let nextX = x * Math.cos(ry) + z * Math.sin(ry); nextZ = -x * Math.sin(ry) + z * Math.cos(ry); x = nextX; z = nextZ;
    nextX = x * Math.cos(rz) - y * Math.sin(rz); nextY = x * Math.sin(rz) + y * Math.cos(rz); x = nextX; y = nextY;
    return [x, y, z];
  }
  function camera() {
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 900, height = rect.height || 520;
    const dims = state.scene?.dimensions ?? { width: 28, depth: 22, height: 12 };
    const fit = Math.min(width / (dims.width * 1.12), height / (dims.depth * .68 + dims.height * 1.35));
    return { width, height, scale: fit * state.zoom, ca: Math.cos(state.azimuth), sa: Math.sin(state.azimuth), ce: Math.cos(state.elevation), se: Math.sin(state.elevation) };
  }
  function project(point, cam) {
    const [x, y, z] = point;
    const side = x * cam.ca - z * cam.sa;
    const toward = x * cam.sa + z * cam.ca;
    const sx = cam.width * .5 + side * cam.scale;
    const sy = cam.height * .58 + (-y * cam.ce + toward * cam.se) * cam.scale;
    return { x: sx, y: sy, depth: toward * cam.ce + y * cam.se };
  }
  function worldPoint(node, local) {
    const scaled = local.map((v, i) => v * node.scale[i]);
    const p = rotated(scaled, node.rotation ?? [0, 0, 0]);
    return p.map((v, i) => v + node.position[i]);
  }
  function poly(points, fill, stroke = null) {
    if (!points.length) return;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function drawCube(node, cam) {
    const c = [[-.5,-.5,-.5],[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]].map(p => project(worldPoint(node,p),cam));
    const faces = [[0,1,2,3,.66],[4,5,6,7,1.13],[0,4,7,3,.88],[1,5,6,2,.76],[0,1,5,4,.73],[3,2,6,7,.94]];
    const water = node.category === 'water';
    faces.map(([a,b,cidx,d,light]) => ({ points:[c[a],c[b],c[cidx],c[d]], depth:(c[a].depth+c[b].depth+c[cidx].depth+c[d].depth)/4, light }))
      .sort((a,b) => a.depth-b.depth).forEach(face => poly(face.points, shade(node.color,face.light), water ? 'rgba(180,255,241,.22)' : 'rgba(9,28,31,.32)'));
  }
  function drawSphere(node, cam) {
    const center = project(node.position,cam);
    const xEdge = project(worldPoint(node,[.5,0,0]),cam), yEdge = project(worldPoint(node,[0,.5,0]),cam), zEdge = project(worldPoint(node,[0,0,.5]),cam);
    const rx = Math.max(2,Math.hypot(xEdge.x-center.x,xEdge.y-center.y)+Math.hypot(zEdge.x-center.x,zEdge.y-center.y)*.56);
    const ry = Math.max(2,Math.hypot(yEdge.x-center.x,yEdge.y-center.y)+Math.hypot(zEdge.x-center.x,zEdge.y)*.25);
    const gradient = ctx.createRadialGradient(center.x-rx*.24,center.y-ry*.38,1,center.x,center.y,Math.max(rx,ry));
    gradient.addColorStop(0,'#eff7cb'); gradient.addColorStop(.12,node.color); gradient.addColorStop(1,shade(node.color,.55));
    ctx.beginPath();ctx.ellipse(center.x,center.y,rx,ry,-.24,0,Math.PI*2);ctx.fillStyle=gradient;ctx.fill();
  }
  function drawCylinder(node, cam) {
    const top=[[-.5,.5,-.5],[.5,.5,-.5],[.5,.5,.5],[-.5,.5,.5]].map(p=>project(worldPoint(node,p),cam));
    const bottom=[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]].map(p=>project(worldPoint(node,p),cam));
    const faces=[[0,1,.73],[1,2,1],[2,3,1.12],[3,0,.84]].map(([a,b,light])=>({points:[bottom[a],bottom[b],top[b],top[a]],depth:(bottom[a].depth+bottom[b].depth+top[a].depth+top[b].depth)/4,light})).sort((a,b)=>a.depth-b.depth);
    faces.forEach(face=>poly(face.points,shade(node.color,face.light),'rgba(9,28,31,.32)'));
    poly(top,shade(node.color,1.2),'rgba(224,248,212,.36)');
  }
  function drawTorus(node, cam) {
    const steps=64; const points=[];
    for(let i=0;i<=steps;i++){const a=2*Math.PI*i/steps;const local=[.42*Math.cos(a),.42*Math.sin(a),0];points.push(project(worldPoint(node,local),cam));}
    const thickness=Math.max(2,node.scale[2]*cam.scale*.16);
    ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);
    ctx.strokeStyle=node.color;ctx.lineWidth=thickness;ctx.lineCap='round';ctx.globalAlpha=node.category==='water'?.84:1;ctx.stroke();ctx.globalAlpha=1;
    if(node.category==='water'){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.strokeStyle='rgba(230,255,234,.68)';ctx.lineWidth=Math.max(1,thickness*.13);ctx.stroke();}
  }
  function drawWaterwheelDetails(node,cam) {
    const center=project(node.position,cam);
    ctx.save();ctx.lineCap='round';ctx.strokeStyle='#E7C990';ctx.lineWidth=3;
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4;
      const end=project(worldPoint(node,[.39*Math.cos(angle),.39*Math.sin(angle),0]),cam);
      ctx.beginPath();ctx.moveTo(center.x,center.y);ctx.lineTo(end.x,end.y);ctx.stroke();
      const cup=project(worldPoint(node,[.42*Math.cos(angle),.42*Math.sin(angle),0]),cam);
      ctx.beginPath();ctx.ellipse(cup.x,cup.y,5.5,3.5,0,0,Math.PI*2);ctx.fillStyle='#C68652';ctx.fill();ctx.strokeStyle='#F2D49B';ctx.lineWidth=1.2;ctx.stroke();ctx.strokeStyle='#E7C990';ctx.lineWidth=3;
    }
    ctx.beginPath();ctx.arc(center.x,center.y,8,0,Math.PI*2);ctx.fillStyle='#E4B45D';ctx.fill();ctx.strokeStyle='#FFF0BB';ctx.lineWidth=2;ctx.stroke();ctx.restore();
  }
  function drawBackdrop(cam) {
    const sky=ctx.createLinearGradient(0,0,0,cam.height);sky.addColorStop(0,'#183c40');sky.addColorStop(.5,'#367568');sky.addColorStop(1,'#183b3e');ctx.fillStyle=sky;ctx.fillRect(0,0,cam.width,cam.height);
    const sun=ctx.createRadialGradient(cam.width*.8,cam.height*.18,2,cam.width*.8,cam.height*.18,cam.width*.18);sun.addColorStop(0,'rgba(255,222,146,.34)');sun.addColorStop(1,'rgba(255,222,146,0)');ctx.fillStyle=sun;ctx.fillRect(0,0,cam.width,cam.height);
    ctx.fillStyle='#d7be79';ctx.beginPath();ctx.arc(cam.width*.8,cam.height*.18,cam.width*.035,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='rgba(10,40,43,.27)';ctx.beginPath();ctx.moveTo(0,cam.height*.42);ctx.lineTo(cam.width*.12,cam.height*.30);ctx.lineTo(cam.width*.26,cam.height*.4);ctx.lineTo(cam.width*.43,cam.height*.25);ctx.lineTo(cam.width*.59,cam.height*.42);ctx.lineTo(cam.width*.74,cam.height*.31);ctx.lineTo(cam.width*.91,cam.height*.41);ctx.lineTo(cam.width,cam.height*.34);ctx.lineTo(cam.width,cam.height);ctx.lineTo(0,cam.height);ctx.fill();
    ctx.fillStyle='rgba(150,218,173,.12)';ctx.fillRect(0,cam.height*.75,cam.width,cam.height*.25);
  }
  function render() {
    if(!state.scene)return;
    const dpr=Math.min(window.devicePixelRatio||1,2),rect=canvas.getBoundingClientRect();
    const width=Math.max(1,rect.width),height=Math.max(1,rect.height);
    if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const cam=camera();drawBackdrop(cam);
    const drawables=state.scene.nodes.map(node=>({node,depth:project(node.position,cam).depth})).sort((a,b)=>a.depth-b.depth);
    for(const {node} of drawables.filter(item=>item.node.primitive!=='torus')){if(node.primitive==='cube')drawCube(node,cam);else if(node.primitive==='sphere')drawSphere(node,cam);else if(node.primitive==='cylinder')drawCylinder(node,cam);}
    for(const {node} of drawables.filter(item=>item.node.primitive==='torus'))drawTorus(node,cam);
    const wheel=state.scene.nodes.find(node=>node.id==='waterwheel-rim');if(wheel)drawWaterwheelDetails(wheel,cam);
    const label=`${state.scene.title} · ${state.scene.nodes.length} replaceable nodes`;
    ctx.fillStyle='rgba(8,24,26,.57)';ctx.fillRect(14,14,Math.min(width-28,390),30);ctx.fillStyle='#d7f3d9';ctx.font='700 11px system-ui';ctx.fillText(label,25,34);
  }
  function renderNodes() {
    const list=$('nodeList');list.replaceChildren();
    for(const node of state.scene.nodes){const button=document.createElement('button');button.type='button';button.textContent=node.name;button.className=state.selectedNode===node.id?'selected':'';button.addEventListener('click',()=>{state.selectedNode=node.id;renderNodes();renderDetail();});list.append(button);}
  }
  function renderDetail() {
    const node=state.scene.nodes.find(item=>item.id===state.selectedNode)??state.scene.nodes[0];
    if(!node)return;
    $('nodeDetail').replaceChildren();const title=document.createElement('strong');title.textContent=node.name;const detail=document.createElement('div');detail.textContent=`${node.category??'scene'} · ${node.primitive} · slot ${node.assetSlot} · position ${node.position.join(', ')} · replaceable=${node.replaceable}`;$('nodeDetail').append(title,detail);
  }
  function renderMetrics() {
    const groups={};for(const node of state.scene.nodes)groups[node.category??'uncategorized']=(groups[node.category??'uncategorized']??0)+1;
    $('nodeCount').textContent=`${state.scene.nodes.length} replaceable nodes`;
    $('sceneMetrics').textContent=`${Object.entries(groups).map(([key,value])=>`${key}: ${value}`).join(' · ')} · ${new Set(state.scene.nodes.map(node=>node.primitive)).size} primitives`;
  }
  function showResult(value) {
    $('operationResult').textContent=JSON.stringify(value,null,2);
    if(value?.receiptId)state.lastReceiptId=value.receiptId;
    $('operationState').textContent=`${value?.status??value?.disposition??'LOCAL_RESULT'} · model OFF · NOT_RUN`;
  }
  async function operation(name,body) {
    const path=sameOriginPath(`/api/systems/rooms/${encodeURIComponent(ROOM)}/womb1/${name}`);
    if(!path||!tokenFor('write')){showResult({status:'NOT_CONNECTED',reason:'No same-origin local write capability was injected.',model:'OFF',inference:'NOT_RUN',approval:'NOT_GRANTED'});return null;}
    $('operationState').textContent='LOCAL OPERATION IN FLIGHT';
    try{const response=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...headers('write')},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(`${response.status} ${data.error??'operation failed'}: ${data.message??''}`);showResult(data);return data;}
    catch(error){showResult({status:'LOCAL_OPERATION_FAILED',message:error.message,approval:'NOT_GRANTED',model:'OFF',inference:'NOT_RUN'});return null;}
  }
  async function roomRead() {
    const path=sameOriginPath(`/api/systems/rooms/${encodeURIComponent(ROOM)}`);
    if(!path||!tokenFor('read')){$('roomSummary').textContent='NOT_CONNECTED — no same-origin read capability is available.';return;}
    try{const response=await fetch(path,{credentials:'same-origin',headers:headers('read')});const data=await response.json();if(!response.ok)throw new Error(`${response.status} ${data.message??'read failed'}`);$('roomBadge').textContent='LOCAL ROOM ADAPTER · READ';$('roomBadge').classList.add('connected');$('roomSummary').textContent=`${data.source} · room ${data.roomSlug} · relay ${data.authority.relay} · production ${data.authority.production} · maker/checker ${data.authority.independentMakerChecker}`;
      const counts=[['Packets',data.packets.length],['Receipts',data.receipts.length],['Reviews',data.reviews.length],['Room events',data.ledgerEvents.length+data.eventBus.events.length],['Artifacts',data.artifacts.length],['Waterwheel',data.waterwheelReceipts.length]];$('roomData').replaceChildren(...counts.map(([label,value])=>{const box=document.createElement('div');const span=document.createElement('span');span.textContent=label;const strong=document.createElement('b');strong.textContent=String(value);box.append(span,strong);return box;}));
    }catch(error){$('roomSummary').textContent=`LOCAL READ FAILED — ${error.message}`;}
  }
  async function toggleStream() {
    if(state.stream){state.stream.abort();state.stream=null;$('streamRoom').textContent='Open room stream';$('roomSummary').textContent+=' · stream closed by viewer';return;}
    const path=sameOriginPath(`/api/systems/rooms/${encodeURIComponent(ROOM)}/stream`);
    if(!path||!tokenFor('read')){$('roomSummary').textContent='NOT_CONNECTED — a same-origin read capability is required for streaming.';return;}
    const controller=new AbortController();state.stream=controller;$('streamRoom').textContent='Close room stream';$('roomSummary').textContent='Opening exact-room read stream…';
    try{const response=await fetch(path,{headers:headers('read'),credentials:'same-origin',signal:controller.signal});if(!response.ok)throw new Error(`HTTP ${response.status}`);$('roomSummary').textContent='Room stream connected · exact room scope · Relay NOT_CONNECTED';const reader=response.body.getReader();const decoder=new TextDecoder();let carry='';
      while(true){const {done,value}=await reader.read();if(done)break;carry+=decoder.decode(value,{stream:true});const frames=carry.split('\n\n');carry=frames.pop()??'';for(const frame of frames){const event=(frame.match(/^event: (.*)$/m)?.[1]??'message');if(event==='replay-gap')continue;const raw=frame.match(/^data: (.*)$/m)?.[1];if(!raw)continue;let parsed;try{parsed=JSON.parse(raw);}catch{parsed={};}state.eventCount++;$('roomSummary').textContent=`Stream ${event} · ${state.eventCount} event(s) · room ${ROOM} · Relay NOT_CONNECTED`;}}
    }catch(error){if(error.name!=='AbortError')$('roomSummary').textContent=`LOCAL STREAM CLOSED — ${error.message}`;}
    finally{if(state.stream===controller){state.stream=null;$('streamRoom').textContent='Open room stream';}}
  }

  async function load() {
    try{const response=await fetch('./scene-manifest.v1.json',{cache:'no-store'});if(!response.ok)throw new Error(`manifest HTTP ${response.status}`);state.scene=await response.json();state.selectedNode=state.scene.nodes.find(node=>node.id==='waterwheel-rim')?.id??state.scene.nodes[0]?.id??null;renderNodes();renderDetail();renderMetrics();render();$('roomBadge').textContent='LOCAL ROOM ADAPTER · NOT CONNECTED';}
    catch(error){$('nodeCount').textContent='SCENE LOAD FAILED';$('sceneMetrics').textContent=error.message;}
  }
  canvas.addEventListener('pointerdown',event=>{state.dragging=true;state.last=[event.clientX,event.clientY];canvas.setPointerCapture(event.pointerId);});
  canvas.addEventListener('pointermove',event=>{if(!state.dragging)return;const dx=event.clientX-state.last[0],dy=event.clientY-state.last[1];state.last=[event.clientX,event.clientY];state.azimuth+=dx*.008;state.elevation=Math.max(.15,Math.min(1.1,state.elevation+dy*.006));render();});
  canvas.addEventListener('pointerup',()=>{state.dragging=false;});canvas.addEventListener('pointercancel',()=>{state.dragging=false;});
  canvas.addEventListener('wheel',event=>{event.preventDefault();state.zoom=Math.max(.7,Math.min(1.8,state.zoom*(event.deltaY>0?.92:1.08)));render();},{passive:false});
  window.addEventListener('resize',render);
  $('compareButton').addEventListener('click',()=>operation('compare',{leftCandidateId:$('candidateId').value,rightCandidateId:'tidal-grove-alternate'}));
  $('validateButton').addEventListener('click',()=>operation('validate',{candidateId:$('candidateId').value}));
  $('forkButton').addEventListener('click',()=>state.lastReceiptId?operation('fork',{candidateId:$('candidateId').value,parentReceiptId:state.lastReceiptId}):showResult({status:'FORK_REQUIRES_PARENT_RECEIPT',approval:'NOT_GRANTED'}));
  $('haltButton').addEventListener('click',()=>operation('halt',{candidateId:$('candidateId').value,parentReceiptId:state.lastReceiptId,reason:'Human requested local candidate halt'}));
  $('connectRoom').addEventListener('click',roomRead);$('streamRoom').addEventListener('click',toggleStream);
  window.addEventListener('beforeunload',()=>state.stream?.abort());
  window.TidalGrove={state,render,roomRead,operation};
  load();
})();
