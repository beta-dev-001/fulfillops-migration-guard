import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../../packages/storage/src/database.ts';

const from = process.env.UPGRADE_FROM ?? process.argv[2] ?? '004';
assert.ok(['001','003','004'].includes(from), 'Unsupported legacy schema');
const migrations = fileURLToPath(new URL('../../packages/storage/migrations/',import.meta.url));
const names = readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort();
const selected = names.filter(n=>n.slice(0,3)<=from);
const dir = mkdtempSync(join(tmpdir(),'fulfillops-upgrade-'));
const file = join(dir,'legacy.sqlite');
const now = '2026-12-01T10:00:00.000Z';
const snapshots = ['tenants','warehouses','products','inventory','orders','shipments'];
if (from >= '003') snapshots.push('purchase_orders');
if (from >= '004') snapshots.push('customer_returns');
function snapshot(db: DatabaseSync) {
  return Object.fromEntries(snapshots.map(table=>[
    table, db.prepare('SELECT * FROM '+table+' ORDER BY 1,2').all().map(row=>({...row}))
  ]));
}
try {
  const old = new DatabaseSync(file);
  let before: ReturnType<typeof snapshot>;
  try {
    old.exec('PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
    for (const name of selected) {
      old.exec(readFileSync(join(migrations,name),'utf8'));
      old.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(name,now);
    }
    for (const tenant of ['northstar','harbor']) {
      old.prepare('INSERT INTO tenants VALUES (?,?)').run(tenant,tenant);
      old.prepare('INSERT INTO warehouses VALUES (?,?,?,?)').run(tenant,tenant+'-WH','Warehouse','City');
      old.prepare('INSERT INTO products VALUES (?,?,?,?,?)').run(tenant,'BOX-1','Box','Packing',200);
      old.prepare('INSERT INTO inventory(tenant_id,warehouse_id,sku,on_hand,reserved) VALUES (?,?,?,?,?)').run(tenant,tenant+'-WH','BOX-1',30,4);
      old.prepare('INSERT INTO orders VALUES (?,?,?,?,?,?,?,?)').run(tenant+'-ORD',tenant,'REF','Example',tenant+'-WH','ALLOCATED',now,now);
      old.prepare('INSERT INTO shipments VALUES (?,?,?,?,?,?,?,?)').run(tenant+'-SHP',tenant,tenant+'-ORD','Parcel',null,'PACKED',now,now);
      if (from >= '003') old.prepare('INSERT INTO purchase_orders VALUES (?,?,?,?,?,?,?,?)').run(tenant+'-PO',tenant,tenant+'-WH','PO-REF','Supplier','OPEN',now,now);
      if (from >= '004') old.prepare('INSERT INTO customer_returns VALUES (?,?,?,?,?,?,?)').run(tenant+'-RET',tenant,tenant+'-ORD','RET-REF','AUTHORIZED',now,null);
    }
    before = snapshot(old);
    assert.throws(()=>old.exec("UPDATE shipments SET status='CANCELLED'"));
  } finally { old.close(); }
  const upgraded = openDatabase(file);
  try {
    assert.deepEqual(snapshot(upgraded.raw),before);
    assert.deepEqual(upgraded.raw.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.deepEqual(upgraded.all('SELECT name FROM schema_migrations ORDER BY name').map(x=>x.name),names);
    upgraded.raw.exec('BEGIN');
    try {
      upgraded.raw.exec("UPDATE shipments SET status='CANCELLED' WHERE id='northstar-SHP'");
      assert.equal(upgraded.one("SELECT status FROM shipments WHERE id='northstar-SHP'").status,'CANCELLED');
      assert.equal(upgraded.one("SELECT status FROM shipments WHERE id='harbor-SHP'").status,'PACKED');
    } finally { upgraded.raw.exec('ROLLBACK'); }
  } finally { upgraded.close(); }
  const reopened = openDatabase(file);
  try {
    assert.deepEqual(snapshot(reopened.raw),before);
    assert.equal(reopened.one('SELECT count(*) n FROM schema_migrations').n,names.length);
  } finally { reopened.close(); }
  const report = {
    from, startingMigrations:selected.length, finalMigrations:names.length,
    preservedRows:Object.fromEntries(Object.entries(before).map(([k,v])=>[k,v.length])),
    schemaConstraintVerified:true, foreignKeysVerified:true, reopenVerified:true,
    outcome:'PASS'
  };
  mkdirSync('upgrade-report',{recursive:true});
  writeFileSync('upgrade-report/report.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  console.log('UPGRADE PASS from '+from);
} finally { rmSync(dir,{recursive:true,force:true}); }
