'use client'

import { useEffect, useState } from 'react'
import { getBrowserSupabase } from '@/lib/supabase-browser'

const messages = {
  PRICE_RIGHTS: 'Permission to save and share research based on Tiingo prices was unverified.',
  MISSING_SESSION: 'The required closing price was missing.',
  LARGE_DOCUMENT: 'The issuer document exceeded the reader limit.',
  SOURCE_ACCESS: 'An access challenge blocked a required document.',
  SOURCE_INDEX: 'The source listing could not be read.',
  SOURCE_QUALITY: 'The price history failed verification.',
  OTHER: 'The scheduled assessment could not verify its inputs.',
}

type Gap = { checkedAt: string; message: string }
type Result = { key: string; gaps: Map<string, Gap> | null }

export function useResearchGaps(key: string) {
  const [result, setResult] = useState<Result | null>(null)
  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await getBrowserSupabase().rpc('research_update_gaps_v1')
      if (error || !Array.isArray(data)) throw new Error('Research status unavailable')
      const gaps = new Map<string, Gap>()
      for (const row of data) {
        if (typeof row?.instrument_id !== 'string' || !Object.hasOwn(messages, row.reason)
          || !Number.isFinite(Date.parse(row.checked_at))) throw new Error('Invalid research status')
        gaps.set(row.instrument_id, { checkedAt: row.checked_at, message: messages[row.reason as keyof typeof messages] })
      }
      if (active) setResult({ key, gaps })
    }
    void load().catch(() => { if (active) setResult({ key, gaps: null }) })
    return () => { active = false }
  }, [key])
  return result?.key === key ? result.gaps : undefined
}

export default function ResearchUpdateGap({ gap, savedAt }: { gap?: Gap; savedAt?: string }) {
  if (!gap || (savedAt && Date.parse(savedAt) >= Date.parse(gap.checkedAt))) return null
  const when = new Date(gap.checkedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return <small><strong>No update on <time dateTime={gap.checkedAt}>{when}</time>.</strong> {gap.message}</small>
}
