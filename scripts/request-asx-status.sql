-- One on-demand public status check. No credentials, user URLs or analytical writes.
-- Commit this statement before reading the four response IDs.
select statement_timestamp() as requested_at,
  net.http_get('https://www.asx.com.au/markets/market-resources/system-status',
    timeout_milliseconds := 15000) as page_id,
  net.http_get('https://mcw59b7dl3hk0mnrsr49zd4b7jby.pub.sfmc-content.com/4q1oqu0xi3m',
    timeout_milliseconds := 15000) as widget_id,
  net.http_get('https://mcw59b7dl3hk0mnrsr49zd4b7jby.pub.sfmc-content.com/mompxhm4iri',
    timeout_milliseconds := 15000) as script_id,
  net.http_get('https://mcw59b7dl3hk0mnrsr49zd4b7jby.pub.sfmc-content.com/tezwp3l1olh',
    params := '{"a":"historyAll"}', timeout_milliseconds := 15000) as feed_id;
