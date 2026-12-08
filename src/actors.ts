// 배우 DB(서버 data/actors.sqlite3) 화면 공용 상태. 예명 → 배우(대표 이름)로 묶어 필터·상세에 씀.
import { computed, ref } from 'vue'
export type Actor = { id: number; name: string; names: string[]; links: { source: string; id: string }[]; note: string; fav: boolean; ok: boolean; ignored: boolean; warn: boolean; members: number[] | null; info: Record<string, any> | null; photo: number; rating: number | null; tags?: string[]; updatedAt?: number; works?: { lib: number; db: number; kinds: string[]; missing: boolean } }
export const actors = ref<Actor[]>([])
/** 자주 쓰는 태그(서버 meta tag_presets, 순서 그대로) */
export const tagPresets = ref<string[]>([])
/** 모든 배우 태그 → 자동완성(많이 쓰인 순) */
export const actorTagCounts = computed(() => { const m = new Map<string, { name: string; n: number }>(); for (const a of actors.value) for (const t of a.tags || []) { const k = t.toLowerCase(); const o = m.get(k); if (o) o.n++; else m.set(k, { name: t, n: 1 }) } return [...m.values()].sort((x, y) => y.n - x.n || x.name.localeCompare(y.name)) })
export async function savePresets(tags: string[]) { const r = await actorApi('/api/actors/tag-presets', 'PUT', { tags }); if (r.ok) tagPresets.value = r.data.tagPresets; return r }
/** 서버 actors.rs key와 같은 규칙: 전각 → 반각, 공백 제거, 소문자 */
export const actorKey = (s: string) => s.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\s+/g, '').toLowerCase()
const byKey = computed(() => { const m = new Map<string, Actor>(); for (const a of actors.value) for (const n of a.names) m.set(actorKey(n), a); return m })
export const actorById = computed(() => new Map(actors.value.map(a => [a.id, a])))
export const actorOf = (name: string) => byKey.value.get(actorKey(name))
/** 작품에 적힌 이름들 → 대표 이름들(무시한 배우는 빼고, 묶음 이름은 그 배우들로 펼침) */
export function repNames(names: string[]): string[] {
  const out = new Set<string>()
  for (const n of names) {
    const a = actorOf(n)
    if (!a) out.add(n)
    else if (a.members?.length) for (const id of a.members) { const m = actorById.value.get(id); if (m) out.add(m.name) }
    else if (!a.ignored) out.add(a.name)
  }
  return [...out]
}
let loading: Promise<void> | null = null
export function loadActors(force = false) {
  if (loading && !force) return loading
  loading = fetch('/api/actors').then(r => r.ok ? r.json() : { actors: [] }).then(j => { actors.value = j.actors || []; tagPresets.value = j.tagPresets || [] }).catch(() => {})
  return loading
}
// 수정 응답엔 작품 수(works)가 없음 → 있던 값 유지(목록 '작품 0'으로 보이던 것)
export function putActor(a: Actor) { const i = actors.value.findIndex(x => x.id === a.id); if (i >= 0) actors.value.splice(i, 1, { ...a, works: a.works ?? actors.value[i]!.works }); else actors.value.push(a) }
/** 요청 → { ok, data, error, other }(다른 배우 이름이면 other = 그 배우 id) */
export async function actorApi(path: string, method = 'GET', body?: unknown): Promise<{ ok: boolean; data: any; error?: string; other?: number }> {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }).catch(() => null)
  if (!r) return { ok: false, data: null, error: '서버 연결 실패' }
  const data = await r.json().catch(() => null)
  if (r.ok) return { ok: true, data }
  let error = data?.error || `HTTP ${r.status}`, other: number | undefined
  try { const e = JSON.parse(error); error = e.message; other = e.other } catch { /* 일반 오류 */ }
  return { ok: false, data, error, other }
}
