-- Replace only the reviewed deployed definition. CREATE OR REPLACE retains existing ownership and grants.
do $guard$
begin
  if (select md5(prosrc) from pg_catalog.pg_proc
      where oid = 'external_opinion.prepare_review_v1(date,text)'::regprocedure)
      is distinct from '1535940aebef388b2ac90529adb57c09' then
    raise exception 'UNEXPECTED_PREPARE_REVIEW_DEFINITION';
  end if;
end;
$guard$;

create or replace function external_opinion.prepare_review_v1(p_review_date date, p_triggered_by text)
returns table(review_id uuid, review_status text, already_complete boolean, attempt_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.opinion_reviews%rowtype;
  scheduled boolean := p_triggered_by = 'scheduled-external-opinion-review';
begin
  select * into r from public.opinion_reviews where review_date=p_review_date and methodology_version='external-opinion-v1' and triggered_by=p_triggered_by for update;
  if found and r.status='succeeded' then
    return query select r.id,r.status,true,r.attempt_count;
    return;
  end if;
  if found then
    if scheduled and r.status='running' then
      raise exception 'SCHEDULED_REVIEW_ALREADY_RUNNING';
    end if;
    update public.opinion_reviews
      set started_at=clock_timestamp(),completed_at=null,status='running',attempt_count=r.attempt_count+1,
          instruments_checked=0,
          opinions_inserted=case when scheduled then r.opinions_inserted else 0 end,material_changes=0,error_message=null,sources_checked=0,source_failures=0,
          opinions_seen=case when scheduled then r.opinions_seen else 0 end,
          duplicates_skipped=case when scheduled then r.duplicates_skipped else 0 end,consensus_rows=0,coverage_current=0,coverage_stale=0,coverage_none=0,
          metadata=case when scheduled then r.metadata else '{}'::jsonb end
      where id=r.id returning * into r;
    if not scheduled then
      delete from public.opinion_source_review_results rr where rr.review_id=r.id;
    end if;
  else
    insert into public.opinion_reviews(review_date,triggered_by,methodology_version,status)
    values(p_review_date,p_triggered_by,'external-opinion-v1','running') returning * into r;
  end if;
  insert into public.opinion_source_review_results(review_id,source_id,status)
  select r.id,s.id,'pending' from public.opinion_sources s where s.is_active
  on conflict on constraint opinion_source_review_results_pkey do nothing;
  return query select r.id,r.status,false,r.attempt_count;
end;
$$;
