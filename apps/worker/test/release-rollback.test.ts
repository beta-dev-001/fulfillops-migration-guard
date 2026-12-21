import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from '../../../packages/application/test/helpers.ts';
import { claimJob,failJob } from '../src/queue.ts';
import { retryDelayMs } from '../../../packages/domain/src/retry.ts';

test('established retry cap remains sixty seconds',()=>{
  assert.equal(retryDelayMs(10),60000);
});
test('default lease does not expire after six seconds',t=>{
  const {db,now,order}=setup();t.after(()=>db.close());order();
  const job=claimJob(db,now())!;
  assert.equal(job.lease_until,new Date(now().getTime()+30000).toISOString());
  assert.equal(claimJob(db,new Date(now().getTime()+6000)),undefined);
});
test('late retry uses the original capped backoff',t=>{
  const {db,now,order}=setup();t.after(()=>db.close());order();
  db.run('UPDATE outbox SET attempts=9,max_attempts=12');
  const job=claimJob(db,now())!;
  assert.equal(failJob(db,job,Error('transient'),now()),true);
  const row=db.one('SELECT status,available_at FROM outbox WHERE id=?',job.id);
  assert.equal(row.status,'PENDING');
  assert.equal(row.available_at,new Date(now().getTime()+60000).toISOString());
  assert.equal(claimJob(db,new Date(now().getTime()+5000)),undefined);
});
