import test from 'node:test';
import assert from 'node:assert/strict';
import { HearthLedger, LedgerError } from '../src/ledger.js';
const conflict=(fn,code='CONFLICT_409')=>assert.rejects(fn,e=>e instanceof LedgerError&&e.code===code);
async function fresh(){const ledger=new HearthLedger();const packet=await ledger.createPacket({id:'p1',roomSlug:'room-a',makerId:'maker',claimers:['claimer'],content:{goal:'ember'}});return {ledger,packet};}

test('receipt, review, quorum, and finalize are bound to current digest and epoch',async()=>{
 const {ledger,packet}=await fresh();
 await conflict(ledger.updatePacket({id:'p1',expectedEpoch:0,expectedContentSha256:packet.contentSha256,content:{goal:'stale'},actorId:'builder'}));
 const receipt={receiptId:'a'.repeat(64),artifactSha256:'b'.repeat(64),result:'PASS',logSha256:'c'.repeat(64)};
 await ledger.addReceipt({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,receipt});
 for(const who of ['maker','claimer']) await conflict(ledger.review({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,reviewerId:who,decision:'accept',receiptId:receipt.receiptId}),'SELF_REVIEW_409');
 await ledger.review({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,reviewerId:'reviewer-a',decision:'accept',receiptId:receipt.receiptId});
 await conflict(ledger.finalize({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256}),'QUORUM_REQUIRED_409');
 await ledger.review({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,reviewerId:'reviewer-b',decision:'accept',receiptId:receipt.receiptId});
 const final=await ledger.finalize({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256});
 assert.equal(final.finalized,true);assert.equal((await ledger.verifyChain()).ok,true);
 await conflict(ledger.updatePacket({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,content:{goal:'changed'},actorId:'maker'}),'FINALIZED_409');
});

test('content edits bump epoch and old reviews cannot satisfy new quorum',async()=>{
 const {ledger,packet}=await fresh();
 await ledger.review({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,reviewerId:'r1',decision:'accept'});
 await ledger.review({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,reviewerId:'r2',decision:'accept'});
 const changed=await ledger.updatePacket({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,content:{goal:'changed'},actorId:'builder'});
 assert.equal(changed.epoch,2);
 assert.equal((await ledger.decideQuorum({id:'p1',expectedEpoch:2,expectedContentSha256:changed.contentSha256})).accepted,false);
 assert.equal((await ledger.verifyChain()).ok,true);
});

test('checkpoint writers become co-makers and cannot review their own packet',async()=>{
 const {ledger,packet}=await fresh();
 await ledger.addCheckpoint({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,actorId:'co-maker',checkpoint:{kind:'build'}});
 await assert.rejects(ledger.review({id:'p1',expectedEpoch:1,expectedContentSha256:packet.contentSha256,reviewerId:'co-maker',decision:'accept'}),e=>e instanceof LedgerError&&e.code==='SELF_REVIEW_409');
 assert.equal((await ledger.verifyChain()).ok,true);
});

test('randomized edit/review/finalize interleavings preserve invariants and chain integrity',async()=>{
 for(let seed=1;seed<=30;seed++){
  const {ledger}=await fresh();let packet=await ledger.currentPacket('p1');let x=seed;
  for(let step=0;step<35;step++){
   x=(Math.imul(x,1664525)+1013904223)>>>0;const op=x%5;
   try{
    if(op===0&&!packet.finalized){packet=await ledger.updatePacket({id:'p1',expectedEpoch:packet.epoch,expectedContentSha256:packet.contentSha256,content:{goal:'v'+seed+'-'+step},actorId:'maker'});}
    else if(op===1||op===2){const reviewer=`r${(x>>>8)%4}`;await ledger.review({id:'p1',expectedEpoch:packet.epoch,expectedContentSha256:packet.contentSha256,reviewerId:reviewer,decision:op===1?'accept':'reject'});}
    else if(op===3&&!packet.finalized){await ledger.decideQuorum({id:'p1',expectedEpoch:packet.epoch,expectedContentSha256:packet.contentSha256});}
    else if(op===4&&!packet.finalized){try{packet=await ledger.finalize({id:'p1',expectedEpoch:packet.epoch,expectedContentSha256:packet.contentSha256});}catch(e){if(!['QUORUM_REQUIRED_409'].includes(e.code))throw e;}}
   }catch(e){if(!(e instanceof LedgerError))throw e;}
   packet=await ledger.currentPacket('p1');
   assert.ok(packet.finalized?packet.finalizedEpoch===packet.epoch:true);
   for(const q of ledger.quorumDecisions)if(q.packetId==='p1')assert.ok(new Set(q.reviewerIds).size===q.reviewerIds.length);
  }
  assert.equal((await ledger.verifyChain()).ok,true);
 }
});
