'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { getBrowserSupabase } from '@/lib/supabase-browser'
import styles from './CompanyUpdates.module.css'

const categories = {
  official_company: 'Company announcement',
  regulatory: 'Regulatory filing',
  financial_news: 'Financial news',
  analyst_consensus: 'Analyst update',
  research: 'Research context',
}

type Update = {
  category: keyof typeof categories
  headline: string
  summary: string
  rationale: string | null
  source_url: string
  published_at: string
  observed_at: string
}
type Feed = 'loading' | 'signed-out' | 'error' | Update[]

function validUpdate(item: Update) {
  if (!item || !Object.hasOwn(categories, item.category) || typeof item.headline !== 'string'
    || typeof item.summary !== 'string' || !item.headline.trim() || !item.summary.trim()
    || (item.rationale !== null && typeof item.rationale !== 'string')
    || typeof item.published_at !== 'string' || typeof item.observed_at !== 'string'
    || !(Date.parse(item.published_at) <= Date.parse(item.observed_at))) return false
  try {
    const source = new URL(item.source_url)
    return source.protocol === 'https:' && !source.username && !source.password
  } catch { return false }
}

const day = (value: string) => new Date(value).toLocaleDateString('en-AU', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Perth',
})

function Story({ item }: { item: Update }) {
  return <article>
    <div className={styles.meta}>{categories[item.category]} &middot; Published <time dateTime={item.published_at}>{day(item.published_at)}</time></div>
    <h4><a href={item.source_url} target="_blank" rel="noopener noreferrer">{item.headline} &nearr;</a></h4>
    <p>{item.summary}</p>
    {item.rationale && item.rationale !== item.summary && <p><strong>Why it matters</strong> {item.rationale}</p>}
    <div className={styles.meta}>{new URL(item.source_url).hostname} &middot; Checked <time dateTime={item.observed_at}>{day(item.observed_at)}</time></div>
  </article>
}

export default function CompanyUpdates({ instrumentId, symbol }: { instrumentId: string; symbol: string }) {
  const [viewer, setViewer] = useState<string | null>()
  const [retry, setRetry] = useState(0)
  const key = JSON.stringify([viewer, instrumentId, retry])
  const [result, setResult] = useState<{ key: string; feed: Feed }>()
  useEffect(() => {
    const { data } = getBrowserSupabase().auth.onAuthStateChange((_event, session) => {
      setViewer(session?.user && !session.user.is_anonymous ? session.user.id : null)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!viewer) return
    let active = true
    async function load() {
      const { data, error } = await getBrowserSupabase().rpc('company_research_updates_v1', { p_instrument_id: instrumentId })
      if (error || !Array.isArray(data) || !data.every(validUpdate)) throw new Error('Unverified updates')
      if (active) setResult({ key, feed: data })
    }
    void load().catch(() => { if (active) setResult({ key, feed: 'error' }) })
    return () => { active = false }
  }, [viewer, key, instrumentId])

  const feed = viewer === null ? 'signed-out' : result?.key === key ? result.feed : 'loading'
  const market = '/markets/' + encodeURIComponent(symbol.replaceAll('/', '-').toLowerCase())
  return <section className={styles.feed} aria-label={symbol + ' company updates'}>
    <h3>Company updates</h3>
    {feed === 'loading' && <p role="status">Checking saved sources...</p>}
    {feed === 'signed-out' && <Link href={'/login?next=' + encodeURIComponent(market)}>Sign in to read company updates</Link>}
    {feed === 'error' && <p role="alert">Updates could not be verified. <button type="button" onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
    {Array.isArray(feed) && (feed.length ? <>
      <p className={styles.meta}>Selected sources for {symbol}. New information may postdate the saved assessment.</p>
      <Story item={feed[0]} />
      {feed.length > 1 && <details>
        <summary>More updates ({feed.length - 1})</summary>
        {feed.slice(1).map(item => <Story key={JSON.stringify([item.source_url, item.observed_at, item.headline])} item={item} />)}
      </details>}
    </> : <p>No recent verified updates are available for {symbol}. Source coverage may be incomplete.</p>)}
  </section>
}
