import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cancellationFixture} from './cancellation-fixture.ts';
import {getOrder,cancelOrder} from '../src/orders.ts';
import {getShipment,advanceShipment,cancelShipment} from '../src/shipments.ts';

test('queued cancellation releases reservations without consuming physical stock',t=>{
  const f=cancellationFixture(t),before=f.stock();
  const result=cancelShipment(f.ctx,f.s.id,'queued');
  assert.equal(result.status,'CANCELLED');
  assert.equal(getOrder(f.ctx,f.o.id).status,'CANCELLED');
  assert.deepEqual(f.stock().map(s=>s.on_hand),before.map(s=>s.on_hand));
  assert.deepEqual(f.stock().map(s=>s.reserved),[0,0]);
  assert.deepEqual(f.stock().map(s=>s.version),before.map(s=>s.version+1));
  assert.ok(f.reservations().every(r=>r.status==='RELEASED'));
});
test('packed shipment can be cancelled before dispatch',t=>{
  const f=cancellationFixture(t,true);
  assert.equal(cancelShipment(f.ctx,f.s.id,'packed').status,'CANCELLED');
});
test('identical cancellation key replays response without extra effects',t=>{
  const f=cancellationFixture(t);
  const first=cancelShipment(f.ctx,f.s.id,'replay'),stock=f.stock(),counts=f.counts();
  assert.deepEqual(cancelShipment(f.ctx,f.s.id,'replay'),first);
  assert.deepEqual(f.stock(),stock);
  assert.deepEqual(f.counts(),counts);
});
test('dispatched and delivered shipments cannot be cancelled',t=>{
  const f=cancellationFixture(t,true);
  advanceShipment(f.ctx,f.s.id,'DISPATCHED','TRACK-1');
  for(const state of ['DISPATCHED','DELIVERED']) {
    if(state==='DELIVERED')advanceShipment(f.ctx,f.s.id,'DELIVERED',null);
    const before=f.stock(),counts=f.counts();
    assert.throws(()=>cancelShipment(f.ctx,f.s.id,'cancel-'+state),{code:'INVALID_SHIPMENT_STATE'});
    assert.deepEqual(f.stock(),before);
    assert.deepEqual(f.counts(),counts);
  }
});
test('cancellation requires key, tenant and operator permission',t=>{
  const f=cancellationFixture(t),before=f.stock(),counts=f.counts();
  assert.throws(()=>cancelShipment(f.ctx,f.s.id),{code:'INVALID_KEY'});
  assert.throws(()=>cancelShipment(f.ctx,f.s.id,'bad key'),{code:'INVALID_KEY'});
  assert.throws(()=>cancelShipment(f.viewer,f.s.id,'viewer'),{code:'FORBIDDEN'});
  assert.throws(()=>cancelShipment(f.other,f.s.id,'other'),{code:'NOT_FOUND'});
  assert.deepEqual(f.stock(),before);
  assert.deepEqual(f.counts(),counts);
});
test('second stock update failure rolls back all compensation',t=>{
  const f=cancellationFixture(t),before=f.stock(),reservations=f.reservations(),counts=f.counts();
  f.db.raw.exec(`CREATE TRIGGER fail_release BEFORE UPDATE ON inventory
    WHEN OLD.sku='TP-480' AND NEW.reserved<OLD.reserved
    BEGIN SELECT RAISE(ABORT,'simulated release fault'); END`);
  assert.throws(()=>cancelShipment(f.ctx,f.s.id,'rollback'),/simulated release fault/);
  assert.deepEqual(f.stock(),before);
  assert.deepEqual(f.reservations(),reservations);
  assert.deepEqual(f.counts(),counts);
  assert.equal(getShipment(f.ctx,f.s.id).status,'QUEUED');
  assert.equal(getOrder(f.ctx,f.o.id).status,'ALLOCATED');
});
test('mismatched active reservation blocks cancellation',t=>{
  const f=cancellationFixture(t);
  f.db.run("UPDATE reservations SET quantity=1 WHERE order_id=? AND sku='BX-120'",f.o.id);
  const before=f.stock(),counts=f.counts();
  assert.throws(()=>cancelShipment(f.ctx,f.s.id,'mismatch'),{code:'STOCK_INVARIANT'});
  assert.deepEqual(f.stock(),before);
  assert.deepEqual(f.counts(),counts);
});
test('cancelled shipment is retained and cannot advance or cancel with a new key',t=>{
  const f=cancellationFixture(t);
  cancelShipment(f.ctx,f.s.id,'first');
  assert.throws(()=>advanceShipment(f.ctx,f.s.id,'PACKED',null),{code:'INVALID_SHIPMENT_STATE'});
  assert.throws(()=>cancelShipment(f.ctx,f.s.id,'second'),{code:'INVALID_SHIPMENT_STATE'});
  assert.equal(getShipment(f.ctx,f.s.id).status,'CANCELLED');
});
test('cancellation emits matching order and shipment records exactly once',t=>{
  const f=cancellationFixture(t);
  cancelShipment(f.ctx,f.s.id,'events');
  cancelShipment(f.ctx,f.s.id,'events');
  for(const topic of ['order.cancelled','shipment.cancelled']) {
    const logs=f.db.all('SELECT details FROM audit_log WHERE action=?',topic);
    const events=f.db.all('SELECT payload FROM outbox WHERE topic=?',topic);
    assert.equal(logs.length,1);assert.equal(events.length,1);
    const expected={orderId:f.o.id,shipmentId:f.s.id,releasedUnits:5};
    assert.deepEqual(JSON.parse(logs[0].details),expected);
    assert.deepEqual(JSON.parse(events[0].payload),expected);
  }
});
test('existing orders.cancel contract still blocks a queued shipment',t=>{
  const f=cancellationFixture(t);
  assert.throws(()=>cancelOrder(f.ctx,f.o.id),{code:'SHIPMENT_EXISTS'});
});
