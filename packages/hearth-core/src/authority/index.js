export const ERROR = Object.freeze({
  AUTH_REQUIRED:'AUTH_REQUIRED_401', RUNG_FORBIDDEN:'RUNG_FORBIDDEN_403', ROOM_REQUIRED:'ROOM_REQUIRED_400',
  ROOM_FORBIDDEN:'ROOM_FORBIDDEN_403', POSTURE_UNSET:'POSTURE_UNSET_403', TOKEN_MINT_FORBIDDEN:'TOKEN_MINT_FORBIDDEN_403',
  SELF_REVIEW:'SELF_REVIEW_409', ROUTE_MANIFEST_INVALID:'ROUTE_MANIFEST_INVALID_400', NOT_FOUND:'ROOM_SCOPED_NOT_FOUND_404', BAD_REQUEST:'BAD_REQUEST_400'
});
export class AuthorityError extends Error { constructor(code,message){super(message);this.name='AuthorityError';this.code=code;} }
const RUNG = Object.freeze({ visitor:0, member:1, builder:2, steward:3, owner:4 });
const LOCKED = Object.freeze({roomRead:'gated',writeAuth:'gated',fixtureActors:'closed',tokenMint:'gated',agentHearth:'gated'});
const PRESETS = Object.freeze({
  'tailnet-build':Object.freeze({roomRead:'open',writeAuth:'open',fixtureActors:'open',tokenMint:'open',agentHearth:'open'}),
  'review-demo':Object.freeze({roomRead:'open',writeAuth:'gated',fixtureActors:'closed',tokenMint:'gated',agentHearth:'gated'}),
  'public-locked':LOCKED
});
const TOKENS = ['hrth_','hrt_','hst_'];
const validDoor = (door,value) => ({roomRead:['open','gated'],writeAuth:['open','gated'],fixtureActors:['open','closed'],tokenMint:['open','gated','closed'],agentHearth:['open','gated','closed']}[door] ?? []).includes(value);

export function resolveAccessPosture({env={},overrides={}}={}) {
  const requested=String(env.HEARTH_POSTURE??'').trim().toLowerCase();
  const warnings=[]; const fellBack=!Object.hasOwn(PRESETS,requested);
  if(fellBack)warnings.push(requested?'unknown HEARTH_POSTURE; using public-locked':'HEARTH_POSTURE unset; using public-locked');
  const preset=fellBack?'public-locked':requested; const doors={...PRESETS[preset]};
  for(const [door,value] of Object.entries(overrides.doors??{})) if(Object.hasOwn(doors,door)) doors[door]=validDoor(door,value)?value:LOCKED[door];
  const roomOverrides=Object.create(null);
  for(const [slug,policy] of Object.entries(overrides.roomOverrides??{})) {
    if(!slug.trim()||!policy||typeof policy!=='object')continue;
    roomOverrides[slug]={};
    for(const [door,value] of Object.entries(policy)) if(Object.hasOwn(doors,door))roomOverrides[slug][door]=validDoor(door,value)?value:LOCKED[door];
  }
  return Object.freeze({preset,doors:Object.freeze(doors),roomOverrides:Object.freeze(roomOverrides),fellBack,warnings:Object.freeze(warnings),publicExpose:/^(1|true|yes|on)$/i.test(String(env.HEARTH_PUBLIC_EXPOSE??''))});
}
export function effectiveDoor(posture,door,roomSlug) { return posture?.roomOverrides?.[roomSlug]?.[door] ?? posture?.doors?.[door] ?? LOCKED[door]; }

function bearer(request) {
  const headers=request?.headers;
  const raw=typeof headers?.get==='function' ? headers.get('authorization') : headers?.authorization ?? headers?.Authorization ?? '';
  const match=/^Bearer\s+([^\s]+)$/i.exec(String(raw)); return match?.[1] ?? null;
}
export async function resolvePrincipal(request,tokenStore) {
  const token=bearer(request);
  if(!token||!TOKENS.some(prefix=>token.startsWith(prefix)))return null;
  const principal=await tokenStore?.get?.(token);
  if(!principal||typeof principal.id!=='string'||!principal.id)return null;
  return Object.freeze({id:principal.id,handle:String(principal.handle??''),rung:Object.hasOwn(RUNG,principal.rung)?principal.rung:'visitor',roomSlugs:Object.freeze([...(principal.roomSlugs??[])])});
}
export function requireRung(principal,minimum='member') {
  if(!principal)throw new AuthorityError(ERROR.AUTH_REQUIRED,'authenticated bearer principal required');
  if(!Object.hasOwn(RUNG,minimum)||RUNG[principal.rung] < RUNG[minimum])throw new AuthorityError(ERROR.RUNG_FORBIDDEN,`minimum rung ${minimum} required`);
  return principal;
}
export function requirePosture(posture,door,roomSlug) {
  if(!posture||posture.fellBack) {
    if(door==='writeAuth'||door==='tokenMint'||door==='agentHearth')throw new AuthorityError(ERROR.POSTURE_UNSET,'posture is unset or public-locked; privileged door denied');
  }
  const mode=effectiveDoor(posture,door,roomSlug);
  if(mode==='closed')throw new AuthorityError(ERROR.RUNG_FORBIDDEN,`${door} door is closed`);
  return mode;
}
export function guardRoom(principal,roomSlug,{posture,action='read',minimumRung='member'}={}) {
  if(typeof roomSlug!=='string'||!roomSlug.trim())throw new AuthorityError(ERROR.ROOM_REQUIRED,'explicit roomSlug is required');
  const slug=roomSlug.trim(); const door=action==='read'?'roomRead':'writeAuth'; const mode=requirePosture(posture,door,slug);
  if(action!=='read')requireRung(principal,minimumRung);
  if(mode==='gated') {
    requireRung(principal,action==='read'?'member':minimumRung);
    if(!principal.roomSlugs.includes(slug))throw new AuthorityError(ERROR.ROOM_FORBIDDEN,`principal has no access to room ${slug}`);
  }
  return slug;
}
export function resolveInRoom(records,roomSlug,key) {
  if(typeof roomSlug!=='string'||!roomSlug.trim())throw new AuthorityError(ERROR.ROOM_REQUIRED,'explicit roomSlug is required');
  const row=(Array.isArray(records)?records:[]).find(item=>item?.roomSlug===roomSlug&&item?.key===key);
  if(!row)throw new AuthorityError(ERROR.NOT_FOUND,`item not found in room ${roomSlug}`);
  return row;
}
export async function mintForPrincipal(principal,targetPrincipalId,{posture,resolveTarget,issuer}={}) {
  requirePosture(posture,'tokenMint');
  requireRung(principal,'steward');
  if(typeof targetPrincipalId!=='string'||!targetPrincipalId||typeof resolveTarget!=='function')throw new AuthorityError(ERROR.TOKEN_MINT_FORBIDDEN,'target principal must be looked up by id in trusted identity storage');
  const target=await resolveTarget(targetPrincipalId);
  if(!target||target.id!==targetPrincipalId||!target.handle)throw new AuthorityError(ERROR.TOKEN_MINT_FORBIDDEN,'claimed handles cannot establish a principal identity');
  if(typeof issuer!=='function')throw new AuthorityError(ERROR.TOKEN_MINT_FORBIDDEN,'trusted token issuer is unavailable');
  return issuer(target);
}
export function validateRouteManifest(routes) {
  const errors=[]; const seen=new Set();
  if(!Array.isArray(routes))return {ok:false,errors:['routes must be an array']};
  for(const [i,route] of routes.entries()) {
    const label=`routes[${i}]`; const method=String(route?.method??'').toUpperCase(); const path=String(route?.path??'');
    if(!['GET','POST','PUT','PATCH','DELETE'].includes(method)||!path.startsWith('/'))errors.push(`${label}: method and absolute path required`);
    const key=`${method} ${path}`;if(seen.has(key))errors.push(`${label}: duplicate ${key}`);seen.add(key);
    if(!Object.hasOwn(LOCKED,route?.door))errors.push(`${label}: declared door required`);
    if(!Object.hasOwn(RUNG,route?.minimumRung))errors.push(`${label}: declared minimumRung required`);
    if(typeof route?.authority!=='boolean')errors.push(`${label}: authority boolean required`);
    if(route?.authority&&route?.allowFixtureActor===true)errors.push(`${label}: authority routes cannot allow fixture actors`);
    if(method!=='GET'&&route?.door==='roomRead')errors.push(`${label}: mutation cannot use roomRead door`);
  }
  return {ok:errors.length===0,errors};
}
