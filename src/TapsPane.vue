<script setup lang="ts">
import DetailNav from './DetailNav.vue'
// TAPS: 확장 관리 화면 보관함 탭과 같은 배치 (개수 칸·상태 탭·검색/출처/정렬·선택·⋮ 메뉴·50개씩 쪽)
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SortSelect from './SortSelect.vue'
import { editTaps, emptyTapsTrash, loadTaps, type VaultItem } from './vault-client'
import { codeFields, titleOf, urlTitleOf, thumbOf, ppThumb } from './code'
import { tapsTitle } from './fc2-groups'
import ItemEditor from './ItemEditor.vue'
import { buildSuggest } from './suggest'
import WorkSummary from './WorkSummary.vue'
import WorkDetailModal from './WorkDetailModal.vue'
import WorkScreenshots from './WorkScreenshots.vue'
import PreviewInline from './PreviewInline.vue'
import PreviewButton from './PreviewButton.vue'
import PreviewMany from './PreviewMany.vue'
import SupjavCollect from './SupjavCollect.vue'
import NyaaDbJob from './NyaaDbJob.vue'
import DbCollectButtons from './DbCollectButtons.vue'
import { coalesce, onLive } from './live'
import NyaaDownload from './NyaaDownload.vue'
import NyaaPlay from './NyaaPlay.vue'
import StarRating from './StarRating.vue'
import FilterFold from './FilterFold.vue'
import { MIN_RATINGS, loadMin } from './rating-filter'
import FacetBar, { emptyFacet, type Facet, type Favorite } from './FacetBar.vue'

const props = defineProps<{ detailKey?: string; detailKeys?: string[] }>()
const emit = defineEmits<{ close: [message?: string]; select: [key: string] }>()
type Fields = Parameters<typeof editTaps>[1]
const PER_PAGE = 50
const STATUS: Record<string, string> = { unread: '미확인', reviewing: '보류', done: '완료' }
const SORTS = [{ label: '업로드순', value: 'newest', desc: true }, { label: '다운로드순', value: 'downloaded', desc: true }, { label: '저장 순서', value: 'order' }, { label: '최근 확인', value: 'recent', desc: true }, { label: '별점순', value: 'rating', desc: true }]
const SOURCES = [{ label: '전체', value: 'all' }, { label: 'supjav', value: 'supjav' }, { label: '품번 없음', value: 'nocode' }, { label: '다운로드', value: 'download' }, { label: '안 받음', value: 'notdownload' }, { label: 'FC2DB 가져옴', value: 'fc2db' }, { label: 'FC2DB 안 가져옴', value: 'nofc2db' }, { label: 'FC2DB 보류', value: 'fc2hold' }, { label: '파일 있음', value: 'files' }, { label: '받았는데 파일 없음', value: 'nofiles' }]

// 서버가 거르고 정렬해서 한 쪽만 줌(docs/server-paging-plan.md). 필터·검색어·정렬은 [검색]을 눌러야 적용, 상태 탭·받음 여부·쪽은 바로.
type PageRes = { enabled: boolean; total: number; page: number; pages: number; items: VaultItem[]
  counts: Record<'total' | 'unread' | 'reviewing' | 'done' | 'trash', number>; gotCounts: Record<'all' | 'download' | 'notdownload', number>
  sourceCounts: Record<string, number>; ratingCounts: Record<string, number>; facets: Record<keyof Facet, [string, number][]>
  ids?: { id: string; code?: string | null; codeKey?: string | null }[] }
const res = ref<PageRes | null>(null)
const items = computed(() => res.value?.items ?? [])
const view = ref<'active' | 'reviewing' | 'done' | 'all' | 'trash'>('active')
const source = ref<'all' | 'supjav' | 'nocode' | 'download' | 'notdownload' | 'fc2db' | 'nofc2db' | 'fc2hold' | 'files' | 'nofiles'>('all')
const sort = ref(SORTS.find(s => s.value === localStorage.getItem('taps-sort'))?.value ?? 'newest')
const search = ref('')
const page = ref(1)
const busy = ref(false)
const download = ref<InstanceType<typeof NyaaDownload>>()
const error = ref('')
const saving = ref(new Set<string>())
const detailMode = ref(localStorage.getItem('taps-open') === 'detail')
watch(detailMode, v => localStorage.setItem('taps-open', v ? 'detail' : 'tab'))
const gridView = ref(localStorage.getItem('taps-layout') === 'grid')
watch(gridView, v => localStorage.setItem('taps-layout', v ? 'grid' : 'list'))
const natural = (v: string) => SORTS.find(s => s.value === v)?.desc ? 'desc' : 'asc'
const sortDir = ref<'asc' | 'desc'>((['asc', 'desc'].includes(localStorage.getItem('taps-sort-dir') || '') ? localStorage.getItem('taps-sort-dir') : natural(sort.value)) as 'asc' | 'desc')
watch([sort, sortDir], ([v, d]) => { localStorage.setItem('taps-sort', v); localStorage.setItem('taps-sort-dir', d) })
const facet = ref<Facet>(emptyFacet())
const minRating = ref(loadMin('taps-min-rating'))
watch(minRating, v => localStorage.setItem('taps-min-rating', v))
const gotSel = ref<'all' | 'download' | 'notdownload'>('all')

const domain = (url: string) => { try { return new URL(url).hostname } catch { return '' } }
// 받음 = nyaa 다운로드 기록 또는 서버에 파일 있음(FC2 스캔)
const got = (i: VaultItem) => !!i.nyaa?.downloaded?.count || !!i.files?.count

type Applied = { source: string; sort: string; dir: string; q: string; min: string; facet: Facet }
const draft = (): Applied => ({ source: source.value, sort: sort.value, dir: sortDir.value, q: search.value.trim(), min: minRating.value, facet: JSON.parse(JSON.stringify(facet.value)) })
const applied = ref<Applied>(draft())
const dirty = computed(() => JSON.stringify(draft()) !== JSON.stringify(applied.value))
const counts = computed(() => res.value?.counts ?? { total: 0, unread: 0, reviewing: 0, done: 0, trash: 0 })
const tabs = computed(() => [
  { label: '미완료', value: 'active' }, { label: `보류${counts.value.reviewing ? ` ${counts.value.reviewing}` : ''}`, value: 'reviewing' }, { label: `완료 ${counts.value.done}`, value: 'done' },
  { label: '전체', value: 'all' }, { label: `휴지통${counts.value.trash ? ` ${counts.value.trash}` : ''}`, value: 'trash' },
])
// 완료·전체 탭에서만: 받음 여부 선택
const downloadSort = computed(() => applied.value.sort === 'downloaded')
const gotShown = computed(() => !downloadSort.value && (view.value === 'done' || view.value === 'all'))
const gotTabs = computed(() => [['all', view.value === 'done' ? '전체 완료' : '전체'], ['download', '다운로드'], ['notdownload', '다운로드 안 함']].map(([value, label]) => ({ value, label: `${label} ${res.value?.gotCounts[value as 'all'] ?? 0}` })))
const sourceItems = computed(() => SOURCES.filter(o => sort.value !== 'downloaded' || o.value !== 'notdownload').map(o => ({ ...o, suffix: (res.value?.sourceCounts[o.value] ?? 0).toLocaleString() })))
const minRatingItems = computed(() => MIN_RATINGS.map(o => ({ ...o, suffix: (res.value?.ratingCounts[o.value] ?? 0).toLocaleString() })))
const activeFilters = computed(() => [source.value, minRating.value].filter(v => v !== 'all').length + Object.values(facet.value).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0))
const total = computed(() => res.value?.total ?? 0)
const pages = computed(() => res.value?.pages ?? 1)
const shown = items

const params = (extra: Record<string, string> = {}) => {
  const a = applied.value
  return new URLSearchParams({ view: view.value, source: a.source, got: gotSel.value, min: a.min, sort: a.sort, dir: a.dir, q: a.q, page: String(page.value), size: String(PER_PAGE), facet: JSON.stringify(a.facet), ...extra })
}
async function getPage(extra: Record<string, string> = {}): Promise<PageRes> {
  const r = await fetch('/api/taps/page?' + params(extra))
  const d = await r.json().catch(() => null)
  if (!r.ok) throw new Error(d?.error || r.statusText)
  return d
}
// 보던 목록: 조건·쪽·지난 응답·스크롤을 저장해 두고 다시 들어오면 그대로(요청 안 함)
const CACHE_KEY = 'taps-page-cache'
function saveCache() { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ applied: applied.value, view: view.value, got: gotSel.value, page: page.value, res: res.value, scroll: window.scrollY })) } catch { /* 저장 못 함 */ } }
let restoring = false
function restore() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
    if (!c?.res) return false
    restoring = true
    applied.value = c.applied; source.value = c.applied.source; sort.value = c.applied.sort; sortDir.value = c.applied.dir; search.value = c.applied.q; minRating.value = c.applied.min; facet.value = c.applied.facet
    view.value = c.view; gotSel.value = c.got; page.value = c.page; res.value = c.res
    void nextTick(() => { restoring = false; window.scrollTo(0, c.scroll || 0) })
    return true
  } catch { restoring = false; return false }
}
let seq = 0
async function fetchPage() {
  const my = ++seq
  busy.value = true
  try {
    const d = await getPage()
    if (my !== seq) return
    res.value = d; page.value = d.page
    if (detail.value) detail.value = d.items.find(i => i.id === detail.value!.id) ?? detail.value
    error.value = ''
    saveCache()
  } catch (e) { if (my === seq) error.value = `목록을 불러오지 못했습니다. ${e instanceof Error ? e.message : e}` }
  finally { if (my === seq) busy.value = false }
}
function apply() { applied.value = draft(); page.value = 1; clearSel(); void fetchPage() }
function goPage(p: number) { page.value = p; clearSel(); void fetchPage(); window.scrollTo(0, 0) }
watch([view, gotSel], () => { if (restoring) return; page.value = 1; clearSel(); void fetchPage() })
// 상세 모드(다른 화면에서 품번으로 연 경우): 그 항목만 받음
async function loadDetail() {
  const key = props.detailKey!
  busy.value = true
  try {
    const rows = await loadTaps(key)
    if (key !== props.detailKey) return
    const item = rows.find(i => i.codeKey === key && !i.deletedAt)
    if (!item) return emit('close', 'TAPS에서 해당 품번을 찾을 수 없습니다.')
    if (detail.value?.codeKey !== key) showDetail(item); else detail.value = item
    error.value = ''
  } catch (e) { error.value = `목록을 불러오지 못했습니다. ${e instanceof Error ? e.message : e}` }
  finally { busy.value = false }
}
const refresh = () => props.detailKey ? loadDetail() : fetchPage()

async function change(item: VaultItem, fields: Fields) {
  saving.value = new Set(saving.value).add(item.id)
  try {
    const next = await editTaps(item.id, fields)
    if (res.value) res.value = { ...res.value, items: res.value.items.map(i => i.id === item.id ? next : i).filter(i => i) }
    if (detail.value?.id === item.id) detail.value = next?.id === item.id ? next : null
    return true
  } catch (e) { error.value = `바꾸지 못했습니다. ${e instanceof Error ? e.message : e}`; return false }
  finally { const s = new Set(saving.value); s.delete(item.id); saving.value = s }
}
// 별점: 바로 저장(화면 먼저 바꾸고 실패하면 되돌림)
async function rate(item: VaultItem, v: number | null) {
  const put = (r: number | null) => {
    if (res.value) res.value = { ...res.value, items: res.value.items.map(i => i.id === item.id ? { ...i, rating: r } : i) }
    if (detail.value?.id === item.id) detail.value = { ...detail.value, rating: r }
  }
  const old = item.rating ?? null
  put(v)
  try { await editTaps(item.id, { rating: v }) }
  catch (e) { put(old); error.value = `별점을 저장하지 못했습니다. ${e instanceof Error ? e.message : e}` }
}
const ACTIONS: Record<string, Fields> = {
  done: { status: 'done', completedAt: Date.now() }, unread: { status: 'unread', completedAt: null },
  delete: { deletedAt: Date.now() }, restore: { deletedAt: null },
}
const act = (item: VaultItem, kind: keyof typeof ACTIONS) => change(item, { ...ACTIONS[kind], ...(kind === 'done' ? { completedAt: Date.now() } : kind === 'delete' ? { deletedAt: Date.now() } : {}) })
const open = (item: VaultItem) => { if (item.url) window.open(item.url, '_blank', 'noopener,noreferrer') }

// 선택해서 한꺼번에 바꾸기
const selecting = ref(false)
const toast = useToast()
const selected = ref(new Set<string>())
// 선택한 항목의 품번(쪽을 넘겨도 남게)
const selInfo = new Map<string, { code?: string | null; codeKey?: string | null }>()
const remember = (i: { id: string; code?: string | null; codeKey?: string | null }) => selInfo.set(i.id, { code: i.code, codeKey: i.codeKey })
function clearSel() { selected.value = new Set(); selInfo.clear() }
const toggle = (id: string) => { const s = new Set(selected.value); const it = items.value.find(i => i.id === id); if (it) remember(it); s.has(id) ? s.delete(id) : s.add(id); selected.value = s }
const allOnPage = computed({
  get: () => shown.value.length > 0 && shown.value.every(i => selected.value.has(i.id)),
  set: v => { const s = new Set(selected.value); for (const i of shown.value) { remember(i); v ? s.add(i.id) : s.delete(i.id) } selected.value = s },
})
// 조건 전체 선택: 지금 검색 결과 전부(서버가 id·품번 목록을 줌)
const allBusy = ref(false)
async function selectMatching() {
  allBusy.value = true
  try { const d = await getPage({ ids: 'true', size: '1', page: '1' }); for (const x of d.ids || []) remember(x); selected.value = new Set((d.ids || []).map(x => x.id)) }
  catch (e) { toast.add({ title: String(e instanceof Error ? e.message : e), color: 'error' }) }
  finally { allBusy.value = false }
}
// 선택한 항목 중 품번 있는 것(같은 품번 한 번)
const pickedCodes = computed(() => {
  const m = new Map<string, { code: string; key: string }>()
  for (const id of selected.value) { const i = selInfo.get(id); if (i?.codeKey && !m.has(i.codeKey)) m.set(i.codeKey, { code: i.code || i.codeKey, key: i.codeKey }) }
  return [...m.values()]
})
const dbBusy = ref(false)
const dbJob = ref<InstanceType<typeof NyaaDbJob>>()
async function dbRefresh() {
  busy.value = true
  try {
    const r = await fetch('/api/meta/refetch-many', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys: pickedCodes.value.map(c => c.key), nyaa: true }) })
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || 'DB 갱신을 시작하지 못했습니다.')
    toast.add({ title: `DB 갱신 요청 ${pickedCodes.value.length}건`, color: 'success' })
    void dbJob.value?.read(); clearSel(); selecting.value = false
  } catch (e) { toast.add({ title: String(e instanceof Error ? e.message : e), color: 'error' }) }
  finally { busy.value = false }
}
async function bulk(kind: keyof typeof ACTIONS) {
  busy.value = true
  try {
    const fields = { ...ACTIONS[kind], ...(kind === 'done' ? { completedAt: Date.now() } : kind === 'delete' ? { deletedAt: Date.now() } : {}) }
    const r = await fetch('/api/taps/bulk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: [...selected.value], fields }) })
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || '바꾸지 못했습니다.')
  } catch (e) { error.value = String(e instanceof Error ? e.message : e) }
  finally { busy.value = false; clearSel(); selecting.value = false; await fetchPage() }
}

// 휴지통 비우기
const trashConfirm = ref(false)
async function emptyTrash() {
  trashConfirm.value = false
  busy.value = true
  try { await emptyTapsTrash(); busy.value = false; await refresh() }
  catch (e) { error.value = `휴지통을 비우지 못했습니다. ${e instanceof Error ? e.message : e}`; busy.value = false }
}

// 상세 보기 + 품번 직접 입력
const detail = ref<VaultItem | null>(null)
watch(detail, item => { if (props.detailKey && !item) emit('close') })
watch(error, message => { if (props.detailKey && message) emit('close', message) })
const thumbVersions = ref<Record<string, number>>({})
const offThumb = onLive('thumb', data => {
  const key = JSON.parse(data).key
  if (key) thumbVersions.value[key] = Date.now()
})
onBeforeUnmount(offThumb)
function imageOf(item: VaultItem) {
  const stamp = item.codeKey && thumbVersions.value[item.codeKey]
  return stamp ? `/api/thumb/${encodeURIComponent(item.codeKey!)}?t=${stamp}` : thumbOf(item)
}
// 출연자·판매자 이름을 누르면 전체 탭·출처 전체에서 그 이름으로 검색
const detailIndex = computed(() => props.detailKey
  ? props.detailKeys?.indexOf(props.detailKey) ?? -1
  : shown.value.findIndex(i => i.id === detail.value?.id))
function stepDetail(delta: number) {
  const index = detailIndex.value + delta
  if (props.detailKey) {
    const key = props.detailKeys?.[index]
    if (key) emit('select', key)
  } else if (shown.value[index]) showDetail(shown.value[index])
  else {
    const np = page.value + (delta > 0 ? 1 : -1)
    if (np < 1 || np > pages.value) return
    page.value = np; void fetchPage().then(() => { const l = shown.value; if (l.length) showDetail(delta > 0 ? l[0] : l[l.length - 1]) })
  }
}
const navIndex = computed(() => props.detailKey ? detailIndex.value : (page.value - 1) * PER_PAGE + detailIndex.value)
function searchFor(name: string) { detail.value = null; view.value = 'all'; source.value = 'all'; search.value = name.replace(/\s*\(.*\)$/, ''); apply() }
const codeInput = ref('')
const detailOpen = computed({ get: () => !!detail.value, set: v => { if (!v) detail.value = null } })
const showDetail = (item: VaultItem) => { detail.value = item; codeInput.value = item.codeManual || '' }
// 작업 모드(미확인만, 상세창에서): 켜면 설정한 쪽 수(workPages)만큼 프리뷰를 받고, 처리할 때마다 다음 작품 하나를 더 받음.
// 완료한 작품 프리뷰는 두 작품 지나면 지우고(바로 앞은 [이전]으로 다시 보게 남김), 보류는 남김
type WorkRef = { id: string; code?: string | null; codeKey?: string | null }
const work = ref(false)
const workList = ref<WorkRef[]>([])
const workPos = ref(0)
let workMax = 0, queuedTo = -1, beat: ReturnType<typeof setInterval> | undefined
const workKind = ref(new Map<string, 'done' | 'hold'>())
const heartbeat = (on: boolean) => fetch('/api/preview/work', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on, keys: on ? [workList.value[workPos.value]?.codeKey, workList.value[workPos.value - 1]?.codeKey].filter(Boolean) : [] }) }).catch(() => null)
// first: 작업 모드 시작. 서버가 새 목록에 없는 이전 작업 모드 프리뷰를 지우고 받음
async function queuePreviews(list: WorkRef[], first = false) {
  const items = list.filter(x => x.codeKey).map(x => ({ code: x.code || x.codeKey, key: x.codeKey }))
  if (!items.length) return
  const r = await fetch(first ? '/api/preview/work-start' : '/api/preview/queue-many', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items, work: true }) }).then(r => r.json()).catch(() => null)
  if (r?.paused) await fetch('/api/preview/run', { method: 'POST' }).catch(() => null)
}
// 화면에 보이는 제목(설정 › DB › DB설정 'TAPS 제목 앞 품번')
const showTitle = (i?: VaultItem | null) => i ? tapsTitle(titleOf(i), i.code || i.codeKey) : ''
// TAPS 즐겨찾기(태그·출연자, 라이브러리 FC2와 별개): 서버 vault.sqlite3 taps_fav
const favs = ref<Favorite[]>([])
const loadFavs = async () => { const r = await fetch('/api/taps/favorites').catch(() => null); if (r?.ok) favs.value = await r.json() }
async function setFav(kind: Favorite['kind'], name: string, on: boolean) {
  const r = await fetch('/api/taps/favorites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, name, on }) }).catch(() => null)
  if (r?.ok) favs.value = await r.json()
  else toast.add({ title: '즐겨찾기를 저장하지 못했습니다', color: 'error' })
}
void loadFavs()
const offFavs = onLive('sync', () => void loadFavs())
onBeforeUnmount(() => offFavs())
// 보는 작품에 있는 즐겨찾기(출연자 먼저)
const favHits = computed(() => {
  const i = detail.value; if (!i) return []
  const own = { actor: new Set([...(i.fc2?.actors || []).map(a => a.name), ...(i.meta?.actors || [])]), tag: new Set([...(i.tags || []), ...(i.fc2?.tags || []), ...(i.meta?.genres || [])]) }
  return (['actor', 'tag'] as const).flatMap(k => favs.value.filter(f => f.kind === k && own[k].has(f.name)))
})
// 지금 작품 뒤로 이미 받아 둔 프리뷰 개수(작품을 넘기거나 받기 하나가 끝났을 때 다시 셈)
const ready = ref<number>()
const countReady = coalesce(async () => {
  if (!work.value) return
  const keys = workList.value.slice(workPos.value + 1, workPos.value + 1001).flatMap(x => x.codeKey ? [x.codeKey] : [])
  const r = keys.length ? await fetch('/api/preview/have', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ keys }) }).then(r => r.ok ? r.json() : null).catch(() => null) : { count: 0 }
  if (r) ready.value = r.count
})
let doneSig = ''
const offReady = onLive('preview', data => {
  if (!work.value) return
  const e = JSON.parse(data), sig = e.removed ?? (e.items ?? []).filter((i: any) => i.status === 'done').map((i: any) => i.key + i.doneAt).join()
  if (sig !== doneSig) { doneSig = sig; void countReady() }
})
watch([work, workPos], ([on]) => { ready.value = on ? ready.value : undefined; void countReady() })
onBeforeUnmount(() => offReady())
// DB 정보·샘플 이미지 미리 받기(서버가 필요한 것만 하나씩)
const queueDb = (list: WorkRef[], opt: { reset?: boolean; front?: boolean } = {}) => {
  const keys = list.flatMap(x => x.codeKey ? [x.codeKey] : [])
  if (keys.length) void fetch('/api/meta/work', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ keys, ...opt }) }).catch(() => null)
}
const workRefresh = coalesce(async () => {
  const id = detail.value?.id; if (!id) return
  const it = (await getPage({ only: id })).items[0]
  if (it && detail.value?.id === id) detail.value = it
})
async function workShow(i: number) {
  const r = workList.value[i]; if (!r) return
  const d = await getPage({ only: r.id })
  const it = d.items[0]
  if (it) showDetail(it)
}
// 기록(처리·다운로드 수)은 서버에 하나(work_session.rs): [작업 끝]을 누를 때까지 기기가 바뀌어도 이어지고, 한 번에 한 화면에서만 씀
type WorkState = { run?: string; resumed?: boolean; done: number; downloads: number; left: number; query: Record<string, string>; owner?: { name: string; at: number } | null; error?: string }
const workDone = ref(0), workDownloads = ref(0), marking = ref(false), starting = ref(false)
const workLeft = computed(() => workList.value.length - workKind.value.size)
const takeover = ref<WorkState | null>(null)
let run = ''
const workClient = () => {
  let id = localStorage.getItem('taps-work-client')
  if (!id) localStorage.setItem('taps-work-client', id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''))
  return id
}
const deviceName = () => { const u = navigator.userAgent; return /iPhone|iPad|Android/.exec(u)?.[0] || (/Windows/.test(u) ? 'Windows PC' : /Mac/.test(u) ? 'Mac' : '다른 브라우저') }
async function workCall(action: string, body: Record<string, unknown> = {}): Promise<{ status: number; data: WorkState | null }> {
  const r = await fetch(`/api/work/${action}`, { method: 'POST', keepalive: action === 'leave', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ run, ...body }) }).catch(() => null)
  const data = await r?.json().catch(() => null) ?? null
  if (r?.ok && data) { workDone.value = data.done; workDownloads.value = data.downloads }
  return { status: r?.status ?? 0, data }
}
// 다른 기기가 이어받았으면 이 화면의 작업 모드를 닫음(프리뷰 heartbeat 끄기는 안 보냄: 이어받은 쪽이 씀)
function lostWork() {
  if (!work.value) return
  work.value = false; run = ''; clearInterval(beat); detail.value = null
  toast.add({ title: '다른 기기에서 작업을 이어받았습니다', description: '기록은 그대로 이어집니다.', color: 'warning' })
  void fetchPage()
}
const workBeat = coalesce(async () => {
  if (!work.value) return
  const mine = run, r = await workCall('beat', { left: workLeft.value })
  if (r.status === 409 && mine === run) lostWork()
  else if (work.value) void heartbeat(true)
})
const offWork = [onLive('work', () => void workBeat()), onLive('sync', () => void workBeat())]
onBeforeUnmount(() => offWork.forEach(f => f()))
const workRegistered = (key: string) => { if (work.value) void workCall('download', { key }) }
async function startWork(take = false) {
  if (starting.value) return
  starting.value = true; takeover.value = null
  try {
    const { view: _v, page: _p, size: _s, ...query } = Object.fromEntries(params())
    for (;;) {
      const { status, data: s } = await workCall('start', { client: workClient(), name: deviceName(), query, take })
      if (status === 409 && s?.owner) { takeover.value = s; return }
      if (!s?.run) throw new Error(s?.error || (status === 404 || status === 405 ? '서버를 0.8.37 이상으로 업데이트해야 작업 모드를 쓸 수 있습니다.' : '작업 모드를 시작하지 못했습니다.'))
      run = s.run
      const list = (await getPage({ ...s.query, view: 'unread', ids: 'true', page: '1', size: '1' })).ids || []
      if (!list.length) {
        await workCall('end'); run = ''
        if (s.resumed) continue // 예전 작업은 남은 것이 없음 → 지금 필터로 새로
        toast.add({ title: '작업할 미확인 작품이 없습니다', color: 'warning' }); return
      }
      workList.value = list; workPos.value = 0; workMax = 0; workKind.value = new Map()
      if (s.resumed) toast.add({ title: `이어서 작업합니다 · 처리 ${s.done} · 다운로드 ${s.downloads}`, description: JSON.stringify(Object.entries(s.query).sort()) === JSON.stringify(Object.entries(query).sort()) ? undefined : '처음 시작할 때의 필터·정렬을 씁니다. 바꾸려면 [작업 끝]을 누르고 다시 시작하세요.', color: 'info' })
      break
    }
    const list = workList.value
    const ahead = await fetch('/api/preview').then(r => r.ok ? r.json() : null).then(p => Number(p?.workPages) || 1).catch(() => 1)
    const first = list.slice(0, PER_PAGE * ahead); queuedTo = first.length - 1
    work.value = true; void workBeat(); clearInterval(beat); beat = setInterval(() => void workBeat(), 60_000)
    void queuePreviews(first, true); queueDb(first, { reset: true })
    await workShow(0)
    if (work.value && !detail.value) throw new Error('작품을 불러오지 못했습니다.')
  } catch (e) {
    if (work.value) stopWork(); else if (run) { void workCall('leave'); run = '' }
    toast.add({ title: String(e instanceof Error ? e.message : e), color: 'error' })
  } finally { starting.value = false }
}
// 상세창 닫기·다른 화면으로 가기: 기록은 두고 멈추기만
function stopWork() { work.value = false; clearInterval(beat); void workCall('leave'); run = ''; void heartbeat(false); void fetchPage() }
// [작업 끝]·모두 처리: 기록을 지움
async function endWork(all = false) {
  const { status, data: s } = await workCall('end')
  if (status === 409) { lostWork(); return }
  if (status !== 200) { toast.add({ title: s?.error || '작업을 끝내지 못했습니다. 연결을 확인하고 다시 누르세요.', color: 'error' }); return }
  work.value = false; run = ''; clearInterval(beat); void heartbeat(false); detail.value = null
  toast.add({ title: all ? '작업할 미확인 작품을 모두 처리했습니다' : '작업을 끝냈습니다', description: `처리 ${s!.done} · 다운로드 ${s!.downloads}`, color: 'success' })
  void fetchPage()
}
async function workMark(kind: 'done' | 'hold') {
  const it = detail.value; if (!it || marking.value) return
  marking.value = true
  try {
    const left = workLeft.value - (workKind.value.has(it.id) ? 0 : 1)
    const r = await workCall('mark', { id: it.id, kind, left })
    if (!work.value) return
    if (r.status === 409) { lostWork(); return }
    if (r.status !== 200) { toast.add({ title: r.data?.error || '저장하지 못했습니다. 연결을 확인하고 다시 누르세요.', color: 'error' }); return }
    const saved = change(it, kind === 'done' ? { status: 'done', completedAt: Date.now() } : { status: 'reviewing', completedAt: null })
    workKind.value.set(it.id, kind)
    const next = workPos.value + 1
    if (next > workMax) {
      workMax = next
      const old = workList.value[next - 2]
      if (old?.codeKey && workKind.value.get(old.id) === 'done') void fetch(`/api/preview/item/${encodeURIComponent(old.codeKey)}`, { method: 'DELETE' }).catch(() => null)
      if (workList.value[queuedTo + 1]) { queuedTo++; void queuePreviews([workList.value[queuedTo]!]); queueDb([workList.value[queuedTo]!]) }
    }
    if (next >= workList.value.length) { await saved; await endWork(true); return }
    workPos.value = next; void heartbeat(true)
    queueDb([workList.value[next]!], { front: true })
    await workShow(next)
  } finally { marking.value = false }
}
// [이전]은 바로 앞 작품 하나까지만(그 프리뷰는 남아 있음)
function workPrev() { if (workPos.value > 0 && workPos.value >= workMax) { workPos.value--; void heartbeat(true); void workShow(workPos.value) } }
watch(detail, v => { if (!v && work.value) stopWork() })
onBeforeUnmount(() => { if (work.value) { work.value = false; clearInterval(beat); void workCall('leave'); void heartbeat(false) } })
const editorOpen = ref(false)
// 편집 자동완성: 편집 창을 처음 열 때 전체 목록을 한 번 받음
const allItems = ref<VaultItem[] | null>(null)
watch(editorOpen, o => { if (o && !allItems.value) loadTaps().then(r => { allItems.value = r }).catch(() => {}) })
const suggest = computed(() => editorOpen.value && allItems.value ? buildSuggest(allItems.value.filter(i => !i.deletedAt) as any) : null)
// 편집 창 저장: 제목·품번이 바뀌면 품번 칸을 확장과 같은 규칙으로 계산해 함께 보냄
async function saveItem(fields: Record<string, any>) {
  const item = detail.value
  if (!item) return
  if (!Object.keys(fields).length) { editorOpen.value = false; return }
  const out: Record<string, any> = { ...fields }
  delete out.codeManual
  if ('codeManual' in fields) Object.assign(out, codeFields(urlTitleOf(item) || item.title, 'codeManual' in fields ? fields.codeManual || '' : item.codeManual || '', item.url, 'codeManual' in fields ? '' : item.code || ''))
  if ('codeManual' in fields && !confirm('품번을 바꾸면 같은 품번 항목이 있을 때 하나로 합쳐집니다. 저장할까요?')) return
  if (fields.status === 'done' && item.status !== 'done') out.completedAt = Date.now()
  if (await change(item, out as Fields)) editorOpen.value = false
}
async function saveCode() {
  const item = detail.value
  if (!item) return
  await change(item, codeFields(urlTitleOf(item) || item.title, codeInput.value, item.url))
}

// 메모 / 태그
const editing = ref<VaultItem | null>(null)
const note = ref('')
const tagText = ref('')
const editOpen = computed({ get: () => !!editing.value, set: v => { if (!v) editing.value = null } })
const showEdit = (item: VaultItem) => { editing.value = item; note.value = item.note || ''; tagText.value = (item.tags || []).join(', ') }
async function saveEdit() {
  const item = editing.value
  if (!item) return
  const tags = [...new Set(tagText.value.split(',').map(t => t.trim()).filter(Boolean))]
  if (await change(item, { note: note.value, tags })) editing.value = null
}

function menu(item: VaultItem) {
  const info = [{ label: '상세 보기', icon: 'i-lucide-info', onSelect: () => showDetail(item) }]
  if (item.deletedAt !== null) return [info, [{ label: '휴지통에서 복원', icon: 'i-lucide-rotate-ccw', onSelect: () => act(item, 'restore') }]]
  return [info,
    [{ label: '새 탭으로 열기', icon: 'i-lucide-external-link', disabled: !item.url, onSelect: () => open(item) }],
    [{ label: '완료', icon: 'i-lucide-check', disabled: item.status === 'done', onSelect: () => act(item, 'done') },
     { label: '미확인으로', icon: 'i-lucide-circle', disabled: item.status === 'unread', onSelect: () => act(item, 'unread') },
     { label: '메모 / 태그', icon: 'i-lucide-pencil', onSelect: () => showEdit(item) }],
    [{ label: '휴지통으로', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => act(item, 'delete') }]]
}
const sub = (i: VaultItem) => [STATUS[i.status], i.rating != null ? `★${i.rating}` : '', domain(i.url), i.supjav?.date, i.note ? '메모' : '', got(i) ? '받음' : '', i.files?.count ? '파일' : '', i.nyaa?.downloaded?.slot].filter(Boolean).join(' · ')

// 작업 모드 중에는 보는 작품만 새로(목록은 끝날 때)
const live = () => void (work.value ? workRefresh() : refresh())
const offVault = onLive('vault', live)
const offSync = onLive('sync', live)
onMounted(() => { if (props.detailKey || !restore()) void refresh() })
watch(() => props.detailKey, () => void refresh())
onBeforeUnmount(() => { offVault(); offSync(); if (!props.detailKey && res.value) saveCache() })
</script>

<template>
  <section class="flex flex-col gap-3">
    <template v-if="!detailKey">
    <div class="grid grid-cols-5 gap-2">
      <div v-for="[key, label] in [['total', '보관함 전체'], ['unread', '미확인'], ['reviewing', '보류'], ['done', '완료'], ['trash', '휴지통']]" :key="key" class="rounded-lg bg-elevated px-2 py-2 sm:px-3">
        <strong class="block text-base sm:text-lg">{{ counts[key as keyof typeof counts].toLocaleString() }}</strong><span class="text-xs text-muted">{{ label }}</span>
      </div>
    </div>
    <UTabs v-model="view" :items="tabs" :content="false" size="md" class="w-full" />
    <UTabs v-if="gotShown" v-model="gotSel" :items="gotTabs" :content="false" size="sm" class="w-full" aria-label="받음 여부" />
    <div class="flex flex-wrap gap-1.5">
      <UInput v-model="search" size="md" icon="i-lucide-search" @keydown.enter="apply" placeholder="제목, URL, 메모, 품번, 출연자, 판매자 검색" class="min-w-40 flex-1" :maxlength="500"><template v-if="search" #trailing><UButton type="button" color="neutral" variant="link" size="sm" icon="i-lucide-x" aria-label="검색어 지우기" @click="search = ''" /></template></UInput>
      <UButton size="md" :variant="dirty ? 'solid' : 'soft'" icon="i-lucide-search" :disabled="busy" @click="apply">검색</UButton>
      <UButton size="md" color="neutral" variant="soft" icon="i-lucide-refresh-cw" aria-label="새로고침" :disabled="busy" @click="refresh" />
    </div>
    <FilterFold storage-key="taps-filter-open" :active="activeFilters">
      <div class="flex flex-wrap gap-1.5">
        <USelect v-model="source" size="md" :items="sourceItems" class="w-32" aria-label="출처">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        </USelect>
        <USelect v-model="minRating" size="md" :items="minRatingItems" class="w-32" aria-label="최저 별점">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        </USelect>
        <div class="w-32"><SortSelect v-model="sort" v-model:direction="sortDir" size="md" :options="SORTS" label="정렬" /></div>
      </div>
      <FacetBar v-model="facet" :counts="res?.facets" storage-key="taps-facet" :favorites="favs" :fav-kinds="['tag', 'actor']" @fav="setFav" />
    </FilterFold>

    <div class="flex flex-wrap items-center gap-1.5">
      <UButton size="sm" color="neutral" :variant="selecting ? 'solid' : 'soft'" icon="i-lucide-list-checks" @click="selecting = !selecting; clearSel()">{{ selecting ? `${selected.size}개 선택` : '선택' }}</UButton>
      <UButton size="sm" color="primary" variant="soft" icon="i-lucide-play" :disabled="!!detailKey" :loading="starting" @click="startWork()">작업 모드</UButton>
      <SupjavCollect v-if="!selecting" />
      <span v-if="!selecting" class="text-sm text-muted">{{ total.toLocaleString() }}개</span>
      <template v-if="selecting">
        <template v-if="view !== 'trash'">
          <UButton size="sm" variant="soft" :disabled="busy || !selected.size" @click="bulk('done')">완료</UButton>
          <UButton size="sm" color="neutral" variant="soft" :disabled="busy || !selected.size" @click="bulk('unread')">미확인</UButton>
          <UButton size="sm" color="error" variant="soft" :disabled="busy || !selected.size" @click="bulk('delete')">휴지통</UButton>
          <UButton size="sm" variant="soft" icon="i-lucide-refresh-cw" :disabled="busy || dbBusy || !pickedCodes.length" @click="dbRefresh">선택 DB 갱신</UButton>
          <PreviewMany :items="pickedCodes" :disabled="busy" @done="clearSel(); selecting = false" />
        </template>
        <UButton v-else size="sm" variant="soft" :disabled="busy || !selected.size" @click="bulk('restore')">복원</UButton>
      </template>
      <UButton v-if="view === 'trash'" size="sm" color="error" variant="ghost" icon="i-lucide-trash-2" :disabled="busy || !counts.trash" @click="trashConfirm = true">휴지통 비우기</UButton>
      <div class="ml-auto flex items-center gap-1.5">
        <div role="group" aria-label="항목 열기 모드" class="inline-flex gap-0.5 rounded-lg bg-elevated p-0.5">
        <UButton v-for="mode in [false, true]" :key="String(mode)" size="sm" :aria-pressed="detailMode === mode"
          :color="detailMode === mode ? 'primary' : 'neutral'" :variant="detailMode === mode ? 'solid' : 'ghost'"
          :icon="mode ? 'i-lucide-panel-top' : 'i-lucide-external-link'" @click="detailMode = mode">{{ mode ? '상세' : '새 탭' }}</UButton>
      </div>
      <UFieldGroup role="group" aria-label="보기 방식">
        <UButton v-for="v in ([{ grid: false, icon: 'i-lucide-list', label: '목록 보기' }, { grid: true, icon: 'i-lucide-layout-grid', label: '그리드 보기' }] as const)" :key="v.label" size="sm" square
          :icon="v.icon" :aria-label="v.label" :title="v.label" :aria-pressed="gridView === v.grid" :color="gridView === v.grid ? 'primary' : 'neutral'" :variant="gridView === v.grid ? 'solid' : 'outline'" @click="gridView = v.grid" />
      </UFieldGroup>
      </div>
    </div>
    <NyaaDbJob ref="dbJob" v-model:busy="dbBusy" />
    <div v-if="selecting && items.length" class="flex flex-wrap items-center gap-3 px-2">
      <UCheckbox v-model="allOnPage" label="이 쪽 전체 선택" />
      <UButton size="xs" variant="soft" color="neutral" icon="i-lucide-list-checks" :loading="allBusy" @click="selectMatching">검색 결과 전체 선택 ({{ total.toLocaleString() }}개)</UButton>
      <UButton v-if="selected.size" size="xs" variant="ghost" color="neutral" @click="clearSel">선택 해제</UButton>
    </div>

    <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-if="busy && !res" class="py-8 text-center text-muted">불러오는 중…</p>
    <p v-else-if="res && !counts.total && !counts.trash" class="py-8 text-center text-muted">아직 보관함 항목이 없습니다. PC 탭 보관함에서 연동을 켜세요.</p>

    <div v-else-if="gridView" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="저장 항목">
      <p v-if="!shown.length" class="col-span-full py-8 text-center text-muted">표시할 항목이 없습니다.</p>
      <div v-for="item in shown" :key="item.id" class="relative flex flex-col overflow-hidden rounded-lg border border-default bg-elevated/40" :class="{ 'opacity-60': item.status === 'done' || item.deletedAt !== null }">
        <button type="button" class="text-left" :title="`${item.title}\n${item.url}`" @click="selecting ? toggle(item.id) : detailMode ? showDetail(item) : open(item)">
          <img v-if="imageOf(item)" :src="imageOf(item)" alt="" loading="lazy" referrerpolicy="no-referrer" class="aspect-[320/216] w-full bg-accented object-cover" />
          <span v-else class="grid aspect-[320/216] w-full place-items-center bg-accented text-muted"><UIcon name="i-lucide-image-off" class="size-6" /></span>
          <span class="line-clamp-2 px-2.5 pt-2 text-sm leading-snug">{{ showTitle(item) || '(제목 없음)' }}</span>
          <span v-if="item.rating != null" class="pointer-events-none absolute top-0 left-0 flex aspect-[320/216] w-full items-end p-1.5"><span class="rounded-md bg-black/65 px-1.5 text-xs font-semibold text-[#f5b301] tabular-nums">★{{ item.rating }}</span></span>
        </button>
        <div class="mt-auto flex items-center gap-1.5 px-2.5 pt-1 pb-1.5 text-xs text-muted">
          <UCheckbox v-if="selecting" :model-value="selected.has(item.id)" :aria-label="`${showTitle(item) || '제목 없음'} 선택`" @update:model-value="toggle(item.id)" />
          <span class="min-w-0 flex-1 truncate">{{ STATUS[item.status] }}<template v-if="item.supjav?.date"> · {{ item.supjav.date }}</template><template v-if="item.files?.count"> · 파일</template><template v-if="item.nyaa?.downloaded?.count"> · 받음<template v-if="item.nyaa.downloaded.slot"> · {{ item.nyaa.downloaded.slot }}</template></template></span>
          <UDropdownMenu :items="menu(item)" :content="{ align: 'end' }">
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" aria-label="항목 메뉴" :disabled="saving.has(item.id)" />
          </UDropdownMenu>
        </div>
      </div>
    </div>
    <ul v-else class="flex flex-col gap-1" aria-label="저장 항목">
      <li v-if="!shown.length" class="py-8 text-center text-muted">표시할 항목이 없습니다.</li>
      <li v-for="item in shown" :key="item.id" class="flex items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-elevated" :class="{ 'opacity-60': item.status === 'done' || item.deletedAt !== null }">
        <UCheckbox v-if="selecting" :model-value="selected.has(item.id)" :aria-label="`${showTitle(item) || '제목 없음'} 선택`" @update:model-value="toggle(item.id)" />
        <span class="grid size-7 shrink-0 place-items-center rounded-md bg-accented text-xs font-bold text-toned" aria-hidden="true">{{ (domain(item.url).replace(/^www\./, '').charAt(0) || '#').toUpperCase() }}</span>
        <button type="button" class="min-w-0 flex-1 text-left" :title="`${item.title}\n${item.url}`" @click="selecting ? toggle(item.id) : detailMode ? showDetail(item) : open(item)">
          <span class="block truncate font-medium">{{ showTitle(item) || '(제목 없음)' }}</span>
          <span class="block truncate text-xs text-muted">{{ sub(item) }}</span>
        </button>
        <UDropdownMenu :items="menu(item)" :content="{ align: 'end' }">
          <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" aria-label="항목 메뉴" :disabled="saving.has(item.id)" />
        </UDropdownMenu>
      </li>
    </ul>
    <div v-if="pages > 1" class="flex justify-center">
      <UPagination :page="page" :total="total" @update:page="goPage" :items-per-page="PER_PAGE" :sibling-count="1" size="sm" show-edges />
    </div>

    </template>
    <WorkDetailModal v-model:open="detailOpen" :title="showTitle(detail) || detail?.code || '작품 상세'">
      <template #body>
        <div v-if="detail" :key="detail.id" class="fc2-g">
          <!-- 작업 모드: 썸네일 자리에 프리뷰(재생 전엔 썸네일), 바로 아래 다운로드·넘기기/보류 -->
          <template v-if="work">
            <PreviewInline v-if="detail.codeKey" :key="'w' + detail.codeKey" :code="detail.code || detail.codeKey" :code-key="detail.codeKey" :poster="imageOf(detail)" />
            <p v-if="ready !== undefined" class="text-sm text-muted tabular-nums">다음 프리뷰 {{ ready }}개 준비됨</p>
            <div v-if="favHits.length" class="flex flex-wrap gap-1.5" aria-label="즐겨찾기">
              <UBadge v-for="f in favHits" :key="f.kind + f.name" size="lg" variant="soft" :color="f.kind === 'actor' ? 'error' : 'primary'">♥ {{ f.name }}</UBadge>
            </div>
            <NyaaDownload ref="download" v-if="detail.codeKey && !detail.deletedAt" :key="detail.codeKey" :code="detail.code ?? undefined" :code-key="detail.codeKey" :registered="workRegistered" />
            <!-- 다운로드가 걸린 작품만: 완료 누르기 전에 별점 -->
            <div v-if="download?.taken" class="flex justify-center"><StarRating class="[zoom:1.25]" :model-value="detail.rating ?? null" label="별점" @update:model-value="v => rate(detail!, v)" /></div>
            <div class="grid grid-cols-2 gap-2">
              <UButton size="lg" block :icon="download?.taken ? 'i-lucide-check' : 'i-lucide-skip-forward'" color="success" variant="solid" :disabled="marking" @click="workMark('done')">{{ download?.taken ? '완료' : '넘기기' }}</UButton>
              <UButton size="lg" block icon="i-lucide-pause" variant="solid" class="bg-amber-500 hover:bg-amber-600 text-black" :disabled="marking" @click="workMark('hold')">보류</UButton>
            </div>
          </template>
          <WorkScreenshots v-if="work && detail.codeKey && (detail.fc2?.screenshots ?? detail.meta?.screenshots)?.length" :key="'s' + detail.codeKey" :code-key="detail.codeKey" :shots="detail.fc2?.screenshots ?? detail.meta?.screenshots ?? []" />
          <WorkSummary :no-shots="work" :favs="favs" @fav="setFav" :item="detail" :image="work ? '' : imageOf(detail)" taps :search-for="detailKey ? undefined : searchFor">
            <template v-if="!work && detail.codeKey && !detail.deletedAt && !detail.files?.count && !download?.transfer?.done" #shots><PreviewButton :key="'p' + detail.codeKey" :code="detail.code || detail.codeKey" :code-key="detail.codeKey" /></template>
            <template #side>
            <div class="flex flex-wrap gap-2">
              <UButton v-if="detail.url" icon="i-lucide-external-link" variant="soft" @click="open(detail)">새 탭에서 열기</UButton>
              <NyaaPlay v-if="detail.codeKey && download?.transfer?.done" :key="detail.codeKey" :code-key="detail.codeKey" />
              <UButton icon="i-lucide-pencil" variant="soft" color="neutral" @click="editorOpen = true">편집</UButton>
            </div>
            <dl class="mini"><dt>별점</dt><dd><StarRating :model-value="detail.rating ?? null" label="별점" @update:model-value="v => rate(detail!, v)" /></dd></dl>
            </template>
          </WorkSummary>
          <div v-if="detail.codeKey && !detail.deletedAt" class="flex flex-wrap gap-2">
            <DbCollectButtons :key="detail.codeKey" :info="work ? { recentMissing: true } : detail" :code-key="detail.codeKey" :code="detail.code || detail.codeKey"
              :fc2="/^\d+$/.test(detail.codeKey)" @changed="live" />
          </div>
          <NyaaDownload ref="download" v-if="!work && detail.codeKey && !detail.deletedAt" :key="detail.codeKey" :code="detail.code ?? undefined" :code-key="detail.codeKey" />
          <p v-else-if="!work && !detail.deletedAt" class="text-muted">다운로드하려면 편집에서 품번을 입력하세요.</p>
        </div>
      </template>
      <template v-if="work" #footer>
        <UButton class="shrink-0 whitespace-nowrap" variant="soft" color="neutral" icon="i-lucide-chevron-left" :disabled="marking || workPos === 0 || workPos < workMax" @click="workPrev">이전</UButton>
        <span class="flex min-w-0 flex-col items-center text-center leading-tight tabular-nums">
          <b class="text-base">남음 {{ workLeft.toLocaleString() }}</b>
          <span class="text-xs text-muted flex flex-wrap justify-center gap-x-2"><span class="whitespace-nowrap">처리 {{ workDone.toLocaleString() }} / {{ (workDone + workLeft).toLocaleString() }}</span><span class="whitespace-nowrap">다운로드 {{ workDownloads }}</span></span>
        </span>
        <UButton class="shrink-0 whitespace-nowrap" variant="soft" color="error" icon="i-lucide-square" :disabled="marking" @click="endWork()">작업 끝</UButton>
      </template>
      <template v-else-if="detailIndex >= 0" #footer>
        <DetailNav gestures :busy="!!detailKey && detail?.codeKey !== detailKey" :index="navIndex" :total="detailKeys?.length ?? total" @step="stepDetail" />
      </template>
    </WorkDetailModal>
    <UModal :open="!!takeover" title="다른 기기에서 작업 중입니다" description="여기서 이어서 하면 그 기기의 작업 모드는 연결이 끊깁니다. 기록은 그대로 이어집니다." :ui="{ footer: 'grid grid-cols-2 gap-2' }" @update:open="v => { if (!v) takeover = null }">
      <template #body>
        <p v-if="takeover" class="tabular-nums"><b>{{ takeover.owner?.name }}</b> · 처리 {{ takeover.done }} · 남음 {{ takeover.left }}<br><span class="text-sm text-muted">마지막 사용 {{ new Date(takeover.owner?.at || 0).toLocaleString() }}</span></p>
      </template>
      <template #footer>
        <UButton block size="lg" @click="startWork(true)">여기서 이어서 하기</UButton>
        <UButton block size="lg" variant="outline" color="neutral" @click="takeover = null">취소</UButton>
      </template>
    </UModal>
    <ItemEditor v-model:open="editorOpen" :item="detail as any" :busy="!!detail && saving.has(detail.id)" :suggest="suggest" :img-src="ppThumb" @save="saveItem" />
    <UModal v-model:open="editOpen" title="메모 / 태그" :description="showTitle(editing) || '(제목 없음)'">
      <template #body>
        <form class="flex flex-col gap-3" @submit.prevent="saveEdit">
          <UFormField label="메모"><UTextarea v-model="note" :rows="4" class="w-full" /></UFormField>
          <UFormField label="태그 (쉼표로 구분)"><UInput v-model="tagText" class="w-full" /></UFormField>
          <div class="flex justify-end gap-2">
            <UButton type="submit" :loading="!!editing && saving.has(editing.id)">저장</UButton>
            <UButton color="neutral" variant="ghost" @click="editing = null">취소</UButton>
          </div>
        </form>
      </template>
    </UModal>
    <UModal v-model:open="trashConfirm" title="휴지통 비우기" :description="`휴지통 항목 ${counts.trash}개를 완전히 지웁니다.`">
      <template #body>
        <p class="text-sm">연동된 모든 PC의 탭 보관함에서도 지워지며 되돌릴 수 없습니다.</p>
        <div class="mt-4 flex justify-end gap-2">
          <UButton color="error" @click="emptyTrash">완전히 지우기</UButton>
          <UButton color="neutral" variant="ghost" @click="trashConfirm = false">취소</UButton>
        </div>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.fc2-g dd{white-space:pre-line;overflow-wrap:anywhere}
</style>
