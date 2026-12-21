import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cancellationFixture} from '../../../packages/application/test/cancellation-fixture.ts';
import {cancelShipment} from '../../../packages/application/src/shipments.ts';
import {drain} from '../src/queue.ts';
test('shipment cancellation projects once with no extra stock movement',t=>{
  const f=cancellationFixture(t);
  cancelShipment(f.ctx,f.s.id,'project');
  const after=f.stock();
  assert.equal(drain(f.db,100,f.now).failed,0);
  assert.equal(f.db.one("SELECT status FROM outbox WHERE topic='shipment.cancelled'").status,'DONE');
  assert.equal(f.db.one("SELECT count(*) n FROM activity WHERE topic='shipment.cancelled'").n,1);
  assert.equal(drain(f.db,100,f.now).processed,0);
  assert.deepEqual(f.stock(),after);
});
