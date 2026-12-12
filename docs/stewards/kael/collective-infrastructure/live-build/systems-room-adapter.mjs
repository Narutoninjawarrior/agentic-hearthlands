import { createWomb1CandidateOperations, createWomb1RecipeCapsule } from './womb1.mjs';

export const SYSTEMS_ROOM_SCHEMA = 'hearth.systems-room-read.v1';
const ROOM = /^[a-z0-9][a-z0-9-]{0,99}$/;

export function isRoomSlug(value) { return typeof value === 'string' && ROOM.test(value); }

/** Explicit bridge for a caller that owns the real ledger write lifecycle. */
export function publishLedgerRoomEvent(eventBus, ledgerEvent) {
  const body = ledgerEvent?.body;
  const roomSlug = body?.roomSlug ?? body?.packet?.roomSlug;
  if (!isRoomSlug(roomSlug) || !eventBus || typeof eventBus.publish !== 'function') return null;
  return eventBus.publish(roomSlug, {
    event: ledgerEvent.kind ?? 'ledger.event',
    data: { roomSlug, sequence: ledgerEvent.seq, kind: ledgerEvent.kind, body, hash: ledgerEvent.hash },
  });
}

export function createSystemsRoomAdapter({ ledger, artifactStore, eventBus, waterwheel, roomCandidates = {} } = {}) {
  if (!ledger || !Array.isArray(ledger.packets) || !Array.isArray(ledger.receipts) || !Array.isArray(ledger.reviews) || !Array.isArray(ledger.events)) {
    throw new TypeError('Systems Room adapter requires the in-repo HearthLedger read interface');
  }
  if (!artifactStore || typeof artifactStore.listArtifacts !== 'function') throw new TypeError('Systems Room adapter requires an artifact-store room listing interface');
  if (!eventBus || typeof eventBus.readSince !== 'function' || typeof eventBus.subscribe !== 'function') throw new TypeError('Systems Room adapter requires the in-repo RoomEventBus interface');
  if (!waterwheel || typeof waterwheel.list !== 'function' || typeof waterwheel.append !== 'function' || typeof waterwheel.get !== 'function') throw new TypeError('Systems Room adapter requires a local Waterwheel ReceiptStore');

  function assertRoom(roomSlug) {
    if (!isRoomSlug(roomSlug)) throw Object.assign(new Error('a valid exact roomSlug is required'), { code: 'ROOM_REQUIRED_400', status: 400 });
  }

  return Object.freeze({
    snapshot(roomSlug) {
      assertRoom(roomSlug);
      const packets = ledger.packets.filter(row => row.roomSlug === roomSlug);
      const packetIds = new Set(packets.map(row => row.id));
      const receipts = ledger.receipts.filter(row => row.roomSlug === roomSlug && packetIds.has(row.packetId));
      const reviews = ledger.reviews.filter(row => row.roomSlug === roomSlug && packetIds.has(row.packetId));
      const quorumDecisions = ledger.quorumDecisions.filter(row => row.roomSlug === roomSlug && packetIds.has(row.packetId));
      const events = ledger.events.filter(row => {
        const body = row.body ?? {};
        const packetId = body.id ?? body.packetId ?? body.packet?.id;
        return body.roomSlug === roomSlug || body.packet?.roomSlug === roomSlug || packetIds.has(packetId);
      });
      return {
        schemaVersion: SYSTEMS_ROOM_SCHEMA,
        roomSlug,
        source: 'LOCAL_IN_REPO_HEARTH_LEDGER_ADAPTER',
        access: 'READ_ONLY_SNAPSHOT',
        packets,
        receipts,
        reviews,
        quorumDecisions,
        ledgerEvents: events,
        artifacts: artifactStore.listArtifacts(roomSlug),
        waterwheelReceipts: waterwheel.list({ roomSlug }),
        womb1: { recipe: createWomb1RecipeCapsule(), candidateCount: Object.keys(roomCandidates[roomSlug] ?? {}).length, model: 'OFF', inference: 'NOT_RUN' },
        eventBus: eventBus.readSince(roomSlug, 0),
        authority: { relay: 'NOT_CONNECTED', production: 'NOT_VERIFIED', independentMakerChecker: 'NOT_RUN', model: 'OFF' },
      };
    },
    subscribe(roomSlug, listener) {
      assertRoom(roomSlug);
      return eventBus.subscribe(roomSlug, event => {
        if (event.roomSlug === roomSlug && event.data?.roomSlug === roomSlug) listener(event);
      });
    },
    womb1(roomSlug) {
      assertRoom(roomSlug);
      const candidates = roomCandidates[roomSlug];
      if (!candidates || typeof candidates !== 'object' || Array.isArray(candidates)) throw Object.assign(new Error('no local candidate set is configured for this room'), { code: 'CANDIDATES_NOT_CONFIGURED', status: 404 });
      return createWomb1CandidateOperations({ wheel: waterwheel, candidates, roomSlug });
    },
    publishLedgerEvent(ledgerEvent) { return publishLedgerRoomEvent(eventBus, ledgerEvent); },
  });
}
