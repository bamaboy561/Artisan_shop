import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../public/raskroy/src/core/index.js';
import { totals } from '../public/raskroy/src/compare.js';

function fixture() {
  const P=c.newProject();
  P.materials.push({id:'a',name:'A',L:1200,W:1000,t:16,qty:1,price:500,formats:[]});
  P.parts.push({id:1,name:'A1',material:'a',l:540,w:900,grain:true,count:2,edges:{},holes:[]});
  return P;
}
const result=P=>c.computeProject(P).mats[0].r;
test('zero stock means zero, no silent unlimited fallback',()=>{
  const p=fixture(); p.materials[0].qty=0;
  const r=result(p);
  assert.equal(r.fullCount,0); assert.equal(r.unplaced.length,2);
  const R=c.computeProject(p);
  assert.equal(totals(p,R,{missing:[],total:5}).total,null);
  assert.ok(c.releaseCheck(p,R,{},{}).errors.length);
});
test('priorities try small and large formats',()=>{
  const p=fixture(),m=p.materials[0];
  m.formats.push({id:1,l:570,w:930,qty:2,price:210});
  m.params={priority:'area'};
  assert.equal(result(p).formatsUsed.length,2);
  m.params.priority='sheets';
  assert.equal(result(p).mainCount,1);
  assert.equal(result(p).fullCount,1);
  m.params.priority='cut';
  assert.ok(result(p).cut<=c.computeProject(fixture()).mats[0].r.cut);
});
test('alternate format exhausted without rotating locked parts',()=>{
  const p=fixture(),m=p.materials[0];
  Object.assign(m,{L:2440,W:1220,qty:3,formats:[{id:1,l:2800,w:2070,qty:1}]});
  Object.assign(p.parts[0],{l:2600,w:1200});
  const r=result(p);
  assert.equal(r.unplaced.length,1);assert.equal(r.errors.length,0);
  assert.equal(r.sheets[0].items[0].rot,false);
});
test('stock is consumed once within the same order',()=>{
  const p=fixture(),m=p.materials[0];m.qty=0;
  p.materials.push({...m,id:'b'});p.parts.push({...p.parts[0],material:'b',id:2});
  const R=c.computeProject(p,c.DEFAULTS,[{id:12,mat:c.matKey(m),l:1200,w:1000}]);
  assert.equal(R.mats.flatMap(x=>x.r.stockUsed).length,1);
  assert.equal(R.mats[1].r.unplaced.length,2);
});
test('customer sheet excludes material cost and keeps work',()=>{
  const p=fixture(),r=c.computeProject(p),before=c.cost(p,r);
  p.materials[0].supplied=true;
  const after=c.cost(p,c.computeProject(p));
  assert.equal(before.mat-after.mat,500);assert.equal(before.work,after.work);
  assert.ok(after.work>0);
});
test('new sheet limits invalidate incompatible manual layouts',()=>{
  const p=fixture(),m=p.materials[0];m.manual=c.snapshotManual(result(p));
  assert.ok(result(p).manual);
  m.qty=0;assert.equal(result(p).fullCount,0);
});
