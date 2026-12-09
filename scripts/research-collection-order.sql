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
), numbered as (
  select source_key, instrument_id, priority,
         row_number() over (order by priority, turn, last_visit nulls first, source_key, instrument_id) as position
  from work
), signature as (
  select count(*) as total_pairs,
         md5(coalesce(string_agg(jsonb_build_array(source_key, instrument_id, priority)::text, chr(10) order by position), '')) as order_hash
  from numbered
), request as (
  select 0::integer as after_position, null::text as expected_order_hash
), page as (
  select s.*, r.after_position,
         case when r.after_position is null or r.after_position < 0 or r.after_position > s.total_pairs then 'INVALID_POSITION'
              when (r.after_position > 0 or r.expected_order_hash is not null)
                   and r.expected_order_hash is distinct from s.order_hash then 'ORDER_CHANGED'
              else 'OK' end as status
  from signature s cross join request r
)
select p.status, p.order_hash, p.total_pairs,
       case when p.status = 'OK' then least(p.after_position::bigint + 4, p.total_pairs) end as next_position,
       coalesce((select jsonb_agg(to_jsonb(n) order by n.position)
                 from numbered n where p.status = 'OK' and n.position > p.after_position
                   and n.position <= p.after_position::bigint + 4), '[]'::jsonb) as pairs
from page p;
