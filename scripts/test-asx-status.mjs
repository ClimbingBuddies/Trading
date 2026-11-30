import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const sql=await readFile('scripts/read-asx-status.sql','utf8');
const input='null::timestamptz,null::bigint,null::bigint,null::bigint,null::bigint';
assert.equal(sql.split(input).length,2);
const read=async(tuple="statement_timestamp()-interval '5 seconds',1,2,3,4")=>
  (await db.query(sql.replace(input,tuple))).rows[0];
const base='https://mcw59b7dl3hk0mnrsr49zd4b7jby.pub.sfmc-content.com/';
const notice={system:'ASX Trade',status:'normal',startStr:'2020-01-01T12:00:00.000',title:'Service update',summary:'Example'};
const feed=async(data)=>db.query('update net._http_response set content=$1 where id=4',[JSON.stringify({status:'success',data})]);
try {
  await db.exec(`create schema net; create table net._http_response(
    id bigint primary key, created timestamptz default now(), status_code integer default 200,
    content_type text,timed_out boolean default false,error_msg text,content text);`);
  await db.query('insert into net._http_response(id,content_type,content) values (1,$1,$2),(2,$1,$3),(3,$4,$5),(4,$6,$7)',
    ['text/html','<iframe src=" '+base+'4q1oqu0xi3m">','<script src="'+base+'mompxhm4iri">',
     'application/javascript',"historyUrl : '"+base+"tezwp3l1olh?a=historyAll'",'application/json','{}']);
  await feed([notice]);
  assert.equal((await read()).result,'NOTICES_REQUIRE_REVIEW');
  assert.equal((await read()).latest_and_recent_notices[0].title,notice.title);
  assert.equal((await read(input)).result,'INVALID_REQUEST_RECEIPT');
  assert.equal((await read("statement_timestamp()-interval '5 seconds',1,2,3,3")).result,'INVALID_REQUEST_RECEIPT');
  assert.equal((await read("statement_timestamp()-interval '6 minutes',1,2,3,4")).result,'REQUEST_RECEIPT_EXPIRED');
  assert.equal((await read("statement_timestamp()-interval '5 seconds',1,2,3,5")).result,'RESPONSE_PENDING');
  for(const [change,expected] of [
    ["status_code=403 where id=1",'SOURCE_REQUEST_FAILED'],
    ["timed_out=true where id=4",'SOURCE_REQUEST_FAILED'],
    ["created=now()-interval '1 hour' where id=4",'INVALID_RESPONSE'],
    ["content='unlinked' where id=2",'OFFICIAL_SOURCE_CHAIN_UNVERIFIED'],
    ["content_type='text/html' where id=4",'OFFICIAL_SOURCE_CHAIN_UNVERIFIED'],
    ["content='invalid' where id=4",'FEED_UNVERIFIED']
  ]){
    await db.exec('begin');
    try{await db.exec('update net._http_response set '+change);const r=await read();assert.equal(r.result,expected);assert.equal(r.latest_and_recent_notices,null);}
    finally{await db.exec('rollback');}
  }
  await db.exec('begin');
  try {
    await db.exec("update net._http_response set status_code=null,content=null,error_msg='Failure when receiving data from the peer' where id=2");
    const r=await read();assert.equal(r.result,'LIVE_WIDGET_PROOF_REQUIRED');
    assert.equal(r.latest_and_recent_notices[0].status,'normal');
    await db.exec("update net._http_response set status_code=403 where id=2");
    assert.equal((await read()).result,'SOURCE_REQUEST_FAILED');
  } finally {await db.exec('rollback');}
  await feed([{...notice,system:'ASX24'}]);assert.equal((await read()).result,'FEED_UNVERIFIED');
  await feed([{...notice,startStr:'invalid'}]);assert.equal((await read()).result,'TRADE_HISTORY_UNVERIFIED');
  await feed([notice,{...notice,startStr:'2020-01-02T12:00:00'}]);assert.equal((await read()).result,'TRADE_HISTORY_UNVERIFIED');
  await feed([{...notice,status:'offline'}]);assert.equal((await read()).latest_and_recent_notices[0].status,'offline');
  console.log('PASS source chain, receipt binding, expiry, pending, HTTP failures, malformed feed and latest ASX Trade notices');
} finally {await db.close();}
