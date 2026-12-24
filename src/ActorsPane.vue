<script setup lang="ts">
// 설정 › DB › 배우: 배우 DB 목록·검색·확인 필요·합치기·새 배우
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import SortSelect from './SortSelect.vue'
import FavSelect from './FavSelect.vue'
import ActorDetail from './ActorDetail.vue'
import Fc2Detail from './Fc2Detail.vue'
import { coalesce, onLive } from './live'
import { mergeWorks, toWorks, type Work } from './actor-works'
import { fetchLib, type Group, type LibData } from './fc2-groups'
import { fc2DbMode, loadFc2DbMode } from './fc2-db-mode'
import ViewToggle from './ViewToggle.vue'
import FilterFold from './FilterFold.vue'
import JobProgress, { type JobState } from './JobProgress.vue'
import { MIN_RATINGS } from './rating-filter'
import { ppThumb } from './code'
import { facetOf } from './FacetBar.vue'
import { actorApi, actorById, actorKey, actorOf, actors, actorTagCounts, loadActors, putActor, savePresets, tagPresets } from './actors'

const toast = useToast()
// 새로고침해도 그대로(검색어·위 탭·정렬·열린 배우 상세)
const q = ref(localStorage.getItem('actor-q') || '')
const view = ref<'all' | 'warn' | 'fav' | 'hidden'>((['all', 'warn', 'fav', 'hidden'].includes(localStorage.getItem('actor-view') || '') ? localStorage.getItem('actor-view') : 'all') as any)
const sort = ref<'works' | 'name' | 'rating' | 'updated'>((['works', 'name', 'rating', 'updated'].includes(localStorage.getItem('actor-sort') || '') ? localStorage.getItem('actor-sort') : 'works') as any)
const ACTOR_SORTS = [{ label: '작품 수순', value: 'works', desc: true }, { label: '이름순', value: 'name' }, { label: '별점순', value: 'rating', desc: true }, { label: '최근 수정순', value: 'updated', desc: true }]
const natural = (v: string) => ACTOR_SORTS.find(s => s.value === v)?.desc ? 'desc' : 'asc'
const sortDir = ref<'asc' | 'desc'>((['asc', 'desc'].includes(localStorage.getItem('actor-sort-dir') || '') ? localStorage.getItem('actor-sort-dir') : natural(sort.value)) as 'asc' | 'desc')
watch([q, view, sort, sortDir], ([a, b, c, d]) => { localStorage.setItem('actor-q', a); localStorage.setItem('actor-view', b); localStorage.setItem('actor-sort', c); localStorage.setItem('actor-sort-dir', d) })
// 필터(여러 개 함께, localStorage actor-filter)
const F0 = { min: 'all', photo: 'all', fetched: 'all', works: 'all', kind: 'all' }
type F = typeof F0
const f = ref<F>({ ...F0, ...(() => { try { const v = JSON.parse(localStorage.getItem('actor-filter') || '{}'); return Object.fromEntries(Object.entries(v).filter(([k, x]) => k in F0 && !(k === 'min' && x === 'rated'))) } catch { return {} } })() })
watch(f, v => { localStorage.setItem('actor-filter', JSON.stringify(v)) }, { deep: true })
// 태그 필터(고른 태그를 모두 가진 배우, localStorage actor-tags)
const tagSel = ref<string[]>((() => { try { const v = JSON.parse(localStorage.getItem('actor-tags') || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } })())
watch(tagSel, v => localStorage.setItem('actor-tags', JSON.stringify(v)), { deep: true })
const hasT = (a: { tags?: string[] }, t: string) => (a.tags || []).some(x => x.toLowerCase() === t.toLowerCase())
const togT = (t: string) => { tagSel.value = tagSel.value.some(x => x.toLowerCase() === t.toLowerCase()) ? tagSel.value.filter(x => x.toLowerCase() !== t.toLowerCase()) : [...tagSel.value, t] }
const activeN = computed(() => Object.entries(f.value).filter(([k, v]) => v !== (F0 as any)[k]).length + tagSel.value.length)
const layout = ref<'grid' | 'list'>(localStorage.getItem('actor-layout') === 'grid' ? 'grid' : 'list')
watch(layout, v => localStorage.setItem('actor-layout', v))
// 페이지(고르는 방식은 FC2 DB모드와 같고, 값은 배우 목록만 따로 기억)
const PAGE_SIZES = [24, 48, 96].map(n => ({ label: `${n}개씩`, value: n }))
const pageSize = ref([24, 48, 96].includes(Number(localStorage.getItem('actor-page-size'))) ? Number(localStorage.getItem('actor-page-size')) : 48)
const page = ref(Number(localStorage.getItem('actor-page')) || 1)
watch(pageSize, v => localStorage.setItem('actor-page-size', String(v)))
watch(page, v => localStorage.setItem('actor-page', String(v)))
const picked = ref<number[]>([])
const selecting = ref(false)
watch(selecting, on => { if (!on) picked.value = [] })
const tap = (id: number) => { if (selecting.value) pick(id); else openId.value = id }
const openId = ref<number | null>(null)
watch(openId, v => { if (v == null) localStorage.removeItem('actor-open'); else localStorage.setItem('actor-open', String(v)) })
// 배우 작품 상세: 받아 둔 라이브러리·DB 목록으로 상세창만(숨은 목록 화면 없음, docs/fc2-detail-split-plan.md)
const libs = ref<{ l: LibData | null; d: LibData | null }>({ l: null, d: null })
const work = ref<Group>(); const workDb = ref(false)
function openWork(key: string, db?: boolean) { const g = libs.value[db ? 'd' : 'l']?.groups.find(x => x.key === key); if (g) { work.value = g; workDb.value = !!db } else toast.add({ title: '작품 목록에 없습니다' }) }
async function workChanged() { const db = workDb.value; const d = await fetchLib(db); if (!d) return; libs.value = { ...libs.value, [db ? 'd' : 'l']: d }; works.value = mergeWorks(toWorks(libs.value.l?.info), toWorks(libs.value.d?.info, true)); const k = work.value?.key; if (k) work.value = d.groups.find(x => x.key === k) || work.value }
// 새 배우 창: 대표 이름(필수)·다른 예명(쉼표)·메모 → 만들고 그 배우 상세(편집 모드) 열기
const newOpen = ref(false)
const nf = ref({ name: '', alias: '', note: '' })
const editNew = ref(false)
const taken = computed(() => [nf.value.name, ...nf.value.alias.split(/[,、，]/)].map(x => x.trim()).filter(Boolean).map(n => ({ n, a: actorOf(n) })).filter(x => x.a))
const loading = ref(true)
const works = ref<Work[]>([])

async function loadWorks() { const [l, d] = await Promise.all([fetchLib(false), fc2DbMode.value ? fetchLib(true) : Promise.resolve(null)]); libs.value = { l, d }; works.value = mergeWorks(toWorks(l?.info), toWorks(d?.info, true)) }
// 작품 목록(작품 칸·상세창용)은 배우 상세를 처음 열 때만 받음
let worksLoaded = false
watch(openId, v => { if (v != null && !worksLoaded) { worksLoaded = true; void loadWorks() } }, { immediate: true })
watch(fc2DbMode, () => { if (worksLoaded) void loadWorks() })
// 썸네일 바뀜 실시간 알림: 그 작품 썸네일 주소에 번호를 붙여 다시 받게(배우 상세 작품 칸·작품 상세창)
const tver = ref<Record<string, number>>({})
const bust = (u: string) => { if (!u.startsWith('/api/thumb/')) return u; const k = decodeURIComponent(u.slice(11).split('?')[0]); return tver.value[k] ? `${u}${u.includes('?') ? '&' : '?'}t=${tver.value[k]}` : u }
let offThumb = () => {}
onMounted(() => { offThumb = onLive('thumb', d => { try { const k = JSON.parse(d).key; tver.value = { ...tver.value, [k]: (tver.value[k] || 0) + 1 } } catch { /* 무시 */ } }) })
onUnmounted(() => offThumb())
onMounted(async () => {
  // 배우 표·DB 모드 값을 먼저 받아야 예명→대표 이름 묶기·DB 폴더 작품 읽기가 맞음
  await Promise.all([loadActors(true), loadFc2DbMode()])
  { const o = Number(localStorage.getItem('actor-open')); if (o && actors.value.some(x => x.id === o)) openId.value = o }
  void jobPoll()
  if (!restore()) await fetchPage()
  loading.value = false
})
// 작품 수는 서버가 셈(a.works: lib=영상 폴더, db=DB 폴더에만, 0.7.12-test11) → 큰 작품 목록 없이 바로 정렬. DB 폴더 작품은 DB 모드 켰을 때만 셈
const dbCount = computed(() => new Map(actors.value.map(a => [a.name, fc2DbMode.value ? a.works?.db || 0 : 0])))
const count = computed(() => new Map(actors.value.map(a => [a.name, (a.works?.lib || 0) + (fc2DbMode.value ? a.works?.db || 0 : 0)])))
const kinds = computed(() => new Map(actors.value.map(a => [a.name, new Set(a.works?.kinds || [])])))
type A = typeof actors.value[number]
const OPTS: { key: keyof F; label: string; items: { value: string; label: string }[] }[] = [
  { key: 'min', label: '최저 별점', items: MIN_RATINGS },
  { key: 'photo', label: '사진', items: [{ value: 'all', label: '사진 전체' }, { value: 'yes', label: '사진 있음' }, { value: 'no', label: '사진 없음' }] },
  { key: 'fetched', label: 'DB', items: [{ value: 'all', label: 'DB 전체' }, { value: 'yes', label: 'DB 있음' }, { value: 'no', label: 'DB 없음' }] },
  { key: 'works', label: '작품', items: [{ value: 'all', label: '작품 전체' }, { value: '0', label: '작품 0개' }, { value: '1', label: '1개 이상' }, { value: 'db', label: 'DB에만 있음' }, { value: 'missing', label: '없는 FC2DB 작품 있음' }] },
  { key: 'kind', label: '작품 종류', items: [{ value: 'all', label: '종류 전체' }, { value: 'fc2', label: 'FC2 작품' }, { value: 'other', label: 'FC2 아닌 작품' }] },
]
// 서버가 거르고 정렬해서 한 쪽만 줌(docs/server-paging-plan.md, /api/actors/page). 검색어·필터·태그·정렬은 [검색]으로 적용, 위 탭·쪽은 바로
type PageRes = { total: number; page: number; pages: number; items: A[]; all: number; warn: number; opts: Record<string, Record<string, number>>; tagCounts: [string, number][]; ids?: number[] }
const res = ref<PageRes | null>(null)
type Applied = { q: string; f: F; tags: string[]; sort: string; dir: string }
const draft = (): Applied => ({ q: q.value.trim(), f: { ...f.value }, tags: [...tagSel.value], sort: sort.value, dir: sortDir.value })
const applied = ref<Applied>(draft())
const dirty = computed(() => JSON.stringify(draft()) !== JSON.stringify(applied.value))
const params = (extra: Record<string, string> = {}) => { const a = applied.value; return new URLSearchParams({ view: view.value, q: a.q, tags: JSON.stringify(a.tags), ...a.f, sort: a.sort, dir: a.dir, db: fc2DbMode.value ? 'true' : 'false', page: String(page.value), size: String(pageSize.value), ...extra }) }
async function getPage(extra: Record<string, string> = {}): Promise<PageRes> { const r = await fetch('/api/actors/page?' + params(extra)); const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.error || '불러오지 못했습니다.'); return d }
const CACHE_KEY = 'actor-page-cache'
const saveCache = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ applied: applied.value, view: view.value, page: page.value, res: res.value, scroll: window.scrollY })) } catch { /* 못 함 */ } }
let restoring = false
function restore() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (!c?.res) return false
    restoring = true; applied.value = c.applied; q.value = c.applied.q; f.value = c.applied.f; tagSel.value = c.applied.tags; sort.value = c.applied.sort; sortDir.value = c.applied.dir
    view.value = c.view; page.value = c.page; res.value = c.res
    void nextTick(() => { restoring = false; window.scrollTo(0, c.scroll || 0) }); return true
  } catch { restoring = false; return false }
}
let seq = 0
async function fetchPage() {
  const my = ++seq
  try { const d = await getPage(); if (my !== seq) return; res.value = d; page.value = d.page; saveCache() }
  catch (e) { if (my === seq) toast.add({ title: String(e instanceof Error ? e.message : e), color: 'error' }) }
}
function apply() { applied.value = draft(); page.value = 1; picked.value = []; void fetchPage() }
function goPage(p: number) { page.value = p; void fetchPage(); window.scrollTo(0, 0) }
watch(view, () => { if (restoring) return; page.value = 1; void fetchPage() })
watch(pageSize, () => { if (restoring) return; page.value = 1; void fetchPage() })
watch(fc2DbMode, () => { if (!restoring && res.value) void fetchPage() })
const isWarn = (a: A) => a.warn && !a.ok && !a.ignored && !a.members?.length
const warnN = computed(() => res.value?.warn ?? 0)
const tagItems = computed(() => (res.value?.tagCounts || []).map(([n, c]) => ({ value: n, label: n, suffix: c.toLocaleString() })))
// 태그 즐겨찾기 = 자주 쓰는 태그(서버 tag_presets)
const tagFavs = computed(() => tagPresets.value.map(name => ({ kind: 'tag', name })))
const hasSel = (t: string) => tagSel.value.some(x => x.toLowerCase() === t.toLowerCase())
const isPreset = (t: string) => tagPresets.value.some(x => x.toLowerCase() === t.toLowerCase())
const setPreset = (t: string, on: boolean) => savePresets(on ? [...tagPresets.value, t] : tagPresets.value.filter(x => x.toLowerCase() !== t.toLowerCase()))
const optItems = computed(() => OPTS.map(o => ({ ...o, items: o.items.map(i => ({ value: i.value, label: i.value === 'all' ? i.label : `${i.label} (${res.value?.opts?.[o.key]?.[i.value] ?? 0})` })) })))
const total = computed(() => res.value?.total ?? 0)
// 고친 배우는 받아 둔 배우 표(store) 값으로 보임
const list = computed<A[]>(() => (res.value?.items || []).map(x => actorById.value.get(x.id) ?? x))
async function allIds() { return (await getPage({ ids: 'true', size: '1', page: '1' })).ids || [] }
// 정보 한 번에 가져오기(서버 작업)
const job = ref<JobState | null>(null)
const jobShown = ref(false)
const ask = ref(false)
const askPicked = ref(false)
const refetch = ref(false)
let jobTimer = 0
let offJob = () => {}
onMounted(() => { offJob = onLive('actorjob', coalesce(jobPoll)) }) // 배우 정보 가져오기 진행: 실시간 알림으로
onUnmounted(() => { clearTimeout(jobTimer); offJob() })
async function jobPoll() {
  clearTimeout(jobTimer)
  const was = job.value?.running
  try { const r = await fetch('/api/actors/fetch'); if (r.ok) job.value = await r.json() } catch { /* 무시 */ }
  if (job.value?.running) jobShown.value = true
  else if (was) { await loadActors(true); void fetchPage(); toast.add({ title: `배우 정보 가져오기 끝 · 가져옴 ${job.value?.ok || 0} · 못 찾음 ${job.value?.missing || 0} · 실패 ${job.value?.failed || 0}`, description: job.value?.note || undefined, color: job.value?.note ? 'warning' : 'success', duration: 6000 }) }
}
async function startFetch() {
  const ids = askPicked.value ? picked.value : await allIds()
  ask.value = false
  const r = await actorApi('/api/actors/fetch', 'POST', { ids, refetch: refetch.value })
  if (!r.ok) return toast.add({ title: r.error || '실패', color: 'error' })
  await jobPoll()
}
const stopFetch = async () => { await fetch('/api/actors/fetch/stop', { method: 'POST' }); toast.add({ title: '지금 배우를 마치고 멈춥니다', duration: 1500 }) }
function openName(n: string) { const a = actors.value.find(x => x.name === n); if (a) openId.value = a.id }
const pageCount = computed(() => res.value?.pages ?? 1)
const pageItems = list
const actorNav = computed(() => { const i = list.value.findIndex(x => x.id === openId.value); return i >= 0 ? { index: (page.value - 1) * pageSize.value + i, total: total.value } : null })
function stepActor(d: number) {
  const i = list.value.findIndex(x => x.id === openId.value)
  const n = list.value[i + d]
  if (n) { editNew.value = false; openId.value = n.id; return }
  const np = page.value + (d > 0 ? 1 : -1)
  if (i < 0 || np < 1 || np > pageCount.value) return
  page.value = np; void fetchPage().then(() => { const l = list.value; if (l.length) { editNew.value = false; openId.value = (d > 0 ? l[0] : l[l.length - 1])!.id } })
}
function closeDetail() { openId.value = null; editNew.value = false; saveCache() }
async function pickAll() { picked.value = await allIds() }
const detailWorks = computed(() => { const a = actors.value.find(x => x.id === openId.value); return a ? works.value.filter(w => w.names.includes(a.name)).map(w => ({ key: w.key, code: w.key, title: w.title, thumb: w.thumb && bust(w.thumb), db: w.db })) : [] })
const pick = (id: number) => { picked.value = picked.value.includes(id) ? picked.value.filter(x => x !== id) : [...picked.value, id] }
async function merge() {
  const sel = actors.value.filter(a => picked.value.includes(a.id)).sort((x, y) => (count.value.get(y.name) || 0) - (count.value.get(x.name) || 0))
  if (sel.length < 2 || !confirm(`'${sel[0].name}'(으)로 합칠까요?\n${sel.slice(1).map(a => a.name).join(', ')}의 이름이 모두 예명으로 들어갑니다.`)) return
  const r = await actorApi('/api/actors/merge', 'POST', { into: sel[0].id, from: sel.slice(1).map(a => a.id) })
  if (!r.ok) return toast.add({ title: r.error || '실패', color: 'error' })
  picked.value = []; await loadActors(true); void fetchPage(); toast.add({ title: '합쳤습니다.', color: 'success' })
}
async function create() {
  const name = nf.value.name.trim(); if (!name || taken.value.length) return
  const r = await actorApi('/api/actors', 'POST', { name })
  if (!r.ok) { toast.add({ title: r.error || '실패', color: 'error' }); return }
  let a = r.data
  for (const n of nf.value.alias.split(/[,、，]/).map(x => x.trim()).filter(Boolean)) { const x = await actorApi(`/api/actors/${a.id}/names`, 'POST', { name: n }); if (x.ok) a = x.data }
  if (nf.value.note.trim()) { const x = await actorApi(`/api/actors/${a.id}`, 'PATCH', { note: nf.value.note.trim() }); if (x.ok) a = x.data }
  putActor(a); newOpen.value = false; nf.value = { name: '', alias: '', note: '' }; editNew.value = true; openId.value = a.id
}
</script>

<template>
  <section class="grid gap-3">
    <h2 class="text-lg font-bold">배우</h2>
    <p class="text-sm text-muted">출연자 이름마다 배우가 자동으로 생깁니다. 같은 사람은 합치면 다른 이름이 예명으로 들어가고, 라이브러리 필터·상세에서 한 사람으로 보입니다.</p>
    <UTabs v-model="view" :content="false" size="sm" :items="[{ label: `전체 ${res?.all ?? 0}`, value: 'all' }, { label: `확인 필요 ${warnN}`, value: 'warn' }, { label: '즐겨찾기', value: 'fav' }, { label: '숨김·묶음', value: 'hidden' }]" />
    <div class="flex flex-wrap gap-2 items-center">
      <UInput v-model="q" icon="i-lucide-search" placeholder="이름·예명 검색" @keydown.enter="apply" class="w-[22rem] max-w-full"><template v-if="q" #trailing><UButton type="button" color="neutral" variant="link" size="sm" icon="i-lucide-x" aria-label="검색어 지우기" @click="q = ''" /></template></UInput>
      <UButton :variant="dirty ? 'solid' : 'soft'" icon="i-lucide-search" @click="apply">검색</UButton>
      <ViewToggle v-model="layout" label="배우 보기 방식" />
    </div>
    <FilterFold storage-key="actor-filter-open" :active="activeN">
      <UButton v-if="activeN" size="sm" variant="soft" color="neutral" icon="i-lucide-rotate-ccw" class="justify-self-start" @click="f = { ...F0 }; tagSel = []; apply()">필터 모두 해제</UButton>
      <div class="filter-grid">
        <div class="filter-col">
          <USelectMenu v-model="tagSel" :items="tagItems" value-key="value" multiple placeholder="태그" aria-label="태그 필터" class="w-full">
            <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
            <template #default>{{ tagSel.length ? `태그 ${tagSel.length}개` : '태그' }}</template>
          </USelectMenu>
          <FavSelect block :kinds="[{ key: 'tag', label: '태그' }]" :favs="tagFavs" :on="t => hasSel(t.name)" @toggle="t => togT(t.name)" @remove="t => setPreset(t.name, false)" />
        </div>
        <SortSelect v-model="sort" v-model:direction="sortDir" :options="ACTOR_SORTS" label="정렬" />
        <USelect v-for="o in optItems" :key="o.key" v-model="f[o.key]" :items="o.items" :aria-label="o.label" />
      </div>
      <div v-if="tagSel.length" class="flex flex-wrap gap-1" aria-label="적용된 필터">
        <span v-for="t in tagSel" :key="t" class="inline-flex items-center">
          <UButton size="xs" icon="i-lucide-x" title="태그 빼기" @click="togT(t)">태그: {{ t }}</UButton>
          <button v-if="!isPreset(t)" type="button" class="px-1 text-[#f43f5e] cursor-pointer" :aria-label="`${t} 즐겨찾기`" title="즐겨찾기" @click="setPreset(t, true)">♡</button>
        </span>
      </div>
    </FilterFold>
    <div class="flex flex-wrap gap-2 items-center">
      <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-download" :disabled="!!job?.running" @click="askPicked = picked.length > 0; ask = true">정보 한 번에 가져오기</UButton>
      <span class="text-sm text-muted">{{ total }}명</span>
    </div>
    <JobProgress v-if="job && jobShown" :job="job" title="배우 정보 가져오기" @stop="stopFetch" @close="jobShown = false" @open="openName" />
    <UModal v-model:open="ask" title="배우 정보 한 번에 가져오기">
      <template #body>
        <div class="grid gap-3 text-sm">
          <URadioGroup v-model="askPicked" :items="[{ label: `지금 목록 ${total}명`, value: false }, { label: `고른 배우 ${picked.length}명`, value: true, disabled: !picked.length }]" />
          <UCheckbox v-model="refetch" label="이미 가져온 배우도 다시 가져오기" />
          <p class="text-muted">배우마다 FC2DB 번호가 있으면 FC2DB(사진·예명·출연작), 번호가 없거나 사진이 없으면 MetaTube에서 이름이 정확히 같은 배우만 저장합니다. 사진은 없을 때만 넣고, 예명은 더하기만 합니다. 배우 사이 2~4초 쉬어서 700명이면 1시간쯤 걸립니다. 화면을 닫아도 서버에서 계속합니다.</p>
          <div class="flex justify-end gap-2"><UButton icon="i-lucide-download" @click="startFetch">시작</UButton><UButton variant="ghost" color="neutral" @click="ask = false">취소</UButton></div>
        </div>
      </template>
    </UModal>
    <div class="flex flex-wrap gap-2 items-center">
      <UButton size="sm" variant="soft" icon="i-lucide-plus" @click="newOpen = true">새 배우</UButton>
      <UButton size="sm" :variant="selecting ? 'solid' : 'soft'" color="neutral" icon="i-lucide-list-checks" @click="selecting = !selecting">{{ selecting ? `${picked.length}명 선택` : '선택' }}</UButton>
      <template v-if="selecting"><UButton size="sm" variant="ghost" color="neutral" @click="pickAll">전체 선택 ({{ total }})</UButton></template>
      <template v-if="picked.length"><UButton size="sm" :disabled="picked.length < 2" icon="i-lucide-merge" @click="merge">합치기</UButton><UButton size="sm" variant="ghost" color="neutral" @click="picked = []">해제</UButton></template>
    </div>
    <p v-if="loading" class="text-sm text-muted">불러오는 중…</p>
    <template v-else>
      <p class="text-sm text-muted flex flex-wrap items-center gap-2"><span>{{ total.toLocaleString() }}명<template v-if="pageCount > 1"> ({{ ((page - 1) * pageSize + 1).toLocaleString() }}~{{ Math.min(page * pageSize, total).toLocaleString() }})</template></span><USelect v-model="pageSize" :items="PAGE_SIZES" size="xs" class="w-24 ml-auto" aria-label="한 페이지 개수" /></p>
      <div v-if="pageCount > 1" class="pager"><UPagination :page="page" :total="total" @update:page="goPage" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
    </template>
    <div v-if="layout === 'grid'" class="cards">
      <div v-for="a in pageItems" :key="a.id" class="card" :class="{ on: picked.includes(a.id) }">
        <button type="button" class="pic" @click="tap(a.id)"><img v-if="a.photo" :src="`/api/actors/${a.id}/photo?v=${a.photo}`" alt="" loading="lazy" /><UIcon v-else name="i-lucide-user" class="size-10 text-muted" /><span v-if="a.rating || a.fav" class="rb"><span v-if="a.rating" class="star">★{{ a.rating }}</span><span v-if="a.fav" class="heart">♥</span></span></button>
                <button type="button" class="cap" @click="tap(a.id)"><b><template v-if="isWarn(a)">⚠ </template>{{ a.name }}</b><small class="text-muted">작품 {{ count.get(a.name) || 0 }}<template v-if="dbCount.get(a.name)"> (DB {{ dbCount.get(a.name) }})</template></small></button>
        <div v-if="a.tags?.length" class="gtags"><button v-for="t in a.tags.slice(0, 3)" :key="t" type="button" class="gtag" @click="tagSel = [t]">{{ t }}</button><small v-if="a.tags.length > 3" class="text-muted">+{{ a.tags.length - 3 }}</small></div>
      </div>
    </div>
    <ul v-else class="rows">
      <li v-for="a in pageItems" :key="a.id" :class="{ on: picked.includes(a.id) }">
        <button type="button" class="row" @click="tap(a.id)">
          <span class="n"><template v-if="isWarn(a)">⚠ </template>{{ a.name }}</span>
          <small class="text-muted"><span v-if="a.rating" class="star">★{{ a.rating }}</span><span v-if="a.fav" class="heart">♥</span><template v-if="a.rating || a.fav"> · </template>{{ a.names.length > 1 ? `예명 ${a.names.length - 1} · ` : '' }}작품 {{ count.get(a.name) || 0 }}<template v-if="dbCount.get(a.name)"> (DB {{ dbCount.get(a.name) }})</template><template v-if="a.tags?.length"> · <span class="tg">{{ a.tags.slice(0, 3).join(' · ') }}<template v-if="a.tags.length > 3"> 외 {{ a.tags.length - 3 }}</template></span></template></small>
        </button>
      </li>
    </ul>
    <div v-if="pageCount > 1" class="pager"><UPagination :page="page" :total="total" @update:page="goPage" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
    <UModal v-model:open="newOpen" title="새 배우">
      <template #body>
        <div class="grid gap-3">
          <UFormField label="대표 이름" required><UInput v-model="nf.name" class="w-full" autofocus @keydown.enter="create" /></UFormField>
          <UFormField label="다른 예명" help="쉼표로 여러 개"><UInput v-model="nf.alias" class="w-full" /></UFormField>
          <UFormField label="메모"><UTextarea v-model="nf.note" :rows="2" autoresize class="w-full" /></UFormField>
          <p v-for="t in taken" :key="t.n" class="text-sm text-warning">'{{ t.n }}'은(는) '{{ t.a!.name }}' 배우의 이름입니다. <UButton size="xs" variant="link" @click="newOpen = false; openId = t.a!.id">그 배우 열기</UButton></p>
          <div class="flex justify-end gap-2"><UButton :disabled="!nf.name.trim() || !!taken.length" @click="create">추가</UButton><UButton variant="ghost" color="neutral" @click="newOpen = false">취소</UButton></div>
        </div>
      </template>
    </UModal>
    <ActorDetail :id="openId" :works="detailWorks" :start-edit="editNew" :nav="work ? null : actorNav" @tag="t => { tagSel = [t]; closeDetail() }" @close="closeDetail" @open="openWork" @step="stepActor" />
    <Fc2Detail :thumb-src="bust" :group="work" :views="(workDb ? libs.d : libs.l)?.watch || {}" :items="Object.values((workDb ? libs.d : libs.l)?.info || {}).map(x => x.item).filter(Boolean)" @close="work = undefined" @actor="id => { work = undefined; openId = id }" @changed="workChanged" @watched="(k, w) => { const x = workDb ? libs.d : libs.l; if (x) x.watch = { ...x.watch, [k]: w } }" />
  </section>
</template>

<style scoped>
.pager{display:flex;justify-content:center;margin:8px 0}
.rb{position:absolute;left:6px;bottom:6px;display:flex;gap:4px;align-items:center;padding:2px 7px;border-radius:6px;background:#18181b;font-size:.8rem;font-weight:600}.rb .heart{margin-left:0}.gtags{display:flex;gap:4px;align-items:center;padding:0 8px 8px;margin-top:-4px;overflow:hidden;white-space:nowrap}.gtag{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;padding:1px 6px;border-radius:5px;font-size:.72rem;color:var(--ui-primary);background:color-mix(in srgb,var(--ui-primary) 14%,var(--ui-bg));cursor:pointer}
.star{color:#facc15}.heart{color:#ef4444;margin-left:3px}
.rows{display:grid;gap:2px}.rows li{display:flex;gap:8px;align-items:center;border-radius:6px}.rows li.on{outline:2px solid var(--ui-primary);outline-offset:-2px}.row{flex:1;display:flex;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:6px;text-align:left;cursor:pointer;min-width:0}.row:hover{background:var(--ui-bg-elevated)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}.card{position:relative;display:grid;gap:4px;border-radius:8px;overflow:hidden;background:var(--ui-bg-elevated)}.card.on{outline:2px solid var(--ui-primary)}
.pic{position:relative;aspect-ratio:3/4;min-height:0;overflow:hidden;display:grid;place-items:center;cursor:pointer;background:var(--ui-bg-accented)}.pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.cap{display:grid;gap:2px;padding:4px 8px 8px;text-align:left;cursor:pointer;min-width:0}.cap b{font-size:.85rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tg{color:var(--ui-primary)}
</style>
