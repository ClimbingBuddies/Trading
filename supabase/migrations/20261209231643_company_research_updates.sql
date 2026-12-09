-- Reuse existing publication policies. A later partial run can omit this instrument.
create function public.latest_instrument_assessment_v1(p_instrument_id uuid)
returns table (assessment_id uuid, source_cutoff timestamptz)
language sql stable security invoker set search_path = pg_catalog as $$
  select a.assessment_id, r.analysis_cutoff_time
  from public.gpt_market_assessments a
  join public.gpt_market_runs r on r.run_id=a.run_id
  where a.instrument_id=p_instrument_id
    and r.status in ('succeeded','partial') and r.completed_at<=statement_timestamp()
    and r.analysis_cutoff_time<=r.completed_at and a.created_at<=r.completed_at
    and a.methodology_version='independent-market-ai-v1' and a.technical_engine_input_used=false
  order by r.analysis_cutoff_time desc,a.created_at desc,a.assessment_id desc limit 1;
$$;
revoke all on function public.latest_instrument_assessment_v1(uuid) from public;
grant execute on function public.latest_instrument_assessment_v1(uuid) to anon,authenticated;

-- Keep the service-only ledger, monitoring metadata and private data behind the projection.
create function public.company_research_updates_v1(p_instrument_id uuid)
returns table (category text, headline text, summary text, rationale text,
               source_url text, published_at timestamptz, observed_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Permanent sign-in required';
  end if;
  return query
  with eligible as (
    select s.source_key, o.headline, o.summary, o.rationale, o.source_url,
      o.source_published_at, o.observed_at, o.id,
      row_number() over(partition by o.canonical_source_key,o.claim_hash
                        order by o.source_published_at desc,o.observed_at desc,o.id desc) as copy_number
    from public.instrument_opinions o
    join public.opinion_sources s on s.id=o.source_id and s.is_active
    join public.opinion_reviews r on r.id=o.review_id
    join public.instruments i on i.id=o.instrument_id and i.is_active
    where o.instrument_id=p_instrument_id
      and r.triggered_by='scheduled-external-opinion-review'
      and r.methodology_version='external-opinion-v1' and r.status in ('partial','succeeded')
      and r.completed_at<=statement_timestamp() and o.observed_at<=r.completed_at
      and o.is_material and o.deduplication_status='canonical'
      and o.canonical_source_key is not null and o.claim_hash is not null
      and o.source_published_at between statement_timestamp()-make_interval(hours=>s.lookback_hours) and o.observed_at
      and s.source_key in ('official_company','regulatory','financial_news','research','analyst_consensus')
      and nullif(btrim(o.summary),'') is not null and nullif(btrim(o.headline),'') is not null
      and o.source_url ~ '^https://[A-Za-z0-9.-]+(/|$)'
  ), ranked as (
    select e.*,row_number() over(partition by e.source_key order by e.source_published_at desc,e.observed_at desc,e.id desc) as family_rank
    from eligible e where e.copy_number=1
  )
  select x.source_key::text,x.headline::text,x.summary::text,x.rationale::text,x.source_url::text,
         x.source_published_at,x.observed_at
  from ranked x where x.family_rank<=2
  order by x.source_published_at desc,x.observed_at desc,x.id desc limit 10;
end $$;
revoke all on function public.company_research_updates_v1(uuid) from public,anon,service_role;
grant execute on function public.company_research_updates_v1(uuid) to authenticated;
