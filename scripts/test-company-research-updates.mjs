import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
const read = file => readFile('supabase/migrations/' + file, 'utf8')
const policy = (await read('20260819055000_apply_deliberate_market_assessment_rls.sql')).split('-- Orchestration')[0]
const migration = await read('20261209231643_company_research_updates.sql')
const id = "'00000000-0000-0000-0000-000000000001'::uuid"
const latest = 'select * from latest_instrument_assessment_v1(' + id + ')'
const stories = 'select * from company_research_updates_v1(' + id + ')'
const rows = async sql => (await db.query(sql)).rows
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select current_setting('test.jwt',true)::jsonb $$;
    create table market_assessment_queue(id int);
    create table market_assessment_schedule_log(id int);
    create table gpt_market_evidence(evidence_id uuid,assessment_id uuid,evidence_type text,source_name text,source_url text,
      evidence_text text,relevance_score int,confidence int,created_at timestamptz);
    create table gpt_market_runs(run_id int,analysis_mode text,status text,analysis_cutoff_time timestamptz,
      completed_at timestamptz,started_at timestamptz,tickers_requested int,tickers_completed int);
    create table gpt_market_assessments(assessment_id uuid,run_id int,instrument_id uuid,methodology_version text,
      technical_engine_input_used boolean,created_at timestamptz,assessment_date date,rating text,confidence int,score int,
      summary text,bull_case text,bear_case text,technical_view text,macro_view text,valuation_view text,key_catalysts text,
      key_risks text,evidence_summary text,model_version text);
    ${policy}
    insert into gpt_market_runs select n,case when n=3 then 'manual' else 'scheduled' end,
      case when n=4 then 'running' else 'partial' end,now()-(10-n)*interval '1 hour',now()
      from generate_series(1,5) n;
    insert into gpt_market_assessments select case when n=1 then ${id} else gen_random_uuid() end,n,${id},
      'independent-market-ai-v1',n=5,now() from generate_series(1,5) n where n<>2;
    create table instruments(id uuid,is_active boolean);
    create table opinion_reviews(id int,triggered_by text,methodology_version text,status text,completed_at timestamptz);
    create table opinion_sources(id int,source_key text,is_active boolean,lookback_hours int);
    create table instrument_opinions(id int,source_id int,instrument_id uuid,review_id int,headline text,summary text,
      rationale text,source_url text,source_published_at timestamptz,observed_at timestamptz,canonical_source_key text,
      claim_hash text,is_material boolean,deduplication_status text);
    insert into instruments values (${id},true);
    insert into opinion_sources values (1,'regulatory',true,24),(2,'research',true,24),(3,'private',true,24);
    insert into opinion_reviews select n,case when n=2 then 'manual' else 'scheduled-external-opinion-review' end,
      'external-opinion-v1',case when n=3 then 'running' else 'partial' end,now() from generate_series(1,3) n;
    insert into instrument_opinions select n,case when n<=3 then 1 when n=12 then 3 else 2 end,${id},
      case when n in (9,10) then n-7 else 1 end,'Story '||n,'Summary','Context',
      case when n=8 then 'https://fake@host/' else 'https://example.org/story' end,
      case when n=6 then now()+interval '1 hour' when n=7 then null when n=11 then now()-interval '25 hours'
        else now()-n*interval '1 minute' end,now(),'source',case when n=5 then '4' else n::text end,
      n<>13,case when n=14 then 'duplicate' else 'canonical' end from generate_series(1,14) n;
    ${migration}
    set role anon;
  `)
  for (const role of ['anon','authenticated']) {
    await db.exec('set role ' + role)
    assert.deepEqual((await rows(latest)).map(r=>r.assessment_id),['00000000-0000-0000-0000-000000000001'])
    await assert.rejects(rows(stories), /permission denied|Permanent sign-in/)
    await assert.rejects(rows('select * from instrument_opinions'), /permission denied/)
  }
  await db.exec(`set test.uid='00000000-0000-0000-0000-000000000001';set test.jwt='{"is_anonymous":true}'`)
  await assert.rejects(rows(stories), /Permanent sign-in/)
  await db.exec(`set test.jwt='{"is_anonymous":false}'`)
  assert.deepEqual((await rows(stories)).map(r=>r.headline),['Story 1','Story 2','Story 4'])
  await db.exec('reset role;update instruments set is_active=false;set role authenticated')
  assert.deepEqual(await rows(stories),[])
  console.log('PASS assessment RLS, partial runs, permanent sign-in, scope, dates, sources, deduplication and limits')
} finally { await db.close() }
