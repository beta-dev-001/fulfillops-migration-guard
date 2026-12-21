import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.ts';
import {overview} from '../src/reporting.ts';

test('attention exposes available, physical and reserved quantities',t=>{
  const {db,ctx}=setup();t.after(()=>db.close());
  db.run("UPDATE inventory SET on_hand=10,reserved=8 WHERE tenant_id='northstar' AND warehouse_id='NS-EAST' AND sku='BX-120'");
  const first=overview(ctx).attention[0];
  assert.deepEqual(first,{warehouse_id:'NS-EAST',sku:'BX-120',on_hand:10,reserved:8,available:2});
});
test('attention ties are ordered by SKU then warehouse and limited to five rows',t=>{
  const {db,ctx}=setup();t.after(()=>db.close());
  db.run("UPDATE inventory SET on_hand=10,reserved=2 WHERE tenant_id='northstar'");
  const rows=overview(ctx).attention;
  assert.equal(rows.length,5);
  assert.deepEqual(rows.map(x=>x.sku+':'+x.warehouse_id),
    [...rows].sort((a,b)=>(a.sku+':'+a.warehouse_id).localeCompare(b.sku+':'+b.warehouse_id)).map(x=>x.sku+':'+x.warehouse_id));
});
test('attention stays tenant scoped when another tenant has less stock',t=>{
  const {db,ctx}=setup();t.after(()=>db.close());
  db.run("UPDATE inventory SET on_hand=0,reserved=0 WHERE tenant_id='harbor'");
  assert.ok(overview(ctx).attention.every(x=>x.warehouse_id.startsWith('NS-')));
});
