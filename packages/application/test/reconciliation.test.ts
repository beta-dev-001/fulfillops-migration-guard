import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.ts';
import { allocateOrder,cancelOrder,createOrder } from '../src/orders.ts';
import { createShipment,advanceShipment } from '../src/shipments.ts';
import { reservationReconciliation } from '../src/reporting.ts';

function incident(t: any) {
  const s=setup(); t.after(()=>s.db.close());
  const {db,ctx,order}=s;
  allocateOrder(ctx,order('ACTIVE').id);
  const released=order('RELEASED');
  allocateOrder(ctx,released.id);
  cancelOrder(ctx,released.id);
  db.run("UPDATE inventory SET reserved=5 WHERE tenant_id='northstar' AND warehouse_id='NS-EAST' AND sku='BX-120'");
  db.run("UPDATE inventory SET reserved=1 WHERE tenant_id='northstar' AND warehouse_id='NS-EAST' AND sku='TP-480'");
  db.run("UPDATE inventory SET reserved=4 WHERE tenant_id='northstar' AND warehouse_id='NS-WEST' AND sku='BX-120'");
  db.run("UPDATE inventory SET reserved=7 WHERE tenant_id='harbor' AND warehouse_id='HB-MAIN' AND sku='BX-120'");
  return s;
}
const mismatches=[
  {warehouseId:'NS-EAST',sku:'BX-120',recorded:5,expected:3,delta:2},
  {warehouseId:'NS-EAST',sku:'TP-480',recorded:1,expected:2,delta:-1},
  {warehouseId:'NS-WEST',sku:'BX-120',recorded:4,expected:0,delta:4}
];
test('healthy inventory produces an empty discrepancy report',t=>{
  const {db,ctx,order}=setup();t.after(()=>db.close());
  allocateOrder(ctx,order().id);
  assert.deepEqual(reservationReconciliation(ctx),
    {checked:24,mismatches:[],overstated:0,understated:0});
});
test('reports overstatement, understatement and absence of active reservations',t=>{
  const {ctx}=incident(t);
  assert.deepEqual(reservationReconciliation(ctx),
    {checked:24,mismatches,overstated:2,understated:1});
});
test('warehouse filter is tenant scoped and unknown warehouse returns empty',t=>{
  const {ctx,other}=incident(t);
  assert.deepEqual(reservationReconciliation(ctx,'NS-WEST'),
    {checked:12,mismatches:[mismatches[2]],overstated:1,understated:0});
  assert.deepEqual(reservationReconciliation(ctx,'HB-MAIN'),
    {checked:0,mismatches:[],overstated:0,understated:0});
  assert.deepEqual(reservationReconciliation(other),
    {checked:12,mismatches:[{warehouseId:'HB-MAIN',sku:'BX-120',recorded:7,expected:0,delta:7}],overstated:1,understated:0});
});
test('released and consumed reservations never count as active',t=>{
  const {db,ctx,order}=setup();t.after(()=>db.close());
  const released=order('R');allocateOrder(ctx,released.id);cancelOrder(ctx,released.id);
  const consumed=order('C');allocateOrder(ctx,consumed.id);
  const ship=createShipment(ctx,consumed.id,'Example carrier');
  advanceShipment(ctx,ship.id,'PACKED');
  advanceShipment(ctx,ship.id,'DISPATCHED','TRACK-1');
  assert.deepEqual(reservationReconciliation(ctx),
    {checked:24,mismatches:[],overstated:0,understated:0});
});
test('same warehouse identifier in another tenant cannot contaminate sums',t=>{
  const {db,ctx,other,order}=setup();t.after(()=>db.close());
  db.run("INSERT INTO warehouses VALUES ('harbor','NS-EAST','Shared ID','Example')");
  db.run("INSERT INTO inventory(tenant_id,warehouse_id,sku,on_hand) VALUES ('harbor','NS-EAST','BX-120',30)");
  const o=createOrder(other,{externalRef:'H-1',customer:'Harbor buyer',warehouseId:'NS-EAST',lines:[{sku:'BX-120',quantity:8}]});
  allocateOrder(other,o.id);allocateOrder(ctx,order().id);
  assert.deepEqual(reservationReconciliation(ctx),
    {checked:24,mismatches:[],overstated:0,understated:0});
});
test('report reads do not change inventory, reservation, audit or outbox rows',t=>{
  const {db,viewer}=incident(t);
  const snapshot=()=>['inventory','reservations','audit_log','outbox'].map(table=>db.all('SELECT * FROM '+table+' ORDER BY rowid'));
  const before=snapshot();
  reservationReconciliation(viewer);
  reservationReconciliation(viewer,'NS-EAST');
  assert.deepEqual(snapshot(),before);
});
