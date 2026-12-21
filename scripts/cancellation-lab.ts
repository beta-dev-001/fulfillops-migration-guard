import assert from 'node:assert/strict';
import {cancellationFixture} from '../packages/application/test/cancellation-fixture.ts';
import {cancelShipment,getShipment} from '../packages/application/src/shipments.ts';
import {getOrder} from '../packages/application/src/orders.ts';
import {drain} from '../apps/worker/src/queue.ts';
const f=cancellationFixture();
const snapshot=()=>f.stock().map(s=>({sku:s.sku,onHand:s.on_hand,reserved:s.reserved,version:s.version}));
try {
  const before=snapshot();
  console.log('Before:',JSON.stringify(before));
  const result=cancelShipment(f.ctx,f.s.id,'lab-cancel');
  const after=snapshot();
  const replay=cancelShipment(f.ctx,f.s.id,'lab-cancel');
  const statuses=f.reservations().map(r=>r.status);
  console.log('After:',JSON.stringify(after));
  console.log('Order:',getOrder(f.ctx,f.o.id).status,'Shipment:',getShipment(f.ctx,f.s.id).status);
  console.log('Reservations:',statuses.join(','));
  console.log('Replay unchanged:',JSON.stringify(result)===JSON.stringify(replay));
  const worker=drain(f.db,100,f.now);
  console.log('Worker:',JSON.stringify(worker));
  if(process.argv.includes('verify')) {
    assert.deepEqual(after.map(s=>s.onHand),before.map(s=>s.onHand));
    assert.deepEqual(after.map(s=>s.reserved),[0,0]);
    assert.ok(statuses.every(s=>s==='RELEASED'));
    assert.deepEqual(replay,result);assert.deepEqual(snapshot(),after);
    assert.equal(worker.failed,0);
    assert.equal(f.db.one("SELECT status FROM outbox WHERE topic='shipment.cancelled'").status,'DONE');
    console.log('PASS: physical stock preserved, reservations released, event projected once');
  }
} finally { f.db.close(); }
