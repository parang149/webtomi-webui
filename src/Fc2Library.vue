<script setup lang="ts">
import JobProgress, { type JobState } from './JobProgress.vue'
import SortSelect from './SortSelect.vue'
// 라이브러리 › FC2 (docs/fc2-files-plan.md): 스캔한 영상 파일을 품번별로. 재생은 다음 단계.
import { onLive } from './live'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { sendToTrash } from './trash-client'
import TrashModeSwitch from './TrashModeSwitch.vue'
import ViewToggle from './ViewToggle.vue'
import FilterFold from './FilterFold.vue'
import { MIN_RATINGS, ratingOk, loadMin } from './rating-filter'
import ActorDetail from './ActorDetail.vue'
import Fc2Detail from './Fc2Detail.vue'
import { buildGroups, copyText, fetchLib, refetchOne, shownTitle, type File, type Group, type Info, type LibData } from './fc2-groups'
import { fc2DbMode } from './fc2-db-mode'
import { actorById, loadActors } from './actors'
import FacetBar, { emptyFacet, facetOf, facetOk, favHit, type Facet, type Favorite } from './FacetBar.vue'

const CODEC: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' }
// 세로 4K 등 높이 2304 넘는 H.264는 iPhone이 제대로 못 풂(2026-12 확인, HEVC로 바꾸면 됨)
const iphoneBad = (f: File) => f.vcodec === 'h264' && (f.height ?? 0) > 2304
const fmt = (f: File) => [f.ext?.toUpperCase(), f.vcodec ? CODEC[f.vcodec] || f.vcodec.toUpperCase() : '', f.width ? `${f.width}×${f.height}` : '', f.fps ? `${+f.fps.toFixed(2)}fps` : '', f.duration ? `${Math.round(f.duration / 60)}분` : ''].filter(Boolean).join(' · ')

const files = ref<File[]>([])
const info = ref<Record<string, Info>>({})
// 편집 자동완성: 편집 창을 열 때만 계산
const editItems = computed(() => Object.values(info.value).map(x => (x as any).item).filter(Boolean))
const watch_ = ref<Record<string, { count: number; last: number }>>({})
// FC2DB는 파일 유무와 관계없이 보관함 품번별로 표시
const props = defineProps<{ dbOnly?: boolean }>()
const dq = props.dbOnly ? '?catalog=true' : ''
const loading = ref(false)
const error = ref('')
// 필터 기억(라이브러리 FC2·DB 보기 따로): 새로고침·브라우저 다시 켜도 그대로
const FP = props.dbOnly ? 'fc2db-' : 'fc2-'
const q = ref(localStorage.getItem(FP + 'q') || '')
const rootKey = FP + (props.dbOnly ? 'ownership' : 'root')
const root = ref(localStorage.getItem(rootKey) || 'all')
const kind = ref<string>(['fc2hub', 'pp', 'pphide', 'fav'].includes(localStorage.getItem(FP + 'kind') || '') ? 'all' : localStorage.getItem(FP + 'kind') || 'all')
// 페이지 방식(docs/fc2-paging-plan.md): 보던 페이지 기억, 필터·정렬이 바뀌면 1페이지
const PKEY = props.dbOnly ? 'fc2db-page' : 'fc2-page'
const pageSize = ref([24, 48, 96].includes(Number(localStorage.getItem('fc2-page-size'))) ? Number(localStorage.getItem('fc2-page-size')) : 48)
const PAGE_SIZES = [24, 48, 96].map(n => ({ label: `${n}개씩`, value: n }))
const saved = (() => { try { return JSON.parse(localStorage.getItem(PKEY) || '{}') } catch { return {} } })()
const page = ref<number>(Number(saved.page) || 1)
let pageSig: string = saved.sig || ''
const listTop = ref<HTMLElement>()
const detail = ref<Group>()
const shown = shownTitle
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
// 별점(카드 표시·정렬용, 바꾸기는 상세창)
const ratingOf = (g?: Group) => (g?.info?.item?.rating ?? null) as number | null
const det = ref<InstanceType<typeof Fc2Detail>>()
function play(g: Group, f: File) { det.value?.play(g, f) }
const layout = ref<'grid' | 'list'>(localStorage.getItem('fc2-layout') === 'grid' ? 'grid' : 'list')
watch(layout, v => localStorage.setItem('fc2-layout', v))
// 그리드 카드 크기(데스크톱만): 크게 280px / 작게 180px
const gridSmall = ref(localStorage.getItem('fc2-grid-size') === 'small')
watch(gridSmall, v => localStorage.setItem('fc2-grid-size', v ? 'small' : 'large'))
const toast = useToast()
const copy = (text: string, what: string) => copyText(text, what, toast)
function menu(g: Group) {
  const items: any[] = [{ label: '상세 보기', icon: 'i-lucide-info', onSelect: () => { detail.value = g } }]
  if (g.files.length) items.unshift({ label: '재생', icon: 'i-lucide-play', onSelect: () => play(g, g.files[0]) })
  const m = g.info?.meta
  if (g.code && g.site === 'fc2') items.push({ label: '작품 정보 재수집', icon: 'i-lucide-refresh-cw', onSelect: () => refetch(g) })
  if (g.code && g.site === 'fc2') items.push({ label: 'supjav에서 받기', icon: 'i-lucide-search', onSelect: () => supjav(g) }, { label: 'FC2HUB에서 받기', icon: 'i-lucide-search', onSelect: () => supjav(g, 'javten') })
  if (g.code && g.site !== 'fc2') items.push(...(m?.homepage && /^https?:\/\//.test(m.homepage) ? [{ label: `${m.provider}에서 열기`, icon: 'i-lucide-external-link', to: m.homepage, target: '_blank' }] : []), { label: '품번 복사', icon: 'i-lucide-copy', onSelect: () => copy(g.code!, '품번') }, { label: '작품 정보 재수집', icon: 'i-lucide-refresh-cw', onSelect: () => refetch(g) })
  if (g.code && g.site === 'fc2') items.push({ label: '품번 복사', icon: 'i-lucide-copy', onSelect: () => copy(g.code!, '품번') })
  if (!props.dbOnly && g.files.length) items.push({ label: '휴지통으로', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => trashGroups([g]) })
  return items
}
// 휴지통으로(docs/trash-plan.md): 작품 파일 전부
async function trashGroups(list: Group[]) {
  const files = list.flatMap(g => g.files)
  if (!files.length) return
  const what = list.length === 1 ? `「${shown(list[0]!)}」 파일 ${files.length}개` : `작품 ${list.length}개 (파일 ${files.length}개)`
  if (await sendToTrash(files.map(f => ({ site: 'fc2' as const, file: f.id })), what, 'fc2')) { selecting.value = false; picked.value = new Set(); void load(true) }
}
const onTrashChanged = () => { void load(true) }
onMounted(() => window.addEventListener('hitomi-trash-changed', onTrashChanged))
onUnmounted(() => window.removeEventListener('hitomi-trash-changed', onTrashChanged))
const facet = ref<Facet>((() => { try { const v = JSON.parse(localStorage.getItem(props.dbOnly ? 'fc2db-facet' : 'fc2-facet') || 'null'); return v?.tags ? { ...emptyFacet(), ...v } : emptyFacet() } catch { return emptyFacet() } })())
// 상세에서 태그·판매자·출연자를 누르면 필터에 추가
const actorId = ref<number | null>(null)
// 배우 상세 작품 칸: 이 화면 작품 + 다른 쪽(라이브러리 ↔ DB 폴더) 작품 합침. 다른 쪽 작품은 받아 둔 목록으로 상세창을 바로 엶
const otherLib = ref<LibData | null>(null); let otherLoaded = false
watch(actorId, id => { if (id == null || otherLoaded || !(props.dbOnly || fc2DbMode.value)) return; otherLoaded = true; void fetchLib(!props.dbOnly).then(d => { otherLib.value = d }) })
const actorWorks = computed(() => {
  const a = actorId.value == null ? undefined : actorById.value.get(actorId.value); if (!a) return []
  const has = (g: Group) => fcOf(g).actors.includes(a.name)
  const own = groups.value.filter(has).map(g => ({ key: g.key, code: g.code, title: shown(g), thumb: g.thumb ? bust(g.thumb) : null, db: !!props.dbOnly }))
  const have = new Set(own.map(w => w.key))
  const other = (otherLib.value?.groups || []).filter(g => has(g) && !have.has(g.key)).map(g => ({ key: g.key, code: g.code, title: shown(g), thumb: g.thumb || null, db: !props.dbOnly }))
  return props.dbOnly ? [...other, ...own] : [...own, ...other]
})
function actorOpen(key: string, db?: boolean) { actorId.value = null; const g = (!!db !== !!props.dbOnly ? otherLib.value?.groups : groups.value)?.find(x => x.key === key); if (g) detail.value = g }
function addFacet(key: keyof Facet, name: string) { detail.value = undefined; if (!facet.value[key].includes(name)) facet.value = { ...facet.value, [key]: [...facet.value[key], name] } }

const size = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
const day = (ms: number) => new Date(ms).toLocaleDateString()

// 새로 불러오면 서버 썸네일 주소를 바꿔 실패했던 사진도 다시 요청
const loadN = ref(0)
// 썸네일 다시 받기: 새로고침 때 전체(v), 조용히 다시 읽을 때는 항목이 바뀐 작품만(t) 번호를 올림
const tver = ref<Record<string, number>>({})
let prevUpd: Record<string, unknown> | null = null
function markChanged(inf: Record<string, any>) {
  const next: Record<string, unknown> = {}
  for (const [k, i] of Object.entries(inf || {})) {
    const u = i?.item?.updatedAt ?? null; next[k] = u
    if (prevUpd && k in prevUpd && prevUpd[k] !== u) { tver.value[k] = (tver.value[k] || 0) + 1; thumbBad.value.delete(k) }
  }
  prevUpd = next
}
const bust = (u: string) => {
  if (!u.startsWith('/api/')) return u
  const k = u.startsWith('/api/thumb/') ? decodeURIComponent(u.slice(11).split('?')[0]) : ''
  return `${u}${u.includes('?') ? '&' : '?'}v=${loadN.value}${tver.value[k] ? `&t=${tver.value[k]}` : ''}`
}
// quiet: DB가 바뀌어 자동으로 다시 읽을 때(로딩 표시·썸네일 다시 받기 없음)
async function load(quiet = false) {
  if (!quiet) { loadN.value++; loading.value = true; error.value = '' }
  try {
    const r = await fetch(`/api/fc2/library${dq}`)
    if (!r.ok) throw new Error('불러오지 못했습니다.')
    const d = await r.json()
    void loadActors(true)
    libRev = typeof d.rev === 'number' ? d.rev : null; hasThumb.value = new Set(d.thumbs || [])
    markChanged(d.info); files.value = d.files; info.value = d.info; watch_.value = d.watch || {}; favs.value = d.favorites || []
  } catch (e) { if (!quiet) error.value = e instanceof Error ? e.message : '불러오지 못했습니다.' }
  finally { if (!quiet) loading.value = false }
}
onMounted(() => load())
// 영상 장면 썸네일: 서버가 뒤에서 만드는 중이면(202) 빈칸으로 두고, 끝나면 그 카드만 다시 받음
const thumbBad = ref(new Set<string>())
const frames = ref<{ running: { file: string; pct: number; sec: number } | null; waiting: number; queued: number } | null>(null)
let frameSeq = -1
// 썸네일 바뀐 작품: 실시간 알림(thumb)으로 받아 1초 모았다가 그 카드들만 다시 받음
function thumbChanged(keys: Iterable<string>) { for (const k of keys) { thumbBad.value.delete(k); hasThumb.value.add(k); tver.value[k] = (tver.value[k] || 0) + 1 } }
let thumbPend = new Set<string>(), thumbTimer = 0
function onThumb(k: string) { thumbPend.add(k); if (!thumbTimer) thumbTimer = window.setTimeout(() => { thumbTimer = 0; const ks = thumbPend; thumbPend = new Set(); thumbChanged(ks) }, 1000) }
// 다시 맞추기(연결·다시 연결·놓침·화면 복귀 때 한 번): 그사이 바뀐 썸네일과 지금 장면 뽑기 상황
async function frameSync() {
  try {
    const r = await fetch(`/api/fc2/frames?after=${Math.max(frameSeq, 0)}`)
    if (r.ok) { const v = await r.json(); if (frameSeq >= 0) thumbChanged(v.done as string[]); frameSeq = v.seq; frames.value = v }
  } catch { /* 다음 알림 때 */ }
}
onUnmounted(() => window.clearTimeout(thumbTimer))
// 보관함 DB가 바뀌면(작품 정보 가져오기·재수집·확장 받기·편집) 목록 자동 갱신, 연달아 오면 2.5초에 한 번
let liveTimer = 0, liveAt = 0
// 바뀐 작품만 다시 받음(순번 libRev 뒤에 바뀐 품번). 순번을 모르면 전체
let libRev: number | null = null
async function loadChanges() {
  if (libRev == null) return load(true)
  const r = await fetch(`/api/fc2/library${dq ? dq + '&' : '?'}after=${libRev}`)
  if (!r.ok) return
  const d = await r.json()
  libRev = d.rev
  if (!d.keys?.length) return
  for (const k of (d.thumbs || []) as string[]) hasThumb.value.add(k)
  const next = { ...info.value }
  for (const k of d.keys as string[]) { if (d.info?.[k]) next[k] = d.info[k]; else delete next[k] }
  markChanged(next); info.value = next
  void loadActors(true)
}
function liveReload() {
  if (liveTimer) return
  liveTimer = window.setTimeout(async () => { liveAt = Date.now(); try { await loadChanges() } catch { /* 다음 알림 때 */ } finally { liveTimer = 0 } }, Math.max(0, 2500 - (Date.now() - liveAt)))
}
// 앱 공통 실시간 알림(/api/events): 보관함 바뀜·썸네일 바뀜·장면 뽑기·작업 시작/끝. 주기적으로 묻지 않음
let synced = false
function resync() {
  void frameSync(); void scanPoll(); void metaPoll(); void batchPoll()
  if (synced) void loadChanges().catch(() => {}) // 처음 연결 때는 화면이 이미 목록을 읽는 중
  synced = true
}
const offs: (() => void)[] = []
onMounted(() => {
  offs.push(onLive('vault', liveReload))
  offs.push(onLive('thumb', d => { try { onThumb(JSON.parse(d).key) } catch { /* 무시 */ } }))
  offs.push(onLive('frames', d => { try { frames.value = JSON.parse(d) } catch { /* 무시 */ } }))
  offs.push(onLive('jobs', () => { void scanPoll(); void metaPoll(); void batchPoll() }))
  offs.push(onLive('sync', resync))
})
onUnmounted(() => { for (const f of offs) f(); window.clearTimeout(liveTimer) })
// 작품 정보(MetaTube) 가져오기: 한 번 누르면 시작, 다시 누르면 정지
const metaJob = ref<JobState | null>(null)
const metaShown = ref(false)
function openCode(c: string) { const g = groups.value.find(x => x.code === c || x.key === c); if (g) detail.value = g }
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
  if (metaJob.value?.running) metaShown.value = true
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
  if (b?.running) { /* 다음 jobs 알림 때 */ }
  else if (b && b.id !== seenBatch && b.id !== localStorage.getItem('fc2-batch-seen')) {
    seenBatch = b.id; localStorage.setItem('fc2-batch-seen', b.id)
    toast.add({ title: batchSummary(b), color: b.error || b.message ? 'warning' : 'success', duration: 6000 })
    if (was) { selecting.value = false; picked.value = new Set(); void load() }
  }
}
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
// 다른 곳에서 시작된 작업은 실시간 알림(jobs)으로 알게 됨
onUnmounted(() => window.clearTimeout(batchTimer))
async function refetch(g: Group) { if (await refetchOne(g, toast)) await load() }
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
  if (scan.value?.running) { /* 다음 jobs 알림 때 */ }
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

const groups = computed<Group[]>(() => buildGroups(files.value, info.value, props.dbOnly))
const ownership = computed(() => {
  const n = groups.value.length
  const owned = groups.value.filter(g => g.owned).length
  return [{ value: 'all', label: '전체 ' + n }, { value: 'owned', label: '보유 ' + owned }, { value: 'missing', label: '미보유 ' + (n - owned) }]
})
const roots = computed(() => [{ value: 'all', label: '전체 폴더' }, ...[...new Set(files.value.map(f => f.root))].map(r => ({ value: r, label: r }))])
const KIND_TEST: Record<string, (f: File) => boolean> = { h264: f => f.vcodec === 'h264', hevc: f => f.vcodec === 'hevc', av1: f => f.vcodec === 'av1', mp4: f => f.ext === 'mp4', mkv: f => f.ext === 'mkv', other: f => !/\.(mp4|mkv|m4v)$/i.test(f.path), iphone: iphoneBad, noprobe: f => !f.vcodec }
const KIND_LABELS: [string, string][] = [['h264', 'H.264'], ['hevc', 'HEVC'], ['av1', 'AV1'], ['mp4', 'MP4'], ['mkv', 'MKV'], ['other', 'AVI·WMV 등'], ['iphone', 'iPhone 재생 주의'], ['noprobe', '코덱 정보 없음']]
// DB 정보 없음: 품번 있고 가져온 정보(FC2=fc2, 그 밖=MetaTube)가 없거나 못 찾음, 또는 썸네일 없음
// 편집에서 정한 'DB 정보 채워짐'(filled)이 있으면 그것대로
const filledOf = (g: Group) => (g.site === 'fc2' ? g.info?.fc2 : g.info?.meta)?.filled
// 목록을 다시 읽으면 열린 상세 창도 같은 품번의 새 정보로
watch(() => groups.value, gs => { const d = detail.value; if (d) { const id = d.info?.item?.id; const n = gs.find(g => g.key === d.key) || (id ? gs.find(g => g.info?.item?.id === id) : undefined) || (d.files[0] ? gs.find(g => g.files.some(f => f.id === d.files[0].id)) : undefined); if (n && n !== d) detail.value = n } })
const noDb = (g: Group) => !!g.code && (typeof filledOf(g) === 'boolean' ? !filledOf(g) : !g.thumb || (g.site === 'fc2' ? !g.info?.fc2 || !!g.info.fc2.hold : !g.info?.meta || !!g.info.meta.missing || !!g.info.meta.error))
// FC2HUB에서 받음: 주소 기록 또는 정보 출처 javten
const fromHub = (g: Group) => { const f = g.info?.fc2; return !!f && (!!f.javtenUrl || f.source === 'javten' || f.filledFrom === 'javten') }
// paipancon에서 받음: 정보 출처·빈 칸 출처
const ppHidden = (g: Group) => !!g.info?.fc2?.actorsHidden && !g.info.fc2.actors?.length
const fromPp = (g: Group) => { const f = g.info?.fc2; return !!f && (f.source === 'paipancon' || !!f.filledFrom?.includes('paipancon')) }
// 대표 썸네일이 서버에 저장 안 된 작품(카드 회색 빈칸)
const hasThumb = ref(new Set<string>())
const noThumb = (g: Group) => !hasThumb.value.has(g.key) || thumbBad.value.has(g.key)
const counts = computed(() => ({ all: groups.value.length, nothumb: groups.value.filter(noThumb).length, fav: groups.value.filter(favOf).length, coded: groups.value.filter(g => g.code).length, nocode: groups.value.filter(g => !g.code).length, noinfo: groups.value.filter(noDb).length, fc2hub: groups.value.filter(fromHub).length, pp: groups.value.filter(fromPp).length, pphide: groups.value.filter(ppHidden).length, seen: groups.value.filter(g => watch_.value[g.key]).length, unseen: groups.value.filter(g => !watch_.value[g.key]).length,
  ...Object.fromEntries(Object.entries(KIND_TEST).map(([k, t]) => [k, groups.value.filter(g => g.files.some(t)).length])) } as Record<string, number>))
const kinds = computed(() => [
  { value: 'all', label: '전체', n: counts.value.all }, { value: 'coded', label: '품번 있음', n: counts.value.coded },
  { value: 'nocode', label: '품번 없음', n: counts.value.nocode }, { value: 'noinfo', label: 'DB 정보 없음', n: counts.value.noinfo }, { value: 'nothumb', label: '썸네일 없음', n: counts.value.nothumb },
  { value: 'seen', label: '본 것', n: counts.value.seen }, { value: 'unseen', label: '안 본 것', n: counts.value.unseen },
  ...KIND_LABELS.map(([value, label]) => ({ value, label, n: counts.value[value] })),
].map(k => ({ value: k.value, label: k.label, suffix: k.n.toLocaleString() })))
// 사이트(서버 site_of): 품번 표시·필터
const SITE_LABEL: Record<string, string> = { fc2: 'FC2', '10musume': '10musume', '1pondo': '1pondo', pacopacomama: 'pacopacomama', caribbeancom: 'Caribbeancom', caribbeancompr: 'CaribbeancomPR', heyzo: 'HEYZO', heydouga: 'Heydouga', h4610: 'H4610', h0930: 'H0930', c0930: 'C0930', tokyohot: 'Tokyo-Hot', jav: '일반' }
const codeLabel = (g: Group) => g.site === 'fc2' ? `FC2-PPV-${g.code}` : g.code || ''
const site = ref(localStorage.getItem(FP + 'site') || 'all')
watch([q, root, kind, site], ([a, b, c, d]) => { localStorage.setItem(FP + 'q', a); localStorage.setItem(rootKey, b); localStorage.setItem(FP + 'kind', c); localStorage.setItem(FP + 'site', d) })
const sites = computed(() => [{ value: 'all', label: '전체 사이트' }, ...[...new Set(groups.value.map(g => g.site).filter(Boolean) as string[])].map(s => ({ value: s, label: `${SITE_LABEL[s] || s} ${groups.value.filter(g => g.site === s).length}` }))])
const cardTags = (g: Group) => fcOf(g).tags
const fcOf = (g: Group) => facetOf(g.info?.fc2, g.info?.meta, g.site === 'fc2', g.info?.item?.tags)
const SORTS = [{ value: 'mtime', label: '받은 날짜순', desc: true }, { value: 'date', label: '판매일순', desc: true }, { value: 'code', label: '품번순' }, { value: 'updated', label: '최근 수정순', desc: true }, { value: 'rating', label: '별점순', desc: true }, { value: 'watched', label: '본 횟수순', desc: true }, { value: 'last', label: '최근 본 순', desc: true }]
const sort = ref(SORTS.some(s => s.value === localStorage.getItem('fc2-sort')) ? localStorage.getItem('fc2-sort')! : 'mtime')
const natural = (v: string) => SORTS.find(s => s.value === v)?.desc ? 'desc' : 'asc'
const sortDir = ref<'asc' | 'desc'>((['asc', 'desc'].includes(localStorage.getItem('fc2-sort-dir') || '') ? localStorage.getItem('fc2-sort-dir') : natural(sort.value)) as 'asc' | 'desc')
watch([sort, sortDir], ([v, d]) => { localStorage.setItem('fc2-sort', v); localStorage.setItem('fc2-sort-dir', d) })
const saleDay = (g: Group) => String((g.info?.fc2 && !g.info.fc2.hold && (g.info.fc2 as any).date) || (g.info?.meta && !g.info.meta.missing && g.info.meta.date) || '').replace(/\//g, '-')
const byText = (a: string, b: string) => !a ? (b ? 1 : 0) : !b ? -1 : a.localeCompare(b, 'ja', { numeric: true })
const SORT_FN: Record<string, (a: Group, b: Group) => number> = {
  date: (a, b) => { const x = saleDay(a), y = saleDay(b); return (!x !== !y ? (x ? -1 : 1) : y.localeCompare(x)) || b.mtime - a.mtime },
  code: (a, b) => byText(a.code || '', b.code || ''),
  updated: (a, b) => (b.info?.item?.updatedAt || 0) - (a.info?.item?.updatedAt || 0) || b.mtime - a.mtime,
  rating: (a, b) => (ratingOf(b) ?? -1) - (ratingOf(a) ?? -1) || b.mtime - a.mtime,
  watched: (a, b) => (watch_.value[b.key]?.count || 0) - (watch_.value[a.key]?.count || 0) || b.mtime - a.mtime,
  last: (a, b) => (watch_.value[b.key]?.last || 0) - (watch_.value[a.key]?.last || 0) || b.mtime - a.mtime,
}
const visible = computed(() => { const r = base.value.filter(g => facetOk(fcOf(g), facet.value) && ratingOk(ratingOf(g), minRating.value)); const o = SORT_FN[sort.value] ? [...r].sort(SORT_FN[sort.value]) : [...r]; return sortDir.value === natural(sort.value) ? o : o.reverse() })
const facetList = computed(() => base.value.map(fcOf))
const base = computed(() => {
  const s = q.value.trim().toLowerCase()
  return groups.value.filter(g => (root.value === 'all' || (props.dbOnly ? g.owned === (root.value === 'owned') : g.files.some(f => f.root === root.value))) && (site.value === 'all' || g.site === site.value)
    && (kind.value === 'all' || (kind.value === 'coded' ? !!g.code : kind.value === 'nocode' ? !g.code : kind.value === 'seen' ? !!watch_.value[g.key] : kind.value === 'unseen' ? !watch_.value[g.key] : kind.value === 'fav' ? favOf(g) : kind.value === 'fc2hub' ? fromHub(g) : kind.value === 'pp' ? fromPp(g) : kind.value === 'pphide' ? ppHidden(g) : kind.value === 'nothumb' ? noThumb(g) : KIND_TEST[kind.value] ? g.files.some(KIND_TEST[kind.value]) : noDb(g)))
    && (!s || g.text.includes(s)))
})
// 최저 별점(docs/rating-filter-plan.md)
const minRating = ref(loadMin('fc2-min-rating'))
watch(minRating, v => { localStorage.setItem('fc2-min-rating', v) })
const pageCount = computed(() => Math.max(1, Math.ceil(visible.value.length / pageSize.value)))
const pageItems = computed(() => visible.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const savePage = () => localStorage.setItem(PKEY, JSON.stringify({ page: page.value, sig: pageSig }))
const sig = computed(() => JSON.stringify([q.value, root.value, site.value, kind.value, facet.value, sort.value, sortDir.value, minRating.value, pageSize.value]))
watch(sig, n => { if (n !== pageSig) { if (pageSig) page.value = 1; pageSig = n; savePage() } }, { immediate: true })
watch(pageCount, n => { if (groups.value.length && page.value > n) page.value = n })
watch(pageSize, v => localStorage.setItem('fc2-page-size', String(v)))
watch(page, () => { savePage(); const el = listTop.value; if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' }) })
// 상세창 이전·다음: 필터·정렬된 목록 전체를 차례로, 닫으면 그 작품이 있는 페이지로
const dIndex = computed(() => detail.value ? visible.value.findIndex(g => g.key === detail.value!.key) : -1)
function step(d: number) { const g = visible.value[dIndex.value + d]; if (!g) return; detail.value = g; const n = visible.value[dIndex.value + d]; if (n?.thumb) new Image().src = bust(n.thumb) }
function closeDetail() { const i = dIndex.value; detail.value = undefined; if (i >= 0) page.value = Math.floor(i / pageSize.value) + 1 }
const minRatingItems = computed(() => { const r = base.value.filter(g => facetOk(fcOf(g), facet.value)); return MIN_RATINGS.map(o => ({ ...o, suffix: r.filter(g => ratingOk(ratingOf(g), o.value)).length.toLocaleString() })) })
// 필터 모두 해제(정렬·보기 방식은 그대로)
function resetFilters() { q.value = ''; root.value = 'all'; site.value = 'all'; kind.value = 'all'; minRating.value = 'all'; facet.value = emptyFacet() }
// 보던 상세창 기억: 열려 있으면 그 작품 키, 닫으면 지움 → 목록을 처음 읽으면 다시 엶
const DKEY = FP + 'detail'
watch(detail, d => { if (d) localStorage.setItem(DKEY, d.key); else localStorage.removeItem(DKEY) })
let pending = ''
watch(groups, gs => { if (pending && gs.length) { const k = pending; pending = ''; open(k) } })
function open(key: string) { if (!groups.value.length) { pending = key; return } const g = groups.value.find(x => x.key === key); if (g) detail.value = g; else toast.add({ title: '라이브러리 목록에 없는 작품입니다' }) }
defineExpose({ open })
const stopRestore = watch(groups, gs => { if (!gs.length) return; stopRestore(); const k = localStorage.getItem(DKEY); const g = k ? visible.value.find(x => x.key === k) : undefined; if (g && !detail.value) detail.value = g })
const activeFilters = computed(() => [root.value, site.value, kind.value, minRating.value].filter(v => v !== 'all').length + Object.values(facet.value).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0))
</script>

<template>
  <section class="fc2-library" aria-label="FC2 영상">
    <div class="fc2-bar">
      <UInput v-model="q" type="search" placeholder="제목·품번·출연자·판매자·태그·파일명" class="flex-1 min-w-48" aria-label="FC2 검색"><template v-if="q" #trailing><UButton type="button" color="neutral" variant="link" size="sm" icon="i-lucide-x" aria-label="검색어 지우기" @click="q = ''" /></template></UInput>
      <USelect v-if="dbOnly" v-model="root" :items="ownership" aria-label="라이브러리 보유 여부" class="w-36" />
      <UButton v-else variant="soft" :color="scan?.running ? 'error' : 'neutral'" :icon="scan?.running ? 'i-lucide-square' : 'i-lucide-folder-sync'" :disabled="!!scan?.stop" @click="startScan">{{ scan?.running ? (scan.stop ? '멈추는 중…' : `정지 (${scan.probe_total ? `코덱 ${scan.probed}/${scan.probe_total}` : `${scan.files}개`})`) : (dbOnly ? 'DB 스캔' : 'FC2 스캔') }}</UButton>
      <UButton variant="soft" :color="metaJob?.running ? 'error' : 'neutral'" :icon="metaJob?.running ? 'i-lucide-square' : 'i-lucide-refresh-cw'" @click="metaToggle">{{ metaJob?.running ? `정지 (${metaJob.done}/${metaJob.total})` : '작품 정보 가져오기' }}</UButton>
      <UButton variant="soft" color="neutral" icon="i-lucide-refresh-cw" :loading="loading" @click="load()">새로고침</UButton>
      <span v-if="layout === 'grid'" class="grid-size" role="group" aria-label="카드 크기"><UButton size="xs" :variant="gridSmall ? 'outline' : 'solid'" color="neutral" @click="gridSmall = false">크게</UButton><UButton size="xs" :variant="gridSmall ? 'solid' : 'outline'" color="neutral" @click="gridSmall = true">작게</UButton></span>
      <ViewToggle v-model="layout" label="FC2 보기 방식" />
    </div>
    <JobProgress v-if="metaJob && metaShown" :job="metaJob" title="작품 정보 가져오기" @stop="metaToggle" @close="metaShown = false" @open="openCode" />
    <FilterFold storage-key="fc2-filter-open" :active="activeFilters">
      <UButton v-if="activeFilters || q" size="sm" variant="soft" color="neutral" icon="i-lucide-rotate-ccw" class="justify-self-start" @click="resetFilters">필터 모두 해제</UButton>
      <div class="filter-grid">
        <USelect v-if="!dbOnly" v-model="root" :items="roots" aria-label="폴더" />
        <USelect v-model="site" :items="sites" :disabled="sites.length <= 2" aria-label="사이트" />
        <SortSelect v-model="sort" v-model:direction="sortDir" :options="SORTS" label="정렬" />
        <USelect v-model="minRating" :items="minRatingItems" aria-label="최저 별점">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        </USelect>
        <USelect v-model="kind" :items="kinds" aria-label="종류">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        </USelect>
      </div>
      <FacetBar v-model="facet" :list="facetList" :storage-key="dbOnly ? 'fc2db-facet' : 'fc2-facet'" :favorites="favs" @fav="setFav" />
    </FilterFold>
    <div class="fc2-bar">
      <UButton size="sm" icon="i-lucide-list-checks" color="neutral" :variant="selecting ? 'solid' : 'soft'" :disabled="!!batch?.running" @click="selecting = !selecting; picked = new Set()">{{ selecting ? `${picked.size}개 선택` : '선택' }}</UButton><TrashModeSwitch v-if="!dbOnly" site="fc2" />
      <template v-if="selecting">
        <UButton size="sm" variant="soft" color="neutral" :disabled="!!batch?.running" @click="picked = new Set(visible.filter(pickable).map(g => g.key))">전체 선택 ({{ visible.filter(pickable).length }})</UButton>
        <UButton size="sm" variant="soft" color="neutral" :disabled="!!batch?.running || !picked.size" @click="picked = new Set()">해제</UButton>
        <template v-if="!batch?.running">
          <UButton size="sm" icon="i-lucide-download" :disabled="!picked.size" @click="batchRun('supjav')">supjav에서 받기</UButton>
          <UButton size="sm" icon="i-lucide-download" :disabled="!picked.size" @click="batchRun('javten')">FC2HUB에서 받기</UButton>
          <UButton size="sm" icon="i-lucide-refresh-cw" :disabled="!picked.size || !!metaJob?.running" @click="refetchPicked">작품 정보 재수집</UButton>
          <UButton v-if="!dbOnly" size="sm" variant="soft" color="warning" icon="i-lucide-trash-2" :disabled="!picked.size" @click="trashGroups(visible.filter(g => picked.has(g.key)))">휴지통으로 ({{ picked.size }})</UButton>
        </template>
      </template>
      <UButton v-if="batch?.running" size="sm" color="error" icon="i-lucide-square" :disabled="batch.stop" @click="batchStop">{{ batch.stop ? '멈추는 중…' : `정지 (${SITE_NAME[batch.site]} ${batch.done}/${batch.total} · 받음 ${batch.ok} · 없음 ${batch.missing} · 실패 ${batch.error})` }}</UButton>
      <USelect v-model="cmdTarget" :items="targetItems" class="w-48 ml-auto" aria-label="수집 PC" @update:open="(o: boolean) => o && loadClients()" />
    </div>
    <p v-if="frames && (frames.running || frames.waiting || frames.queued)" class="auth-help frame-busy" role="status"><UIcon name="i-lucide-loader-circle" class="animate-spin" /> 썸네일 만드는 중<template v-if="frames.running"> · {{ frames.running.file }} · {{ frames.running.pct }}% · {{ frames.running.sec }}초</template> · 남은 작품 {{ frames.queued }}개</p>
    <p ref="listTop" class="auth-help flex flex-wrap items-center gap-2"><span>{{ visible.length.toLocaleString() }}개<template v-if="pageCount > 1"> ({{ ((page - 1) * pageSize + 1).toLocaleString() }}~{{ Math.min(page * pageSize, visible.length).toLocaleString() }})</template><template v-if="!dbOnly"> · 파일 {{ files.length.toLocaleString() }}개 · 폴더 설정은 설정 › FC2</template></span><USelect v-model="pageSize" :items="PAGE_SIZES" size="xs" class="w-24 ml-auto" aria-label="한 페이지 개수" /></p>
    <div v-if="pageCount > 1" class="fc2-pager"><UPagination v-model:page="page" :total="visible.length" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
    <p v-if="error" role="alert" class="auth-help">{{ error }}</p>
    <p v-else-if="!loading && dbOnly && !visible.length" class="empty">{{ groups.length ? '조건에 맞는 작품이 없습니다.' : '저장된 작품 정보가 없습니다.' }}</p>
    <p v-else-if="!loading && !dbOnly && !files.length"  class="empty">스캔한 FC2 파일이 없습니다. 설정 › FC2에서 폴더를 추가하고 스캔하세요.</p>
    <ul :class="layout === 'grid' ? ['fc2-grid', { small: gridSmall }] : 'fc2-list'">
      <li v-for="g in pageItems" :key="g.key" class="fc2-item">
        <div class="fc2-row">
          <button type="button" class="fc2-open" :class="{ picked: selecting && picked.has(g.key) }" data-pull-surface @click="openCard(g)">
            <span class="thumb-col">
              <img v-if="g.thumb && !thumbBad.has(g.key)" :src="bust(g.thumb)" alt="" loading="lazy" draggable="false" referrerpolicy="no-referrer" @error="thumbBad.add(g.key)" />
              <span v-else class="no-thumb" aria-hidden="true">FC2</span>
              <span v-if="ratingOf(g) != null || favOf(g)" class="thumb-rating"><span><template v-if="ratingOf(g) != null">★{{ ratingOf(g) }}</template><b v-if="favOf(g)" class="fav-mark" title="즐겨찾기">♥</b></span></span>
            </span>
            <span class="fc2-text">
              <span class="title-row"><UIcon v-if="selecting && pickable(g)" :name="picked.has(g.key) ? 'i-lucide-circle-check' : 'i-lucide-circle'" class="pick-mark" /><b><UIcon v-if="watch_[g.key]" name="i-lucide-check-check" class="seen" :title="`${watch_[g.key].count}회 봄`" />{{ shown(g) }}</b><UBadge v-if="dbOnly" size="sm" variant="soft" :color="g.owned ? 'success' : 'neutral'" class="flex-none">{{ g.owned ? '보유' : '미보유' }}</UBadge><span v-if="ratingOf(g) != null" class="rating">★{{ ratingOf(g) }}</span></span>
              <small>
                <span v-if="g.code" class="code-badge" title="눌러서 품번 복사" @click.stop="copy(codeLabel(g), '품번')">{{ codeLabel(g) }}</span><UBadge v-else color="warning" variant="subtle" size="sm">품번 없음</UBadge>
                <template v-if="g.files.length">· {{ g.files[0].root }}<template v-if="g.files.length > 1"> · 파일 {{ g.files.length }}개</template> · {{ size(g.size) }} · {{ day(g.mtime) }}</template><template v-if="watch_[g.key]"> · {{ watch_[g.key].count }}회 봄</template>
              </small>
              <small v-if="g.files[0]?.vcodec">{{ fmt(g.files[0]) }}<UBadge v-if="g.files.some(iphoneBad)" color="warning" variant="subtle" size="sm" class="ml-1">iPhone 주의</UBadge>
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
    <Fc2Detail ref="det" :trashable="!dbOnly" :group="detail" :views="watch_" :nav="dIndex >= 0 ? { index: dIndex, total: visible.length } : null" filterable :items="editItems" :thumb-src="bust" @close="closeDetail" @step="step" @filter="addFacet" @actor="id => actorId = id" @changed="q => load(q)" @watched="(k, w) => watch_ = { ...watch_, [k]: w }" />
    <ActorDetail :id="actorId" filterable :works="actorWorks" @close="actorId = null" @filter="n => { actorId = null; addFacet('actors', n) }" @open="actorOpen" />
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
