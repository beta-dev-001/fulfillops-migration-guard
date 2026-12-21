import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.ts';
import { listJobs } from '../src/reporting.ts';

test('job reporting exposes timing but never lease tokens',t=>{
  const {db,ctx,other,viewer,now,order}=setup();t.after(()=>db.close());
  order();
  const claimed=now().toISOString();
  const expiry=new Date(now().getTime()+30000).toISOString();
  db.run("UPDATE outbox SET status='RUNNING',lease_until=?,lease_token=?,updated_at=?",expiry,'private-lease-token',claimed);
  const job=listJobs(ctx)[0];
  assert.equal(job.lease_until,expiry);
  assert.equal(job.updated_at,claimed);
  assert.equal(Object.hasOwn(job,'lease_token'),false);
  assert.deepEqual(listJobs(viewer),[job]);
  assert.deepEqual(listJobs(other),[]);
});
