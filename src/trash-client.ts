// 휴지통(docs/trash-plan.md): 옮기기·복원·영구 삭제·휴지통 모드. 경고창은 TrashDialog(App에 하나).
import { ref } from 'vue'
export type TrashTarget = { site: 'library'; book: string } | { site: 'fc2'; file: number } | { site: 'reddit'; id: string }
export type TrashItem = { id: number; site: 'hitomi' | 'ehentai' | 'fc2' | 'reddit'; orig: string; trash: string; key: string; title: string; size: number; deletedAt: number; extra: any }

export type TrashSite = 'hitomi' | 'ehentai' | 'fc2' | 'reddit'
export const SITE_NAME: Record<TrashSite, string> = { hitomi: 'Hitomi', ehentai: 'E-Hentai', fc2: 'FC2', reddit: 'Reddit' }
/** 휴지통 모드: 사이트마다 끝 시각(ms, 브라우저마다 서버가 기억) */
export const trashModes = ref<Partial<Record<TrashSite, number>>>({})
let timer = 0
function setModes(v: Partial<Record<TrashSite, number>> | null | undefined) {
  const now = Date.now()
  trashModes.value = Object.fromEntries(Object.entries(v || {}).filter(([, t]) => (t as number) > now))
  clearTimeout(timer)
  const next = Math.min(...Object.values(trashModes.value) as number[])
  if (Number.isFinite(next)) timer = window.setTimeout(() => setModes(trashModes.value), next - now + 500)
}
export const modeOn = (site: TrashSite) => (trashModes.value[site] ?? 0) > Date.now()
export function changed() { window.dispatchEvent(new Event('hitomi-trash-changed')) }

async function call(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let data: any = text
  try { data = text ? JSON.parse(text) : null } catch { /* 글 그대로 */ }
  if (!r.ok) throw new Error(typeof data === 'string' && data ? data : `요청 실패 (${r.status})`)
  return data
}
export async function loadTrashMode() { try { setModes((await call('/api/trash/mode', 'GET')).modes) } catch { /* 로그인 전 */ } }
export async function trashList(): Promise<{ items: TrashItem[]; size: number }> {
  const v = await call('/api/trash', 'GET'); setModes(v.modes); return v
}
export async function restoreTrash(ids: number[]) { const v = await call('/api/trash/restore', 'POST', { ids }); changed(); return v as { restored: number; failed: { id: number; error: string }[] } }

/** 경고창 요청: kind별 버튼·입력칸, run이 실패하면 창에 오류를 보이고 그대로 둠 */
export type Ask = { kind: 'move' | 'purge' | 'mode'; title: string; text: string; count?: number; site?: TrashSite; run: (password: string) => Promise<void>; done: (ok: boolean) => void }
export const trashAsk = ref<Ask | null>(null)
export const undoNotice = ref<{ ids: number[]; text: string; n: number } | null>(null)
function ask(a: Omit<Ask, 'done'>) { return new Promise<boolean>(done => { trashAsk.value = { ...a, done } }) }

export function fmtSize(n: number) { return n <= 0 ? "0KB" : n >= 1 << 30 ? `${(n / (1 << 30)).toFixed(1)}GB` : n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB` }

/** [휴지통으로]: 경고창 → 옮기기 → 10초 되돌리기 알림. 옮긴 것이 있으면 true */
export async function sendToTrash(items: TrashTarget[], what: string, site: TrashSite) {
  if (!items.length) return false
  let moved: number[] = []
  const ok = await ask({ kind: 'move', site, title: '휴지통으로', text: `${what}을(를) 휴지통으로 옮깁니다. 휴지통에서 되돌리거나 영구 삭제할 수 있습니다.`, count: items.length, run: async password => {
    const v = await call('/api/trash/move', 'POST', { items, password: password || undefined })
    if (!v.moved.length) throw new Error(v.failed[0] || '옮기지 못했습니다.')
    moved = v.moved
    if (v.failed.length) console.warn('휴지통 일부 실패', v.failed)
  } })
  if (!ok) return false
  changed()
  undoNotice.value = { ids: moved, text: `휴지통으로 옮김 · ${moved.length}개${moved.length < items.length ? ` (실패 ${items.length - moved.length})` : ''}`, n: Date.now() }
  return true
}
/** 영구 삭제: 개수 입력 + 늘 비밀번호 */
export function purgeTrash(ids: number[] | 'all', count: number) {
  return ask({ kind: 'purge', title: ids === 'all' ? '휴지통 비우기' : '영구 삭제', text: `${count}개를 영구 삭제합니다. 되돌릴 수 없습니다.`, count, run: async password => {
    await call('/api/trash/purge', 'POST', ids === 'all' ? { all: true, password: password || undefined } : { ids, password: password || undefined })
    changed()
  } })
}
export function trashModeOn(site: TrashSite) {
  return ask({ kind: 'mode', title: `${SITE_NAME[site]} 휴지통 모드 켜기`, text: `이 브라우저에서 1시간 동안 ${SITE_NAME[site]}만 비밀번호 없이 휴지통으로 옮깁니다(영구 삭제는 늘 비밀번호).`, run: async password => {
    setModes((await call('/api/trash/mode', 'POST', { password, site })).modes)
  } })
}
export async function trashModeOff(site: TrashSite) { try { setModes((await call('/api/trash/mode', 'DELETE', { site })).modes) } catch { /* 그대로 */ } }
