-- Bind only the tuple returned by one committed request-asx-status.sql call.
-- Source text is untrusted evidence. This query never grants analytical admission.
with receipt(requested_at,page_id,widget_id,script_id,feed_id) as (
  values (null::timestamptz,null::bigint,null::bigint,null::bigint,null::bigint)
), sources as (
  select v.*,r.requested_at, h.created,h.status_code,h.content_type,
         h.timed_out,h.error_msg,h.content
  from receipt r cross join lateral (values
    ('page',r.page_id),('widget',r.widget_id),('script',r.script_id),('feed',r.feed_id)
  ) v(role,id) left join net._http_response h on h.id=v.id
), responses as (
  -- A separate approved reader may provide this small HTML document on transport
  -- failure only. The readback still explicitly reports the missing proof.
  select *, role='widget' and created is not null and status_code is null
    and (coalesce(timed_out,false) or error_msg='Failure when receiving data from the peer') is true
    as widget_needs_reader
  from sources
), transport as (
  select case
    when count(distinct id)<>4 or min(requested_at) is null then 'INVALID_REQUEST_RECEIPT'
    when min(requested_at)>statement_timestamp() or min(requested_at)<statement_timestamp()-interval '5 minutes'
      then 'REQUEST_RECEIPT_EXPIRED'
    when bool_or(timed_out or error_msg is not null or status_code<>200) filter(where not widget_needs_reader) then 'SOURCE_REQUEST_FAILED'
    when count(created)<>4 then 'RESPONSE_PENDING'
    when bool_or(created<requested_at or created>statement_timestamp() or (not widget_needs_reader and (status_code is distinct from 200
      or content is null or octet_length(content) not between 1 and 2097152))) then 'INVALID_RESPONSE'
    when not bool_and(widget_needs_reader or case role
      when 'page' then coalesce(content_type like 'text/html%',false)
        and content ~* '<iframe[^>]*[[:space:]]src="[[:space:]]*https://mcw59b7dl3hk0mnrsr49zd4b7jby[.]pub[.]sfmc-content[.]com/4q1oqu0xi3m"'
      when 'widget' then coalesce(content_type like 'text/html%',false)
        and content ~* '<script[^>]*[[:space:]]src="https://mcw59b7dl3hk0mnrsr49zd4b7jby[.]pub[.]sfmc-content[.]com/mompxhm4iri"'
      when 'script' then coalesce(split_part(content_type,';',1) in ('application/javascript','text/javascript'),false)
        and content ~ $$historyUrl[[:space:]]*:[[:space:]]*'https://mcw59b7dl3hk0mnrsr49zd4b7jby[.]pub[.]sfmc-content[.]com/tezwp3l1olh[?]a=historyAll'$$
      when 'feed' then coalesce(split_part(content_type,';',1)='application/json',false)
    end) then 'OFFICIAL_SOURCE_CHAIN_UNVERIFIED'
    end as failure,
    bool_or(widget_needs_reader) as missing_widget,
    jsonb_object_agg(role,status_code) as http_status,
    max(content) filter(where role='feed') as feed_text,
    min(requested_at) requested_at, max(created) as received_at
  from responses
), parsed as (
  select t.*,case when failure is null and pg_input_is_valid(feed_text,'jsonb')
                  then feed_text::jsonb end as feed
  from transport t
), notices as (
  select item,n from parsed cross join lateral jsonb_array_elements(
    case when jsonb_typeof(feed->'data')='array' then feed->'data' else '[]'::jsonb end
  ) with ordinality as entries(item,n)
), trade as (
  select item,n,case when item->>'startStr' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?$'
    and pg_input_is_valid(item->>'startStr','timestamp') then (item->>'startStr')::timestamp end as started
  from notices where item->>'system'='ASX Trade'
), checked as (
  select p.*, coalesce(failure,case
    when (feed->>'status') is distinct from 'success' or jsonb_typeof(feed->'data') is distinct from 'array'
      or exists(select 1 from notices where nullif(btrim(item->>'system'),'') is null)
      or not exists(select 1 from trade) then 'FEED_UNVERIFIED'
    when exists(select 1 from trade where started is null or started>(statement_timestamp() at time zone 'Australia/Sydney')
      or nullif(btrim(item->>'status'),'') is null or nullif(btrim(item->>'title'),'') is null)
      or (select started from trade order by n limit 1)<>(select max(started) from trade) then 'TRADE_HISTORY_UNVERIFIED'
    when missing_widget then 'LIVE_WIDGET_PROOF_REQUIRED'
    else 'NOTICES_REQUIRE_REVIEW' end) as result
  from parsed p
)
select result, requested_at, received_at, http_status,
  case when result in ('NOTICES_REQUIRE_REVIEW','LIVE_WIDGET_PROOF_REQUIRED') then
    (select jsonb_agg(jsonb_build_object('startSydney',started,'status',item->>'status',
        'title',left(item->>'title',300),'summary',left(item->>'summary',1500),
        'description',left(item->>'description',1500),'closeSydney',item->>'closeStr',
        'hasAttachment',coalesce(item->>'document','')<>'' or coalesce(item->>'link','')<>'',
        'truncated',coalesce(length(item->>'summary'),0)>1500 or length(item->>'title')>300
          or coalesce(length(item->>'description'),0)>1500)
      order by n) from trade where started=(select max(started) from trade)
      or started::date >= (statement_timestamp() at time zone 'Australia/Sydney')::date-7)
  end as latest_and_recent_notices
from checked;
