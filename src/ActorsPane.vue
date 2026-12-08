<script setup lang="ts">
// 설정 › DB › 배우: 배우 DB 목록·검색·확인 필요·합치기·새 배우
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import ActorDetail from './ActorDetail.vue'
import Fc2Detail from './Fc2Detail.vue'
import { mergeWorks, toWorks, type Work } from './actor-works'
import { fetchLib, type Group, type LibData } from './fc2-groups'
import { fc2DbMode, loadFc2DbMode } from './fc2-db-mode'
import ViewToggle from './ViewToggle.vue'
import FilterFold from './FilterFold.vue'
import JobProgress, { type JobState } from './JobProgress.vue'
import { MIN_RATINGS, ratingOk } from './rating-filter'
import { ppThumb } from './code'
import { facetOf } from './FacetBar.vue'
import { actorApi, actorKey, actorOf, actors, actorTagCounts, loadActors, putActor, tagPresets } from './actors'

const toast = useToast()
// DB 정리(docs/db-delete-cleanup-plan.md 3): 찾기 → 종류별 개수·목록 → 체크한 것만(경고창 = 이 창), 정리 전 서버가 백업
type CleanItem = { key?: string; id?: number; code?: string; title?: string; name?: string }
const clean = ref<{ files: number; works: CleanItem[]; touched: CleanItem[]; actors: CleanItem[] } | null>(null)
const cleanOpen = ref(false), cleanBusy = ref(false)
const cleanPick = ref<string[]>(['files', 'works', 'actors'])
const CLEAN_KINDS = [
  { k: 'files', label: '사라진 파일 기록', hint: '스캔 때 있었다가 지워진 파일' },
  { k: 'works', label: '빈 작품', hint: '파일이 하나도 없는 작품 정보' },
  { k: 'touched', label: '빈 작품(별점·메모·편집 있음)', hint: '직접 손댄 정보도 같이 사라집니다' },
  { k: 'actors', label: '빈 배우', hint: '파일 있는 작품에 안 나오고 손댄 정보 없는 배우' },
] as const
const cleanN = (k: string) => !clean.value ? 0 : k === 'files' ? clean.value.files : (clean.value as any)[k].length
async function openClean() {
  cleanOpen.value = true; clean.value = null; cleanPick.value = ['files', 'works', 'actors']
  const r = await actorApi('/api/db/clean')
  if (r.ok) clean.value = r.data; else { cleanOpen.value = false }
}
async function runClean() {
  cleanBusy.value = true
  const r = await actorApi('/api/db/clean', 'POST', { kinds: cleanPick.value.filter(k => cleanN(k)) })
  cleanBusy.value = false
  if (!r.ok) { toast.add({ title: r.error || '정리 실패', color: 'error' }); return }
  cleanOpen.value = false
  toast.add({ title: `DB 정리 끝 · 파일 기록 ${r.data.files} · 작품 ${r.data.works} · 배우 ${r.data.actors}`, color: 'success' })
  await loadActors()
}
// 새로고침해도 그대로(검색어·위 탭·정렬·열린 배우 상세)
const q = ref(localStorage.getItem('actor-q') || '')
const view = ref<'all' | 'warn' | 'fav' | 'hidden'>((['all', 'warn', 'fav', 'hidden'].includes(localStorage.getItem('actor-view') || '') ? localStorage.getItem('actor-view') : 'all') as any)
const sort = ref<'works' | 'name' | 'rating' | 'updated'>((['works', 'name', 'rating', 'updated'].includes(localStorage.getItem('actor-sort') || '') ? localStorage.getItem('actor-sort') : 'works') as any)
watch([q, view, sort], ([a, b, c]) => { localStorage.setItem('actor-q', a); localStorage.setItem('actor-view', b); localStorage.setItem('actor-sort', c) })
// 필터(여러 개 함께, localStorage actor-filter)
const F0 = { min: 'all', photo: 'all', src: 'all', fetched: 'all', works: 'all', alias: 'all', kind: 'all' }
type F = typeof F0
const f = ref<F>({ ...F0, ...(() => { try { return JSON.parse(localStorage.getItem('actor-filter') || '{}') } catch { return {} } })() })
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
watch([q, view, sort, pageSize, () => JSON.stringify(f.value), () => tagSel.value.join('|')], () => { page.value = 1 })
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
onMounted(async () => {
  // 배우 표·DB 모드 값을 먼저 받아야 예명→대표 이름 묶기·DB 폴더 작품 읽기가 맞음
  await Promise.all([loadActors(true), loadFc2DbMode()])
  { const o = Number(localStorage.getItem('actor-open')); if (o && actors.value.some(x => x.id === o)) openId.value = o }
  void jobPoll()
  loading.value = false
})
// 작품 수는 서버가 셈(a.works: lib=영상 폴더, db=DB 폴더에만, 0.7.12-test11) → 큰 작품 목록 없이 바로 정렬. DB 폴더 작품은 DB 모드 켰을 때만 셈
const dbCount = computed(() => new Map(actors.value.map(a => [a.name, fc2DbMode.value ? a.works?.db || 0 : 0])))
const count = computed(() => new Map(actors.value.map(a => [a.name, (a.works?.lib || 0) + (fc2DbMode.value ? a.works?.db || 0 : 0)])))
const kinds = computed(() => new Map(actors.value.map(a => [a.name, new Set(a.works?.kinds || [])])))
type A = typeof actors.value[number]
// 필터 항목별 검사. skip은 그 항목 하나를 빼고 개수를 셀 때
const TESTS: Record<keyof F, (a: A, v: string) => boolean> = {
  min: (a, v) => ratingOk(a.rating, v),
  photo: (a, v) => v === 'all' || (v === 'yes') === a.photo > 0,
  src: (a, v) => v === 'all' || (v === 'none' ? !a.links.length : a.links.some(l => v === 'metatube' ? l.source.startsWith('metatube') : l.source === v)),
  fetched: (a, v) => v === 'all' || (v === 'yes') === !!a.info?.fetchedAt,
  works: (a, v) => v === 'all' || (v === '0' ? !count.value.get(a.name) : v === '1' ? !!count.value.get(a.name) : v === 'db' ? !!dbCount.value.get(a.name) && dbCount.value.get(a.name) === count.value.get(a.name) : !!a.works?.missing),
  alias: (a, v) => v === 'all' || (v === 'yes') === a.names.length > 1,
  kind: (a, v) => v === 'all' || !!kinds.value.get(a.name)?.has(v),
}
const passF = (a: A, skip?: keyof F) => (Object.keys(TESTS) as (keyof F)[]).every(k => k === skip || TESTS[k](a, f.value[k]))
const OPTS: { key: keyof F; label: string; items: { value: string; label: string }[] }[] = [
  { key: 'min', label: '최저 별점', items: MIN_RATINGS },
  { key: 'photo', label: '사진', items: [{ value: 'all', label: '사진 전체' }, { value: 'yes', label: '사진 있음' }, { value: 'no', label: '사진 없음' }] },
  { key: 'src', label: '정보 출처', items: [{ value: 'all', label: '출처 전체' }, { value: 'fc2db', label: 'FC2DB 번호' }, { value: 'paipancon', label: 'paipancon 번호' }, { value: 'metatube', label: 'MetaTube 연결' }, { value: 'none', label: '번호 없음' }] },
  { key: 'fetched', label: '정보 가져옴', items: [{ value: 'all', label: '가져옴 전체' }, { value: 'yes', label: '가져옴' }, { value: 'no', label: '아직 안 가져옴' }] },
  { key: 'works', label: '작품', items: [{ value: 'all', label: '작품 전체' }, { value: '0', label: '작품 0개' }, { value: '1', label: '1개 이상' }, { value: 'db', label: 'DB에만 있음' }, { value: 'missing', label: '없는 FC2DB 작품 있음' }] },
  { key: 'alias', label: '예명', items: [{ value: 'all', label: '예명 전체' }, { value: 'yes', label: '예명 있음' }, { value: 'no', label: '이름 하나뿐' }] },
  { key: 'kind', label: '작품 종류', items: [{ value: 'all', label: '종류 전체' }, { value: 'fc2', label: 'FC2 작품' }, { value: 'other', label: 'FC2 아닌 작품' }] },
]
const isWarn = (a: typeof actors.value[number]) => a.warn && !a.ok && !a.ignored && !a.members?.length
const warnN = computed(() => actors.value.filter(isWarn).length)
const base = computed(() => {
  const k = actorKey(q.value)
  return actors.value.filter(a => (view.value === 'warn' ? isWarn(a) : view.value === 'fav' ? a.fav : view.value === 'hidden' ? a.ignored || !!a.members?.length : !a.ignored)
    && (!k || a.names.some(n => actorKey(n).includes(k))) && tagSel.value.every(t => hasT(a, t)))
})
const tagItems = computed(() => actorTagCounts.value.map(t => ({ value: t.name, label: `${t.name} (${base.value.filter(a => hasT(a, t.name)).length})` })))
const optItems = computed(() => OPTS.map(o => {
  const pool = base.value.filter(a => passF(a, o.key))
  return { ...o, items: o.items.map(i => ({ value: i.value, label: i.value === 'all' ? i.label : `${i.label} (${pool.filter(a => TESTS[o.key](a, i.value)).length})` })) }
}))
const list = computed(() => {
  const l = base.value.filter(a => passF(a))
  return l.sort(sort.value === 'name' ? (x, y) => x.name.localeCompare(y.name) : sort.value === 'rating' ? (x, y) => (y.rating || 0) - (x.rating || 0) : sort.value === 'updated' ? (x, y) => (y.updatedAt || 0) - (x.updatedAt || 0) : (x, y) => (count.value.get(y.name) || 0) - (count.value.get(x.name) || 0))
})
// 정보 한 번에 가져오기(서버 작업)
const job = ref<JobState | null>(null)
const jobShown = ref(false)
const ask = ref(false)
const askPicked = ref(false)
const refetch = ref(false)
let jobTimer = 0
onUnmounted(() => clearTimeout(jobTimer))
async function jobPoll() {
  clearTimeout(jobTimer)
  const was = job.value?.running
  try { const r = await fetch('/api/actors/fetch'); if (r.ok) job.value = await r.json() } catch { /* 무시 */ }
  if (job.value?.running) { jobShown.value = true; jobTimer = window.setTimeout(jobPoll, 2000) }
  else if (was) { await loadActors(true); toast.add({ title: `배우 정보 가져오기 끝 · 가져옴 ${job.value?.ok || 0} · 못 찾음 ${job.value?.missing || 0} · 실패 ${job.value?.failed || 0}`, description: job.value?.note || undefined, color: job.value?.note ? 'warning' : 'success', duration: 6000 }) }
}
async function startFetch() {
  const ids = askPicked.value ? picked.value : list.value.map(a => a.id)
  ask.value = false
  const r = await actorApi('/api/actors/fetch', 'POST', { ids, refetch: refetch.value })
  if (!r.ok) return toast.add({ title: r.error || '실패', color: 'error' })
  await jobPoll()
}
const stopFetch = async () => { await fetch('/api/actors/fetch/stop', { method: 'POST' }); toast.add({ title: '지금 배우를 마치고 멈춥니다', duration: 1500 }) }
function openName(n: string) { const a = actors.value.find(x => x.name === n); if (a) openId.value = a.id }
const pageCount = computed(() => Math.max(1, Math.ceil(list.value.length / pageSize.value)))
const pageItems = computed(() => list.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
watch([pageCount, loading], ([n]) => { if (!loading.value && page.value > n) page.value = n })
const actorNav = computed(() => { const i = list.value.findIndex(x => x.id === openId.value); return i >= 0 ? { index: i, total: list.value.length } : null })
function closeDetail() { const i = list.value.findIndex(x => x.id === openId.value); if (i >= 0) page.value = Math.floor(i / pageSize.value) + 1; openId.value = null; editNew.value = false }
const detailWorks = computed(() => { const a = actors.value.find(x => x.id === openId.value); return a ? works.value.filter(w => w.names.includes(a.name)).map(w => ({ key: w.key, code: w.key, title: w.title, thumb: w.thumb, db: w.db })) : [] })
const pick = (id: number) => { picked.value = picked.value.includes(id) ? picked.value.filter(x => x !== id) : [...picked.value, id] }
async function merge() {
  const sel = actors.value.filter(a => picked.value.includes(a.id)).sort((x, y) => (count.value.get(y.name) || 0) - (count.value.get(x.name) || 0))
  if (sel.length < 2 || !confirm(`'${sel[0].name}'(으)로 합칠까요?\n${sel.slice(1).map(a => a.name).join(', ')}의 이름이 모두 예명으로 들어갑니다.`)) return
  const r = await actorApi('/api/actors/merge', 'POST', { into: sel[0].id, from: sel.slice(1).map(a => a.id) })
  if (!r.ok) return toast.add({ title: r.error || '실패', color: 'error' })
  picked.value = []; await loadActors(true); toast.add({ title: '합쳤습니다.', color: 'success' })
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
    <UTabs v-model="view" :content="false" size="sm" :items="[{ label: `전체 ${actors.filter(a => !a.ignored).length}`, value: 'all' }, { label: `확인 필요 ${warnN}`, value: 'warn' }, { label: '즐겨찾기', value: 'fav' }, { label: '숨김·묶음', value: 'hidden' }]" />
    <div class="flex flex-wrap gap-2">
      <UInput v-model="q" icon="i-lucide-search" placeholder="이름·예명 검색" class="flex-1 min-w-48" />
      <USelect v-model="sort" :items="[{ label: '작품 수순', value: 'works' }, { label: '이름순', value: 'name' }, { label: '별점순', value: 'rating' }, { label: '최근 수정순', value: 'updated' }]" class="w-32" />
      <ViewToggle v-model="layout" label="배우 보기 방식" />
    </div>
    <FilterFold storage-key="actor-filter-open" :active="activeN">
      <div class="flex flex-wrap gap-2">
        <UButton v-if="activeN" size="sm" variant="soft" color="neutral" icon="i-lucide-rotate-ccw" @click="f = { ...F0 }; tagSel = []">필터 모두 해제</UButton>
        <USelectMenu v-model="tagSel" :items="tagItems" value-key="value" multiple placeholder="태그" aria-label="태그" class="w-44" />
        <USelect v-for="o in optItems" :key="o.key" v-model="f[o.key]" :items="o.items" :aria-label="o.label" class="w-44" />
      </div>
      <div v-if="tagPresets.length || tagSel.length" class="flex flex-wrap gap-1 items-center mt-2"><span class="text-xs text-muted">태그</span>
        <UButton v-for="t in [...new Set([...tagPresets, ...tagSel])]" :key="t" size="xs" :variant="tagSel.some(x => x.toLowerCase() === t.toLowerCase()) ? 'solid' : 'outline'" :color="tagSel.some(x => x.toLowerCase() === t.toLowerCase()) ? 'primary' : 'neutral'" @click="togT(t)">{{ t }}</UButton>
      </div>
    </FilterFold>
    <div class="flex flex-wrap gap-2 items-center">
      <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-download" :disabled="!!job?.running" @click="askPicked = picked.length > 0; ask = true">정보 한 번에 가져오기</UButton>
      <span class="text-sm text-muted">{{ list.length }}명</span>
    </div>
    <JobProgress v-if="job && jobShown" :job="job" title="배우 정보 가져오기" @stop="stopFetch" @close="jobShown = false" @open="openName" />
    <UModal v-model:open="ask" title="배우 정보 한 번에 가져오기">
      <template #body>
        <div class="grid gap-3 text-sm">
          <URadioGroup v-model="askPicked" :items="[{ label: `지금 목록 ${list.length}명`, value: false }, { label: `고른 배우 ${picked.length}명`, value: true, disabled: !picked.length }]" />
          <UCheckbox v-model="refetch" label="이미 가져온 배우도 다시 가져오기" />
          <p class="text-muted">배우마다 FC2DB 번호가 있으면 FC2DB(사진·예명·출연작), 번호가 없거나 사진이 없으면 MetaTube에서 이름이 정확히 같은 배우만 저장합니다. 사진은 없을 때만 넣고, 예명은 더하기만 합니다. 배우 사이 2~4초 쉬어서 700명이면 1시간쯤 걸립니다. 화면을 닫아도 서버에서 계속합니다.</p>
          <div class="flex justify-end gap-2"><UButton variant="ghost" color="neutral" @click="ask = false">취소</UButton><UButton icon="i-lucide-download" @click="startFetch">시작</UButton></div>
        </div>
      </template>
    </UModal>
    <UModal :open="cleanOpen" title="DB 정리" :ui="{ content: 'sm:max-w-lg' }" @update:open="v => { if (!v && !cleanBusy) cleanOpen = false }">
      <template #body>
        <p v-if="!clean" class="text-sm text-muted">찾는 중…</p>
        <div v-else class="grid gap-3">
          <p class="text-sm"><UIcon name="i-lucide-triangle-alert" class="text-error align-middle" /> 고른 것을 DB에서 지웁니다. 영상 파일은 그대로이고, 다시 스캔해서 파일이 있으면 다시 생깁니다(별점·메모·태그는 안 돌아옴). 정리 전에 서버가 DB를 백업합니다.</p>
          <div v-for="c in CLEAN_KINDS" :key="c.k" class="grid gap-1">
            <UCheckbox :model-value="cleanPick.includes(c.k)" :disabled="!cleanN(c.k)" :label="`${c.label} ${cleanN(c.k).toLocaleString()}`" :description="c.hint" @update:model-value="v => cleanPick = v ? [...cleanPick, c.k] : cleanPick.filter(x => x !== c.k)" />
            <details v-if="c.k !== 'files' && cleanN(c.k)" class="ms-6 text-xs text-muted"><summary class="cursor-pointer">목록 보기</summary>
              <div class="max-h-40 overflow-auto">{{ (clean as any)[c.k].slice(0, 300).map((x: CleanItem) => x.name || x.code || x.key).join(', ') }}<template v-if="cleanN(c.k) > 300"> 외 {{ cleanN(c.k) - 300 }}</template></div>
            </details>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full"><UButton variant="ghost" color="neutral" :disabled="cleanBusy" @click="cleanOpen = false">취소</UButton><UButton color="error" icon="i-lucide-eraser" :loading="cleanBusy" :disabled="!clean || !cleanPick.some(k => cleanN(k))" @click="runClean">정리</UButton></div>
      </template>
    </UModal>
    <div class="flex flex-wrap gap-2 items-center">
      <UButton size="sm" variant="soft" icon="i-lucide-plus" @click="newOpen = true">새 배우</UButton>
      <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-eraser" @click="openClean">DB 정리</UButton>
      <UButton size="sm" :variant="selecting ? 'solid' : 'soft'" color="neutral" icon="i-lucide-list-checks" @click="selecting = !selecting">{{ selecting ? `${picked.length}명 선택` : '선택' }}</UButton>
      <template v-if="selecting"><UButton size="sm" variant="ghost" color="neutral" @click="picked = list.map(a => a.id)">전체 선택 ({{ list.length }})</UButton></template>
      <template v-if="picked.length"><UButton size="sm" :disabled="picked.length < 2" icon="i-lucide-merge" @click="merge">합치기</UButton><UButton size="sm" variant="ghost" color="neutral" @click="picked = []">해제</UButton></template>
    </div>
    <p v-if="loading" class="text-sm text-muted">불러오는 중…</p>
    <template v-else>
      <p class="text-sm text-muted flex flex-wrap items-center gap-2"><span>{{ list.length.toLocaleString() }}명<template v-if="pageCount > 1"> ({{ ((page - 1) * pageSize + 1).toLocaleString() }}~{{ Math.min(page * pageSize, list.length).toLocaleString() }})</template></span><USelect v-model="pageSize" :items="PAGE_SIZES" size="xs" class="w-24 ml-auto" aria-label="한 페이지 개수" /></p>
      <div v-if="pageCount > 1" class="pager"><UPagination v-model:page="page" :total="list.length" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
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
    <div v-if="pageCount > 1" class="pager"><UPagination v-model:page="page" :total="list.length" :items-per-page="pageSize" :sibling-count="1" show-edges /></div>
    <UModal v-model:open="newOpen" title="새 배우">
      <template #body>
        <div class="grid gap-3">
          <UFormField label="대표 이름" required><UInput v-model="nf.name" class="w-full" autofocus @keydown.enter="create" /></UFormField>
          <UFormField label="다른 예명" help="쉼표로 여러 개"><UInput v-model="nf.alias" class="w-full" /></UFormField>
          <UFormField label="메모"><UTextarea v-model="nf.note" :rows="2" autoresize class="w-full" /></UFormField>
          <p v-for="t in taken" :key="t.n" class="text-sm text-warning">'{{ t.n }}'은(는) '{{ t.a!.name }}' 배우의 이름입니다. <UButton size="xs" variant="link" @click="newOpen = false; openId = t.a!.id">그 배우 열기</UButton></p>
          <div class="flex justify-end gap-2"><UButton variant="ghost" color="neutral" @click="newOpen = false">취소</UButton><UButton :disabled="!nf.name.trim() || !!taken.length" @click="create">추가</UButton></div>
        </div>
      </template>
    </UModal>
    <ActorDetail :id="openId" :works="detailWorks" :start-edit="editNew" :nav="work ? null : actorNav" @tag="t => { tagSel = [t]; closeDetail() }" @close="closeDetail" @open="openWork" @step="d => { const n = list[(actorNav?.index ?? -1) + d]; if (n) { editNew = false; openId = n.id } }" />
    <Fc2Detail :group="work" :views="(workDb ? libs.d : libs.l)?.watch || {}" :items="Object.values((workDb ? libs.d : libs.l)?.info || {}).map(x => x.item).filter(Boolean)" @close="work = undefined" @actor="id => { work = undefined; openId = id }" @changed="workChanged" @watched="(k, w) => { const x = workDb ? libs.d : libs.l; if (x) x.watch = { ...x.watch, [k]: w } }" />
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
