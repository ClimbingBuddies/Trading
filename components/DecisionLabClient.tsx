'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getBrowserSupabase } from '@/lib/supabase-browser'
import SharedDecisionWorkspace from './SharedDecisionWorkspace'

export default function DecisionLabClient() {
  const router = useRouter()
  const [viewerId, setViewerId] = useState<string | false | null>(null)

  useEffect(() => {
    const client = getBrowserSupabase()
    let active = true
    let sessionChanged = false
    void client.auth.getSession().then(({ data, error }) => {
      if (active && !sessionChanged) setViewerId(!error && data.session?.user && !data.session.user.is_anonymous ? data.session.user.id : false)
    })
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      sessionChanged = true
      if (active) setViewerId(session?.user && !session.user.is_anonymous ? session.user.id : false)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (viewerId === false) router.replace('/login?next=/decision-lab')
  }, [router, viewerId])

  if (!viewerId) return <section aria-live="polite"><h1>Decision Lab</h1><p>{viewerId === null ? 'Checking your session…' : 'Taking you to sign in…'}</p></section>

  return <>
    <header>
      <h1>Decision Lab</h1>
      <p>Shared AI calls and paper results are published once for all signed-in accounts. Choose “My watched shares” below to see the instruments you follow.</p>
      <p><Link href="/watchlists">Choose shares to track in Watchlists →</Link></p>
    </header>
    <SharedDecisionWorkspace key={viewerId} />
  </>
}
