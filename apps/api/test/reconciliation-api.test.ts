import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {openDatabase} from '../../../packages/storage/src/database.ts';
import {seedCatalog} from '../../../packages/storage/src/seed.ts';
import {buildServer} from '../src/server.ts';
async function setup(t:any) {
  const db=openDatabase(':memory:');seedCatalog(db);
  db.run("UPDATE inventory SET reserved=4 WHERE tenant_id='northstar' AND warehouse_id='NS-WEST' AND sku='BX-120'");
  db.run("UPDATE inventory SET reserved=7 WHERE tenant_id='harbor' AND warehouse_id='HB-MAIN' AND sku='BX-120'");
  const server=buildServer(db);server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{await new Promise<void>(r=>server.close(()=>r()));db.close();});
  const base='http://127.0.0.1:'+(server.address() as any).port;
  const call=async(path='',token='northstar-viewer')=>{
    const res=await fetch(base+'/api/inventory/reconciliation'+path,{headers:{authorization:'Bearer '+token}});
    return {status:res.status,data:await res.json()};
  };
  return {call,db};
}
test('viewer can read a tenant-scoped reconciliation report',async t=>{
  const {call}=await setup(t);
  assert.deepEqual(await call(),{status:200,data:{checked:24,mismatches:[
    {warehouseId:'NS-WEST',sku:'BX-120',recorded:4,expected:0,delta:4}
  ],overstated:1,understated:0}});
});
test('warehouse filter excludes other tenants and supports empty results',async t=>{
  const {call}=await setup(t);
  assert.deepEqual(await call('?warehouse=HB-MAIN'),{status:200,data:
    {checked:0,mismatches:[],overstated:0,understated:0}});
  assert.deepEqual(await call('?warehouse=NS-EAST'),{status:200,data:
    {checked:12,mismatches:[],overstated:0,understated:0}});
  assert.deepEqual(await call('?warehouse=HB-MAIN','harbor-demo'),{status:200,data:
    {checked:12,mismatches:[{warehouseId:'HB-MAIN',sku:'BX-120',recorded:7,expected:0,delta:7}],overstated:1,understated:0}});
});
test('anonymous or invalid token cannot read the report',async t=>{
  const {call}=await setup(t);assert.equal((await call('','invalid')).status,401);
});
