import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const sql=await readFile('scripts/research-collection-order.sql','utf8');
const order=async()=>(await db.query(sql)).rows;
try {
  await db.exec(`
    create table instruments(id int primary key, is_active boolean);
    create table opinion_sources(id int primary key, source_key text, is_active boolean);
    create table watchlist_items(instrument_id int);
    create table shared_decision_calls(id int, instrument_id int);
    create table shared_decision_outcomes(call_id int, kind text);
    create table opinion_reviews(id int primary key, started_at timestamptz, completed_at timestamptz, triggered_by text);
    create table opinion_source_review_results(review_id int, source_id int, metadata jsonb);
    insert into instruments values(1,true),(2,true),(3,true),(4,true),(5,false);
    insert into opinion_sources values(1,'a',true),(2,'b',true),(3,'inactive',false);
    insert into watchlist_items values(3),(3);
    insert into shared_decision_calls values(1,4),(2,3);
    insert into shared_decision_outcomes values(2,'EXIT');
    insert into opinion_reviews values(1,'2026-01-01','2026-01-02','scheduled-external-opinion-review');
  `);
  const first=await order();
  assert.deepEqual(first.map(r=>r.instrument_id),[4,4,3,3,1,1,2,2]);
  const visit=async(outcome,attempts)=>db.query('insert into opinion_source_review_results values(1,1,$1::jsonb)',[
    JSON.stringify({collection_contract:'research-source-recovery-v1',coverage_ledger:[{instrument_id:'1',outcome,attempts}]})
  ]);
  const background=async()=>(await order()).filter(r=>r.source_key==='a'&&r.priority===2).map(r=>r.instrument_id);
  await visit('not_checked',[]);
  await visit('blocked',[]);
  assert.deepEqual(await background(),[1,2]);
  await visit('blocked',[{error_class:'SOURCE_ACCESS_DENIED'}]);
  assert.deepEqual(await background(),[2,1]);
  await db.exec("update opinion_source_review_results set metadata='{\"coverage_ledger\":{}}'");
  assert.deepEqual(await background(),[1,2]);
  await visit('verified_material',[]);
  assert.deepEqual(await background(),[2,1]);
  assert.equal((await order()).length,8);
  console.log('PASS actual SQL rotates successive visits, preserves priority rounds and ignores absent, malformed and unvisited history');
} finally {await db.close();}
