import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
const file = await readFile('scripts/external-review-interruption.sql', 'utf8')
const sql = file.replace('null::uuid', '$1::uuid').replace('null::text', '$2::text')
  .replace('null::timestamptz', '$3::timestamptz').replace('null::timestamptz', '$4::timestamptz')
const attempt = '00000000-0000-0000-0000-000000000001'
const revision = 'a'.repeat(40)
const start = '2025-03-01T23:59:00Z'
const end = '2025-03-02T00:20:00Z'
const read = async (params = [attempt, revision, start, end]) => (await db.query(sql, params)).rows[0]

try {
  await db.exec(`
    create schema private;
    create table private.trading_controller_attempts(id uuid, stage text, spec_revision text, morning_date date,
      started_at timestamptz, finished_at timestamptz, state text);
    create table public.opinion_reviews(id int, triggered_by text, methodology_version text, review_date date,
      started_at timestamptz, status text, opinions_seen int, opinions_inserted int, duplicates_skipped int);
    create table public.opinion_source_review_results(review_id int,status text,items_seen int,opinions_inserted int,duplicates_skipped int);
    insert into private.trading_controller_attempts values
      ('${attempt}','external',repeat('a',40),'2025-03-02','2025-03-02T00:01Z',null,'running');
    insert into public.opinion_reviews values
      (1,'scheduled-external-opinion-review','external-opinion-v1','2025-03-01','2025-03-02T00:02Z','running',3,3,0),
      (2,'manual','external-opinion-v1','2025-03-01','2025-03-02T00:03Z','succeeded',99,99,0),
      (3,'scheduled-external-opinion-review','external-opinion-v1','2025-03-01','2025-03-02T01:00Z','partial',99,99,0);
    insert into public.opinion_source_review_results values (1,'failed',5,3,2),(2,'succeeded',99,99,0);
  `)
  assert.equal((await db.query(file)).rows[0].finding, 'ORIGINAL_INVOCATION_UNVERIFIED')
  for (const params of [[attempt,'b'.repeat(40),start,end],[attempt,revision,end,start],
    [attempt,revision,start,'2100-03-01'],[null,revision,start,end]]) {
    assert.equal((await read(params)).review_inserted,null)
  }
  let row = await read()
  assert.equal(row.finding,'BOTH_RECEIPTS_OPEN')
  assert.equal(row.source_failures,1)
  assert.equal(row.unfinished_sources,0)
  assert.equal(row.source_items_seen,5)
  assert.equal(row.source_inserted,3)
  assert.equal(row.source_duplicates,2)
  assert.equal(row.review_duplicates,0)
  await db.exec("update opinion_reviews set status='partial' where id=1")
  assert.equal((await read()).finding,'CONTROLLER_RECEIPT_OPEN')
  await db.exec("update private.trading_controller_attempts set state='partial',finished_at='2025-03-02T00:12Z'")
  assert.equal((await read()).finding,'BOTH_RECEIPTS_TERMINAL')
  await db.exec("update opinion_reviews set status='running' where id=1")
  assert.equal((await read()).finding,'SUBSYSTEM_RECEIPT_OPEN')
  await db.exec('insert into opinion_reviews select * from opinion_reviews where id=1')
  assert.equal((await read()).finding,'REVIEW_MATCH_UNVERIFIED')
  assert.equal((await read()).source_checkpoints,null)
  await db.exec("update opinion_reviews set started_at='2025-03-02T00:15Z' where id=1")
  assert.equal((await read()).finding,'REVIEW_MATCH_UNVERIFIED')
  console.log('PASS interrupted review identity, Perth and New York dates, receipt states, counters and ambiguity')
} finally { await db.close() }
