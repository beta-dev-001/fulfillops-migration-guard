import {setup} from './helpers.ts';
import {allocateOrder} from '../src/orders.ts';
import {createShipment,advanceShipment} from '../src/shipments.ts';
import {getStock} from '../src/inventory.ts';
export function cancellationFixture(t?:any,packed=false) {
  const f=setup();
  if(t)t.after(()=>f.db.close());
  const o=f.order('CANCEL-ORDER');
  allocateOrder(f.ctx,o.id);
  const s=createShipment(f.ctx,o.id,'Sandbox carrier');
  if(packed)advanceShipment(f.ctx,s.id,'PACKED',null);
  const stock=()=>o.lines.map(line=>getStock(f.ctx,o.warehouse_id,line.sku));
  const reservations=()=>f.db.all('SELECT * FROM reservations WHERE order_id=? ORDER BY sku',o.id);
  const counts=()=>({audit:f.db.one('SELECT count(*) n FROM audit_log').n,
    outbox:f.db.one('SELECT count(*) n FROM outbox').n,
    keys:f.db.one('SELECT count(*) n FROM idempotency').n});
  return {...f,o,s,stock,reservations,counts};
}
