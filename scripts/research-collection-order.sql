-- Read-only private work list. Past attempts influence order only.
with recent_reviews as (
  select id, started_at
  from public.opinion_reviews
  where triggered_by = 'scheduled-external-opinion-review'
    and completed_at <= statement_timestamp()
  order by started_at desc, id desc
  limit 32
), history as (
  select result.source_id, lower(entry->>'instrument_id') as instrument_id,
         max(review.started_at) as last_visit
  from recent_reviews review
  join public.opinion_source_review_results result on result.review_id = review.id
  cross join lateral jsonb_array_elements(case
    when jsonb_typeof(result.metadata->'coverage_ledger') = 'array'
    then result.metadata->'coverage_ledger' else '[]'::jsonb end) entry
  where result.metadata->>'collection_contract' = 'research-source-recovery-v1'
    and (entry->>'outcome' in ('verified_material','checked_no_material','not_applicable')
         or (entry->>'outcome' = 'blocked' and jsonb_typeof(entry->'attempts') = 'array'
             and entry->'attempts' <> '[]'::jsonb))
  group by result.source_id, lower(entry->>'instrument_id')
), active_scope as (
  select i.id, case
    when exists (select 1 from public.shared_decision_calls c where c.instrument_id = i.id
      and not exists (select 1 from public.shared_decision_outcomes o
                      where o.call_id = c.id and o.kind in ('EXIT','CANCELLED'))) then 0
    when exists (select 1 from public.watchlist_items w where w.instrument_id = i.id) then 1
    else 2 end as priority
  from public.instruments i where i.is_active
), work as (
  select s.source_key, i.id as instrument_id, i.priority, h.last_visit,
         row_number() over (partition by s.id, i.priority
                            order by h.last_visit nulls first, i.id) as turn
  from active_scope i cross join public.opinion_sources s
  left join history h on h.source_id = s.id and h.instrument_id = i.id::text
  where s.is_active
)
select source_key, instrument_id, priority, last_visit, turn
from work
order by turn, priority, last_visit nulls first, source_key, instrument_id;
