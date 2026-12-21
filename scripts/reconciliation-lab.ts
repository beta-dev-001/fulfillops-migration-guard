import {setup} from '../packages/application/test/helpers.ts';
import {allocateOrder,cancelOrder} from '../packages/application/src/orders.ts';
import {reservationReconciliation} from '../packages/application/src/reporting.ts';
const {db,ctx,order}=setup();
try {
  allocateOrder(ctx,order('ACTIVE').id);
  const released=order('RELEASED');
  allocateOrder(ctx,released.id);cancelOrder(ctx,released.id);
  db.run("UPDATE inventory SET reserved=5 WHERE tenant_id='northstar' AND warehouse_id='NS-EAST' AND sku='BX-120'");
  db.run("UPDATE inventory SET reserved=1 WHERE tenant_id='northstar' AND warehouse_id='NS-EAST' AND sku='TP-480'");
  db.run("UPDATE inventory SET reserved=4 WHERE tenant_id='northstar' AND warehouse_id='NS-WEST' AND sku='BX-120'");
  const report=reservationReconciliation(ctx);
  console.log(JSON.stringify(report,null,2));
} finally {db.close();}
