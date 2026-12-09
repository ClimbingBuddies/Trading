import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {PGlite} = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const sqlFile = async name => (await readFile('supabase/migrations/' + name, 'utf8')).replaceAll('\r\n','\n');
const old = (await sqlFile('20260824143500_fix_external_opinion_function_ambiguities.sql')).split('\n$$;')[0] + '\n$$;';
const patch = await sqlFile('20261208235300_preserve_scheduled_research_checkpoints.sql');
const definitions = await sqlFile('20260824143000_operationalise_external_opinion_v1.sql');
const finalize = definitions.slice(definitions.indexOf('create or replace function external_opinion.finalize_review_v1(')).split('\n$$;')[0] + '\n$$;';
const scheduled = 'scheduled-external-opinion-review';
const prepare = async trigger => (await db.query("select * from external_opinion.prepare_review_v1('2026-12-08',$1)",[trigger])).rows[0];
const family = async id => (await db.query('select source_id,status,items_seen,metadata from opinion_source_review_results where review_id=$1 order by source_id',[id])).rows;
const totals = ['instruments_checked','opinions_inserted','material_changes','sources_checked','source_failures',
  'opinions_seen','duplicates_skipped','consensus_rows','coverage_current','coverage_stale','coverage_none'];

try {
  await db.exec(`
    create schema external_opinion;
    create table opinion_reviews(id uuid primary key default gen_random_uuid(), review_date date, methodology_version text,
      triggered_by text, status text, attempt_count int default 1, started_at timestamptz, completed_at timestamptz,
      error_message text, metadata jsonb default '{}', ${totals.map(k=>k+' int default 0').join(',')},
      unique(review_date,methodology_version,triggered_by));
    create table opinion_sources(id int primary key, is_active boolean, lookback_hours int);
    create table instruments(id int, is_active boolean);
    create table instrument_opinions(instrument_id int,source_id int,source_published_at timestamptz,observed_at timestamptz);
    create function external_opinion.rebuild_consensus_v1(uuid) returns int language sql as 'select 0';
    create table opinion_source_review_results(review_id uuid, source_id int, status text, items_seen int default 0,
      metadata jsonb default '{}', primary key(review_id,source_id));
    insert into opinion_sources values(1,true),(2,true),(3,false);
  `);
  await db.exec(old);
  await db.exec(finalize);
  await db.exec('revoke all on function external_opinion.prepare_review_v1(date,text) from public');
  const permissions = async () => (await db.query("select proacl::text,proconfig,prosecdef,proowner from pg_proc where oid='external_opinion.prepare_review_v1(date,text)'::regprocedure")).rows[0];
  const before = await permissions();
  const initial = await prepare(scheduled);
  const id = initial.review_id;
  await db.query("update opinion_reviews set status='partial', opinions_seen=4,opinions_inserted=3,duplicates_skipped=1,metadata=jsonb_build_object('saved',true) where id=$1",[id]);
  await db.query("update opinion_source_review_results set status='failed',items_seen=3,metadata=jsonb_build_object('coverage_ledger',jsonb_build_array('fixture')) where review_id=$1 and source_id=1",[id]);
  const prior = await family(id);
  await db.exec(patch);
  assert.deepEqual(await permissions(),before);
  await db.exec('update opinion_sources set is_active=true where id=3');
  const retry = await prepare(scheduled);
  assert.equal(retry.review_id,id);
  assert.equal(retry.attempt_count,2);
  assert.equal(retry.already_complete,false);
  const rows = await family(id);
  assert.deepEqual(rows.slice(0,2),prior);
  assert.equal(rows[2].status,'pending');
  assert.deepEqual((await db.query('select metadata from opinion_reviews where id=$1',[id])).rows[0].metadata,{saved:true});
  await assert.rejects(prepare(scheduled),/SCHEDULED_REVIEW_ALREADY_RUNNING/);
  assert.deepEqual(await family(id),rows);
  const finished = (await db.query("select * from external_opinion.finalize_review_v1($1,1,'fixture incomplete')",[id])).rows[0];
  assert.equal(finished.review_status,'partial');
  assert.equal(finished.opinions_inserted,3);
  assert.equal(finished.duplicates_skipped,1);
  await db.query("update opinion_reviews set status='succeeded' where id=$1",[id]);
  assert.equal((await prepare(scheduled)).already_complete,true);
  assert.deepEqual(await family(id),rows);
  const manual = await prepare('fixture-manual');
  await db.query("update opinion_source_review_results set items_seen=7 where review_id=$1",[manual.review_id]);
  assert.equal((await prepare('fixture-manual')).attempt_count,2);
  assert.equal((await family(manual.review_id))[0].items_seen,0);
  await assert.rejects(db.exec(patch),/UNEXPECTED_PREPARE_REVIEW_DEFINITION/);
  assert.deepEqual(await family(id),rows);
  console.log('PASS scheduled retry preserves saved family evidence, counters and metadata; active and completed guards, legacy trigger, ACL and drift verified');
} finally {
  await db.close();
}
