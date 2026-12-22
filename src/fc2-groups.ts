// FC2 라이브러리 작품 묶음(파일 + 작품 정보 → 품번별 작품) 공용: 라이브러리 목록·작품 상세창·배우 DB 탭(docs/fc2-detail-split-plan.md)
import { ref, watch } from 'vue'
import type { Fc2Info } from './code'
import { workThumb, titleOf, urlTitleOf } from './code'
import type { Favorite } from './FacetBar.vue'

export type File = { id: number; manual?: boolean; root: string; path: string; code: string | null; key?: string | null; site?: string | null; size: number; mtime: number; ext?: string | null; vcodec?: string | null; vtag?: string | null; acodec?: string | null; width?: number | null; height?: number | null; duration?: number | null; fps?: number | null }
export type Meta = { screenshots?: string[]; missing?: boolean; error?: string; provider?: string | null; title?: string | null; homepage?: string | null; actors?: string[]; maker?: string | null; label?: string | null; series?: string | null; genres?: string[]; date?: string | null; duration?: string | null; cover?: string | null; thumb?: string | null; mosaic?: string | null; makerCodes?: { code: string; site?: string | null }[]; edited?: string[]; filled?: boolean }
export type Info = { site?: string; meta?: Meta | null; fc2: Fc2Info | null; thumb: string | null; title: string | null; item?: any }
export type Group = { owned?: boolean; key: string; code: string | null; site: string | null; files: File[]; info?: Info; size: number; mtime: number; title: string; fromFile?: boolean; urlTitle?: boolean; thumb: string; text: string }
export type Watch = Record<string, { count: number; last: number }>
export type LibData = { files: File[]; info: Record<string, Info>; watch: Watch; favorites: Favorite[]; inLibrary: string[]; groups: Group[] }

export const fname = (p: string) => p.split('/').pop() || p

export function buildGroups(files: File[], info: Record<string, Info>, catalog = false): Group[] {
  const map = new Map<string, Group>()
  function add(key: string, code: string | null, site: string | null, i?: Info, path?: string) {
    const fc2 = i?.fc2 && !i.fc2.hold ? i.fc2 : null
    const meta = i?.meta && !i.meta.missing && !i.meta.error ? i.meta : null
    const nc = !!i?.item?.noCode
    const g: Group = { key, code: nc ? null : code, site: nc ? null : site, files: [], info: i, size: 0, mtime: 0, title: titleOf(i?.item) || (path ? fname(path) : code || key), fromFile: !!path && !titleOf(i?.item), urlTitle: !(i?.item?.title || '').trim() && !!urlTitleOf(i?.item), thumb: workThumb(key), text: '' }
    g.text = [g.title, key, code, fc2?.seller?.name, ...(fc2?.sellerAlt || []).map(a => a.name), ...(fc2?.actors || []).map(a => a.name), ...(fc2?.tags || []), ...(i?.item?.tags || []), meta?.label, ...(meta?.actors || []), ...(meta?.genres || [])].filter(Boolean).join('\n').toLowerCase()
    map.set(key, g)
    return g
  }
  if (catalog) {
    for (const [key, i] of Object.entries(info)) add(key, i.item?.code || key, i.site ?? null, i).owned = false
  }
  for (const f of files) {
    const key = f.key ?? f.code ?? `${f.root}/${f.path}`
    let g = map.get(key)
    if (catalog && !g) continue
    if (!g) g = add(key, f.code, f.site ?? (f.code ? 'fc2' : null), f.code ? info[key] : undefined, f.path)
    if (catalog) g.owned = true
    g.files.push(f); g.size += f.size; g.mtime = Math.max(g.mtime, f.mtime)
    g.text += '\n' + f.path.toLowerCase()
  }
  return [...map.values()].sort((a, b) => b.mtime - a.mtime)
}

/** /api/fc2/library(?catalog=true) 한 번 받아 작품 묶음까지 */
export async function fetchLib(db: boolean): Promise<LibData | null> {
  const d = await fetch('/api/fc2/library' + (db ? '?catalog=true' : '')).then(r => r.ok ? r.json() : null).catch(() => null)
  if (!d) return null
  return { files: d.files || [], info: d.info || {}, watch: d.watch || {}, favorites: d.favorites || [], inLibrary: d.inLibrary || [], groups: buildGroups(d.files || [], d.info || {}, db) }
}

// 제목 앞 품번(필터·정렬 칸 스위치, 기본 끔): 끄면 제목 맨 앞의 그 작품 품번만 떼서 보여 줌(괄호째, 중간·뒤 품번은 그대로). 저장된 제목은 그대로
export const titleCode = ref(localStorage.getItem('fc2-title-code') === '1')
watch(titleCode, v => localStorage.setItem('fc2-title-code', v ? '1' : '0'))
export function stripCode(t: string, code: string | null): string {
  if (!code) return t
  // FC2 품번은 숫자만 저장됨 → FC2PPV·FC2를 붙인 모양도 같은 품번으로
  if (/^\d{6,10}$/.test(code)) { for (const c of [`FC2PPV${code}`, `FC2${code}`]) { const r = stripCode(t, c); if (r !== t) return r } }
  const want = code.replace(/[^0-9a-z]/gi, '').toUpperCase()
  const open = /^\s*([[【(]\s*)?/.exec(t)!
  let i = open[0].length, got = ''
  for (; i < t.length && got.length < want.length; i++) {
    const c = t[i]!
    if (/[0-9a-z]/i.test(c)) got += c.toUpperCase(); else if (!/[\s_\-.]/.test(c)) return t
  }
  if (got !== want || /[0-9a-z]/i.test(t[i] || '')) return t
  if (open[1]) { const close = /^\s*[\]】)]/.exec(t.slice(i)); if (!close) return t; i += close[0].length }
  return t.slice(i).replace(/^[\s:：\-–]+/, '') || t
}
// 제목이 파일 이름이면(작품 정보 없음) 품번을 떼지 않음
// 작품 정보 제목은 '사이트 이름 + 품번 + 원래 제목'으로 저장됨 → 끝이 MetaTube 원래 제목이면 그것만
// TAPS '제목 앞 품번'(이 브라우저): 켜면 모든 제목 앞에 같은 모양으로 붙이고, 끄면 모두 뗌
export const tapsTitleCode = ref(localStorage.getItem('taps-title-code') === '1')
watch(tapsTitleCode, v => localStorage.setItem('taps-title-code', v ? '1' : '0'))
export function tapsTitle(title: string, code: string | null | undefined, on = tapsTitleCode.value): string {
  if (!code) return title
  const label = /^\d{6,10}$/.test(code) ? `FC2-PPV-${code}` : code
  const plain = (x: string) => x.replace(/[^0-9a-z]/gi, '').toUpperCase().replace(/^FC2(PPV)?(?=\d{6,10}$)/, '')
  const only = !title || (plain(title) === plain(code) && !/[^\x00-\x7f]/.test(title)) // 제목이 품번뿐
  if (only) return label
  const t = stripCode(title, code)
  return on ? `${label} ${t}` : t
}
export const shownTitle = (g?: Group) => {
  if (!g) return ''
  // 품번 떼기는 페이지 제목(주소 제목)일 때만, 작품 제목·파일 이름은 그대로
  if (titleCode.value || !g.urlTitle) return g.title
  return stripCode(g.title, g.code)
}

// HTTP(LAN)에선 clipboard API가 없어 임시 입력칸으로 복사. 메뉴가 닫히며 포커스를 가져가므로 한 틱 뒤에, 열린 창(dialog) 안에 붙여서
export function copyText(text: string, what: string, toast: { add: (t: any) => void }) {
  setTimeout(async () => {
    let ok = false
    try { await navigator.clipboard.writeText(text); ok = true } catch {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
      ;(document.activeElement?.closest('[role=dialog]') || [...document.querySelectorAll('[role=dialog]')].pop() || document.body).append(t); t.focus(); t.select(); t.setSelectionRange(0, text.length)
      try { ok = document.execCommand('copy') } catch { ok = false }
      t.remove()
    }
    toast.add(ok ? { title: `${what} 복사함`, description: text, duration: 1500 } : { title: '복사하지 못했습니다', description: text, color: 'error' })
  }, 50)
}

/** 작품 정보 재수집(⋮ 메뉴·상세창 공용). 성공하면 true */
export async function refetchOne(g: Pick<Group, 'key' | 'code'>, toast: { add: (t: any) => void }): Promise<boolean> {
  toast.add({ title: `${g.code} 작품 정보를 다시 가져오는 중…`, duration: 1500 })
  const r = await fetch(`/api/meta/refetch/${encodeURIComponent(g.key)}`, { method: 'POST' }).catch(() => null)
  const d = await r?.json().catch(() => ({})) ?? {}
  const missKey = 'db-miss:' + g.key
  if (d.missing || !r?.ok) localStorage.setItem(missKey, String(Date.now()))
  else localStorage.removeItem(missKey)
  if (!r?.ok) { toast.add({ title: d.error === 'MetaTube를 먼저 켜세요.' ? '설정 › FC2 폴더 › 작품 정보(MetaTube)에서 설치하고 켜 주세요.' : d.error || '다시 가져오지 못했습니다', color: 'error' }); return false }
  toast.add({ title: d.missing ? `${g.code} 정보를 찾지 못했습니다${d.kept ? ' (기존 정보 그대로)' : ''}` : `${g.code} 작품 정보 갱신`, color: d.missing ? 'warning' : 'success', duration: 2000 })
  return true
}
