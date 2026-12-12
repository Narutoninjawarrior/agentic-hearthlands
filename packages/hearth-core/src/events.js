export class RoomEventBus {
  #rooms=new Map();
  constructor({capacity=128,clock=()=>new Date().toISOString()}={}){if(!Number.isInteger(capacity)||capacity<1)throw new RangeError('capacity must be positive');this.capacity=capacity;this.clock=clock;}
  #room(slug){if(typeof slug!=='string'||!slug.trim())throw Object.assign(new Error('explicit roomSlug required'),{code:'ROOM_REQUIRED_400'});let room=this.#rooms.get(slug);if(!room){room={nextId:1,events:[],dropped:0,listeners:new Set()};this.#rooms.set(slug,room);}return room;}
  publish(roomSlug,event){const room=this.#room(roomSlug);const row=Object.freeze({id:room.nextId++,roomSlug,event:String(event.event??'message'),data:structuredClone(event.data??{}),at:this.clock()});room.events.push(row);if(room.events.length>this.capacity){room.events.shift();room.dropped++;}for(const listener of room.listeners)listener(row);return row;}
  readSince(roomSlug,lastEventId=0){const room=this.#room(roomSlug);const cursor=Number.isSafeInteger(Number(lastEventId))&&Number(lastEventId)>=0?Number(lastEventId):0;const first=room.events[0]?.id??room.nextId;const missed=Math.max(0,Math.min(room.dropped,first-1-cursor));return {roomSlug,events:room.events.filter(row=>row.id>cursor).map(row=>structuredClone(row)),dropped:missed,retained:room.events.length};}
  subscribe(roomSlug,listener){const room=this.#room(roomSlug);room.listeners.add(listener);return()=>room.listeners.delete(listener);}
  stats(roomSlug){const room=this.#room(roomSlug);return Object.freeze({roomSlug,dropped:room.dropped,retained:room.events.length,nextId:room.nextId,subscribers:room.listeners.size});}
}
