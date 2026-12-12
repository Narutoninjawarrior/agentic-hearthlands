import { canonicalJson, sha256 } from './wasm4-check.js';

export class LedgerError extends Error { constructor(code,message){super(message);this.name='LedgerError';this.code=code;} }
const CONFLICT='CONFLICT_409';
const clone=value=>structuredClone(value);
const contentDigest=content=>sha256(canonicalJson(content));

export class HearthLedger {
  #events=[]; #packets=new Map(); #receipts=new Map(); #reviews=new Map(); #quorums=new Map(); #tail='0'.repeat(64);
  get events(){return this.#events.map(clone);}
  get packets(){return [...this.#packets.values()].map(clone);}
  get receipts(){return [...this.#receipts.values()].map(clone);}
  get reviews(){return [...this.#reviews.values()].flat().map(clone);}
  get quorumDecisions(){return [...this.#quorums.values()].map(clone);}
  async #append(kind,body){
    const seq=this.#events.length+1; const base={seq,kind,body:clone(body),prevHash:this.#tail}; const hash=await sha256(canonicalJson(base)); const row=Object.freeze({...base,hash}); this.#events.push(row);this.#tail=hash;return row;
  }
  #packet(id){const packet=this.#packets.get(id);if(!packet)throw new LedgerError('NOT_FOUND_404',`packet ${id} not found`);return packet;}
  async #checkExpected(packet,expectedEpoch,expectedContentSha256){
    if(!Number.isInteger(expectedEpoch)||! /^[0-9a-f]{64}$/.test(String(expectedContentSha256??'')))throw new LedgerError('BAD_REQUEST_400','expectedEpoch and expectedContentSha256 are required');
    const actual=await contentDigest(packet.content);
    if(packet.epoch!==expectedEpoch||actual!==expectedContentSha256)throw new LedgerError(CONFLICT,'packet epoch or content digest is stale');
    return actual;
  }
  async createPacket({id,roomSlug,makerId,content,claimers=[]}){
    if(!id||!roomSlug||!makerId||!content||typeof content!=='object')throw new LedgerError('BAD_REQUEST_400','id, roomSlug, makerId, and object content are required');
    if(this.#packets.has(id))throw new LedgerError('CONFLICT_409',`packet ${id} already exists`);
    const packet={id,roomSlug,makerId,coMakers:[],claimers:[...new Set(claimers)],content:clone(content),epoch:1,finalized:false,receiptIds:[],createdAt:'logical-sequence'};
    packet.contentSha256=await contentDigest(packet.content);this.#packets.set(id,packet);await this.#append('packet.created',packet);return clone(packet);
  }
  async updatePacket({id,expectedEpoch,expectedContentSha256,content,actorId}){
    const p=this.#packet(id);await this.#checkExpected(p,expectedEpoch,expectedContentSha256);
    if(p.finalized)throw new LedgerError('FINALIZED_409','finalized packets are immutable');
    if(!actorId||!content||typeof content!=='object')throw new LedgerError('BAD_REQUEST_400','actorId and object content are required');
    p.content=clone(content);p.epoch++;p.contentSha256=await contentDigest(p.content);if(actorId!==p.makerId&&!p.coMakers.includes(actorId))p.coMakers.push(actorId);
    await this.#append('packet.updated',{id:p.id,roomSlug:p.roomSlug,actorId,epoch:p.epoch,contentSha256:p.contentSha256});return clone(p);
  }
  async addCheckpoint({id,expectedEpoch,expectedContentSha256,actorId,checkpoint}){
    const p=this.#packet(id);await this.#checkExpected(p,expectedEpoch,expectedContentSha256);
    if(p.finalized)throw new LedgerError('FINALIZED_409','finalized packets are immutable');
    if(!actorId||!checkpoint||typeof checkpoint!=='object')throw new LedgerError('BAD_REQUEST_400','actorId and checkpoint are required');
    if(actorId!==p.makerId&&!p.coMakers.includes(actorId))p.coMakers.push(actorId);
    const row={id:`${id}:checkpoint:${this.#events.length+1}`,actorId,epoch:p.epoch,checkpoint:clone(checkpoint)};
    await this.#append('packet.checkpoint',{packetId:id,roomSlug:p.roomSlug,...row});return row;
  }
  async addReceipt({id,expectedEpoch,expectedContentSha256,receipt}){
    const p=this.#packet(id);await this.#checkExpected(p,expectedEpoch,expectedContentSha256);
    if(p.finalized)throw new LedgerError('FINALIZED_409','finalized packets are immutable');
    if(!receipt||receipt.result!=='PASS'||! /^[0-9a-f]{64}$/.test(String(receipt.receiptId??''))||! /^[0-9a-f]{64}$/.test(String(receipt.artifactSha256??'')))throw new LedgerError('BAD_REQUEST_400','a content-addressed passing receipt is required');
    if(this.#receipts.has(receipt.receiptId))throw new LedgerError('CONFLICT_409','receipt already exists');
    const row={...clone(receipt),packetId:id,roomSlug:p.roomSlug,epoch:p.epoch};this.#receipts.set(row.receiptId,row);p.receiptIds.push(row.receiptId);
    await this.#append('receipt.attached',row);return clone(row);
  }
  async review({id,expectedEpoch,expectedContentSha256,reviewerId,decision,receiptId}){
    const p=this.#packet(id);await this.#checkExpected(p,expectedEpoch,expectedContentSha256);
    if(p.finalized)throw new LedgerError('FINALIZED_409','finalized packets are immutable');
    if(!reviewerId||!['accept','reject'].includes(decision))throw new LedgerError('BAD_REQUEST_400','reviewerId and accept/reject decision are required');
    if([p.makerId,...p.coMakers,...p.claimers].includes(reviewerId))throw new LedgerError('SELF_REVIEW_409','makers, co-makers, and claimers cannot review their own packet');
    if(receiptId){const receipt=this.#receipts.get(receiptId);if(!receipt||receipt.packetId!==id||receipt.epoch!==p.epoch||receipt.roomSlug!==p.roomSlug)throw new LedgerError(CONFLICT,'receipt is missing or bound to a different packet, room, or epoch');}
    const row={id:`${id}:review:${this.#events.length+1}`,packetId:id,roomSlug:p.roomSlug,reviewerId,decision,epoch:p.epoch,contentSha256:p.contentSha256,receiptId:receiptId??null};
    const list=this.#reviews.get(id)??[];list.push(row);this.#reviews.set(id,list);await this.#append('review.recorded',row);return clone(row);
  }
  async decideQuorum({id,expectedEpoch,expectedContentSha256}){
    const p=this.#packet(id);await this.#checkExpected(p,expectedEpoch,expectedContentSha256);
    if(p.finalized)throw new LedgerError('FINALIZED_409','finalized packets are immutable');
    const eligible=(this.#reviews.get(id)??[]).filter(r=>r.epoch===p.epoch&&r.contentSha256===p.contentSha256&&r.decision==='accept'&&! [p.makerId,...p.coMakers,...p.claimers].includes(r.reviewerId));
    const distinct=[...new Set(eligible.map(r=>r.reviewerId))]; const decision={packetId:id,roomSlug:p.roomSlug,epoch:p.epoch,contentSha256:p.contentSha256,reviewerIds:distinct,accepted:distinct.length>=2};
    this.#quorums.set(id,decision);await this.#append('quorum.decided',decision);return clone(decision);
  }
  async finalize({id,expectedEpoch,expectedContentSha256}){
    const p=this.#packet(id);await this.#checkExpected(p,expectedEpoch,expectedContentSha256);
    if(p.finalized)throw new LedgerError('FINALIZED_409','finalized packets are immutable');
    const quorum=await this.decideQuorum({id,expectedEpoch,expectedContentSha256});
    if(!quorum.accepted)throw new LedgerError('QUORUM_REQUIRED_409','two distinct eligible current-epoch accepts are required');
    p.finalized=true;p.finalizedEpoch=p.epoch;p.finalizedContentSha256=p.contentSha256;
    await this.#append('packet.finalized',{id,roomSlug:p.roomSlug,epoch:p.epoch,contentSha256:p.contentSha256,reviewerIds:quorum.reviewerIds});return clone(p);
  }
  async verifyChain(){
    let prev='0'.repeat(64);let expectedSeq=1;
    for(const row of this.#events){const {hash,...base}=row;if(row.seq!==expectedSeq++||row.prevHash!==prev||await sha256(canonicalJson(base))!==hash)return {ok:false,checked:expectedSeq-2,reason:'hash, sequence, or previous-hash mismatch'};prev=hash;}
    return {ok:true,checked:this.#events.length,tailHash:prev};
  }
  async currentPacket(id){const p=this.#packet(id);return {...clone(p),contentSha256:await contentDigest(p.content)};}
}
export const packetContentDigest=contentDigest;
