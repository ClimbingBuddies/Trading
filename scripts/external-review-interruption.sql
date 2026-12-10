-- Supply the attempt UUID and source SHA from the original hosted result and its
-- actual start/end timestamps. Use ISO timestamps with offsets. Defaults read no receipts.
with invocation as (
  select null::uuid as attempt_id, null::text as source_sha,
         null::timestamptz as hosted_start, null::timestamptz as hosted_end
), attempt as (
  select a.*, i.hosted_start, i.hosted_end
  from invocation i join private.trading_controller_attempts a on a.id=i.attempt_id
  where a.stage='external' and a.spec_revision=i.source_sha
    and i.source_sha ~ '^[0-9a-f]{40}$'
    and i.hosted_end between i.hosted_start and statement_timestamp()
    and a.started_at between i.hosted_start and i.hosted_end
    and a.morning_date=(i.hosted_start at time zone 'Australia/Perth')::date
), candidates as (
  select r.* from attempt a join public.opinion_reviews r
    on r.review_date=(a.started_at at time zone 'America/New_York')::date
    and r.triggered_by='scheduled-external-opinion-review'
    and r.methodology_version='external-opinion-v1'
    and r.started_at between a.started_at and coalesce(least(a.finished_at,a.hosted_end),a.hosted_end)
), matched as (
  select * from candidates where (select count(*) from candidates)=1
), families as (
  select count(*) as checkpoints,
    count(*) filter(where s.status='failed') as failed,
    count(*) filter(where s.status in ('pending','running')) as unfinished,
    sum(s.items_seen) as items_seen, sum(s.opinions_inserted) as inserted,
    sum(s.duplicates_skipped) as duplicates
  from public.opinion_source_review_results s join matched r on s.review_id=r.id
)
select case when a.id is null then 'ORIGINAL_INVOCATION_UNVERIFIED'
            when r.id is null then 'REVIEW_MATCH_UNVERIFIED'
            when a.state='running' and r.status='running' then 'BOTH_RECEIPTS_OPEN'
            when a.state='running' then 'CONTROLLER_RECEIPT_OPEN'
            when r.status='running' then 'SUBSYSTEM_RECEIPT_OPEN'
            else 'BOTH_RECEIPTS_TERMINAL' end as finding,
       a.state as controller_state, r.status as review_state,r.review_date,
       r.opinions_seen as review_seen,r.opinions_inserted as review_inserted,
       r.duplicates_skipped as review_duplicates,
       case when r.id is not null then f.checkpoints end as source_checkpoints,
       case when r.id is not null then f.failed end as source_failures,
       case when r.id is not null then f.unfinished end as unfinished_sources,
       f.items_seen as source_items_seen,f.inserted as source_inserted,f.duplicates as source_duplicates
from invocation i left join attempt a on true left join matched r on true cross join families f;
