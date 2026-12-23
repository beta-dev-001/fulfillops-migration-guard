import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkMigrationChanges} from './migration-guard.ts';

function fixture(t:any) {
  const repo=mkdtempSync(join(tmpdir(),'ful115-'));
  t.after(()=>rmSync(repo,{recursive:true,force:true}));
  const git=(...args:string[])=>execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim();
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
  const dir=join(repo,'packages','storage','migrations');mkdirSync(dir,{recursive:true});
  const put=(name:string,sql='-- sample\n')=>writeFileSync(join(dir,name),sql);
  const commit=()=>{git('add','.');git('commit','-qm','Fixture change');return git('rev-parse','HEAD');};
  put('001-core.sql');put('005-cancel.sql');const base=commit();
  return {repo,dir,put,base,commit};
}
test('unchanged migration tree is accepted',t=>{
  const f=fixture(t);
  assert.deepEqual(checkMigrationChanges(f.repo,f.base,f.base),[]);
});
test('a later migration is accepted',t=>{
  const f=fixture(t);f.put('006-index.sql');
  assert.deepEqual(checkMigrationChanges(f.repo,f.base,f.commit()),[]);
});
test('modifying an old migration is rejected even for a comment',t=>{
  const f=fixture(t);f.put('001-core.sql','-- rewritten\n');
  assert.match(checkMigrationChanges(f.repo,f.base,f.commit()).join(' '),/Historical migration.*001-core.sql/);
});
test('deleting an old migration is rejected',t=>{
  const f=fixture(t);rmSync(join(f.dir,'005-cancel.sql'));
  assert.match(checkMigrationChanges(f.repo,f.base,f.commit()).join(' '),/Historical migration.*005-cancel.sql/);
});
test('renaming an old migration is rejected',t=>{
  const f=fixture(t);renameSync(join(f.dir,'005-cancel.sql'),join(f.dir,'006-cancel.sql'));
  assert.match(checkMigrationChanges(f.repo,f.base,f.commit()).join(' '),/Historical migration.*005-cancel.sql/);
});
test('out-of-order and duplicate new versions are rejected',t=>{
  const f=fixture(t);f.put('003-early.sql');f.put('006-one.sql');f.put('006-two.sql');
  const result=checkMigrationChanges(f.repo,f.base,f.commit());
  assert.equal(result.length,2);
  assert.match(result.join(' '),/must follow existing versions/);
  assert.match(result.join(' '),/Duplicate new migration version/);
});
test('invalid migration name is rejected',t=>{
  const f=fixture(t);f.put('six.sql');
  assert.match(checkMigrationChanges(f.repo,f.base,f.commit()).join(' '),/Invalid migration filename/);
});
