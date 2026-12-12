(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');
  const state = { data: null, nodes: [], yaw: -0.62, pitch: -0.28, zoom: 1, selected: null, drag: null, points: [] };
  const COLORS = { receipt: '#2b7880', model: '#e8b96a', fork: '#986746', output: '#89b4a8' };
  const MAX_BYTES = 1_000_000;
  const hashPattern = /^[a-f0-9]{64}$/;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

  function validateData(data) {
    const errors = [];
    if (!isObj(data)) return ['scene data must be an object'];
    if (data.schemaVersion !== 'waterwheel.scene-data.v1') errors.push('unsupported schemaVersion');
    if (data.boundary !== 'LOCAL_FIXTURE_ONLY') errors.push('only LOCAL_FIXTURE_ONLY scene data is accepted');
    if (typeof data.title !== 'string' || data.title.length > 160 || typeof data.source !== 'string' || data.source.length > 240) errors.push('bounded title/source are required');
    if (JSON.stringify(data).length > MAX_BYTES) errors.push('scene JSON exceeds 1 MB');
    if (!isObj(data.integrity) || data.integrity.ok !== true || !Number.isSafeInteger(data.integrity.count)) errors.push('scene integrity must be verified and counted');
    if (!Array.isArray(data.receipts) || !Array.isArray(data.outputs) || data.receipts.length + data.outputs.length < 1 || data.receipts.length + data.outputs.length > 128) errors.push('expected 1..128 graph nodes');
    if (Array.isArray(data.notes) && (data.notes.length > 32 || data.notes.some(n => typeof n !== 'string' || n.length > 240))) errors.push('notes must be bounded text');
    const nodes = [...(Array.isArray(data.receipts) ? data.receipts : []), ...(Array.isArray(data.outputs) ? data.outputs : [])];
    const ids = new Set();
    for (const [i, node] of nodes.entries()) {
      if (!isObj(node)) { errors.push(`node ${i} must be an object`); continue; }
      if (typeof node.id !== 'string' || !node.id || node.id.length > 200 || ids.has(node.id)) errors.push(`node ${i} has an invalid or duplicate id`);
      ids.add(node.id);
      if (node.parentId !== null && typeof node.parentId !== 'string') errors.push(`node ${i} parentId must be null or text`);
      if (typeof node.kind !== 'string' || node.kind.length > 80) errors.push(`node ${i} kind is invalid`);
      if (typeof node.contentHash !== 'string' || !hashPattern.test(node.contentHash)) errors.push(`node ${i} contentHash must be lowercase SHA-256`);
      if (!Array.isArray(node.position) || node.position.length !== 3 || node.position.some(x => typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 100)) errors.push(`node ${i} position must be three bounded numbers`);
      if (!isObj(node.payload)) errors.push(`node ${i} payload must be JSON object data`);
    }
    for (const node of nodes) if (node?.parentId && !nodes.some(parent => parent?.id === node.parentId)) errors.push(`node ${node.id ?? '?'} references an unknown parent`);
    if (errors.length) return [...new Set(errors)];
    return [];
  }

  function category(node) {
    if (node.kind === 'recorded-model-output') return 'output';
    if (node.kind.includes('model')) return 'model';
    if (node.kind === 'fork') return 'fork';
    return 'receipt';
  }
  function hashShort(value) { return typeof value === 'string' ? value.slice(0, 12) + '…' : '—'; }
  function transform(point) {
    const [x, y, z] = point;
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const rx = x * cy - z * sy;
    const rz = x * sy + z * cy;
    const ry = y * cp - rz * sp;
    const depth = y * sp + rz * cp;
    const factor = (52 * state.zoom) / (1 + Math.max(-0.35, depth * 0.025));
    return { x: canvas.clientWidth / 2 + rx * factor, y: canvas.clientHeight / 2 - ry * factor, depth };
  }
  function colorShade(color, amount) {
    const n = Number.parseInt(color.slice(1), 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amount));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
    const b = Math.max(0, Math.min(255, (n & 255) + amount));
    return `rgb(${r} ${g} ${b})`;
  }
  function nodeLabel(node) { return `${node.kind}\n${hashShort(node.id)}`; }
  function drawCube(node, projected, selected) {
    const size = 0.34;
    const corners = [];
    for (let x of [-size, size]) for (let y of [-size, size]) for (let z of [-size, size]) corners.push({ raw: [node.position[0] + x, node.position[1] + y, node.position[2] + z], x, y, z });
    const points = corners.map(c => transform(c.raw));
    const idx = (x, y, z) => (x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0);
    const faces = [
      { ids: [idx(-1,-1,-1), idx(1,-1,-1), idx(1,1,-1), idx(-1,1,-1)], shade: -22, faceDepth: -1 },
      { ids: [idx(-1,-1,1), idx(1,-1,1), idx(1,1,1), idx(-1,1,1)], shade: 5, faceDepth: 1 },
      { ids: [idx(-1,1,-1), idx(1,1,-1), idx(1,1,1), idx(-1,1,1)], shade: 28, faceDepth: 0 },
      { ids: [idx(1,-1,-1), idx(1,1,-1), idx(1,1,1), idx(1,-1,1)], shade: -8, faceDepth: 0 },
      { ids: [idx(-1,-1,-1), idx(-1,1,-1), idx(-1,1,1), idx(-1,-1,1)], shade: -38, faceDepth: 0 },
      { ids: [idx(-1,-1,-1), idx(1,-1,-1), idx(1,-1,1), idx(-1,-1,1)], shade: -48, faceDepth: 0 },
    ].map(face => ({ ...face, depth: face.ids.reduce((sum, i) => sum + points[i].depth, 0) / 4 })).sort((a,b) => a.depth - b.depth);
    const base = COLORS[category(node)];
    for (const face of faces) {
      ctx.beginPath(); face.ids.forEach((i,j) => { const p = points[i]; if (j === 0) ctx.moveTo(p.x,p.y); else ctx.lineTo(p.x,p.y); }); ctx.closePath();
      ctx.fillStyle = colorShade(base, face.shade); ctx.fill(); ctx.strokeStyle = selected ? '#fff0bd' : '#101a21'; ctx.lineWidth = selected ? 2 : 1; ctx.stroke();
    }
    const center = transform(node.position);
    ctx.fillStyle = '#e9eee8'; ctx.font = '12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const lines = nodeLabel(node).split('\n'); lines.forEach((line,i) => ctx.fillText(line, center.x, center.y + 28 + i * 14));
    projected.set(node.id, center);
  }
  function render() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
    const gradient = ctx.createRadialGradient(width * .46, height * .46, 10, width * .46, height * .46, Math.max(width,height));
    gradient.addColorStop(0,'#1c353b'); gradient.addColorStop(1,'#101a21'); ctx.fillStyle=gradient; ctx.fillRect(0,0,width,height);
    state.points = [];
    if (!state.nodes.length) { $('empty').hidden = false; return; }
    $('empty').hidden = true;
    const projected = new Map();
    for (const node of state.nodes) projected.set(node.id, transform(node.position));
    ctx.lineWidth = 2; ctx.strokeStyle = '#718a87';
    for (const node of state.nodes) if (node.parentId) {
      const from = projected.get(node.parentId), to = projected.get(node.id);
      if (!from || !to) continue;
      ctx.beginPath(); ctx.moveTo(from.x,from.y); ctx.lineTo(to.x,to.y); ctx.stroke();
    }
    const sorted = [...state.nodes].sort((a,b) => projected.get(a.id).depth - projected.get(b.id).depth);
    for (const node of sorted) drawCube(node, projected, state.selected === node.id);
    state.points = [...projected.entries()].map(([id,p]) => ({id,x:p.x,y:p.y}));
  }
  function showSelection(node) {
    if (!node) { $('nodeTitle').textContent = 'No selection'; $('nodeKind').textContent = 'Select a 3D node to inspect its linked data.'; $('payload').textContent = state.data ? 'Choose a node.' : 'No data loaded.'; return; }
    $('nodeTitle').textContent = node.kind;
    $('nodeKind').textContent = node.payload?.playback === 'RECORDED_ONLY' ? 'Stored model output; shown without rerunning it.' : 'Local receipt record; not an approval or authority.';
    const fields = [['Receipt / output ID', node.id], ['Parent', node.parentId ?? 'Root'], ['Content hash', node.contentHash], ['Scene boundary', state.data?.boundary ?? '—']];
    $('facts').replaceChildren(...fields.map(([label,value]) => { const wrap=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd'); dt.textContent=label;dd.textContent=String(value);wrap.append(dt,dd);return wrap; }));
    $('payload').textContent = JSON.stringify(node.payload,null,2);
  }
  function loadData(data) {
    const errors = validateData(data);
    if (errors.length) throw new Error(errors.join('; '));
    state.data = data;
    state.nodes = [...data.receipts, ...data.outputs];
    state.selected = state.nodes[0]?.id ?? null;
    $('boundary').textContent = data.boundary;
    $('integrity').textContent = `HASH TREE OK · ${state.nodes.length} NODES`;
    $('sceneNotes').textContent = (data.notes ?? []).join(' ');
    showSelection(state.nodes.find(n => n.id === state.selected));
    render();
  }
  $('loadDemo').addEventListener('click', async () => {
    try { const response = await fetch('./data/waterwheel-demo.v1.json', { credentials: 'same-origin' }); if (!response.ok) throw new Error(`demo data read failed (${response.status})`); loadData(await response.json()); }
    catch (error) { $('integrity').textContent = `LOAD FAILED · ${error.message}`; }
  });
  $('fileInput').addEventListener('change', async event => {
    const file = event.target.files?.[0]; if (!file) return;
    try { if (file.size > MAX_BYTES) throw new Error('scene JSON exceeds 1 MB'); loadData(JSON.parse(await file.text())); }
    catch (error) { $('integrity').textContent = `REJECTED · ${error.message}`; }
    event.target.value = '';
  });
  canvas.addEventListener('pointerdown', event => { state.drag = {x:event.clientX,y:event.clientY,moved:false}; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', event => { if (!state.drag) return; const dx=event.clientX-state.drag.x,dy=event.clientY-state.drag.y; if(Math.abs(dx)+Math.abs(dy)>1)state.drag.moved=true; state.yaw+=dx*0.008; state.pitch=Math.max(-1.15,Math.min(1.15,state.pitch+dy*0.006)); state.drag.x=event.clientX;state.drag.y=event.clientY;render(); });
  canvas.addEventListener('pointerup', event => {
    if (!state.drag) return;
    if (!state.drag.moved) { const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top; const hit=[...state.points].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0]; if(hit&&Math.hypot(hit.x-x,hit.y-y)<44){state.selected=hit.id;showSelection(state.nodes.find(n=>n.id===hit.id));render();} }
    state.drag=null;
  });
  canvas.addEventListener('wheel', event => { event.preventDefault(); state.zoom=Math.max(.55,Math.min(1.8,state.zoom*(event.deltaY<0?1.08:.92)));render(); },{passive:false});
  new ResizeObserver(render).observe(canvas);
  render();
  window.Waterwheel3D = { loadData, validateData, state };
})();
