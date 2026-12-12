import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthorityError, ERROR, guardRoom, mintForPrincipal, resolveAccessPosture, resolveInRoom, resolvePrincipal, requireRung, validateRouteManifest } from '../src/authority/index.js';
const roster=new Map([['hrt_member',{id:'p1',handle:'maker',rung:'builder',roomSlugs:['alpha']}],['hst_steward',{id:'p2',handle:'steward',rung:'steward',roomSlugs:['alpha']}]]);
const store={get:async token=>roster.get(token)};
const gated=resolveAccessPosture({env:{HEARTH_POSTURE:'review-demo'}});
const expectCode=(fn,code)=>assert.throws(fn,e=>e instanceof AuthorityError&&e.code===code);

test('identity derives only from a recognized bearer header; spoof fields and direct properties are ignored',async()=>{
 const forged=await resolvePrincipal({body:{actorId:'forged',reviewerId:'forged',authorId:'forged',actor:'forged'},headers:{authorization:'Bearer hrt_member','x-hearth-actor':'forged','x-hearth-rung':'owner'},query:{actor:'forged'}},store);
 assert.equal(forged.id,'p1');assert.equal(forged.rung,'builder');
 assert.equal(await resolvePrincipal({authorization:'Bearer hst_steward'},store),null);
 assert.equal(await resolvePrincipal({body:{actorId:'p2'},headers:{'x-hearth-rung':'owner'},query:{token:'hst_steward'}},store),null);
});

test('anonymous mutation and header-rung spoof fail with stable codes',()=>{
 expectCode(()=>guardRoom(null,'alpha',{posture:gated,action:'write',minimumRung:'builder'}),ERROR.AUTH_REQUIRED);
 const posture=resolveAccessPosture({env:{HEARTH_POSTURE:'review-demo'}});
 expectCode(()=>requireRung({id:'guest',rung:'visitor'},'owner'),ERROR.RUNG_FORBIDDEN);
 expectCode(()=>guardRoom({id:'p1',rung:'builder',roomSlugs:[]},'alpha',{posture,action:'write',minimumRung:'builder'}),ERROR.ROOM_FORBIDDEN);
});

test('unset posture fails closed to public-locked',()=>{
 const posture=resolveAccessPosture();assert.equal(posture.preset,'public-locked');assert.equal(posture.fellBack,true);
 expectCode(()=>guardRoom({id:'p1',rung:'owner',roomSlugs:['alpha']},'alpha',{posture,action:'write'}),ERROR.POSTURE_UNSET);
});

test('cross-room reads and hint-miss resolution never fall back to another room or Commons',()=>{
 const posture=resolveAccessPosture({env:{HEARTH_POSTURE:'review-demo'},overrides:{doors:{roomRead:'gated'}}});
 expectCode(()=>guardRoom({id:'p1',rung:'builder',roomSlugs:['alpha']},'beta',{posture,action:'read'}),ERROR.ROOM_FORBIDDEN);
 const records=[{roomSlug:'alpha',key:'asset-1',value:'alpha'}, {roomSlug:'commons',key:'asset-1',value:'commons'}];
 expectCode(()=>resolveInRoom(records,'beta','asset-1'),ERROR.NOT_FOUND);
 assert.equal(resolveInRoom(records,'alpha','asset-1').value,'alpha');
});

test('token mint cannot trust a claimed handle and requires a trusted issuer',async()=>{
 const posture=resolveAccessPosture({env:{HEARTH_POSTURE:'review-demo'}});
 const steward={id:'p2',rung:'steward'};
 await assert.rejects(mintForPrincipal(steward,{claimedHandle:'claimed-user'},{posture,resolveTarget:async()=>({id:'arbitrary',handle:'claimed-user'}),issuer:()=> 'hrt_TEST_fake'}),e=>e.code===ERROR.TOKEN_MINT_FORBIDDEN);
 await assert.rejects(mintForPrincipal(steward,'unknown-principal',{posture,resolveTarget:async()=>null,issuer:()=> 'hrt_TEST_fake'}),e=>e.code===ERROR.TOKEN_MINT_FORBIDDEN);
});

test('route manifest rejects duplicate routes and authority fixture actors',()=>{
 const result=validateRouteManifest([{method:'POST',path:'/api/review',door:'writeAuth',minimumRung:'builder',authority:true,allowFixtureActor:true},{method:'POST',path:'/api/review',door:'writeAuth',minimumRung:'builder',authority:true}]);
 assert.equal(result.ok,false);assert.ok(result.errors.some(e=>e.includes('duplicate')));assert.ok(result.errors.some(e=>e.includes('authority routes')));
});
