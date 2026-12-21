import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {cancellationFixture} from '../../../packages/application/test/cancellation-fixture.ts';
import {advanceShipment} from '../../../packages/application/src/shipments.ts';
import {buildServer} from '../src/server.ts';
async function fixture(t:any,packed=false) {
  const f=cancellationFixture(t,packed),server=buildServer(f.db);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const url='http://127.0.0.1:'+(server.address() as any).port;
  const call=async(path:string,method='GET',token='northstar-demo',key?:string)=>{
    const headers:Record<string,string>={authorization:'Bearer '+token};
    if(key!==undefined)headers['idempotency-key']=key;
    const res=await fetch(url+path,{method,headers});
    return {status:res.status,data:await res.json()};
  };
  return {...f,call,path:'/api/shipments/'+f.s.id};
}
test('packed cancellation API releases stock and replays original response',async t=>{
  const f=await fixture(t,true),before=f.stock();
  const first=await f.call(f.path+'/cancel','POST','northstar-demo','cancel-api');
  assert.equal(first.status,200);assert.equal(first.data.status,'CANCELLED');
  assert.deepEqual(await f.call(f.path+'/cancel','POST','northstar-demo','cancel-api'),first);
  assert.deepEqual(f.stock().map(s=>s.on_hand),before.map(s=>s.on_hand));
  assert.deepEqual(f.stock().map(s=>s.reserved),[0,0]);
  assert.equal((await f.call(f.path)).data.status,'CANCELLED');
});
test('cancel API rejects viewer, cross-tenant and missing key',async t=>{
  const f=await fixture(t);
  assert.equal((await f.call(f.path+'/cancel','POST','northstar-viewer','v')).status,403);
  assert.equal((await f.call(f.path+'/cancel','POST','harbor-demo','h')).status,404);
  assert.equal((await f.call(f.path+'/cancel','POST')).status,400);
});
test('cancel API cannot reverse already dispatched inventory',async t=>{
  const f=await fixture(t,true);
  advanceShipment(f.ctx,f.s.id,'DISPATCHED','TRACK-1');
  const before=f.stock();
  assert.equal((await f.call(f.path+'/cancel','POST','northstar-demo','late')).status,409);
  assert.deepEqual(f.stock(),before);
});
