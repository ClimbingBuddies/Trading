'use client'

import CompanyUpdates from './CompanyUpdates'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import ResearchUpdateGap, { useResearchGaps } from './ResearchUpdateGap'
import { getBrowserSupabase } from '@/lib/supabase-browser'
import { matchingPlan, olderAssessment, ratingAction, timingText } from '@/lib/watchlist-recommendations.mjs'
import WatchlistDialog from './WatchlistDialog'
import styles from './WatchlistsClient.module.css'

type Watchlist = { id: string; name: string; description: string | null; is_default: boolean }
type Item = { watchlist_id: string; instrument_id: string; sort_order: number; notes: string | null; added_at: string }
type Instrument = { id: string; symbol: string; instrument_name: string; asset_type: string | null; is_active: boolean }
type Assessment = { assessment_id: string; instrument_id: string; rating: string; assessment_date: string; created_at: string; summary: string | null; key_risks: string | null; model_version: string | null; ai_action: 'BUY' | 'HOLD' | 'WAIT' | 'SELL' | 'REDUCE' | 'AVOID' | null; source_kind: 'SCHEDULED_ASSESSMENT' | 'SHARED_CALL' | 'RESEARCH_ONLY'; source_cutoff: string; saved_record_id: string | null; measurement_blocker: string | null }
type Plan = { id: string; instrument_id: string; assessment_id: string; horizon_sessions: number; published_at: string; entry_deadline: string; action: string; thesis: string; risks: string; source_cutoff: string; entry_rule: string; entry_delay_sessions: number; holding_sessions: number | null; timing_reason: string | null; model_identity: string }
type Modal = 'create' | 'add' | 'edit' | 'details' | 'notes' | 'remove' | 'delete' | null
const date = (value: string) => new Date(value.length === 10 ? value + 'T12:00:00' : value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const timestamp = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const actionLabel = { BUY: 'Buy candidate', HOLD: 'Hold', WAIT: 'Wait', SELL: 'Sell', REDUCE: 'Reduce', AVOID: 'Avoid for now', UNKNOWN: 'Not rated' }
const savedAction = (assessment?: Assessment) => assessment?.ai_action ?? ratingAction(assessment?.rating)
const currentPlan = (plans: Plan[], instrumentId: string, assessment: Assessment | undefined, horizon: number) => {
  if (!assessment || assessment.source_kind === 'RESEARCH_ONLY') return null
  const plan = matchingPlan(plans, instrumentId, assessment.assessment_id, horizon)
  return plan?.action === savedAction(assessment) ? plan : null
}
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonempty = (value: unknown) => typeof value === 'string' && value.trim() !== ''
const validTimestamp = (value: unknown) => nonempty(value) && Number.isFinite(Date.parse(String(value)))
function validRecommendations(value: unknown): value is { contractVersion: 1; items: Assessment[] } {
  if (!record(value) || value.contractVersion !== 1 || !Array.isArray(value.items)) return false
  const ids = new Set<string>()
  return value.items.every(item => {
    if (!record(item) || !['assessment_id', 'instrument_id', 'rating'].every(key => nonempty(item[key])) || !validTimestamp(item.created_at) || !validTimestamp(item.assessment_date) || !validTimestamp(item.source_cutoff)) return false
    if (!['summary', 'key_risks', 'model_version', 'saved_record_id', 'measurement_blocker'].every(key => item[key] === null || typeof item[key] === 'string')) return false
    if (item.ai_action !== null && !['BUY', 'HOLD', 'WAIT', 'SELL', 'REDUCE', 'AVOID'].includes(String(item.ai_action))) return false
    if (!['SCHEDULED_ASSESSMENT', 'SHARED_CALL', 'RESEARCH_ONLY'].includes(String(item.source_kind))) return false
    if (item.source_kind !== 'SCHEDULED_ASSESSMENT' && (!nonempty(item.saved_record_id) || item.ai_action === null)) return false
    if (item.source_kind === 'RESEARCH_ONLY' && !nonempty(item.measurement_blocker)) return false
    const instrumentId = String(item.instrument_id)
    if (ids.has(instrumentId)) return false
    ids.add(instrumentId)
    return true
  })
}

export default function WatchlistsClient({ ownerId, embedded = false }: { ownerId?: string; embedded?: boolean }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!!ownerId)
  const [authError, setAuthError] = useState('')
  useEffect(() => {
    if (ownerId) return
    const client = getBrowserSupabase()
    let active = true, receivedEvent = false
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      receivedEvent = true
      if (!active) return
      setUser(session?.user && !session.user.is_anonymous ? session.user : null)
      setReady(true)
    })
    void client.auth.getSession().then(({ data, error }) => {
      if (!active || receivedEvent) return
      setUser(data.session?.user && !data.session.user.is_anonymous ? data.session.user : null)
      if (error) setAuthError('Your session could not be loaded. Please sign in again.')
      setReady(true)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [ownerId])
  const id = ownerId ?? user?.id
  if (!ready) return <p role="status">Loading your watchlist…</p>
  if (!id) return <section className={styles.empty}><h1>My watchlist</h1><p>{authError || 'Sign in to see your saved shares and AI recommendations.'}</p><Link href="/login">Sign in →</Link></section>
  return <WatchlistWorkspace key={id} ownerId={id} embedded={embedded} />
}

function WatchlistWorkspace({ ownerId, embedded }: { ownerId: string; embedded: boolean }) {
  const [lists, setLists] = useState<Watchlist[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [instruments, setInstruments] = useState<Instrument[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [tracking, setTracking] = useState<boolean | null>(null)
  const [listId, setListId] = useState('')
  const [horizon, setHorizon] = useState(5)
  const [onlyBuy, setOnlyBuy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [researchLoading, setResearchLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [researchError, setResearchError] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [modal, setModal] = useState<Modal>(null)
  const [selectedId, setSelectedId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [search, setSearch] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal, client = getBrowserSupabase()
    setLoading(true); setLoadError('')
    async function load() {
      const listRows: Watchlist[] = [], instrumentRows: Instrument[] = [], itemRows: Item[] = []
      await Promise.all([
        (async () => { for (let offset = 0; ; offset += 500) {
          const r = await client.from('watchlists').select('id,name,description,is_default').eq('owner_user_id', ownerId).order('created_at').order('id').range(offset, offset + 499).abortSignal(signal)
          if (r.error) throw r.error
          listRows.push(...r.data)
          if (r.data.length < 500) break
        } })(),
        (async () => { for (let offset = 0; ; offset += 500) {
          const r = await client.from('instruments').select('id,symbol,instrument_name,asset_type,is_active').order('symbol').order('id').range(offset, offset + 499).abortSignal(signal)
          if (r.error) throw r.error
          instrumentRows.push(...r.data)
          if (r.data.length < 500) break
        } })(),
      ])
      for (let batch = 0; batch < listRows.length; batch += 100) {
        for (let offset = 0; ; offset += 500) {
          const r = await client.from('watchlist_items').select('watchlist_id,instrument_id,sort_order,notes,added_at').in('watchlist_id', listRows.slice(batch, batch + 100).map(l => l.id)).order('watchlist_id').order('sort_order').order('instrument_id').range(offset, offset + 499).abortSignal(signal)
          if (r.error) throw r.error
          itemRows.push(...r.data)
          if (r.data.length < 500) break
        }
      }
      if (signal.aborted) return
      setLists(listRows); setItems(itemRows); setInstruments(instrumentRows)
      setListId(current => listRows.some(l => l.id === current) ? current : (listRows.find(l => l.is_default)?.id ?? listRows[0]?.id ?? ''))
      setLoading(false)
    }
    void load().catch(() => { if (!signal.aborted) { setLoadError('Your watchlist could not be loaded.'); setLoading(false) } })
    return () => controller.abort()
  }, [ownerId, revision])

  const gaps = useResearchGaps(JSON.stringify([ownerId, listId, revision]))
  const activeList = lists.find(l => l.id === listId)
  const activeItems = useMemo(() => items.filter(i => i.watchlist_id === listId).sort((a, b) => a.sort_order - b.sort_order || a.added_at.localeCompare(b.added_at)), [items, listId])
  const instrumentMap = useMemo(() => new Map(instruments.map(i => [i.id, i])), [instruments])
  const assessmentMap = useMemo(() => new Map(assessments.map(a => [a.instrument_id, a])), [assessments])
  const researchIds = useMemo(() => [...new Set(activeItems.map(i => i.instrument_id))].sort(), [activeItems])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal, client = getBrowserSupabase()
    setResearchLoading(true); setResearchError(''); setAssessments([]); setPlans([]); setTracking(null)
    async function loadResearch() {
      const results: Assessment[] = [], published: Plan[] = []
      const readAssessments = async () => {
        const r = await client.rpc('watchlist_ai_recommendations_v1').abortSignal(signal)
        if (r.error || !validRecommendations(r.data)) throw new Error('AI recommendation response could not be verified')
        const activeIds = new Set(researchIds)
        results.push(...r.data.items.filter(item => activeIds.has(item.instrument_id)))
      }
      const readPlans = async () => {
        for (let batch = 0; batch < researchIds.length; batch += 100) {
          for (let offset = 0; ; offset += 500) {
            const r = await client.from('personal_recommendation_views_v3').select('id,instrument_id,assessment_id,horizon_sessions,published_at,entry_deadline,action,thesis,risks,source_cutoff,entry_rule,entry_delay_sessions,holding_sessions,timing_reason,model_identity').eq('owner_user_id', ownerId).in('instrument_id', researchIds.slice(batch, batch + 100)).order('published_at', { ascending: false }).order('id').order('horizon_sessions').range(offset, offset + 499).abortSignal(signal)
            if (r.error) throw r.error
            published.push(...r.data)
            if (r.data.length < 500) break
          }
        }
      }
      const [research, planData, settings] = await Promise.allSettled([
        readAssessments(), readPlans(),
        client.from('personal_prediction_tracking').select('owner_user_id').eq('owner_user_id', ownerId).abortSignal(signal).maybeSingle(),
      ])
      if (signal.aborted) return
      if (research.status === 'fulfilled') setAssessments(results)
      if (planData.status === 'fulfilled') setPlans(published)
      if (settings.status === 'fulfilled' && !settings.value.error) setTracking(!!settings.value.data)
      if (research.status === 'rejected' || planData.status === 'rejected' || settings.status === 'rejected' || (settings.status === 'fulfilled' && settings.value.error)) setResearchError('Some AI research or tracking data could not be loaded. Your saved shares are still available.')
      setResearchLoading(false)
    }
    void loadResearch().catch(() => { if (!signal.aborted) { setResearchError('AI research could not be loaded.'); setResearchLoading(false) } })
    return () => controller.abort()
  }, [ownerId, researchIds, revision])

  const rows = activeItems.filter(i => {
    if (!onlyBuy) return true
    const assessment = assessmentMap.get(i.instrument_id)
    return assessment && !olderAssessment(assessment.source_cutoff) && savedAction(assessment) === 'BUY'
  })
  const selectedItem = activeItems.find(i => i.instrument_id === selectedId)
  const selectedInstrument = instrumentMap.get(selectedId)
  const selectedAssessment = assessmentMap.get(selectedId)
  const selectedPlan = currentPlan(plans, selectedId, selectedAssessment, horizon)
  const available = instruments.filter(i => i.is_active && !activeItems.some(item => item.instrument_id === i.id) && (i.symbol + ' ' + i.instrument_name).toLowerCase().includes(search.trim().toLowerCase()))
  const close = useCallback(() => { setModal(null); setError('') }, [])
  function open(next: Modal, item?: Item) {
    setError(''); setStatus(''); setSelectedId(item?.instrument_id ?? '')
    setName(next === 'edit' ? activeList?.name ?? '' : '')
    setDescription(next === 'edit' ? activeList?.description ?? '' : '')
    setNotes(item?.notes ?? ''); setSearch(''); setModal(next)
  }
  async function mutate(action: () => Promise<void>, message: string) {
    if (busy) return
    setBusy(true); setError(''); setStatus('')
    try { await action(); setModal(null); setStatus(message); setRevision(n => n + 1) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the change. Please try again.') }
    finally { setBusy(false) }
  }
  async function saveList(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    await mutate(async () => {
      const client = getBrowserSupabase()
      if (modal === 'create') {
        const r = await client.from('watchlists').insert({ owner_user_id: ownerId, name: name.trim(), description: description.trim() || null, is_default: !lists.some(l => l.is_default) }).select('id').single()
        if (r.error) throw r.error
        setListId(r.data.id)
      } else {
        const r = await client.from('watchlists').update({ name: name.trim(), description: description.trim() || null }).eq('id', listId).eq('owner_user_id', ownerId).select('id').single()
        if (r.error) throw r.error
      }
    }, 'Watchlist saved.')
  }
  async function add(id: string) {
    if (!activeList) return
    await mutate(async () => {
      const r = await getBrowserSupabase().from('watchlist_items').insert({ watchlist_id: activeList.id, instrument_id: id, sort_order: Math.max(0, ...activeItems.map(i => i.sort_order)) + 1 })
      if (r.error) throw r.error
    }, (instrumentMap.get(id)?.symbol ?? 'Share') + ' added.')
  }
  async function saveNotes() {
    if (!selectedItem) return
    await mutate(async () => {
      const r = await getBrowserSupabase().from('watchlist_items').update({ notes: notes.trim() || null }).eq('watchlist_id', listId).eq('instrument_id', selectedId).select('instrument_id').single()
      if (r.error) throw r.error
    }, 'Notes saved.')
  }
  async function remove() {
    await mutate(async () => {
      const client = getBrowserSupabase()
      const r = modal === 'delete'
        ? await client.from('watchlists').delete().eq('id', listId).eq('owner_user_id', ownerId).select('id').single()
        : await client.from('watchlist_items').delete().eq('watchlist_id', listId).eq('instrument_id', selectedId).select('instrument_id').single()
      if (r.error) throw r.error
    }, modal === 'delete' ? 'Watchlist deleted.' : 'Share removed.')
  }
  async function makeDefault() {
    await mutate(async () => {
      const r = await getBrowserSupabase().rpc('set_watchlist_default', { p_watchlist_id: listId })
      if (r.error) throw r.error
    }, 'Default watchlist updated.')
  }
  async function startTracking() {
    await mutate(async () => {
      const r = await getBrowserSupabase().rpc('start_personal_prediction_tracking_v1')
      if (r.error) throw r.error
    }, 'Tracking enabled for future assessments.')
  }

  const Heading = embedded ? 'h2' : 'h1'
  return <div className={[styles.shell, !embedded ? styles.standalone : ''].join(' ')}>
    <Heading className={embedded ? styles.srOnly : undefined}>My watchlist &amp; recommendations</Heading>
    {loadError && <div role="alert" className={styles.error}>{loadError}<button onClick={() => setRevision(n => n + 1)}>Retry</button></div>}
    {!modal && error && <p role="alert" className={styles.error}>{error}</p>}
    {status && <p role="status" className={styles.status}>{status}</p>}
    <div className={styles.toolbar}><div className={styles.actions}><select aria-label="Choose watchlist" value={listId} disabled={loading || busy || !lists.length} onChange={e => { setListId(e.target.value); setOnlyBuy(false); setStatus('') }}><option value="" disabled>Choose a watchlist</option>{lists.map(l => <option key={l.id} value={l.id}>{l.name}{l.is_default ? ' · Default' : ''}</option>)}</select>{activeList && <><span className={styles.muted}>{activeItems.length} shares</span><button aria-label="Watchlist settings" disabled={busy || loading} onClick={() => open('edit')}>⋯</button></>}</div><div className={styles.actions}><button disabled={loading || busy} onClick={() => open('create')}>＋ Create watchlist</button><button className={styles.primary} disabled={!activeList || loading || busy} onClick={() => open('add')}>＋ Add share</button></div></div>
    <div className={styles.filters}><div className={styles.segment} role="group" aria-label="Filter watched shares"><button aria-pressed={!onlyBuy} onClick={() => setOnlyBuy(false)}>All watched shares</button><button aria-pressed={onlyBuy} onClick={() => setOnlyBuy(true)}>AI buy candidates (last 72h)</button></div><div className={styles.segment} role="group" aria-label="Plan horizon"><button aria-pressed={horizon === 5} onClick={() => setHorizon(5)}>Weekly</button><button aria-pressed={horizon === 20} onClick={() => setHorizon(20)}>Monthly</button></div><span className={styles.muted}>{horizon === 5 ? '1-week' : '1-month'} performance checkpoint</span><Link href="/decision-lab">View performance in Decision Lab →</Link></div>
    {gaps === null && <p role="status">Research update reasons are unavailable.</p>}
    {researchError && <div role="alert" className={styles.error}>{researchError}<button onClick={() => setRevision(n => n + 1)}>Retry</button></div>}
    {loading ? <p role="status">Loading your watchlist…</p> : !loadError && <>
      {!activeList ? <section className={styles.empty}><h3>Create your first watchlist</h3><p>Use Create watchlist above, then add the shares you want to follow.</p></section> : !activeItems.length ? <section className={styles.empty}><h3>Your watchlist is empty</h3><p>Use Add share to search by ticker or company.</p></section> : <div className={styles.tableWrap} role="region" aria-label="Watchlist and AI recommendations" tabIndex={0}><table><caption className={styles.srOnly}>{activeList.name}: {horizon === 5 ? 'weekly' : 'monthly'} recommendations</caption><thead><tr><th scope="col">Share</th><th scope="col">AI view</th><th scope="col">Buy plan</th><th scope="col">Sell plan</th><th scope="col">Details</th><th scope="col"><span className={styles.srOnly}>Actions</span></th></tr></thead><tbody>{rows.map(item => {
        const instrument = instrumentMap.get(item.instrument_id)
        const assessment = assessmentMap.get(item.instrument_id)
        const plan = currentPlan(plans, item.instrument_id, assessment, horizon)
        const action = savedAction(assessment)
        const researchOnly = assessment?.source_kind === 'RESEARCH_ONLY'
        const expired = !!plan && Date.parse(plan.entry_deadline) < Date.now()
        return <tr key={item.instrument_id}><th scope="row"><Link href={'/markets/' + encodeURIComponent(instrument?.symbol.replaceAll('/', '-') ?? '')}>{instrument?.symbol ?? 'Unavailable share'}</Link><small>{instrument?.instrument_name ?? item.instrument_id}{instrument && !instrument.is_active ? ' · Inactive' : ''}</small></th><td>{researchLoading ? <span>Loading…</span> : assessment ? <><span className={[styles.badge, action === 'BUY' ? styles.buy : action === 'HOLD' ? styles.wait : styles.neutral].join(' ')}>{actionLabel[action]}</span><small>Assessed {date(assessment.assessment_date)}{olderAssessment(assessment.source_cutoff) ? ' · Older assessment' : ''}</small>{researchOnly && <small>Research only · Not measurable</small>}</> : <span className={styles.muted}>{researchError ? 'Unavailable' : 'Not assessed yet'}</span>}{!researchLoading && <ResearchUpdateGap gap={gaps?.get(item.instrument_id)} savedAt={assessment?.created_at} />}</td><td>{researchLoading ? '—' : researchOnly ? <>Research only<small>{assessment.measurement_blocker}</small></> : plan ? plan.action === 'BUY' ? <>{expired ? 'Entry window ended' : timingText(plan).buy}<small>{expired ? 'Ended' : 'After publication · expires'} {date(plan.entry_deadline)}</small></> : plan.action === 'SELL' ? 'Sell signal recorded' : plan.action === 'REDUCE' ? 'Reduce advisory' : 'No entry planned' : <>No published plan{assessment && <small>Saved AI view only</small>}</>}</td><td>{plan?.action === 'SELL' ? <>Next complete close<small>After sell publication</small></> : plan?.action === 'BUY' ? <>{timingText(plan).sell}<small>{plan.entry_rule === 'SIGNAL_NEXT_CLOSE' ? 'Later sell call required' : plan.entry_rule === 'AI_SESSION_OFFSET' ? 'AI-selected timing' : 'Fixed holding rule'}</small></> : '—'}</td><td><button className={styles.textButton} aria-label={'View details for ' + (instrument?.symbol ?? 'share')} onClick={() => open('details', item)}>View details ↗</button></td><td><button aria-label={'Options for ' + (instrument?.symbol ?? 'share')} disabled={busy} onClick={() => open('notes', item)}>⋯</button></td></tr>
      })}{rows.length === 0 && <tr><td colSpan={6}>{researchLoading ? 'Loading AI views…' : 'No AI buy candidates with research from the last 72 hours.'}</td></tr>}</tbody></table></div>}
      <footer className={styles.footer}><span>{tracking === true ? 'Tracking on · Published plans stay in Decision Lab.' : tracking === false ? 'Tracking is off.' : researchError ? 'Tracking status unavailable.' : 'Checking tracking status…'}</span>{tracking === false && <button disabled={busy} onClick={startTracking}>Enable tracking</button>}</footer>
    </>}
    <details className={styles.method}><summary>How recommendations work</summary><p>AI views come from the latest eligible saved scheduled assessment, shared AI call or published research-only recommendation for each watched share. The reader chooses by research cutoff, then publication time and record identity. A saved AI action takes priority over an assessment rating. Research cutoffs older than 72 hours are labelled.</p><p>A personal plan supplies timing only when its assessment, horizon and action match the displayed saved AI view. Research-only recommendations do not inherit paper plans and are excluded from performance while their measurement blockers remain. Weekly and monthly select performance checkpoints. No missing recommendation is replaced by a Wait action. No orders are placed.</p><p>Research can predate tracking. It is never backdated into your performance record. Removing a share or list does not remove published plans. Full timing rules, source evidence and outcomes are in Decision Lab.</p></details>
    {modal && <WatchlistDialog title={modal === 'create' ? 'Create watchlist' : modal === 'add' ? 'Add share' : modal === 'edit' ? 'Watchlist settings' : modal === 'details' ? (selectedInstrument?.symbol ?? 'Share') + ' · AI view & plan' : modal === 'notes' ? (selectedInstrument?.symbol ?? 'Share') + ' · Options' : modal === 'delete' ? 'Delete watchlist?' : 'Remove share?'} onClose={close} busy={busy}>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {(modal === 'create' || modal === 'edit') && <form onSubmit={saveList} className={styles.form}><label>Name<input autoFocus value={name} onChange={e => setName(e.target.value)} required maxLength={120} disabled={busy} /></label><details><summary>{description ? 'Description' : 'Add description'}</summary><label>Description (optional)<textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} disabled={busy} /></label></details><div className={styles.actions}><button type="button" disabled={busy} onClick={close}>Cancel</button><button className={styles.primary} disabled={busy || !name.trim()}>{busy ? 'Saving…' : modal === 'create' ? 'Create' : 'Save'}</button></div>{modal === 'edit' && <div className={styles.settings}>{!activeList?.is_default && <button type="button" disabled={busy} onClick={makeDefault}>Make default</button>}<button className={styles.danger} type="button" disabled={busy} onClick={() => setModal('delete')}>Delete watchlist</button></div>}</form>}
      {modal === 'add' && <div className={styles.form}><label>Search ticker or company<input autoFocus type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="e.g. NVDA or NVIDIA" disabled={busy} /></label><ul className={styles.searchResults}>{available.slice(0, 30).map(i => <li key={i.id}><div><strong>{i.symbol}</strong><small>{i.instrument_name}</small></div><button aria-label={'Add ' + i.symbol} disabled={busy} onClick={() => add(i.id)}>＋ Add</button></li>)}</ul>{!available.length && <p>No matching shares available to add.</p>}{available.length > 30 && <p className={styles.muted}>Type a ticker or company to narrow the results.</p>}</div>}
      {modal === 'notes' && <div className={styles.form}><label>Private notes<textarea autoFocus value={notes} onChange={e => setNotes(e.target.value)} disabled={busy} /></label><div className={styles.actions}><button disabled={busy} onClick={close}>Cancel</button><button className={styles.primary} disabled={busy} onClick={saveNotes}>Save notes</button></div><button className={styles.danger} disabled={busy} onClick={() => setModal('remove')}>Remove from watchlist</button></div>}
      {(modal === 'remove' || modal === 'delete') && <div className={styles.form}><p>{modal === 'delete' ? 'Delete “' + activeList?.name + '” and its saved shares?' : 'Remove ' + selectedInstrument?.symbol + ' from this watchlist?'} Published predictions will remain in Decision Lab.</p><div className={styles.actions}><button autoFocus disabled={busy} onClick={close}>Cancel</button><button className={styles.danger} disabled={busy} onClick={remove}>{busy ? 'Removing…' : modal === 'delete' ? 'Delete watchlist' : 'Remove share'}</button></div></div>}
      {modal === 'details' && <div className={styles.detailBody}>{selectedInstrument && <>
        <Link href={'/markets/' + encodeURIComponent(selectedInstrument.symbol.replaceAll('/', '-').toLowerCase())}>View price history</Link>
        <CompanyUpdates instrumentId={selectedId} symbol={selectedInstrument.symbol} />
      </>}{selectedAssessment ? <><p><strong>{actionLabel[savedAction(selectedAssessment)]}</strong> · Assessed {date(selectedAssessment.assessment_date)}{olderAssessment(selectedAssessment.source_cutoff) ? ' · Older assessment' : ''}</p><p>Assessment rating: {selectedAssessment.rating}<br />Source: {selectedAssessment.source_kind.replaceAll('_', ' ').toLowerCase()}<br />Research cutoff: {timestamp(selectedAssessment.source_cutoff)}<br />Saved / published: {timestamp(selectedAssessment.created_at)}</p><h3>Why this share</h3><p>{selectedAssessment.summary || 'No summary supplied.'}</p><h3>Risks</h3><p>{selectedAssessment.key_risks || 'No separate risks supplied.'}</p><small>Model: {selectedAssessment.model_version ?? 'Not supplied'}<br />Assessment: {selectedAssessment.assessment_id}<br />Saved record: {selectedAssessment.saved_record_id ?? 'Scheduled assessment'}</small>{selectedAssessment.source_kind === 'RESEARCH_ONLY' && <p><strong>Research only · Not measurable · Excluded from performance</strong><br />{selectedAssessment.measurement_blocker}</p>}</> : <p>No saved AI recommendation is available for this share.</p>}<h3>{horizon === 5 ? 'Weekly' : 'Monthly'} plan</h3>{selectedPlan ? <><p>{selectedPlan.action === 'BUY' ? timingText(selectedPlan).buy + '; ' + timingText(selectedPlan).sell : 'No new entry planned.'}</p><p>Published {timestamp(selectedPlan.published_at)}<br/>Entry deadline {timestamp(selectedPlan.entry_deadline)}</p><h3>Decision record</h3><p>{selectedPlan.timing_reason || (selectedPlan.entry_rule === 'SIGNAL_NEXT_CLOSE' ? 'Updates are appended in Decision Lab. No predetermined sell date.' : 'Legacy fixed rule.')}</p><p>{selectedPlan.thesis}</p><p>{selectedPlan.risks}</p><small>Timing model: {selectedPlan.model_identity}<br/>Record: {selectedPlan.id}</small></> : <p>{selectedAssessment?.source_kind === 'RESEARCH_ONLY' ? 'Research-only recommendations have no measurable paper plan and do not inherit personal timing.' : 'No published plan matches this saved AI view. Existing research has not been backdated into tracking.'}</p>}<Link href="/decision-lab">Open Decision Lab →</Link></div>}
    </WatchlistDialog>}
  </div>
}
