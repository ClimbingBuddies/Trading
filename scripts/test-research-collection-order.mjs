import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const sql=await readFile('scripts/research-collection-order.sql','utf8');
const pagedSql=sql.replace('0::integer as after_position, null::text as expected_order_hash',
  '$1::integer as after_position, $2::text as expected_order_hash');
const page=async(offset=0,hash=null)=>(await db.query(pagedSql,[offset,hash])).rows[0];
async function order() {
  const rows=[];
  let cursor=0, hash=null;
  do {
    const result=await page(cursor,hash);
    assert.equal(result.status,'OK');
    assert.ok(result.pairs.length<=4);
    rows.push(...result.pairs);
    if(result.next_position===result.total_pairs) return rows;
    assert.ok(result.next_position>cursor);
    cursor=result.next_position;
    hash=result.order_hash;
  } while(true);
}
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
  const firstPage=await page();
  assert.deepEqual(await page(),firstPage);
  assert.equal((await page(-1)).status,'INVALID_POSITION');
  assert.equal((await page(9)).status,'INVALID_POSITION');
  assert.equal((await page(4)).status,'ORDER_CHANGED');
  assert.deepEqual((await page(8,firstPage.order_hash)).pairs,[]);
  await db.exec('insert into watchlist_items values(1)');
  const drift=await page(4,firstPage.order_hash);
  assert.equal(drift.status,'ORDER_CHANGED');
  assert.deepEqual(drift.pairs,[]);
  await db.exec("insert into instruments select n,true from generate_series(6,60) n; insert into opinion_sources values(4,'c',true),(5,'d',true),(6,'e',true)");
  const all=await order();
  assert.equal(all.length,295);
  assert.deepEqual(all.slice(0,5).map(row=>row.priority),Array(5).fill(0));
  assert.deepEqual(all.slice(5,15).map(row=>row.priority),Array(10).fill(1));
  assert.ok(all.slice(15).every(row=>row.priority===2));
  assert.equal(new Set(all.map(r=>[r.instrument_id,r.source_key].join('/'))).size,295);
  assert.deepEqual(all.map(r=>r.position),Array.from({length:295},(_,i)=>i+1));
  await db.exec('update opinion_sources set is_active=false');
  assert.deepEqual(await order(),[]);
  console.log('PASS actual SQL rotates successive visits, preserves priority rounds and ignores absent, malformed and unvisited history');
} finally {await db.close();}
