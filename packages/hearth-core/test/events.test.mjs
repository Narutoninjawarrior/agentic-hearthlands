import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomEventBus } from '../src/events.js';
test('Last-Event-ID replay is room-specific and cannot expose another room',()=>{
 const bus=new RoomEventBus({capacity:3});bus.publish('alpha',{event:'receipt',data:{secret:'alpha-only'}});bus.publish('beta',{event:'review',data:{secret:'beta-only'}});bus.publish('alpha',{event:'checkpoint',data:{v:2}});
 const replay=bus.readSince('alpha',1);assert.equal(replay.events.length,1);assert.equal(replay.events[0].roomSlug,'alpha');assert.deepEqual(replay.events[0].data,{v:2});assert.equal(JSON.stringify(replay).includes('beta-only'),false);
});
test('per-room ring buffer reports drops without cross-room counter leakage',()=>{
 const bus=new RoomEventBus({capacity:2});for(let i=0;i<5;i++)bus.publish('alpha',{event:'progress',data:{i}});bus.publish('beta',{event:'quiet',data:{}});
 const alpha=bus.readSince('alpha',0),beta=bus.readSince('beta',0);assert.equal(alpha.dropped,3);assert.deepEqual(alpha.events.map(e=>e.data.i),[3,4]);assert.equal(beta.dropped,0);assert.equal(beta.events.length,1);assert.equal(bus.stats('beta').dropped,0);
});
test('subscribers receive events only from the explicitly subscribed room',()=>{
 const bus=new RoomEventBus();const seen=[];bus.subscribe('alpha',event=>seen.push(event.roomSlug));bus.publish('beta',{data:{}});bus.publish('alpha',{data:{}});assert.deepEqual(seen,['alpha']);
});
