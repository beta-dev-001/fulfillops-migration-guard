import {execFileSync} from 'node:child_process';

const directory = 'packages/storage/migrations/';
const pattern = /^(\d{3})-[a-z0-9]+(?:-[a-z0-9]+)*\.sql$/;
function git(repo:string,args:string[]) {
  return execFileSync('git',args,{cwd:repo,encoding:'utf8'});
}
function files(repo:string,ref:string) {
  return git(repo,['ls-tree','-r','--name-only','-z',ref,'--',directory])
    .split('\0').filter(Boolean);
}
export function checkMigrationChanges(repo:string,base:string,head:string):string[] {
  // Compare actual trees, not file timestamps or the current worktree.
  const b=git(repo,['rev-parse','--verify',base+'^{commit}']).trim();
  const h=git(repo,['rev-parse','--verify',head+'^{commit}']).trim();
  const previous=new Set(files(repo,b));
  const maximum=Math.max(0,...[...previous].map(path=>
    Number(pattern.exec(path.slice(directory.length))?.[1]??0)));
  const tokens=git(repo,['diff','--name-status','--no-renames','-z',b,h,'--',directory])
    .split('\0').filter(Boolean);
  const errors:string[]=[];
  const added=new Set<number>();
  for(let i=0;i<tokens.length;i+=2) {
    const status=tokens[i],path=tokens[i+1];
    if(status!=='A'||previous.has(path)) {
      errors.push('Historical migration must not change: '+path+' ('+status+')');
      continue;
    }
    const match=pattern.exec(path.slice(directory.length));
    if(!match) {
      errors.push('Invalid migration filename: '+path);
      continue;
    }
    const value=Number(match[1]);
    if(value<=maximum) errors.push('New migration must follow existing versions: '+path);
    if(added.has(value)) errors.push('Duplicate new migration version: '+path);
    added.add(value);
  }
  return errors;
}

if(import.meta.main) {
  const [base,head]=process.argv.slice(2);
  if(!base||!head) throw new Error('Usage: migration-guard.ts BASE HEAD');
  const violations=checkMigrationChanges(process.cwd(),base,head);
  if(violations.length) {
    for(const error of violations) console.error(error);
    console.error('MIGRATION GUARD FAIL');
    process.exitCode=1;
  } else console.log('MIGRATION GUARD PASS: existing migrations unchanged');
}
