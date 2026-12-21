import type { Fc2Info, MetaInfo } from './code'

type Checked = { checkedAt?: number }
export type DetailInfo = {
  fc2?: (Fc2Info & Checked) | null
  meta?: (MetaInfo & Checked) | null
  recentMissing?: boolean
}

export function needsDetailDb(info?: DetailInfo, lastMiss = 0, now = Date.now()) {
  const { fc2: f, meta: m, recentMissing } = info ?? {}
  const cutoff = now - 86_400_000
  if (recentMissing || lastMiss > cutoff) return false
  if (f?.missing || f?.hold) {
    if ((f.checkedAt ?? 0) > cutoff) return false
  } else if (f && (f.seller?.name || f.actors?.length || f.tags?.length || f.date || f.duration || f.makerCodes?.length)) return false
  if (m?.missing || m?.error) {
    if ((m.checkedAt ?? 0) > cutoff) return false
  } else if (m && (m.maker || m.label || m.series || m.actors?.length || m.genres?.length || m.date || m.duration)) return false
  return true
}
