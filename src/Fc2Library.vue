<script setup lang="ts">
// 라이브러리 › FC2 (docs/fc2-files-plan.md): 스캔한 영상 파일을 품번별로. 재생은 다음 단계.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { keyStep, swipeBlocked, swipeStep } from './swipe-nav'
import type { Fc2Info } from './code'
import { fmtDuration, ppThumb, srcOf, SRC_COLOR } from './code'
import ViewToggle from './ViewToggle.vue'
import ItemEditor from './ItemEditor.vue'
import StarRating from './StarRating.vue'
import FilterFold from './FilterFold.vue'
import { MIN_RATINGS, ratingOk, loadMin } from './rating-filter'
import FacetBar, { emptyFacet, facetOf, facetOk, favHit, type Facet, type Favorite } from './FacetBar.vue'
import { codeFields } from './code'
import { buildSuggest } from './suggest'
import { editTaps } from './vault-client'
import { defineAsyncComponent } from 'vue'
const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue')) // 플레이어는 재생할 때만 불러옴

type File = { id: number; root: string; path: string; code: string | null; key?: string | null; site?: string | null; size: number; mtime: number; ext?: string | null; vcodec?: string | null; vtag?: string | null; acodec?: string | null; width?: number | null; height?: number | null; duration?: number | null; fps?: number | null }
const CODEC: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' }
// 세로 4K 등 높이 2304 넘는 H.264는 iPhone이 제대로 못 풂(2026-12 확인, HEVC로 바꾸면 됨)
const iphoneBad = (f: File) => f.vcodec === 'h264' && (f.height ?? 0) > 2304
const fmt = (f: File) => [f.ext?.toUpperCase(), f.vcodec ? CODEC[f.vcodec] || f.vcodec.toUpperCase() : '', f.width ? `${f.width}×${f.height}` : '', f.fps ? `${+f.fps.toFixed(2)}fps` : '', f.duration ? `${Math.round(f.duration / 60)}분` : ''].filter(Boolean).join(' · ')
type Meta = { missing?: boolean; error?: string; provider?: string | null; title?: string | null; homepage?: string | null; actors?: string[]; maker?: string | null; label?: string | null; series?: string | null; genres?: string[]; date?: string | null; duration?: string | null; cover?: string | null; thumb?: string | null; mosaic?: string | null; makerCodes?: { code: string; site?: string | null }[]; edited?: string[]; filled?: boolean }
type Info = { meta?: Meta | null; fc2: Fc2Info | null; thumb: string | null; title: string | null; item?: any }
type Group = { key: string; code: string | null; site: string | null; files: File[]; info?: Info; size: number; mtime: number; title: string; thumb: string; text: string }

const files = ref<File[]>([])
const info = ref<Record<string, Info>>({})
// 편집 자동완성: 편집 창을 열 때만 계산
const suggest = computed(() => editorOpen.value ? buildSuggest(Object.values(info.value).map(x => (x as any).item).filter(Boolean)) : null)
const watch_ = ref<Record<string, { count: number; last: number }>>({})
// DB 모드(설정 › FC2 DB모드 탭): DB 제작 폴더 파일만, 영상 폴더에도 있는 품번은 '라이브러리에 있음'
const props = defineProps<{ dbOnly?: boolean }>()
const dq = props.dbOnly ? '?db=1' : ''
const inLib = ref(new Set<string>())
const loading = ref(false)
const error = ref('')
// 필터 기억(라이브러리 FC2·DB 보기 따로): 새로고침·브라우저 다시 켜도 그대로
const FP = props.dbOnly ? 'fc2db-' : 'fc2-'
const q = ref(localStorage.getItem(FP + 'q') || '')
const root = ref(localStorage.getItem(FP + 'root') || 'all')
const kind = ref<string>(localStorage.getItem(FP + 'kind') || 'all')
// 페이지 방식(docs/fc2-paging-plan.md): 보던 페이지 기억, 필터·정렬이 바뀌면 1페이지
const PKEY = props.dbOnly ? 'fc2db-page' : 'fc2-page'
const pageSize = ref([24, 48, 96].includes(Number(localStorage.getItem('fc2-page-size'))) ? Number(localStorage.getItem('fc2-page-size')) : 48)
const PAGE_SIZES = [24, 48, 96].map(n => ({ label: `${n}개씩`, value: n }))
const saved = (() => { try { return JSON.parse(localStorage.getItem(PKEY) || '{}') } catch { return {} } })()
const page = ref<number>(Number(saved.page) || 1)
let pageSig: string = saved.sig || ''
const listTop = ref<HTMLElement>()
const mobile = ref(window.matchMedia('(max-width: 639px)').matches)
const detail = ref<Group>()
// 제목 앞 품번(필터·정렬 칸 스위치, 기본 끔): 끄면 제목 맨 앞의 그 작품 품번만 떼서 보여 줌(괄호째, 중간·뒤 품번은 그대로). 저장된 제목은 그대로
const titleCode = ref(localStorage.getItem('fc2-title-code') === '1')
watch(titleCode, v => localStorage.setItem('fc2-title-code', v ? '1' : '0'))
function stripCode(t: string, code: string | null): string {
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
const shown = (g?: Group) => g ? (titleCode.value ? g.title : stripCode(g.title, g.code)) : ''
const playing = ref<File>()
const playingKey = ref('')
const editorOpen = ref(false)
const saving = ref(false)
async function saveItem(fields: Record<string, any>) {
  const it = detail.value?.info?.item
  if (!it || !Object.keys(fields).length) { editorOpen.value = false; return }
  const out: Record<string, any> = { ...fields }
  delete out.codeManual
  if ('title' in fields || 'codeManual' in fields) Object.assign(out, codeFields(fields.title ?? it.title, 'codeManual' in fields ? fields.codeManual || '' : it.codeManual || '', it.url || '', 'codeManual' in fields ? '' : it.code || ''))
  if ('codeManual' in fields && !confirm('품번을 바꾸면 같은 품번 항목이 있을 때 하나로 합쳐집니다. 저장할까요?')) return
  if (fields.status === 'done' && it.status !== 'done') out.completedAt = Date.now()
  saving.value = true
  try { await editTaps(it.id, out as any); editorOpen.value = false; await load(true) }
  catch (e) { toast.add({ title: '저장하지 못했습니다', description: String(e instanceof Error ? e.message : e), color: 'error' }) }
  finally { saving.value = false }
}
// 상세의 재생 버튼: 파일 이름 끝 번호(_1 -1 cd1 (1) ' 1')로 1·2…, 번호 없는 파일은 이름순으로 남은 번호
function parts(g: Group): { label: string; file: File }[] {
  const num = (f: File) => { const m = /(?:[_\- ]|cd|\()0*(\d{1,2})\)?$/i.exec(name(f.path).replace(/\.[^.]+$/, '')); return m ? Number(m[1]) : null }
  const withNum = g.files.map(f => ({ f, n: num(f) }))
  const used = new Set(withNum.map(x => x.n).filter(n => n != null))
  let next = 1
  for (const x of withNum.filter(x => x.n == null).sort((a, b) => a.f.path.localeCompare(b.f.path))) { while (used.has(next)) next++; x.n = next; used.add(next) }
  return withNum.sort((a, b) => a.n! - b.n! || a.f.path.localeCompare(b.f.path)).map(x => ({ label: String(x.n), file: x.f }))
}
// 즐겨찾기(docs/favorites-plan.md): 서버 vault.sqlite3 fc2_fav
const favs = ref<Favorite[]>([])
async function setFav(kind: Favorite['kind'], name: string, on: boolean) {
  const r = await fetch('/api/fc2/favorites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name, on }) })
  if (r.ok) favs.value = await r.json()
  else toast.add({ title: '즐겨찾기를 저장하지 못했습니다', color: 'error' })
}
const actorsOf = (g: Group) => fcOf(g).actors
const favActor = (name: string) => favs.value.some(f => f.kind === 'actor' && f.name === name)
const favOf = (g: Group) => { const e = fcOf(g); return favs.value.some(f => favHit(e, f)) }
// 별점: 누르면 바로 저장(실패하면 되돌림)
const ratingOf = (g?: Group) => (g?.info?.item?.rating ?? null) as number | null
async function rate(g: Group | undefined, v: number | null) {
  const it = g?.info?.item
  if (!it) return
  const old = it.rating ?? null
  it.rating = v
  try { await editTaps(it.id, { rating: v }) }
  catch (e) { it.rating = old; toast.add({ title: '별점을 저장하지 못했습니다', description: String(e instanceof Error ? e.message : e), color: 'error' }) }
}
const playingGroup = computed(() => groups.value.find(g => g.key === playingKey.value))
function play(g: Group, f: File) { playing.value = f; playingKey.value = g.key }
// 10초 이상 재생되면 본 횟수 +1(서버), 화면에도 바로 반영
async function onWatched() {
  const key = playingKey.value
  const r = await fetch('/api/fc2/watched', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
  if (r.ok) watch_.value = { ...watch_.value, [key]: await r.json() }
}
const layout = ref<'grid' | 'list'>(localStorage.getItem('fc2-layout') === 'grid' ? 'grid' : 'list')
watch(layout, v => localStorage.setItem('fc2-layout', v))
// 그리드 카드 크기(데스크톱만): 크게 280px / 작게 180px
const gridSmall = ref(localStorage.getItem('fc2-grid-size') === 'small')
watch(gridSmall, v => localStorage.setItem('fc2-grid-size', v ? 'small' : 'large'))
const toast = useToast()
const fc2db = (c: string) => `https://fc2db.net/work/${c}/`
const ppPage = (c: string) => `https://paipancon.com/fc2daily/detail/FC2-PPV-${c}`
const srcToast = (g: Group, field: 'actors' | 'tags' | 'seller', name: string) => toast.add({ title: name, description: srcOf(g.info?.fc2, field, name)?.title || '출처 기록 없음' })
/** 상세 이름 버튼 모양: 출처 하나면 그 색(soft), 여럿·기록 없음은 기본(link 또는 base), 직접 넣음은 회색 테두리. 마우스 올리면 출처 */
const sb = (g: Group, field: 'actors' | 'tags' | 'seller', name: string, base: 'soft' | 'link' = 'link') => { const s = srcOf(g.info?.fc2, field, name); return s ? { color: s.color as any, variant: s.variant, title: s.title } : { color: 'neutral' as const, variant: base } }
const dots = (g: Group, field: 'actors' | 'tags' | 'seller', name: string) => srcOf(g.info?.fc2, field, name)?.dots || []
const fc2page = (c: string) => `https://adult.contents.fc2.com/article/${c}/`
// HTTP(LAN)에선 clipboard API가 없어 임시 입력칸으로 복사. 메뉴가 닫히며 포커스를 가져가므로 한 틱 뒤에, 열린 창(dialog) 안에 붙여서
function copy(text: string, what: string) {
  setTimeout(async () => {
    let ok = false
    try { await navigator.clipboard.writeText(text); ok = true } catch {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
      ;(document.querySelector('[role=dialog]') || document.body).append(t); t.focus(); t.select(); t.setSelectionRange(0, text.length)
      try { ok = document.execCommand('copy') } catch { ok = false }
      t.remove()
    }
    toast.add(ok ? { title: `${what} 복사함`, description: text, duration: 1500 } : { title: '복사하지 못했습니다', description: text, color: 'error' })
  }, 50)
}
function menu(g: Group) {
  const items: any[] = [{ label: '재생', icon: 'i-lucide-play', onSelect: () => play(g, g.files[0]) }, { label: '상세 보기', icon: 'i-lucide-info', onSelect: () => { detail.value = g } }]
  const m = g.info?.meta
  if (g.code && g.site === 'fc2') items.push({ label: '작품 정보 재수집', icon: 'i-lucide-refresh-cw', onSelect: () => refetch(g) })
  if (props.dbOnly && g.code && g.site === 'fc2') items.push({ label: 'supjav에서 받기', icon: 'i-lucide-search', onSelect: () => supjav(g) }, { label: 'FC2HUB에서 받기', icon: 'i-lucide-search', onSelect: () => supjav(g, 'javten') })
  if (g.code && g.site !== 'fc2') items.push(...(m?.homepage && /^https?:\/\//.test(m.homepage) ? [{ label: `${m.provider}에서 열기`, icon: 'i-lucide-external-link', to: m.homepage, target: '_blank' }] : []), { label: '품번 복사', icon: 'i-lucide-copy', onSelect: () => copy(g.code!, '품번') }, { label: '작품 정보 재수집', icon: 'i-lucide-refresh-cw', onSelect: () => refetch(g) })
  if (g.code && g.site === 'fc2') items.push({ label: 'FC2DB에서 열기', icon: 'i-lucide-external-link', to: fc2db(g.code), target: '_blank' }, { label: 'FC2에서 열기', icon: 'i-lucide-external-link', to: fc2page(g.code), target: '_blank' }, { label: '품번 복사', icon: 'i-lucide-copy', onSelect: () => copy(g.code!, '품번') })
  return items
}
const facet = ref<Facet>((() => { try { const v = JSON.parse(localStorage.getItem(props.dbOnly ? 'fc2db-facet' : 'fc2-facet') || 'null'); return v?.tags ? { ...emptyFacet(), ...v } : emptyFacet() } catch { return emptyFacet() } })())
// 상세에서 태그·판매자·출연자를 누르면 필터에 추가
function addFacet(key: keyof Facet, name: string) { detail.value = undefined; if (!facet.value[key].includes(name)) facet.value = { ...facet.value, [key]: [...facet.value[key], name] } }
const rows = computed(() => {
  const f = detail.value?.info?.fc2
  if (!f || f.hold) return []
  return ([['판매일', f.date], ['수록 시간', fmtDuration(f.duration)], ['모자이크', f.mosaic], ['판매원 품번', (f.makerCodes || []).map(m => m.site ? `${m.code} (${m.site})` : m.code).join(', ')]] as [string, string | null | undefined][]).filter(r => r[1])
})

const name = (p: string) => p.split('/').pop() || p
const size = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
const day = (ms: number) => new Date(ms).toLocaleDateString()

// 새로 불러오면 서버 썸네일 주소를 바꿔 실패했던 사진도 다시 요청
const loadN = ref(0)
const bust = (u: string) => u.startsWith('/api/') ? `${u}${u.includes('?') ? '&' : '?'}v=${loadN.value}` : u
// quiet: DB가 바뀌어 자동으로 다시 읽을 때(로딩 표시·썸네일 다시 받기 없음)
async function load(quiet = false) {
  if (!quiet) { loadN.value++; loading.value = true; error.value = '' }
  try {
    const r = await fetch(`/api/fc2/library${dq}`)
    if (!r.ok) throw new Error('불러오지 못했습니다.')
    const d = await r.json()
    files.value = d.files; info.value = d.info; watch_.value = d.watch || {}; favs.value = d.favorites || []; inLib.value = new Set(d.inLibrary || [])
  } catch (e) { if (!quiet) error.value = e instanceof Error ? e.message : '불러오지 못했습니다.' }
  finally { if (!quiet) loading.value = false }
}
onMounted(() => load())
// 보관함 DB가 바뀌면(작품 정보 가져오기·재수집·확장 받기·편집) 목록 자동 갱신, 연달아 오면 2.5초에 한 번
let events: EventSource | null = null, liveTimer = 0, liveAt = 0
function liveReload() {
  if (liveTimer) return
  liveTimer = window.setTimeout(async () => { liveAt = Date.now(); try { await load(true) } finally { liveTimer = 0 } }, Math.max(0, 2500 - (Date.now() - liveAt)))
}
onMounted(() => { events = new EventSource('/api/taps/events'); events.addEventListener('vault', liveReload) })
onUnmounted(() => { events?.close(); window.clearTimeout(liveTimer) })
// 작품 정보(MetaTube) 가져오기: 한 번 누르면 시작, 다시 누르면 정지
const metaJob = ref<{ running: boolean; done: number; total: number; ok?: number; missing?: number; failed?: number; note?: string } | null>(null)
// 끝나면 결과 알림(가져올 것이 없으면 바로 끝나서 아무 변화가 없어 보였음)
function metaDone() {
  const j = metaJob.value
  if (!j) return
  toast.add(j.total ? { title: `작품 정보 가져오기 끝 · 가져옴 ${j.ok || 0} · 못 찾음 ${j.missing || 0} · 실패 ${j.failed || 0}`, description: j.note || undefined, color: j.note ? 'warning' : undefined, duration: j.note ? 8000 : 3000 } : { title: '새로 가져올 작품이 없습니다', description: '모두 가져왔습니다. 못 찾은 작품은 7일, 실패는 하루 지나면 다시 시도합니다(⋮ 재수집은 바로).', duration: 3500 })
}
let metaTimer = 0
async function metaPoll() {
  window.clearTimeout(metaTimer)
  const was = metaJob.value?.running
  try { const r = await fetch('/api/meta/status'); if (r.ok) metaJob.value = (await r.json()).job } catch { /* 무시 */ }
  if (metaJob.value?.running) metaTimer = window.setTimeout(metaPoll, 2000)
  else if (was) { void load(); metaDone() }
}
// DB 보기 시험: 연결된 확장이 새 탭에서 supjav 품번 검색 → FC2 최신 글을 빈 칸만 채움
// 확장 명령(supjav·FC2HUB=javten). 수집 PC를 고르면 그 PC에만, 아니면 먼저 맡은 PC
const SITE_NAME: Record<string, string> = { supjav: 'supjav', javten: 'FC2HUB' }
const cmdTarget = ref(localStorage.getItem('fc2-cmd-target') || 'auto')
watch(cmdTarget, v => localStorage.setItem('fc2-cmd-target', v))
const clients = ref<{ id: string; name: string }[]>([])
async function loadClients() { if (props.dbOnly) clients.value = await fetch('/api/vault-command/clients').then(r => r.ok ? r.json() : []).catch(() => []) }
onMounted(loadClients)
const targetItems = computed(() => [{ label: '수집 PC: 자동', value: 'auto' }, ...clients.value.map(c => ({ label: `수집 PC: ${c.name || 'PC'}`, value: c.id })), ...(cmdTarget.value !== 'auto' && !clients.value.some(c => c.id === cmdTarget.value) ? [{ label: '수집 PC: 연결 안 됨', value: cmdTarget.value }] : [])])
// ⋮ 한 작품 받기도 서버 작업(1개)으로
function supjav(g: Group, site = 'supjav') { void batchStart(site, [g.code!]) }
// 선택해서 받기: 서버가 한 작품씩 확장에 보냄(화면을 닫아도 계속). 화면은 상태만 읽음
const selecting = ref(false)
const picked = ref(new Set<string>())
type Batch = { id: string; site: string; done: number; total: number; ok: number; missing: number; error: number; running: boolean; stop: boolean; current: string | null; message: string | null }
const batch = ref<Batch | null>(null)
// 선택: 품번 있는 작품(supjav·FC2HUB 받기는 그중 FC2 품번만, 작품 정보 재수집은 전부)
const pickable = (g: Group) => !!g.code
function togglePick(g: Group) { if (!pickable(g)) return; const s = new Set(picked.value); s.has(g.key) ? s.delete(g.key) : s.add(g.key); picked.value = s }
function openCard(g: Group) { if (selecting.value) togglePick(g); else detail.value = g }
const batchSummary = (b: Batch) => `${SITE_NAME[b.site]}에서 받기 끝 · 받음 ${b.ok} · 없음 ${b.missing} · 실패 ${b.error}${b.message ? ` · ${b.message}` : ''}`
let batchTimer = 0, seenBatch = localStorage.getItem('fc2-batch-seen') || ''
async function batchPoll() {
  window.clearTimeout(batchTimer)
  const was = batch.value?.running
  const b: Batch | null = await fetch('/api/vault-batch').then(r => r.ok ? r.json() : null).catch(() => batch.value)
  batch.value = b
  if (b?.running) batchTimer = window.setTimeout(batchPoll, 2000)
  else if (b && b.id !== seenBatch) {
    seenBatch = b.id; localStorage.setItem('fc2-batch-seen', b.id)
    toast.add({ title: batchSummary(b), color: b.error || b.message ? 'warning' : 'success', duration: 6000 })
    if (was) { selecting.value = false; picked.value = new Set(); void load() }
  }
  if (!b?.running && (dBusy.value === 'supjav' || dBusy.value === 'javten')) dBusy.value = ''
}
// 상세 창 버튼(DB 정보 없는 작품): 진행 중 표시, 끝나면 목록을 다시 읽어 열린 상세 창도 새 정보로
const dBusy = ref('')
// paipancon이 출연자를 가렸던 작품: paipancon만 한 번 다시 읽음(자동 반복 없음)
async function ppActors(g: Group) {
  dBusy.value = 'pp'
  try {
    const res = await fetch(`/api/fc2/paipancon-actors/${encodeURIComponent(g.code!)}`, { method: 'POST' })
    const r = await res.json().catch(() => ({})) as { hidden?: boolean; actors?: { name: string }[]; error?: string }
    if (!res.ok || !r.actors) throw new Error(r.error || `HTTP ${res.status}`)
    if (r.actors.length) { toast.add({ title: `출연자: ${r.actors.map(a => a.name).join(', ')}`, color: 'success' }); await load() }
    else toast.add({ title: r.hidden ? '이번에도 가려져 있습니다. 나중에 다시 눌러 보세요.' : 'paipancon에 출연자 정보가 없습니다.', color: 'warning' })
  } catch (e) { toast.add({ title: e instanceof Error ? e.message : String(e), color: 'error' }) } finally { dBusy.value = '' }
}
async function detailRefetch(g: Group) { dBusy.value = 'refetch'; try { await refetch(g) } finally { dBusy.value = '' } }
async function detailFetch(g: Group, site: string) { dBusy.value = site; await batchStart(site, [g.code!]); if (!batch.value?.running) dBusy.value = '' }
async function batchStart(site: string, codes: string[]) {
  const r = await fetch('/api/vault-batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ site, codes, target: cmdTarget.value === 'auto' ? null : cmdTarget.value }) }).catch(() => null)
  const d = await r?.json().catch(() => ({})) ?? {}
  if (!r?.ok) { toast.add({ title: d.error || '받기를 시작하지 못했습니다', color: 'error' }); return }
  toast.add({ title: `${SITE_NAME[site]}에서 받기 시작 · ${codes.length}개 (화면을 닫아도 계속됩니다)`, duration: 2500 })
  batch.value = d; void batchPoll()
}
function batchRun(site: string) {
  const codes = visible.value.filter(g => picked.value.has(g.key) && g.site === 'fc2').map(g => g.code!)
  if (!codes.length) { toast.add({ title: 'FC2 품번 작품을 고르세요', color: 'warning' }); return }
  void batchStart(site, codes)
}
// 고른 작품 작품 정보 재수집(서버 작업, 진행은 '작품 정보 가져오기' 자리)
async function refetchPicked() {
  const keys = visible.value.filter(g => picked.value.has(g.key)).map(g => g.key)
  const r = await fetch('/api/meta/refetch-many', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ keys }) }).catch(() => null)
  const d = await r?.json().catch(() => ({})) ?? {}
  if (!r?.ok) { toast.add({ title: d.error || '재수집을 시작하지 못했습니다', color: 'error' }); return }
  toast.add({ title: `작품 정보 재수집 시작 · ${keys.length}개 (화면을 닫아도 계속됩니다)`, duration: 2500 })
  selecting.value = false; picked.value = new Set(); void metaPoll()
}
async function batchStop() { batch.value = await fetch('/api/vault-batch/stop', { method: 'POST' }).then(r => r.json()).catch(() => batch.value) }
onMounted(batchPoll)
// 화면을 열어 둔 사이에 다른 곳에서 시작된 작업도 보이게 10초마다 확인
let idleTimer = 0
onMounted(() => { idleTimer = window.setInterval(() => { if (!scan.value?.running) void scanPoll(); if (!metaJob.value?.running) void metaPoll(); if (!batch.value?.running) void batchPoll() }, 10000) })
onUnmounted(() => { window.clearInterval(idleTimer); window.clearTimeout(batchTimer) })
// 보관함 항목의 supjav 주소(대표 주소 + 다른 주소)
function supjavUrls(g: Group): string[] {
  const it = g.info?.item
  return [...new Set([it?.url, ...(Array.isArray(it?.urls) ? it.urls : [])])].filter((u): u is string => typeof u === 'string' && /^https:\/\/supjav\.com\//.test(u))
}
async function refetch(g: Group) {
  toast.add({ title: `${g.code} 작품 정보를 다시 가져오는 중…`, duration: 1500 })
  const r = await fetch(`/api/meta/refetch/${encodeURIComponent(g.key)}`, { method: 'POST' }).catch(() => null)
  const d = await r?.json().catch(() => ({})) ?? {}
  if (!r?.ok) toast.add({ title: d.error === 'MetaTube를 먼저 켜세요.' ? '설정 › FC2 폴더 › 작품 정보(MetaTube)에서 설치하고 켜 주세요.' : d.error || '다시 가져오지 못했습니다', color: 'error' })
  else { toast.add({ title: d.missing ? `${g.code} 정보를 찾지 못했습니다${d.kept ? ' (기존 정보 그대로)' : ''}` : `${g.code} 작품 정보 갱신`, color: d.missing ? 'warning' : 'success', duration: 2000 }); await load() }
}
async function metaToggle() {
  const r = await fetch(metaJob.value?.running ? '/api/meta/stop' : '/api/meta/collect', { method: 'POST' })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) toast.add({ title: d.error === 'MetaTube를 먼저 켜세요.' ? '설정 › FC2 폴더 › 작품 정보(MetaTube)에서 설치하고 켜 주세요.' : d.error || `HTTP ${r.status}`, color: 'error' })
  else if (d.stopping) toast.add({ title: '지금 작품을 마치고 멈춥니다', duration: 1500 })
  const starting = r.ok && !d.stopping
  await metaPoll()
  if (starting && !metaJob.value?.running) metaDone() // 바로 끝남(가져올 것 없음 등)
}
// FC2 영상 폴더 스캔(설정의 [스캔]과 같음). 끝나면 목록 다시 읽기
const scan = ref<{ running: boolean; stop?: boolean; files: number; probed: number; probe_total: number; errors?: string[] } | null>(null)
let scanTimer = 0
async function scanPoll() {
  window.clearTimeout(scanTimer)
  const was = scan.value?.running
  try { const r = await fetch(`/api/fc2/summary${dq}`); if (r.ok) scan.value = (await r.json()).scan } catch { /* 무시 */ }
  if (scan.value?.running) scanTimer = window.setTimeout(scanPoll, 2000)
  else if (was) { void load(); void metaPoll(); const e = scan.value?.errors || []; toast.add(e.length ? { title: 'FC2 스캔 끝(알림 있음)', description: e.slice(0, 3).join(' · '), color: 'warning', duration: 4000 } : { title: `FC2 스캔 끝 · 파일 ${scan.value?.files ?? 0}개`, duration: 2000 }) }
}
async function startScan() {
  // 스캔 중이면 정지(지금 파일을 마치고 멈춤)
  if (scan.value?.running) { await fetch('/api/fc2/scan/stop', { method: 'POST' }); toast.add({ title: '스캔을 멈추는 중…', duration: 1500 }); return scanPoll() }
  const r = await fetch(`/api/fc2/scan${dq}`, { method: 'POST' })
  if (!r.ok && r.status !== 409) toast.add({ title: (await r.json().catch(() => ({}))).error || '스캔을 시작하지 못했습니다', color: 'error' })
  await scanPoll()
}
onMounted(scanPoll)
onMounted(metaPoll)
onUnmounted(() => { window.clearTimeout(metaTimer); window.clearTimeout(scanTimer) })

const groups = computed<Group[]>(() => {
  const map = new Map<string, Group>()
  for (const f of files.value) {
    const key = f.key ?? f.code ?? `${f.root}/${f.path}`
    let g = map.get(key)
    if (!g) {
      const i = f.code ? info.value[f.key ?? f.code] : undefined
      const fc2 = i?.fc2 && !i.fc2.hold ? i.fc2 : null
      const meta = i?.meta && !i.meta.missing && !i.meta.error ? i.meta : null
      g = { key, code: f.code, site: f.site ?? (f.code ? 'fc2' : null), files: [], info: i, size: 0, mtime: 0, title: fc2?.title || (i?.title && i.title !== f.code ? i.title : '') || name(f.path), thumb: ppThumb(fc2?.thumb) || i?.thumb || (meta?.edited?.includes('thumb') && meta.thumb ? meta.thumb : meta?.thumb || meta?.cover ? `/api/meta/cover/${encodeURIComponent(key)}` : ''), text: '' }
      g.text = [g.title, f.code, fc2?.seller?.name, ...(fc2?.sellerAlt || []).map(a => a.name), ...(fc2?.actors || []).map(a => a.name), ...(fc2?.tags || []), meta?.label, ...(meta?.actors || []), ...(meta?.genres || [])].filter(Boolean).join('\n').toLowerCase()
      map.set(key, g)
    }
    g.files.push(f); g.size += f.size; g.mtime = Math.max(g.mtime, f.mtime)
    g.text += '\n' + f.path.toLowerCase()
  }
  return [...map.values()].sort((a, b) => b.mtime - a.mtime)
})
const roots = computed(() => [{ value: 'all', label: '전체 폴더' }, ...[...new Set(files.value.map(f => f.root))].map(r => ({ value: r, label: r }))])
const KIND_TEST: Record<string, (f: File) => boolean> = { h264: f => f.vcodec === 'h264', hevc: f => f.vcodec === 'hevc', av1: f => f.vcodec === 'av1', mp4: f => f.ext === 'mp4', mkv: f => f.ext === 'mkv', other: f => !/\.(mp4|mkv|m4v)$/i.test(f.path), iphone: iphoneBad, noprobe: f => !f.vcodec }
const KIND_LABELS: [string, string][] = [['h264', 'H.264'], ['hevc', 'HEVC'], ['av1', 'AV1'], ['mp4', 'MP4'], ['mkv', 'MKV'], ['other', 'AVI·WMV 등'], ['iphone', 'iPhone 재생 주의'], ['noprobe', '코덱 정보 없음']]
// DB 정보 없음: 품번 있고 가져온 정보(FC2=fc2, 그 밖=MetaTube)가 없거나 못 찾음, 또는 썸네일 없음
// 편집에서 정한 'DB 정보 채워짐'(filled)이 있으면 그것대로
const filledOf = (g: Group) => (g.site === 'fc2' ? g.info?.fc2 : g.info?.meta)?.filled
// 목록을 다시 읽으면 열린 상세 창도 같은 품번의 새 정보로
watch(() => groups.value, gs => { const d = detail.value; if (d) { const id = d.info?.item?.id; const n = gs.find(g => g.key === d.key) || (id ? gs.find(g => g.info?.item?.id === id) : undefined); if (n && n !== d) detail.value = n } })
const noDb = (g: Group) => !!g.code && (typeof filledOf(g) === 'boolean' ? !filledOf(g) : !g.thumb || (g.site === 'fc2' ? !g.info?.fc2 || !!g.info.fc2.hold : !g.info?.meta || !!g.info.meta.missing || !!g.info.meta.error))
// FC2HUB에서 받음: 주소 기록 또는 정보 출처 javten
const fromHub = (g: Group) => { const f = g.info?.fc2; return !!f && (!!f.javtenUrl || f.source === 'javten' || f.filledFrom === 'javten') }
// paipancon에서 받음: 정보 출처·빈 칸 출처
const ppHidden = (g: Group) => !!g.info?.fc2?.actorsHidden && !g.info.fc2.actors?.length
const fromPp = (g: Group) => { const f = g.info?.fc2; return !!f && (f.source === 'paipancon' || !!f.filledFrom?.includes('paipancon')) }
const counts = computed(() => ({ all: groups.value.length, fav: groups.value.filter(favOf).length, coded: groups.value.filter(g => g.code).length, nocode: groups.value.filter(g => !g.code).length, noinfo: groups.value.filter(noDb).length, fc2hub: groups.value.filter(fromHub).length, pp: groups.value.filter(fromPp).length, pphide: groups.value.filter(ppHidden).length, seen: groups.value.filter(g => watch_.value[g.key]).length, unseen: groups.value.filter(g => !watch_.value[g.key]).length,
  ...Object.fromEntries(Object.entries(KIND_TEST).map(([k, t]) => [k, groups.value.filter(g => g.files.some(t)).length])) } as Record<string, number>))
const kinds = computed(() => [
  { value: 'all', label: '전체', n: counts.value.all }, { value: 'coded', label: '품번 있음', n: counts.value.coded },
  { value: 'nocode', label: '품번 없음', n: counts.value.nocode }, { value: 'noinfo', label: 'DB 정보 없음', n: counts.value.noinfo }, { value: 'fc2hub', label: 'FC2HUB에서 받음', n: counts.value.fc2hub }, { value: 'pp', label: 'paipancon에서 받음', n: counts.value.pp }, { value: 'pphide', label: 'paipancon 출연자 가려짐', n: counts.value.pphide },
  { value: 'fav', label: '♥ 즐겨찾기 포함', n: counts.value.fav },
  { value: 'seen', label: '본 것', n: counts.value.seen }, { value: 'unseen', label: '안 본 것', n: counts.value.unseen },
  ...KIND_LABELS.map(([value, label]) => ({ value, label, n: counts.value[value] })),
].map(k => ({ value: k.value, label: k.label, suffix: k.n.toLocaleString() })))
// 사이트(서버 site_of): 품번 표시·필터
const SITE_LABEL: Record<string, string> = { fc2: 'FC2', '10musume': '10musume', '1pondo': '1pondo', pacopacomama: 'pacopacomama', caribbeancom: 'Caribbeancom', caribbeancompr: 'CaribbeancomPR', heyzo: 'HEYZO', tokyohot: 'Tokyo-Hot', jav: '일반' }
const codeLabel = (g: Group) => g.site === 'fc2' ? `FC2-PPV-${g.code}` : g.code || ''
const site = ref(localStorage.getItem(FP + 'site') || 'all')
watch([q, root, kind, site], ([a, b, c, d]) => { localStorage.setItem(FP + 'q', a); localStorage.setItem(FP + 'root', b); localStorage.setItem(FP + 'kind', c); localStorage.setItem(FP + 'site', d) })
const sites = computed(() => [{ value: 'all', label: '전체 사이트' }, ...[...new Set(groups.value.map(g => g.site).filter(Boolean) as string[])].map(s => ({ value: s, label: `${SITE_LABEL[s] || s} ${groups.value.filter(g => g.site === s).length}` }))])
const cardTags = (g: Group) => fcOf(g).tags
const fcOf = (g: Group) => facetOf(g.info?.fc2, g.info?.meta, g.site === 'fc2')
const SORTS = [{ value: 'mtime', label: '받은 날짜순' }, { value: 'date', label: '판매일순' }, { value: 'code', label: '품번순' }, { value: 'title', label: '제목순' }, { value: 'rating', label: '별점순' }, { value: 'watched', label: '본 횟수순' }, { value: 'last', label: '최근 본 순' }]
const sort = ref(SORTS.some(s => s.value === localStorage.getItem('fc2-sort')) ? localStorage.getItem('fc2-sort')! : 'mtime')
watch(sort, v => { localStorage.setItem('fc2-sort', v) })
const saleDay = (g: Group) => String((g.info?.fc2 && !g.info.fc2.hold && (g.info.fc2 as any).date) || (g.info?.meta && !g.info.meta.missing && g.info.meta.date) || '').replace(/\//g, '-')
const byText = (a: string, b: string) => !a ? (b ? 1 : 0) : !b ? -1 : a.localeCompare(b, 'ja', { numeric: true })
const SORT_FN: Record<string, (a: Group, b: Group) => number> = {
  date: (a, b) => { const x = saleDay(a), y = saleDay(b); return (!x !== !y ? (x ? -1 : 1) : y.localeCompare(x)) || b.mtime - a.mtime },
  code: (a, b) => byText(a.code || '', b.code || ''),
  title: (a, b) => byText(a.title, b.title),
  rating: (a, b) => (ratingOf(b) ?? -1) - (ratingOf(a) ?? -1) || b.mtime - a.mtime,
  watched: (a, b) => (watch_.value[b.key]?.count || 0) - (watch_.value[a.key]?.count || 0) || b.mtime - a.mtime,
  last: (a, b) => (watch_.value[b.key]?.last || 0) - (watch_.value[a.key]?.last || 0) || b.mtime - a.mtime,
}
const visible = computed(() => { const r = base.value.filter(g => facetOk(fcOf(g), facet.value) && ratingOk(ratingOf(g), minRating.value)); return SORT_FN[sort.value] ? [...r].sort(SORT_FN[sort.value]) : r })
const facetList = computed(() => base.value.map(fcOf))
const base = computed(() => {
  const s = q.value.trim().toLowerCase()
  return groups.value.filter(g => (root.value === 'all' || g.files.some(f => f.root === root.value)) && (site.value === 'all' || g.site === site.value)
    && (kind.value === 'all' || (kind.value === 'coded' ? !!g.code : kind.value === 'nocode' ? !g.code : kind.value === 'seen' ? !!watch_.value[g.key] : kind.value === 'unseen' ? !watch_.value[g.key] : kind.value === 'fav' ? favOf(g) : kind.value === 'fc2hub' ? fromHub(g) : kind.value === 'pp' ? fromPp(g) : kind.value === 'pphide' ? ppHidden(g) : KIND_TEST[kind.value] ? g.files.some(KIND_TEST[kind.value]) : noDb(g)))
    && (!s || g.text.includes(s)))
})
// 최저 별점(docs/rating-filter-plan.md)
const minRating = ref(loadMin('fc2-min-rating'))
watch(minRating, v => { localStorage.setItem('fc2-min-rating', v) })
const pageCount = computed(() => Math.max(1, Math.ceil(visible.value.length / pageSize.value)))
const pageItems = computed(() => visible.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const savePage = () => localStorage.setItem(PKEY, JSON.stringify({ page: page.value, sig: pageSig }))
const sig = computed(() => JSON.stringify([q.value, root.value, site.value, kind.value, facet.value, sort.value, minRating.value, pageSize.value]))
watch(sig, n => { if (n !== pageSig) { if (pageSig) page.value = 1; pageSig = n; savePage() } }, { immediate: true })
watch(pageCount, n => { if (groups.value.length && page.value > n) page.value = n })
watch(pageSize, v => localStorage.setItem('fc2-page-size', String(v)))
watch(page, () => { savePage(); const el = listTop.value; if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' }) })
// 상세창 이전·다음: 필터·정렬된 목록 전체를 차례로, 닫으면 그 작품이 있는 페이지로
const dIndex = computed(() => detail.value ? visible.value.findIndex(g => g.key === detail.value!.key) : -1)
const dBody = ref<HTMLElement>()
function step(d: number) {
  if (!detail.value || dBusy.value || editorOpen.value || playing.value) return
  const g = visible.value[dIndex.value + d]; if (!g) return
  detail.value = g
  const n = visible.value[dIndex.value + d]; if (n?.thumb) new Image().src = bust(n.thumb)
  const box = dBody.value?.closest('[data-slot="body"]') as HTMLElement | null | undefined; if (!box) return
  if (localStorage.getItem('fc2-detail-scroll') !== 'keep') { box.scrollTo({ top: 0 }); return }
  const top = box.scrollTop, bottom = top > 0 && top + box.clientHeight >= box.scrollHeight - 4
  stick = bottom; nextTick(() => { box.scrollTop = bottom ? box.scrollHeight : top })
}
// 맨 아래 유지: 썸네일이 늦게 뜨면 높이가 바뀌므로 한 번 더 맞춤
let stick = false
function onThumb() { if (!stick) return; stick = false; const box = dBody.value?.closest('[data-slot="body"]') as HTMLElement | null | undefined; if (box) box.scrollTop = box.scrollHeight
}
function closeDetail() { const i = dIndex.value; detail.value = undefined; if (i >= 0) page.value = Math.floor(i / pageSize.value) + 1 }
function onKey(e: KeyboardEvent) { if (!detail.value) return; const d = keyStep(e); if (d) { e.preventDefault(); step(d) } }
let touch: { x: number; y: number } | null = null
function tStart(e: TouchEvent) { touch = e.touches.length === 1 && !swipeBlocked(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }
function tEnd(e: TouchEvent) { if (!touch) return; const t = e.changedTouches[0]; const d = swipeStep(t.clientX - touch.x, t.clientY - touch.y); touch = null; if (d) step(d) }
const mq = window.matchMedia('(max-width: 639px)'); const onMq = () => { mobile.value = mq.matches }
onMounted(() => { window.addEventListener('keydown', onKey); mq.addEventListener('change', onMq) })
onUnmounted(() => { window.removeEventListener('keydown', onKey); mq.removeEventListener('change', onMq) })
const minRatingItems = computed(() => { const r = base.value.filter(g => facetOk(fcOf(g), facet.value)); return MIN_RATINGS.map(o => ({ ...o, suffix: r.filter(g => ratingOk(ratingOf(g), o.value)).length.toLocaleString() })) })
// 필터 모두 해제(정렬·보기 방식은 그대로)
function resetFilters() { q.value = ''; root.value = 'all'; site.value = 'all'; kind.value = 'all'; minRating.value = 'all'; facet.value = emptyFacet() }
// 보던 상세창 기억: 열려 있으면 그 작품 키, 닫으면 지움 → 목록을 처음 읽으면 다시 엶
const DKEY = FP + 'detail'
watch(detail, d => { if (d) localStorage.setItem(DKEY, d.key); else localStorage.removeItem(DKEY) })
const stopRestore = watch(groups, gs => { if (!gs.length) return; stopRestore(); const k = localStorage.getItem(DKEY); const g = k ? visible.value.find(x => x.key === k) : undefined; if (g && !detail.value) detail.value = g })
const activeFilters = computed(() => [root.value, site.value, kind.value, minRating.value].filter(v => v !== 'all').length + Object.values(facet.value).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0))
</script>

<template>
  <section class="fc2-library" aria-label="FC2 영상">
    <div class="fc2-bar">
      <UInput v-model="q" type="search" placeholder="제목·품번·출연자·판매자·태그·파일명" class="flex-1 min-w-48" aria-label="FC2 검색" />
      <UButton variant="soft" :color="scan?.running ? 'error' : 'neutral'" :icon="scan?.running ? 'i-lucide-square' : 'i-lucide-folder-sync'" :disabled="!!scan?.stop" @click="startScan">{{ scan?.running ? (scan.stop ? '멈추는 중…' : `정지 (${scan.probe_total ? `코덱 ${scan.probed}/${scan.probe_total}` : `${scan.files}개`})`) : (dbOnly ? 'DB 스캔' : 'FC2 스캔') }}</UButton>
      <UButton variant="soft" :color="metaJob?.running ? 'error' : 'neutral'" :icon="metaJob?.running ? 'i-lucide-square' : 'i-lucide-refresh-cw'" @click="metaToggle">{{ metaJob?.running ? `정지 (${metaJob.done}/${metaJob.total})` : '작품 정보 가져오기' }}</UButton>
      <UButton variant="soft" color="neutral" icon="i-lucide-refresh-cw" :loading="loading" @click="load()">새로고침</UButton>
      <span v-if="layout === 'grid'" class="grid-size" role="group" aria-label="카드 크기"><UButton size="xs" :variant="gridSmall ? 'outline' : 'solid'" color="neutral" @click="gridSmall = false">크게</UButton><UButton size="xs" :variant="gridSmall ? 'solid' : 'outline'" color="neutral" @click="gridSmall = true">작게</UButton></span>
      <ViewToggle v-model="layout" label="FC2 보기 방식" />
    </div>
    <FilterFold storage-key="fc2-filter-open" :active="activeFilters">
      <div class="fc2-bar">
        <UButton v-if="activeFilters || q" size="sm" variant="soft" color="neutral" icon="i-lucide-rotate-ccw" @click="resetFilters">필터 모두 해제</UButton>
        <USelect v-model="root" :items="roots" class="w-36" aria-label="폴더" />
        <USelect v-if="sites.length > 2" v-model="site" :items="sites" class="w-40" aria-label="사이트" />
        <USelect v-model="sort" :items="SORTS" class="w-36" aria-label="정렬" />
        <USelect v-model="minRating" :items="minRatingItems" class="w-36" aria-label="최저 별점">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        </USelect>
        <USelect v-model="kind" :items="kinds" class="w-40" aria-label="종류">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        </USelect>
      </div>
      <USwitch v-model="titleCode" size="sm" label="제목 앞 품번" />
      <FacetBar v-model="facet" :list="facetList" :storage-key="dbOnly ? 'fc2db-facet' : 'fc2-facet'" :favorites="favs" @fav="setFav" />
    </FilterFold>
    <div class="fc2-bar">
      <UButton size="sm" icon="i-lucide-list-checks" color="neutral" :variant="selecting ? 'solid' : 'soft'" :disabled="!!batch?.running" @click="selecting = !selecting; picked = new Set()">{{ selecting ? `${picked.size}개 선택` : '선택' }}</UButton>
      <template v-if="selecting">
        <UButton size="sm" variant="soft" color="neutral" :disabled="!!batch?.running" @click="picked = new Set(visible.filter(pickable).map(g => g.key))">전체 선택 ({{ visible.filter(pickable).length }})</UButton>
        <UButton size="sm" variant="soft" color="neutral" :disabled="!!batch?.running || !picked.size" @click="picked = new Set()">해제</UButton>
        <template v-if="!batch?.running">
          <UButton size="sm" icon="i-lucide-download" :disabled="!picked.size" @click="batchRun('supjav')">supjav에서 받기</UButton>
          <UButton size="sm" icon="i-lucide-download" :disabled="!picked.size" @click="batchRun('javten')">FC2HUB에서 받기</UButton>
          <UButton size="sm" icon="i-lucide-refresh-cw" :disabled="!picked.size || !!metaJob?.running" @click="refetchPicked">작품 정보 재수집</UButton>
        </template>
      </template>
      <UButton v-if="batch?.running" size="sm" color="error" icon="i-lucide-square" :disabled="batch.stop" @click="batchStop">{{ batch.stop ? '멈추는 중…' : `정지 (${SITE_NAME[batch.site]} ${batch.done}/${batch.total} · 받음 ${batch.ok} · 없음 ${batch.missing} · 실패 ${batch.error})` }}</UButton>
      <USelect v-model="cmdTarget" :items="targetItems" class="w-48 ml-auto" aria-label="수집 PC" @update:open="(o: boolean) => o && loadClients()" />
    </div>
    <p ref="listTop" class="auth-help flex flex-wrap items-center gap-2"><span>{{ visible.length.toLocaleString() }}개<template v-if="pageCount > 1"> ({{ ((page - 1) * pageSize + 1).toLocaleString() }}~{{ Math.min(page * pageSize, visible.length).toLocaleString() }})</template> · 파일 {{ files.length.toLocaleString() }}개 · 폴더 설정은 설정 › FC2</span><USelect v-model="pageSize" :items="PAGE_SIZES" size="xs" class="w-24 ml-auto" aria-label="한 페이지 개수" /></p>
    <div v-if="pageCount > 1" class="fc2-pager"><UPagination v-model:page="page" :total="visible.length" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
    <p v-if="error" role="alert" class="auth-help">{{ error }}</p>
    <p v-else-if="!loading && !files.length" class="empty">스캔한 FC2 파일이 없습니다. 설정 › FC2에서 폴더를 추가하고 스캔하세요.</p>
    <ul :class="layout === 'grid' ? ['fc2-grid', { small: gridSmall }] : 'fc2-list'">
      <li v-for="g in pageItems" :key="g.key" class="fc2-item">
        <div class="fc2-row">
          <button type="button" class="fc2-open" :class="{ picked: selecting && picked.has(g.key) }" data-pull-surface @click="openCard(g)">
            <span class="thumb-col">
              <img v-if="g.thumb" :src="bust(g.thumb)" alt="" loading="lazy" draggable="false" referrerpolicy="no-referrer" />
              <span v-else class="no-thumb" aria-hidden="true">FC2</span>
              <span v-if="ratingOf(g) != null || favOf(g)" class="thumb-rating"><span><template v-if="ratingOf(g) != null">★{{ ratingOf(g) }}</template><b v-if="favOf(g)" class="fav-mark" title="즐겨찾기">♥</b></span></span>
            </span>
            <span class="fc2-text">
              <span class="title-row"><UIcon v-if="selecting && pickable(g)" :name="picked.has(g.key) ? 'i-lucide-circle-check' : 'i-lucide-circle'" class="pick-mark" /><b><UIcon v-if="watch_[g.key]" name="i-lucide-check-check" class="seen" :title="`${watch_[g.key].count}회 봄`" />{{ shown(g) }}</b><UBadge v-if="dbOnly && inLib.has(g.key)" size="sm" variant="soft" color="success" class="flex-none">라이브러리에 있음</UBadge><span v-if="ratingOf(g) != null" class="rating">★{{ ratingOf(g) }}</span></span>
              <small>
                <span v-if="g.code" class="code-badge" title="눌러서 품번 복사" @click.stop="copy(codeLabel(g), '품번')">{{ codeLabel(g) }}</span><UBadge v-else color="warning" variant="subtle" size="sm">품번 없음</UBadge>
                · {{ g.files[0].root }}<template v-if="g.files.length > 1"> · 파일 {{ g.files.length }}개</template> · {{ size(g.size) }} · {{ day(g.mtime) }}<template v-if="watch_[g.key]"> · {{ watch_[g.key].count }}회 봄</template>
              </small>
              <small v-if="g.files[0].vcodec">{{ fmt(g.files[0]) }}<UBadge v-if="g.files.some(iphoneBad)" color="warning" variant="subtle" size="sm" class="ml-1">iPhone 주의</UBadge>
              </small>
              <small v-if="g.info?.fc2?.seller || actorsOf(g).length" class="people">
                <span v-if="g.info?.fc2?.seller" class="seller">판매자 {{ g.info.fc2.seller.name }}</span>
                <span v-if="actorsOf(g).length" class="actors"><UIcon name="i-lucide-user" /><span v-for="a in actorsOf(g).slice(0, 4)" :key="a" class="actor" title="이 출연자로 거르기" @click.stop="addFacet('actors', a)">{{ a }}<template v-if="favActor(a)">♥</template></span><span v-if="actorsOf(g).length > 4" class="more">외 {{ actorsOf(g).length - 4 }}명</span></span>
              </small>
              <small v-if="cardTags(g).length" class="tags">{{ cardTags(g).slice(0, 6).join(' · ') }}</small>
            </span>
          </button>
          <UDropdownMenu :items="menu(g)" :content="{ align: 'end' }">
            <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" aria-label="항목 메뉴" class="fc2-menu" />
          </UDropdownMenu>
        </div>
      </li>
    </ul>
    <div v-if="pageCount > 1" class="fc2-pager"><UPagination v-model:page="page" :total="visible.length" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
    <UModal :open="!!detail" :title="shown(detail)" :fullscreen="mobile" :ui="{ title: 'pe-10' }" @update:open="v => { if (!v) closeDetail() }">
      <template #body>
        <div v-if="detail" ref="dBody" class="fc2-detail" @touchstart.passive="tStart" @touchend="tEnd">
          <div class="detail-nav"><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-chevron-left" aria-label="이전 작품" :disabled="dIndex <= 0 || !!dBusy" @click="step(-1)" /><span class="text-sm text-muted">{{ dIndex + 1 }} / {{ visible.length.toLocaleString() }}</span><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-chevron-right" aria-label="다음 작품" :disabled="dIndex < 0 || dIndex >= visible.length - 1 || !!dBusy" @click="step(1)" /></div>
          <img v-if="detail.thumb" :src="bust(detail.thumb)" alt="" referrerpolicy="no-referrer" @load="onThumb" />
          <div class="play-row">
            <UButton v-if="detail.files.length === 1" icon="i-lucide-play" @click="play(detail, detail.files[0])">재생</UButton>
            <template v-else><span class="text-muted">재생</span><UButton v-for="p in parts(detail)" :key="p.file.id" icon="i-lucide-play" :title="name(p.file.path)" @click="play(detail, p.file)">{{ p.label }}</UButton></template>
          </div>
          <dl>
            <template v-if="detail.code"><dt>품번</dt><dd>{{ codeLabel(detail) }} <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-copy" aria-label="품번 복사" @click="copy(detail.code, '품번')" /></dd></template>
            <template v-if="detail.info?.item"><dt>별점</dt><dd><StarRating :model-value="ratingOf(detail)" label="별점" @update:model-value="v => rate(detail, v)" /></dd></template>
            <template v-if="watch_[detail.key]"><dt>본 횟수</dt><dd>{{ watch_[detail.key].count }}회 · 마지막 {{ new Date(watch_[detail.key].last).toLocaleString() }}</dd></template>
            <template v-else><dt>본 횟수</dt><dd>안 봄</dd></template>
            <template v-for="r in rows" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></template>
            <template v-if="detail.info?.fc2?.seller"><dt>판매자</dt><dd class="tag-list"><UButton v-for="n in [detail.info.fc2.seller.name, ...(detail.info.fc2.sellerAlt || []).map(a => a.name)]" :key="n" size="xs" v-bind="sb(detail, 'seller', n)" @contextmenu.prevent="srcToast(detail, 'seller', n)" @click="addFacet('sellers', n)"><span v-for="(c, i) in dots(detail, 'seller', n)" :key="i" class="src-dot" :style="{ background: c }" />{{ n }}</UButton><span v-if="detail.info.fc2.sellerAlt?.length" class="text-xs text-muted">(첫 이름이 대표, 나머지는 다른 출처 이름)</span></dd></template>
            <template v-if="detail.info?.fc2?.actors?.length"><dt>출연자</dt><dd><UButton v-for="a in detail.info.fc2.actors" :key="a.name" size="xs" v-bind="sb(detail, 'actors', a.name)" @contextmenu.prevent="srcToast(detail, 'actors', a.name)" @click="addFacet('actors', a.name)"><span v-for="(c, i) in dots(detail, 'actors', a.name)" :key="i" class="src-dot" :style="{ background: c }" />{{ a.name }}</UButton></dd></template>
            <template v-else-if="detail.info?.fc2?.actorsHidden"><dt>출연자</dt><dd class="flex flex-wrap items-center gap-2"><span class="text-sm text-warning">paipancon에서 가려져 아직 못 읽음</span><UButton size="xs" variant="soft" icon="i-lucide-refresh-cw" :loading="dBusy === 'pp'" :disabled="!!dBusy" @click="ppActors(detail)">paipancon에서 다시 불러오기</UButton></dd></template>
            <template v-if="detail.info?.fc2?.tags?.length"><dt>태그</dt><dd class="tag-list"><UButton v-for="t in detail.info.fc2.tags" :key="t" size="xs" v-bind="sb(detail, 'tags', t, 'soft')" @contextmenu.prevent="srcToast(detail, 'tags', t)" @click="addFacet('tags', t)"><span v-for="(c, i) in dots(detail, 'tags', t)" :key="i" class="src-dot" :style="{ background: c }" />{{ t }}</UButton></dd></template>
            <template v-if="detail.site !== 'fc2'">
              <template v-for="m in [detail.info?.meta]" :key="'m'">
                <template v-if="m && !m.missing && !m.error">
                  <template v-if="m.label"><dt>레이블</dt><dd><UButton size="xs" variant="link" @click="addFacet('labels', m.label)">{{ m.label }}</UButton><span v-if="m.maker && m.maker !== m.label" class="text-muted"> ({{ m.maker }})</span></dd></template>
                  <template v-if="m.maker && !m.label"><dt>메이커</dt><dd>{{ m.maker }}</dd></template>
                  <template v-if="m.mosaic"><dt>모자이크</dt><dd>{{ m.mosaic }}</dd></template>
                  <template v-if="m.makerCodes?.length"><dt>판매원 품번</dt><dd>{{ m.makerCodes.map(x => x.site ? `${x.code} (${x.site})` : x.code).join(', ') }}</dd></template>
                  <template v-if="m.series"><dt>시리즈</dt><dd>{{ m.series }}</dd></template>
                  <template v-if="m.date"><dt>판매일</dt><dd>{{ m.date }}</dd></template>
                  <template v-if="m.duration"><dt>수록 시간</dt><dd>{{ fmtDuration(m.duration) }}</dd></template>
                  <template v-if="m.actors?.length"><dt>출연자</dt><dd><UButton v-for="a in m.actors" :key="a" size="xs" variant="link" @click="addFacet('actors', a)">{{ a }}</UButton></dd></template>
                  <template v-if="m.genres?.length"><dt>태그</dt><dd class="tag-list"><UButton v-for="t in m.genres" :key="t" size="xs" variant="soft" color="neutral" @click="addFacet('tags', t)">{{ t }}</UButton></dd></template>
                  <template v-if="m.provider"><dt>정보 출처</dt><dd>{{ m.provider }} (MetaTube)</dd></template>
                  <template v-if="m.homepage && /^https?:\/\//.test(m.homepage)"><dt>주소</dt><dd><a :href="m.homepage" target="_blank" rel="noreferrer noopener">{{ m.provider }}</a></dd></template>
                </template>
                <template v-else-if="m?.missing"><dt>작품 정보</dt><dd>찾지 못함 (7일 뒤 다시 시도)</dd></template>
                <template v-else-if="m?.error"><dt>작품 정보</dt><dd>가져오기 실패: {{ m.error }}</dd></template>
                <template v-else-if="detail.code"><dt>작품 정보</dt><dd>아직 안 가져옴 (설정 › FC2 폴더 › MetaTube)</dd></template>
              </template>
            </template>
            <template v-if="detail.info?.fc2?.hold"><dt>FC2 정보</dt><dd>보류 (fc2db·FC2 모두 없음)</dd></template>
            <template v-else-if="detail.code && detail.site === 'fc2' && !detail.info?.fc2"><dt>FC2 정보</dt><dd>아직 수집 안 함 (확장 FC2 정보 수집)</dd></template>
            <template v-if="detail.code && detail.site === 'fc2'"><dt>주소</dt><dd><a :href="fc2db(detail.code)" target="_blank" rel="noreferrer noopener">FC2DB</a> · <a :href="fc2page(detail.code)" target="_blank" rel="noreferrer noopener">FC2</a> · <a :href="ppPage(detail.code)" target="_blank" rel="noreferrer noopener">paipancon 새창에서 열기 ↗</a></dd></template>
            <template v-if="detail.info?.fc2"><dt>출처 색</dt><dd class="flex flex-wrap items-center gap-1 text-xs"><UBadge v-for="(c, k) in SRC_COLOR" :key="k" size="sm" variant="soft" :color="(c.color as any)">{{ c.label }}</UBadge><UBadge size="sm" variant="outline" color="neutral">직접 넣음</UBadge><span class="text-muted">· 점 = 그 이름을 준 출처(여럿일 때)</span></dd></template>
            <template v-if="detail.info?.fc2?.javtenUrl"><dt>FC2HUB</dt><dd><a :href="detail.info.fc2.javtenUrl" target="_blank" rel="noreferrer noopener" :title="detail.info.fc2.javtenUrl">새 탭에서 열기</a></dd></template>
            <template v-if="supjavUrls(detail).length"><dt>supjav</dt><dd><a v-for="(u, ui) in supjavUrls(detail)" :key="u" :href="u" target="_blank" rel="noreferrer noopener" :title="u" class="mr-3">{{ supjavUrls(detail).length > 1 ? `열기 ${ui + 1}` : '새 탭에서 열기' }}</a></dd></template>
            <dt>파일</dt><dd><div v-for="f in detail.files" :key="f.root + f.path" class="file-line"><span class="text-muted">{{ f.root }}</span> {{ f.path }} · {{ size(f.size) }} · {{ day(f.mtime) }}<template v-if="f.vcodec"> · {{ fmt(f) }}</template><UBadge v-if="iphoneBad(f)" color="warning" variant="subtle" size="sm" class="ml-1">iPhone 재생 주의(HEVC 변환 필요)</UBadge></div></dd>
          </dl>
          <div v-if="detail.code" class="flex flex-wrap gap-2">
            <UButton size="sm" variant="soft" icon="i-lucide-refresh-cw" :loading="dBusy === 'refetch'" :disabled="!!dBusy && dBusy !== 'refetch'" @click="detailRefetch(detail)">{{ dBusy === 'refetch' ? '가져오는 중…' : '작품 정보 재수집' }}</UButton>
            <template v-if="detail.site === 'fc2'">
              <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="dBusy === 'javten'" :disabled="(!!dBusy && dBusy !== 'javten') || (!!batch?.running && dBusy !== 'javten')" @click="detailFetch(detail, 'javten')">{{ dBusy === 'javten' ? '가져오는 중…' : 'FC2HUB에서 받기' }}</UButton>
              <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="dBusy === 'supjav'" :disabled="(!!dBusy && dBusy !== 'supjav') || (!!batch?.running && dBusy !== 'supjav')" @click="detailFetch(detail, 'supjav')">{{ dBusy === 'supjav' ? '가져오는 중…' : 'supjav에서 받기' }}</UButton>
            </template>
          </div>
          <UButton v-if="detail.info?.item" icon="i-lucide-pencil" variant="soft" class="justify-self-start" @click="editorOpen = true">편집</UButton>
        </div>
      </template>
    </UModal>
    <ItemEditor v-model:open="editorOpen" :item="detail?.info?.item || null" :busy="saving" :suggest="suggest" :img-src="ppThumb" @save="saveItem" />
    <UModal :open="!!playing" :title="playing ? name(playing.path) : ''" :ui="{ content: 'sm:max-w-5xl', title: 'pe-10' }" @update:open="v => { if (!v) playing = undefined }">
      <template #body><Fc2Player v-if="playing" :id="playing.id" :name="name(playing.path)" @watched="onWatched" />
        <div v-if="playingGroup?.info?.item" class="player-rating"><StarRating :model-value="ratingOf(playingGroup)" label="별점" @update:model-value="v => rate(playingGroup, v)" /></div></template>
    </UModal>
  </section>
</template>

<style scoped>
.fc2-library{display:grid;gap:10px}
.rating{color:#f5b301;font-variant-numeric:tabular-nums}
.title-row{display:flex;gap:6px;align-items:baseline;min-width:0}
.title-row b{min-width:0}
.title-row .rating{flex:none;font-size:.85rem}
.thumb-col{display:flex;flex-direction:column;align-items:center;gap:3px;flex:none}.title-row .rating{display:none}.fc2-list .thumb-rating span{font-size:.95rem;padding:0;background:none}
.fav-mark{color:#f43f5e;margin-left:7px}.thumb-rating span>.fav-mark:first-child{margin-left:0}
.fc2-grid .title-row .rating{display:none}
.fc2-grid .thumb-col{display:block;position:relative}.fc2-grid .thumb-col img{display:block}.fc2-grid .thumb-rating{display:flex;position:absolute;left:0;top:0;width:100%;height:100%;align-items:flex-end;padding:6px;pointer-events:none}
.thumb-rating span{padding:1px 6px;border-radius:6px;background:rgb(0 0 0 / .65);color:#f5b301;font-size:.95rem;font-weight:600;font-variant-numeric:tabular-nums}
.player-rating{display:flex;justify-content:center;margin-top:10px}
.fc2-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fc2-list,.fc2-grid{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.fc2-grid{grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}@media (min-width:640px){.fc2-grid:not(.small){grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}}.grid-size{display:none;gap:4px}@media (min-width:640px){.grid-size{display:inline-flex}}
.fc2-row{display:flex;gap:4px;padding:6px;border-radius:10px;background:var(--ui-bg-elevated);align-items:center;position:relative}
.fc2-detail dd a{color:var(--ui-primary)}
.fc2-detail dd a:hover{text-decoration:underline}
.fc2-detail dd a::after{content:' ↗';font-size:.8em}
.fc2-open{display:flex;gap:10px;flex:1;min-width:0;text-align:left;align-items:center}
.fc2-open.picked{outline:2px solid var(--ui-primary);outline-offset:2px;border-radius:8px}
.pick-mark{flex:none;color:var(--ui-primary);margin-right:4px}
.fc2-grid .fc2-row{padding:0;overflow:hidden;align-items:stretch}
.fc2-grid .fc2-open{flex-direction:column;align-items:stretch;gap:6px;padding-bottom:8px}
.fc2-grid .fc2-open img,.fc2-grid .no-thumb{width:100%;height:auto;aspect-ratio:16/9;border-radius:0}
.fc2-grid .fc2-text{padding:0 8px}
.fc2-grid .fc2-text b{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.fc2-grid .fc2-menu{position:absolute;top:4px;right:4px;background:rgb(0 0 0 / .55)}
.fc2-detail{display:grid;gap:10px}
.fc2-detail img{width:100%;border-radius:8px}
.fc2-detail dl{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:.9rem}
.fc2-detail dt{color:var(--ui-text-muted)}
.fc2-detail dd{margin:0;word-break:break-all}
.tag-list{display:flex;flex-wrap:wrap;gap:4px}
.file-line{font-size:.85rem}
.play-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.seen{color:var(--ui-text-muted);margin-right:4px;vertical-align:-2px}
.fc2-row img,.no-thumb{width:96px;height:54px;object-fit:cover;border-radius:6px;flex:none;background:var(--ui-bg-accented);display:grid;place-items:center;font-size:.75rem;color:var(--ui-text-muted)}
.fc2-text{display:grid;gap:2px;min-width:0}
.fc2-text b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc2-text small{color:var(--ui-text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.code-badge{display:inline-block;padding:0 6px;margin-right:2px;border-radius:5px;background:color-mix(in oklab,var(--ui-primary) 18%,transparent);color:var(--ui-primary);font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.02em;cursor:copy}
.fc2-pager{display:flex;justify-content:center;margin:8px 0}.detail-nav{display:flex;align-items:center;justify-content:center;gap:12px}
.people{display:flex;align-items:center;gap:10px}.people .seller{flex-shrink:0;max-width:40%;overflow:hidden;text-overflow:ellipsis}
.actors{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;color:#f472b6;font-weight:700}.actors .actor{cursor:pointer;white-space:nowrap}.actors .actor:hover{text-decoration:underline}.actors .more{color:var(--ui-text-muted);font-weight:400;white-space:nowrap}
.src-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: -2px; }
</style>
