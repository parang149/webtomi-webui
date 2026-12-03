// Hitomi·E-Hentai 즐겨찾기(docs/hitomi-favorites-plan.md): 서버 web.sqlite3 gallery_fav, 두 사이트 공용 목록.
// 태그는 Hitomi 모양(female:이름 / male:이름 / 이름)으로 저장.
import { ref } from 'vue'
import type { Filters } from './search-filters'
export type FavKind = keyof Filters | 'uploader'
export type GalleryFav = { kind: FavKind; name: string }
export type GalleryEntry = Filters & { uploader?: string | null }
export const FAV_LABEL: Record<FavKind, string> = { artist: '작가', group: '그룹', series: '원작', character: '캐릭터', tag: '태그', uploader: '업로더' }
export const galleryFavs = ref<GalleryFav[]>([])
let loaded = false
export async function loadGalleryFavs(force = false) {
  if (loaded && !force) return
  loaded = true
  try { const r = await fetch('/api/favorites'); if (r.ok) galleryFavs.value = await r.json() } catch { loaded = false }
}
export async function setGalleryFav(kind: FavKind, name: string, on: boolean) {
  const r = await fetch('/api/favorites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name, on }) })
  if (r.ok) galleryFavs.value = await r.json()
}
export const isGalleryFav = (kind: FavKind, name: string) => galleryFavs.value.some(f => f.kind === kind && f.name === name)
export const favHits = (e: GalleryEntry, f: GalleryFav) => f.kind === 'uploader' ? e.uploader === f.name : e[f.kind].includes(f.name)
export const anyFav = (e: GalleryEntry) => galleryFavs.value.some(f => favHits(e, f))
/** Hitomi 태그 객체·E-Hentai 'f:x' 문자열 → Hitomi 모양 */
export function tagName(t: string | { tag: string; female?: number | string; male?: number | string }) {
  if (typeof t !== 'string') return Number(t.female) ? `female:${t.tag}` : Number(t.male) ? `male:${t.tag}` : t.tag
  const m = /^(f|female|m|male|misc|other|tag):(.+)$/.exec(t)
  if (!m) return t
  return m[1][0] === 'f' ? `female:${m[2]}` : m[1][0] === 'm' && m[1] !== 'misc' ? `male:${m[2]}` : m[2]
}
/** E-Hentai 검색어 조각 */
export function ehentaiTerm(f: GalleryFav) {
  const q = (v: string) => /\s/.test(v) ? `"${v}$"` : `${v}$`
  if (f.kind === 'tag') { const m = /^(female|male):(.+)$/.exec(f.name); return m ? `${m[1][0]}:${q(m[2])}` : q(f.name) }
  const ns = { artist: 'artist', group: 'group', series: 'parody', character: 'character', uploader: 'uploader' }[f.kind]
  return f.kind === 'uploader' ? `uploader:${/\s/.test(f.name) ? `"${f.name}"` : f.name}` : `${ns}:${q(f.name)}`
}
/** E-Hentai 'ns:이름' 태그·검색어 조각 → 즐겨찾기 모양(없으면 null) */
export function ehentaiFav(term: string): GalleryFav | null {
  const m = /^(\w+):"?(.+?)\$?"?$/.exec(term.trim())
  if (!m) return null
  const [, ns, raw] = m, name = raw.replace(/_/g, ' ')
  const kind = ({ artist: 'artist', a: 'artist', group: 'group', g: 'group', parody: 'series', p: 'series', character: 'character', c: 'character', uploader: 'uploader' } as Record<string, FavKind>)[ns]
  if (kind) return { kind, name }
  if (/^(f|female)$/.test(ns)) return { kind: 'tag', name: `female:${name}` }
  if (/^(m|male)$/.test(ns)) return { kind: 'tag', name: `male:${name}` }
  if (/^(o|other|x|mixed|misc)$/.test(ns)) return { kind: 'tag', name }
  return null
}
export function ehentaiEntry(tags: string[], uploader?: string | null): GalleryEntry {
  const e: GalleryEntry = { artist: [], group: [], series: [], character: [], tag: [], uploader: uploader ?? null }
  for (const t of tags) { const f = ehentaiFav(t); if (f && f.kind !== 'uploader') e[f.kind].push(f.name) }
  return e
}
