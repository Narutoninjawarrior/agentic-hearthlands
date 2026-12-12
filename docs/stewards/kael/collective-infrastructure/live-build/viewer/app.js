/* Adapter boundary: replace only these functions when the injected local test server's API is known. */
(() => {
  'use strict';
  const MAX_PAYLOAD = 4096;
  const state = { connected: false, envelope: null, revisions: null, selectedId: null };
  const $ = (id) => document.getElementById(id);
  const text = (value) => value == null ? '—' : String(value);
  const safeId = () => encodeURIComponent($('artifactId').value.trim());
  const sameOriginPath = (path) => new URL(path, window.location.origin).origin === window.location.origin ? path : null;
  const localTestHeaders = (action = 'read') => {
    const token = window.KAEL_LOCAL_TEST_CAPABILITIES?.[action] ?? window.KAEL_LOCAL_TEST_CAPABILITY;
    return typeof token === 'string' && token ? { Authorization: `Bearer ${token}` } : {};
  };
  const api = {
    async getArtifact(id) {
      const path = sameOriginPath(`/api/artifacts/${encodeURIComponent(id)}`);
      if (!path) throw new Error('Same-origin read required');
      const response = await fetch(path, { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json', ...localTestHeaders() } });
      return parseResponse(response);
    },
    async getRevisions(id) {
      const path = sameOriginPath(`/api/artifacts/${encodeURIComponent(id)}/revisions`);
      if (!path) throw new Error('Same-origin read required');
      const response = await fetch(path, { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json', ...localTestHeaders() } });
      return parseResponse(response);
    },
    async patchArtifact(id, body) {
      const path = sameOriginPath(`/api/artifacts/${encodeURIComponent(id)}`);
      if (!path) throw new Error('Same-origin write required');
      const response = await fetch(path, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...localTestHeaders('write') }, body: JSON.stringify(body) });
      return { status: response.status, data: await parseResponse(response, true) };
    }
  };
  async function parseResponse(response, allowErrorBody = false) {
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) { throw new Error('Server returned non-JSON'); }
    if (!response.ok && !allowErrorBody) throw new Error(`Read failed (${response.status})`);
    return data;
  }
  function setActivity(message, danger = false) { $('activity').textContent = message; $('activity').style.color = danger ? 'var(--danger)' : ''; }
  function setConnected(connected) {
    state.connected = connected;
    const badge = $('connectionBadge'); badge.textContent = connected ? 'CONNECTED — LOCAL TEST' : 'STALE — NOT CONNECTED'; badge.className = `status-badge ${connected ? 'live' : 'stale'}`;
    $('refreshButton').disabled = !connected; $('patchButton').disabled = !connected || !state.envelope;
    $('writeState').textContent = connected ? 'WRITE ARMED — EXPECTED VALUES REQUIRED' : 'WRITE DISABLED'; $('writeState').className = `pill ${connected ? '' : 'disabled'}`;
    $('safetyText').textContent = connected ? 'Connected only to the injected same-origin local test server. This is not a production connection; all writes require optimistic concurrency values.' : 'No local test server is connected. The view is stale, reads are unavailable, and writes are disabled. No current-accepted badge is shown.';
  }
  function renderEnvelope(data) {
    state.envelope = data || {};
    const fields = [['Artifact', data?.id ?? data?.artifactId], ['Revision', data?.revision ?? data?.revisionId ?? data?.epoch], ['Epoch', data?.epoch], ['Content SHA-256', data?.contentSha256 ?? data?.content_sha256], ['Parent', data?.parentContentSha256 ?? data?.parent ?? data?.parentRevision]];
    $('envelope').replaceChildren(...fields.map(([label, value]) => { const row = document.createElement('div'); const dt = document.createElement('dt'); const dd = document.createElement('dd'); dt.textContent = label; dd.textContent = text(value); row.append(dt, dd); return row; }));
    $('artifactReadState').textContent = 'READ';
    const receipts = Array.isArray(data?.receipts) ? data.receipts : Array.isArray(data?.checkpoints) ? data.checkpoints : [];
    $('receiptTree').replaceChildren(...(receipts.length ? receipts.map((item, index) => { const node = document.createElement('div'); node.className = 'tree-node'; const strong = document.createElement('strong'); const span = document.createElement('span'); strong.textContent = text(item?.name ?? item?.kind ?? `Checkpoint ${index + 1}`); span.textContent = `status: ${text(item?.status ?? 'observed')} · receipt: ${text(item?.receiptId ?? item?.id)}`; node.append(strong, span); return node; }) : [Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No receipt tree/checkpoints returned.' })]));
  }
  function renderRevisions(data) {
    state.revisions = data; const list = Array.isArray(data) ? data : (Array.isArray(data?.revisions) ? data.revisions : []);
    $('pairwise').replaceChildren(...(list.length ? list.map((item) => { const row = document.createElement('div'); row.className = 'revision'; const strong = document.createElement('strong'); const span = document.createElement('span'); strong.textContent = `Revision ${text(item?.epoch ?? item?.revision ?? item?.revisionId)}`; span.textContent = `current ${text(item?.contentSha256)} · parent ${text(item?.parentContentSha256 ?? item?.parent)}`; row.append(strong, span); return row; }) : [Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No revisions returned.' })]));
  }
  async function connect() { setConnected(false); setActivity('Reading local test server…'); try { const id = $('artifactId').value.trim(); if (!id) throw new Error('Artifact ID is required'); const [artifact, revisions] = await Promise.all([api.getArtifact(id), api.getRevisions(id)]); if (id !== $('artifactId').value.trim()) throw new Error('Artifact selection changed; read again'); if ((artifact?.artifactId ?? artifact?.id) !== id) throw new Error('Artifact response did not match selection'); state.selectedId = id; renderEnvelope(artifact); renderRevisions(revisions); setConnected(true); setActivity('Read complete. Draft remains local until PATCH succeeds.'); } catch (error) { setActivity(`STALE — ${error.message}`, true); $('artifactReadState').textContent = 'NOT_RUN'; } }
  function draftBody() { const raw = $('payloadDraft').value; if (raw.length > MAX_PAYLOAD) throw new Error('Draft exceeds 4,096 characters'); let payload; try { payload = JSON.parse(raw); } catch (_) { throw new Error('Draft must be valid JSON'); } if (!state.connected || !state.envelope || state.selectedId !== $('artifactId').value.trim()) throw new Error('Read the selected artifact while connected first'); return { expectedEpoch: state.envelope.epoch, expectedContentSha256: state.envelope.contentSha256 ?? state.envelope.content_sha256, payload }; }
  async function patch() { let body; try { body = draftBody(); } catch (error) { $('patchResult').textContent = error.message; $('patchResult').style.color = 'var(--danger)'; return; } $('patchResult').textContent = 'PATCH in flight…'; try { const result = await api.patchArtifact(state.selectedId, body); if (result.status === 409) { $('patchResult').textContent = '409 CONFLICT — draft preserved; refresh and reconcile before retrying.'; $('patchResult').style.color = 'var(--danger)'; return; } if (result.status < 200 || result.status >= 300) { if ([401, 403, 503].includes(result.status)) setConnected(false); throw new Error(`PATCH failed (${result.status})`); } $('patchResult').textContent = 'PATCH accepted by local test server. Refresh reads to inspect the new envelope.'; $('patchResult').style.color = 'var(--accent)'; } catch (error) { setConnected(false); $('patchResult').textContent = `PATCH outcome not confirmed — ${error.message}. Draft preserved; reconnect and inspect before retrying.`; $('patchResult').style.color = 'var(--danger)'; } }
  $('connectButton').addEventListener('click', connect); $('refreshButton').addEventListener('click', connect); $('patchButton').addEventListener('click', patch); $('artifactId').addEventListener('input', () => { setConnected(false); setActivity('Selection changed; last snapshot is stale.'); }); $('payloadDraft').addEventListener('input', () => { $('patchPreview').textContent = JSON.stringify({ expectedEpoch: state.envelope?.epoch ?? null, expectedContentSha256: state.envelope?.contentSha256 ?? state.envelope?.content_sha256 ?? null, payload: (() => { try { return JSON.parse($('payloadDraft').value); } catch (_) { return '[invalid JSON]'; } })() }, null, 2); });
  setConnected(false);
  window.KaelViewer = { api, state };
})();
