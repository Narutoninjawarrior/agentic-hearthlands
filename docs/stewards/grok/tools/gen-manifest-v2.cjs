
const fs=require('fs');
const d='/workspace/hearth-audit/';
const rooms=JSON.parse(fs.readFileSync(d+'f88-evidence/modular-rooms-v1.3.1.json','utf8')).rooms;
const full={
 'commons':{purpose:'The front door of Hearthlands: a living feed of what the community is building, with one primary action for a newcomer.',who:'Visitors (read), registered members (post), stewards (curate). Agents act only through scoped verbs.',currentWork:'Hearthlight feed mounted on / in the f88 working tree (uncommitted, per builder report). Date this field when it is next edited.',nextAction:'Point every room count on the feed at the single registry query.',studio:'none yet',reviewPath:'Posts about work link to the room that owns the work; review happens in that room, not on the feed.',evidence:'per project record, not re-verified (v1.3.1 lists status live-here; the working tree is not the served build)'},
 'pyrite64-studio':{purpose:'Edit and structurally check an N64 homebrew scene as JSON, then save a private draft and submit it for review.',who:'Makers draft; a different reviewer accepts or requests named changes. Agents may observe, propose and draft but never accept.',currentWork:'Scene editor and check working in the prototype; project generation, ROM build, emulator test and browser play are NOT_RUN.',nextAction:'Land project-file generation behind the pyrite64 adapter, still marked NOT_RUN for build.',studio:'Scene studio (this room) plus the desktop Pyrite64 editor',reviewPath:'Submit stamps a provenance manifest; a reviewer other than the maker accepts or requests changes with a note.',evidence:'v1.3.1 adapters[pyrite64].statusHere: edit + check working; generate/build/test/play NOT_RUN'},
 'living-town':{purpose:'Portal to the Living Town world, which is published as a separate static snapshot.',who:'Visitors follow the link; nobody is signed in on the other side.',currentWork:'Portal card labeled external on Home per the Dec 11 re-audit recorded in v1.3.1; return path and load-failure fallback are the open slice.',nextAction:'Add the explicit return path and the fallback copy shown when the external page does not load.',studio:'none yet',reviewPath:'Not reviewed here; the external platform owns its own review. This room only checks the link and fallback.',evidence:'v1.3.1 status external; the portal is never framed as merged or embedded (adapter external: new-tab, rel=noopener noreferrer, no credentials)'}
};
const byslug=Object.fromEntries(rooms.map(r=>[r.slug,r]));
const mk=(slug,access)=>{const r=byslug[slug];const f=full[slug];return {'$id':'urn:hearthlands:room:'+slug,path:'rooms/'+slug+'.room.json',schemaRef:'urn:hearthlands:schema:room/1',
 slug:r.slug,name:r.name,family:r.family,practice:r.practice,purpose:f.purpose,who:f.who,currentWork:f.currentWork,nextAction:f.nextAction,studio:f.studio,adapter:r.adapter,reviewPath:f.reviewPath,status:r.status,evidence:f.evidence,
 extension:{route:r.f88Route,posture:access}}};
const filled=[mk('commons',{roomRead:'open',note:'public by design; must be declared here under addendum A6'}),mk('pyrite64-studio',{agentHearth:'gated',note:'example per-room override: sessions in this room stay bound to the opener even in tailnet-build'}),mk('living-town',{})];
const sha={
 'modular-rooms-v1.3.1.json':'726878e176a66a33243a799d057f2bf67f30f2f55ba812186b96bafe2560b41c',
 'agent-hearth-v1.3.0.json':'9363825d18d4053042ba0a218a3ee057a99cb101b1b37e2fe3711683d202da04',
 'hearthlight-authority-addendum-v1.3.2-PROPOSED.json':'b431a4b17f2e13228a1131e54134292357b1747a3e9526155c372818297bdd0e',
 'accessPosture.PROPOSED.ts':'6a0e15161a2d3657a494f67e09b23a0ba8d3f4ca337e2c9363e3c4d8e97baa18',
 'contractValidator.PROPOSED.ts':'34dace798091deccbd1da67c490cc7f9e7b50a7d960465b717c6078d8b29d316'};
const missing=['purpose','who','currentWork','nextAction','studio','reviewPath','evidence'];
const pending=rooms.filter(r=>!full[r.slug]).map(r=>({'$ref':'urn:hearthlands:room:'+r.slug,path:'rooms/'+r.slug+'.room.json',slug:r.slug,name:r.name,family:r.family,practice:r.practice,status:r.status,adapter:r.adapter,completeness:'stub',missingRequiredFields:missing}));
const m={
 format:'hearthlands-artifact-manifest/2',version:'2.0.0-proposed',
 status:'PROPOSED template. Not adopted, not wired to any server. Written 2026-12-11 by Grok Bot (steward audit).',
 notes:['"$ref" values are URNs resolved through the modules index below, not file paths (JSON Schema guidance: identify by $id, bundle at build time). "path" is where the module lives in the pack.','Sample room modules are filled from facts already in v1.3.1; fields v1.3.1 never supplied are phrased as plans or marked per project record. Re-check each before adoption.'],
 core:{
  id:'urn:hearthlands:artifact:hearthlight',
  replaces:['modular-rooms-v1.3.1','agent-hearth-v1.3.0'],
  compat:{serverSchema:'>=1.3.0 <2.0.0',note:'Server reports its own range at /api/hearthlight/manifest (PROPOSED endpoint). Mismatch = refuse to drive a live build.',failureMode:'refuse'},
  integrity:{algorithm:'sha256',rule:'hash is over the exact bytes of each module file; manifest.integrity.manifestSha256 is computed over the manifest with that one field removed',manifestSha256:null,
   sourcesObserved:sha,
   sourcesObservedNote:'sha256 of the v1.3.x source files as they sit on the box in /workspace/hearth-audit on 2026-12-11.'},
  modules:{
   posture:{'$ref':'urn:hearthlands:module:posture',path:'modules/posture.module.json',sha256:null},
   rooms:{'$ref':'urn:hearthlands:module:rooms',path:'modules/rooms.registry.json',sha256:null},
   agentCapabilities:{'$ref':'urn:hearthlands:module:agent-capabilities',path:'modules/agent-capabilities.module.json',sha256:null},
   adapters:{'$ref':'urn:hearthlands:module:adapters',path:'modules/adapters.module.json',sha256:null},
   verification:{'$ref':'urn:hearthlands:module:verification',path:'modules/verification.module.json',sha256:null}},
  modulesNote:'In this template the five modules are inlined below so one file validates by itself. In a real pack each is its own file and sha256 is filled by the pack builder.'},
 posture:{
  '$id':'urn:hearthlands:module:posture',
  doors:{
   roomRead:{values:['open','gated'],meaning:'gated = canAccessRoom on room-keyed reads (addendum A6)'},
   writeAuth:{values:['open','gated'],meaning:'gated = minRung + actor-from-principal on mutating routes (A1,A2,A3,A5)'},
   fixtureActors:{values:['open','closed'],meaning:'open = body-supplied actors accepted (dev/fixture only)'},
   tokenMint:{values:['open','gated','closed'],meaning:'gated = steward only (A4)'},
   agentHearth:{values:['open','gated','closed'],meaning:'gated = agent and room binding (H1,H2)'}},
  presets:{
   'tailnet-build':{roomRead:'open',writeAuth:'open',fixtureActors:'open',tokenMint:'open',agentHearth:'open',allowedExposure:'tailnet-only',publicSafe:false},
   'review-demo':{roomRead:'open',writeAuth:'gated',fixtureActors:'closed',tokenMint:'gated',agentHearth:'gated',allowedExposure:'tailnet-or-invited-reviewers',publicSafe:false},
   'public-locked':{roomRead:'gated',writeAuth:'gated',fixtureActors:'closed',tokenMint:'gated',agentHearth:'gated',allowedExposure:'public',publicSafe:true}},
  presetsSource:'Door names, values and preset values copied from accessPosture.PROPOSED.ts (POSTURE_PRESETS); that file is the executable form, this is the declared form. The verification module checks they match.',
  selected:'tailnet-build',
  selectedBecause:'Ky, 2026-12-11: artifact stays open while it is only Ky and agents on Tailscale; changed before upload.',
  failClosed:'Unknown preset or unparsable override resolves to public-locked.',
  roomOverrides:{
   'pyrite64-studio':{agentHearth:'gated'},
   'commons':{roomRead:'open'}},
  roomOverrideRule:'Under public exposure a room override may not loosen writeAuth, fixtureActors or tokenMint. Per-room override sources are the room modules (extension.posture) and are merged here by the pack builder.'},
 rooms:{
  '$id':'urn:hearthlands:module:rooms',
  roomSchema:{'$id':'urn:hearthlands:schema:room/1',requiredFields:['slug','name','family','practice','purpose','who','currentWork','nextAction','studio','adapter','reviewPath','status','evidence'],count:13,source:'requiredFields list in modular-rooms-v1.3.1.json roomContract',
   enums:{status:['live-here','external','on-the-site','designed','catalogued'],adapter:['pyrite64','wasm4','external','none'],adapterNote:'v1.3.1 lists only these four adapter values but also defines godot, gb and hearth-session adapters; v2 takes the allowed values from the adapters module ids.'},
   extensionPoint:'Anything a module needs beyond the 13 fields goes under "extension" so the required set stays stable.'},
  countsRule:'Every count on every surface derives from the length of this registry after dedupe by slug. No surface types its own number.',
  registryCount:rooms.length,
  registryCountNote:'16 rooms mapped in v1.3.1. The live directory is described as 20 rooms and was never enumerated; reconciliation stays NOT_RUN.',
  complete:filled,
  pending:pending,
  pendingRule:'A pending room is a stub: strict validation fails until its module carries all 13 fields. A room is added by adding one module file and one registry line; retired by moving its status and leaving the slug reserved.',
  aliases:{'hearthlands':'platform-lab'}},
 agentCapabilities:{
  '$id':'urn:hearthlands:module:agent-capabilities',
  source:'agent-hearth-v1.3.0.json',
  verbs:['observe','claim','propose','submit','draft','message'],
  never_granted:['accept','grant','spend','speak_as','invite'],
  capability_keys:['code_edit','web_browse','file_write','message_send','build_run','review'],
  capabilityToVerbMapping:'UNDEFINED in v1.3.0: capability_keys and verbs are two vocabularies with no mapping. v2 requires a table here before an agent registry may grant a key.',
  examStates:['unexamined','shadow','armed','demoted'],
  sessions:{
   ownerRule:'agentId must equal principal.id or an agent the principal owns or claimed (addendum H1)',
   roomRule:'roomSlug must pass canAccessRoom for the principal (H2)',
   minutes:{min:5,max:120,source:'clamp observed in f88 server/lib/agent_hearth.ts: Math.min(120, Math.max(5, ...))'},
   endsInReceipt:true,
   receiptChain:{algorithm:'sha256',keyed:false,claim:'tamper-evident against partial edits only; not against anyone who can write the store (H4)'},
   execution:'NOT_RUN'},
  makerNeverChecker:true,
  verbCheckIsAdvisory:'The client-side verb check is a lookup. Any route that executes a verb re-checks server-side (H3).'},
 adapters:{
  '$id':'urn:hearthlands:module:adapters',
  statusEnum:['implemented','planned','disabled_not_run'],
  statusRule:'A status may only be "implemented" if a verification check exercises it. Anything that needs an unbuilt toolchain is disabled_not_run, never implemented.',
  entries:[
   {id:'pyrite64',status:'implemented',operations:{edit:'implemented',check:'implemented',generateProject:'planned',build:'disabled_not_run',compatTest:'disabled_not_run',play:'disabled_not_run'},source:'v1.3.1 adapters[pyrite64].statusHere'},
   {id:'wasm4',status:'implemented',operations:{playDemo:'implemented',loadCartridge:'planned'},note:'The demo is web code at WASM-4 limits, not a cartridge; the room says so.',source:'v1.3.1 adapters[wasm4].statusHere'},
   {id:'external',status:'implemented',operations:{openNewTab:'implemented'},note:'Portal link only; no credentials travel with the link.',source:'v1.3.1 adapters[external]'},
   {id:'hearth-session',status:'implemented',operations:{start:'implemented',heartbeat:'implemented',stop:'implemented',executeCode:'disabled_not_run'},note:'Timer, heartbeat and receipt. Not a sandbox.',source:'v1.3.1 adapters[hearth-session]'},
   {id:'godot',status:'disabled_not_run',source:'v1.3.1: DISABLED_NOT_RUN in the live /build adapter catalog'},
   {id:'gb-studio',status:'disabled_not_run',source:'v1.3.1 (listed there as id "gb"): DISABLED_NOT_RUN in the live /build catalog'}],
  planned:[{id:'web',status:'planned'},{id:'code',status:'planned'},{id:'sprite',status:'planned'},{id:'3d',status:'planned'},{id:'research',status:'planned'}],
  plannedNote:'These five ids appear in f88 shared/mechanicalBuilder.ts alongside pyrite64, godot, gb-studio, wasm4, but not in v1.3.1. They are listed so the two catalogs get merged into one, not grown separately. Their real status must be read from that file when the pack is built.',
  idNote:'v1.3.1 calls GB Studio "gb"; mechanicalBuilder.ts calls it "gb-studio". v2 uses gb-studio; the builder must keep an alias.'},
 verification:{
  '$id':'urn:hearthlands:module:verification',
  checkKinds:['http','script','test','manual'],
  availability:['exists-today','proposed'],
  checks:[
   {id:'V1',kind:'script',availability:'exists-today',run:'node hearth-audit-verify.mjs <checkout>',pass:'exit code and FAIL count per requirement',note:'Static source checks only; does not start a server.'},
   {id:'V2',kind:'script',availability:'proposed',run:'contractValidator.PROPOSED.ts against every room module',pass:'strict: 0 missing required fields; lenient: warnings only',note:'Tested on the two v1.3.x contracts by the earlier task; 16 of 16 rooms fail strict.'},
   {id:'V3',kind:'http',availability:'exists-today',run:'GET /api/health',pass:'200 and ready true'},
   {id:'V4',kind:'http',availability:'proposed',run:'GET /api/health',pass:'body.posture.preset equals manifest posture.selected; body.posture.doors equals the preset doors in this manifest',note:'Needs accessPosture wired into /api/health.'},
   {id:'V5',kind:'http',availability:'proposed',run:'GET /api/hearthlight/manifest',pass:'server manifest sha256 equals the pack manifest sha256; server compat range accepts this manifest version'},
   {id:'V6',kind:'test',availability:'proposed',run:'registry count equals the number rendered by Home, Rooms, Profile, People, World',pass:'one number everywhere (acceptance test T1)'},
   {id:'V7',kind:'test',availability:'proposed',run:'table-driven test over PUBLIC_API_ROUTES: no principal -> 401, below rung -> 403',pass:'all mutating non-visitor routes enforced (acceptance test T10)'},
   {id:'V8',kind:'test',availability:'proposed',run:'T11 to T15 from the authority addendum',pass:'all pass'},
   {id:'V9',kind:'manual',availability:'exists-today',run:'Confirm Tailscale Funnel is off and nothing public serves this build',pass:'Ky or an approved tailnet check confirms; this manifest cannot prove it'},
   {id:'V10',kind:'script',availability:'proposed',run:'diff declared adapter statuses against what the server catalog reports',pass:'no adapter is implemented here and disabled there, or the reverse'}],
  requiredFor:{
   'tailnet-build':{mustPass:['V3','V9'],shouldPass:['V1','V2'],waivers:['V1 may report FAIL for the open doors this preset declares (A1 to A6) as long as each FAIL is listed and V4 shows the real posture','V2 may run lenient'],mayDrive:'local and tailnet builds only'},
   'review-demo':{mustPass:['V3','V4','V6','V7','V9'],shouldPass:['V1','V2','V8'],waivers:[],mayDrive:'invited reviewers; writes are authenticated'},
   'public-locked':{mustPass:['V1','V2','V3','V4','V5','V6','V7','V8','V10'],shouldPass:[],waivers:[],mayDrive:'public upload',blockedIf:['any V1 FAIL','any room stub','posture.selected is not public-locked','any door looser than public-locked','V9 not confirmed']}},
  driftRule:'If any mustPass check fails or cannot run, the artifact may not drive that posture. "Cannot run" counts as failing for public-locked and as a recorded warning for tailnet-build.'},
 notRun:['Nothing in this manifest has been validated against a JSON Schema; only JSON well-formedness was checked.','No server implements /api/hearthlight/manifest or the posture block in /api/health today.','The 13 stub room modules do not exist as files.','Module sha256 fields are null until a pack builder writes them.']
};
fs.writeFileSync(d+'hearthlight-artifact-manifest-v2-PROPOSED.json',JSON.stringify(m,null,2)+'\n');
console.log('written',pending.length,'pending',filled.length,'filled');
