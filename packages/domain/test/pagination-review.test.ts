import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pageParams} from '../src/validation.ts';

test('pagination defaults and explicit zero offset are preserved',()=>{
  assert.deepEqual(pageParams(new URLSearchParams()),{limit:50,offset:0});
  assert.deepEqual(pageParams(new URLSearchParams('limit=12&offset=0')),{limit:12,offset:0});
});
test('rejects ambiguous repeated pagination fields',()=>{
  for(const q of ['limit=12&limit=15','offset=0&offset=0'])
    assert.throws(()=>pageParams(new URLSearchParams(q)),{code:'INVALID_INPUT'});
});
test('rejects blank, signed, hexadecimal and scientific notation',()=>{
  for(const q of ['offset=','offset=+1','offset=0x10','limit=1e1','offset=%201'])
    assert.throws(()=>pageParams(new URLSearchParams(q)),{code:'INVALID_INPUT'});
});
test('rejects decimal integers outside bounds',()=>{
  for(const q of ['limit=0','limit=101','offset=1000001','offset=99999999999999999999'])
    assert.throws(()=>pageParams(new URLSearchParams(q)),{code:'INVALID_INPUT'});
});
