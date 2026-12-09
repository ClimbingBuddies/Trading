-- This worker routes ASX to Yahoo and every other venue to Tiingo.
-- Hold the latter at enqueue, dispatch and claim until storage rights are reviewed.
do $release$
declare
  cohort text := pg_get_functiondef('market_history.enqueue_daily_cohort_v1(boolean)'::regprocedure);
  claim text := pg_get_functiondef('public.claim_market_history_job()'::regprocedure);
  worker cron.job%rowtype;
  dispatch text;
begin
  perform pg_advisory_xact_lock(hashtextextended('market-history-daily-cohorts-v1',0));
  lock table public.market_history_jobs in share row exclusive mode;
  select * into strict worker from cron.job where jobname='market-history-maintenance-worker-every-2-minutes';
  if worker.active or worker.schedule <> '*/2 * * * *' or md5(cohort)<>'12484b90d59239f161d21de03506be41'
    or md5(claim)<>'f9a244c2bdf588cbaf0b591844d895c5'
    or md5(worker.command)<>'f48a6318be6459d80a38778cbb08a341'
    or exists(select 1 from public.market_history_jobs where status='running')
  then raise exception 'Review history worker drift or active job'; end if;

  cohort := replace(cohort,'if p_asx is null then',
    'if p_asx is false then return 0; end if;
 if p_asx is null then');
  claim := replace(claim,'where j.status=''pending''',
    'where i.exchange_code=''ASX'' and j.status=''pending''');
  dispatch := replace(worker.command,'WHERE status=''pending''',
    'WHERE exists (select 1 from public.instruments i where i.id=market_history_jobs.instrument_id and i.exchange_code=''ASX'') AND status=''pending''');
  if position('if p_asx is false' in cohort)=0 or position('where i.exchange_code=''ASX'' and j.status' in claim)=0
     or dispatch=worker.command then raise exception 'Expected history predicates missing'; end if;
  execute cohort;
  execute claim;
  perform cron.alter_job(worker.jobid, command := dispatch);
end $release$;

-- Only fixed categories are exposed. Raw operational notes can include private scope.
create function public.research_update_gaps_v1()
returns table(instrument_id uuid, checked_at timestamptz, reason text)
language plpgsql stable security definer set search_path = pg_catalog as $fn$
declare
  viewer uuid := auth.uid();
  report jsonb;
  latest public.gpt_market_runs%rowtype;
begin
  if viewer is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Permanent sign-in required';
  end if;
  select r.* into latest from public.gpt_market_runs r
    where r.analysis_mode='scheduled' and r.status in ('partial','succeeded')
      and r.completed_at<=statement_timestamp()
    order by r.completed_at desc,r.run_id desc limit 1;
  if not found then return; end if;
  -- Each controller report occupies a single line. Later reconciliation notes are separate.
  select line::jsonb into report
    from regexp_split_to_table(latest.notes,chr(10)) line
    where left(ltrim(line),1)='{' and line like '%"admission_ledger"%'
    limit 1;
  if report->>'market_run_id' is distinct from latest.run_id::text
     or jsonb_typeof(report->'admission_ledger') is distinct from 'array' then return; end if;
  return query
  with blocked as (
    select entry->>'instrument_id' as key, min(split_part(entry->>'blocker',':',1)) as code
    from jsonb_array_elements(report->'admission_ledger') entry
    group by entry->>'instrument_id'
    having count(*)=1 and bool_and(entry->>'eligibility'='blocked')
  )
  select i.id,latest.completed_at,
    case b.code
      when 'TIINGO_PERSISTENCE_DERIVED_OUTPUT_SHARING_RIGHTS_UNVERIFIED' then 'PRICE_RIGHTS'
      when 'TARGET_SESSION_MISSING' then 'MISSING_SESSION'
      when 'SOURCE_BODY_SIZE_LIMIT' then 'LARGE_DOCUMENT'
      when 'SOURCE_ACCESS_CHALLENGE' then 'SOURCE_ACCESS'
      when 'DYNAMIC_INDEX_UNREADABLE' then 'SOURCE_INDEX'
      when 'SOURCE_BLOCKED' then 'SOURCE_QUALITY'
      else 'OTHER' end
  from blocked b join public.instruments i on i.id::text=b.key
  where i.is_active and (
    exists(select 1 from public.watchlist_items wi join public.watchlists w on w.id=wi.watchlist_id
      where wi.instrument_id=i.id and w.owner_user_id=viewer)
    or exists(select 1 from public.shared_decision_calls c where c.instrument_id=i.id)
    or exists(select 1 from public.shared_research_recommendations s where s.instrument_id=i.id)
  ) and not exists(select 1 from public.gpt_market_assessments a
    where a.instrument_id=i.id and a.run_id=latest.run_id);
exception when invalid_text_representation then
  return;
end $fn$;
revoke all on function public.research_update_gaps_v1() from public,anon,service_role;
grant execute on function public.research_update_gaps_v1() to authenticated;
