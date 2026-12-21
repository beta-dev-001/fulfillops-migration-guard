import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertShipmentTransition,allowedShipmentTransitions} from '../src/lifecycle.ts';
test('only pre-dispatch shipment states allow cancellation',()=>{
  assert.ok(allowedShipmentTransitions('QUEUED').includes('CANCELLED'));
  assert.ok(allowedShipmentTransitions('PACKED').includes('CANCELLED'));
  for(const state of ['DISPATCHED','DELIVERED','CANCELLED'] as const)
    assert.throws(()=>assertShipmentTransition(state,'CANCELLED'),{code:'INVALID_SHIPMENT_STATE'});
});
test('cancelled shipment is terminal',()=>assert.deepEqual(allowedShipmentTransitions('CANCELLED'),[]));
