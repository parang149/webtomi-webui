<script setup lang="ts">
// TAPS: 확장 관리 화면 보관함 탭과 같은 배치 (개수 칸·상태 탭·검색/출처/정렬·선택·⋮ 메뉴·50개씩 쪽)
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SortSelect from './SortSelect.vue'
import { editTaps, emptyTapsTrash, loadTaps, type VaultItem } from './vault-client'
import { codeFields, titleOf, urlTitleOf, detailRows, newestCompare, thumbOf, LINK_ROWS, linkText, ppThumb } from './code'
import ItemEditor from './ItemEditor.vue'
import { buildSuggest } from './suggest'
import WorkDetailModal from './WorkDetailModal.vue'
import DbCollectButtons from './DbCollectButtons.vue'
import { onLive } from './live'
import NyaaDownload from './NyaaDownload.vue'
import NyaaPlay from './NyaaPlay.vue'
import StarRating from './StarRating.vue'
import FilterFold from './FilterFold.vue'
import { MIN_RATINGS, ratingOk, loadMin } from './rating-filter'
import FacetBar, { emptyFacet, facetOf, facetOk, type Facet } from './FacetBar.vue'

const props = defineProps<{ detailKey?: string }>()
const emit = defineEmits<{ close: [message?: string] }>()
type Fields = Parameters<typeof editTaps>[1]
const PER_PAGE = 50
const STATUS: Record<string, string> = { unread: '미확인', reviewing: '확인 중', done: '완료' }
const SORTS = [{ label: '최신순', value: 'newest', desc: true }, { label: '다운로드순', value: 'downloaded', desc: true }, { label: '저장 순서', value: 'order' }, { label: '최근 확인', value: 'recent', desc: true }, { label: '별점순', value: 'rating', desc: true }]
const SOURCES = [{ label: '전체', value: 'all' }, { label: 'supjav', value: 'supjav' }, { label: '품번 없음', value: 'nocode' }, { label: '다운로드', value: 'download' }, { label: '안 받음', value: 'notdownload' }, { label: 'FC2DB 가져옴', value: 'fc2db' }, { label: 'FC2DB 안 가져옴', value: 'nofc2db' }, { label: 'FC2DB 보류', value: 'fc2hold' }, { label: '파일 있음', value: 'files' }, { label: '받았는데 파일 없음', value: 'nofiles' }]

const items = ref<VaultItem[]>([])
// 편집 자동완성: 편집 창을 열 때만 계산
const suggest = computed(() => editorOpen.value ? buildSuggest(items.value.filter(i => !i.deletedAt) as any) : null)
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

const domain = (url: string) => { try { return new URL(url).hostname } catch { return '' } }
const isSupjav = (i: VaultItem) => i.url.startsWith('https://supjav.com/') || !!(i as any).supjav?.id
// nyaa로 받은 품번은 기록 전용이어도 표시(완료), 열람·검색만 한 기록 전용은 숨김
// 받음 = nyaa 다운로드 기록 또는 서버에 파일 있음(FC2 스캔)
const got = (i: VaultItem) => !!i.nyaa?.downloaded?.count || !!i.files?.count
const listable = (_i: VaultItem) => true // 기록 전용도 표시(완료 상태)
const SOURCE_TEST: Record<string, (i: VaultItem) => boolean> = {
  supjav: i => isSupjav(i), nocode: i => !i.codeKey, download: got, notdownload: i => !got(i),
  fc2db: i => !!i.fc2 && !i.fc2.hold, nofc2db: i => /^\d{6,10}$/.test(i.codeKey || '') && !i.fc2, fc2hold: i => !!i.fc2?.hold,
  files: i => !!i.files?.count, nofiles: i => !!i.nyaa?.downloaded?.count && !i.files?.count,
}
const inSource = (i: VaultItem, src: string) => src === 'all' || (SOURCE_TEST[src] ? SOURCE_TEST[src](i) : true)
const counts = computed(() => {
  const c = { total: 0, unread: 0, reviewing: 0, done: 0, trash: 0 }
  for (const i of items.value) {
    if (!listable(i)) continue
    if (i.deletedAt !== null) { c.trash++; continue }
    c.total++; c[i.status]++
  }
  return c
})
const tabs = computed(() => [
  { label: '미완료', value: 'active' }, { label: `확인 중${counts.value.reviewing ? ` ${counts.value.reviewing}` : ''}`, value: 'reviewing' }, { label: `완료 ${counts.value.done}`, value: 'done' },
  { label: '전체', value: 'all' }, { label: `휴지통${counts.value.trash ? ` ${counts.value.trash}` : ''}`, value: 'trash' },
])
// 완료·전체 탭에서만: 받음 여부 선택
const gotSel = ref<'all' | 'download' | 'notdownload'>('all')
const downloadSort = computed(() => sort.value === 'downloaded')
const gotShown = computed(() => !downloadSort.value && (view.value === 'done' || view.value === 'all'))
const gotTabs = computed(() => [['all', view.value === 'done' ? '전체 완료' : '전체'], ['download', '다운로드'], ['notdownload', '다운로드 안 함']].map(([value, label]) => ({ value, label: `${label} ${gotCounts.value[value as 'all']}` })))
// 출처를 뺀 조건(상태 탭·검색)
const preTab = computed(() => {
  const q = search.value.trim().toLocaleLowerCase()
  return items.value.filter(listable)
    .filter(i => view.value === 'trash' ? i.deletedAt !== null : i.deletedAt === null && (view.value === 'all' || (view.value === 'active' ? i.status !== 'done' : i.status === view.value)))
    .filter(i => !q || `${titleOf(i)} ${Object.values(i.urlTitles || {}).join(' ')}
${i.url}
${i.note}
${i.code || ''}
${i.fc2?.seller?.name || ''}
${(i.fc2?.actors || []).map(x => x.name).join(' ')}
${(i.fc2?.makerCodes || []).map(x => x.code).join(' ')}`.toLocaleLowerCase().includes(q))
})
const inTab = computed(() => preTab.value.filter(i => inSource(i, source.value)))
watch(downloadSort, enabled => { if (enabled && source.value === 'notdownload') source.value = 'all' }, { immediate: true })
const gotOk = (i: VaultItem) => { if (downloadSort.value) return got(i); const g = gotShown.value ? gotSel.value : 'all'; return g === 'download' ? got(i) : g === 'notdownload' ? !got(i) : true }
// 출처 메뉴: 이름 옆에 그 출처를 고르면 나올 개수(상태 탭·받음 여부·검색 반영)
const sourceItems = computed(() => { const pre = preTab.value.filter(gotOk); return SOURCES.filter(o => !downloadSort.value || o.value !== 'notdownload').map(o => ({ ...o, suffix: pre.filter(i => inSource(i, o.value)).length.toLocaleString() })) })
const gotCounts = computed(() => ({ all: inTab.value.length, download: inTab.value.filter(got).length, notdownload: inTab.value.filter(i => !got(i)).length }))
const facet = ref<Facet>(emptyFacet())
const fcOf = (i: any) => facetOf(i.fc2, i.meta, /^\d{6,10}$/.test(i.codeKey || ''), i.tags)
const facetList = computed(() => inTab.value.filter(gotOk).map(fcOf))
// 최저 별점(docs/rating-filter-plan.md)
const minRating = ref(loadMin('taps-min-rating'))
watch(minRating, v => { localStorage.setItem('taps-min-rating', v); page.value = 1 })
const minRatingItems = computed(() => { const r = inTab.value.filter(gotOk).filter(i => facetOk(fcOf(i), facet.value)); return MIN_RATINGS.map(o => ({ ...o, suffix: r.filter(i => ratingOk(i.rating, o.value)).length.toLocaleString() })) })
const activeFilters = computed(() => [source.value, minRating.value].filter(v => v !== 'all').length + Object.values(facet.value).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0))
const visible = computed(() => {
  const list = inTab.value.filter(gotOk).filter(i => facetOk(fcOf(i), facet.value) && ratingOk(i.rating, minRating.value))
  if (downloadSort.value) {
    // 파일만 있어 받은 날짜를 모르는 작품은 양방향 모두 마지막에 둔다.
    const time = (i: VaultItem) => Date.parse(i.nyaa?.downloaded?.last || i.nyaa?.downloaded?.first || '')
    const times = new Map(list.map(i => [i, time(i)]))
    return list.sort((a, b) => {
      const x = times.get(a)!, y = times.get(b)!
      return Number(isNaN(x)) - Number(isNaN(y)) || (sortDir.value === 'desc' ? y - x : x - y) || newestCompare(a, b)
    })
  }
  const by: Record<string, (a: VaultItem, b: VaultItem) => number> = {
    newest: newestCompare, order: (a, b) => a.createdAt - b.createdAt,
    domain: (a, b) => domain(a.url).localeCompare(domain(b.url)), title: (a, b) => titleOf(a).localeCompare(titleOf(b)),
    recent: (a, b) => (b.lastViewedAt || 0) - (a.lastViewedAt || 0),
    rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || newestCompare(a, b),
  }
  const o = list.sort((a, b) => (by[sort.value] || by.newest)(a, b) || b.id.localeCompare(a.id))
  return sortDir.value === natural(sort.value) ? o : o.reverse()
})
const pages = computed(() => Math.max(1, Math.ceil(visible.value.length / PER_PAGE)))
const shown = computed(() => visible.value.slice((page.value - 1) * PER_PAGE, page.value * PER_PAGE))
watch([view, source, sort, search, gotSel, facet], () => { page.value = 1; selecting.value = false; selected.value = new Set() })
watch(pages, n => { if (page.value > n) page.value = n })

let loading: Promise<void> | null = null, again = false
async function refresh() {
  if (loading) { again = true; return }
  busy.value = true
  loading = (async () => {
    try {
      items.value = await loadTaps(props.detailKey)
      if (props.detailKey && !detail.value) {
        const item = items.value.find(i => i.codeKey === props.detailKey && !i.deletedAt)
        if (!item) return emit('close', 'TAPS에서 해당 품번을 찾을 수 없습니다.')
        showDetail(item)
      }
      if (detail.value) detail.value = items.value.find(i => i.id === detail.value?.id) || null
      error.value = ''
    }
    catch (e) { error.value = `목록을 불러오지 못했습니다. ${e instanceof Error ? e.message : e}` }
    finally { busy.value = false; loading = null; if (again) { again = false; void refresh() } }
  })()
}

async function change(item: VaultItem, fields: Fields) {
  saving.value = new Set(saving.value).add(item.id)
  try {
    const next = await editTaps(item.id, fields)
    items.value = items.value.map(i => i.id === item.id ? next : i).filter(i => i)
    return true
  } catch (e) { error.value = `바꾸지 못했습니다. ${e instanceof Error ? e.message : e}`; return false }
  finally { const s = new Set(saving.value); s.delete(item.id); saving.value = s }
}
// 별점: 바로 저장(화면 먼저 바꾸고 실패하면 되돌림)
async function rate(item: VaultItem, v: number | null) {
  const put = (r: number | null) => {
    items.value = items.value.map(i => i.id === item.id ? { ...i, rating: r } : i)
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
const selected = ref(new Set<string>())
const toggle = (id: string) => { const s = new Set(selected.value); s.has(id) ? s.delete(id) : s.add(id); selected.value = s }
const allOnPage = computed({
  get: () => shown.value.length > 0 && shown.value.every(i => selected.value.has(i.id)),
  set: v => { const s = new Set(selected.value); for (const i of shown.value) v ? s.add(i.id) : s.delete(i.id); selected.value = s },
})
async function bulk(kind: keyof typeof ACTIONS) {
  busy.value = true
  try { for (const item of items.value.filter(i => selected.value.has(i.id))) await act(item, kind) }
  finally { busy.value = false; selected.value = new Set(); selecting.value = false }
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
const NAME_ROWS = ['출연자', '판매자', '판매원 품번', 'FC2DB 태그']
function searchFor(name: string) { detail.value = null; view.value = 'all'; source.value = 'all'; search.value = name.replace(/\s*\(.*\)$/, '') }
const codeInput = ref('')
const detailOpen = computed({ get: () => !!detail.value, set: v => { if (!v) detail.value = null } })
const showDetail = (item: VaultItem) => { detail.value = item; codeInput.value = item.codeManual || '' }
const editorOpen = ref(false)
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
  if (await change(item, out as Fields)) { editorOpen.value = false; detail.value = items.value.find(i => i.id === item.id) || null }
}
async function saveCode() {
  const item = detail.value
  if (!item) return
  await change(item, codeFields(urlTitleOf(item) || item.title, codeInput.value, item.url))
  detail.value = items.value.find(i => i.id === item.id) || null // 다른 항목에 합쳐졌으면 닫음(목록은 SSE로 갱신)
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

const offVault = onLive('vault', () => void refresh())
const offSync = onLive('sync', () => void refresh())
onMounted(() => void refresh())
onBeforeUnmount(() => { offVault(); offSync() })
</script>

<template>
  <section class="flex flex-col gap-3">
    <template v-if="!detailKey">
    <div class="grid grid-cols-5 gap-2">
      <div v-for="[key, label] in [['total', '보관함 전체'], ['unread', '미확인'], ['reviewing', '확인 중'], ['done', '완료'], ['trash', '휴지통']]" :key="key" class="rounded-lg bg-elevated px-2 py-2 sm:px-3">
        <strong class="block text-base sm:text-lg">{{ counts[key as keyof typeof counts].toLocaleString() }}</strong><span class="text-xs text-muted">{{ label }}</span>
      </div>
    </div>
    <UTabs v-model="view" :items="tabs" :content="false" size="md" class="w-full" />
    <UTabs v-if="gotShown" v-model="gotSel" :items="gotTabs" :content="false" size="sm" class="w-full" aria-label="받음 여부" />
    <div class="flex flex-wrap gap-1.5">
      <UInput v-model="search" size="md" icon="i-lucide-search" placeholder="제목, URL, 메모, 품번, 출연자, 판매자 검색" class="min-w-40 flex-1" :maxlength="500"><template v-if="search" #trailing><UButton type="button" color="neutral" variant="link" size="sm" icon="i-lucide-x" aria-label="검색어 지우기" @click="search = ''" /></template></UInput>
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
        <SortSelect v-model="sort" v-model:direction="sortDir" size="md" :options="SORTS" class="w-32" label="정렬" />
      </div>
      <FacetBar v-model="facet" :list="facetList" storage-key="taps-facet" />
    </FilterFold>

    <div class="flex flex-wrap items-center gap-1.5">
      <div role="group" aria-label="항목 열기 모드" class="inline-flex gap-0.5 rounded-lg bg-elevated p-0.5">
        <UButton v-for="mode in [false, true]" :key="String(mode)" size="sm" :aria-pressed="detailMode === mode"
          :color="detailMode === mode ? 'primary' : 'neutral'" :variant="detailMode === mode ? 'solid' : 'ghost'"
          :icon="mode ? 'i-lucide-panel-top' : 'i-lucide-external-link'" @click="detailMode = mode">{{ mode ? '상세' : '새 탭' }}</UButton>
      </div>
      <UButton size="sm" color="neutral" :variant="selecting ? 'solid' : 'soft'" icon="i-lucide-list-checks" @click="selecting = !selecting; selected = new Set()">{{ selecting ? `${selected.size}개 선택` : '선택' }}</UButton>
      <span v-if="!selecting" class="text-sm text-muted">{{ visible.length.toLocaleString() }}개</span>
      <template v-if="selecting">
        <UCheckbox v-model="allOnPage" label="이 쪽 전체" />
        <template v-if="view !== 'trash'">
          <UButton size="sm" variant="soft" :disabled="busy || !selected.size" @click="bulk('done')">완료</UButton>
          <UButton size="sm" color="neutral" variant="soft" :disabled="busy || !selected.size" @click="bulk('unread')">미확인</UButton>
          <UButton size="sm" color="error" variant="soft" :disabled="busy || !selected.size" @click="bulk('delete')">휴지통</UButton>
        </template>
        <UButton v-else size="sm" variant="soft" :disabled="busy || !selected.size" @click="bulk('restore')">복원</UButton>
      </template>
      <span class="ml-auto text-xs text-muted">{{ visible.length.toLocaleString() }}개</span>
      <UButton v-if="view === 'trash'" size="sm" color="error" variant="ghost" icon="i-lucide-trash-2" :disabled="busy || !counts.trash" @click="trashConfirm = true">휴지통 비우기</UButton>
      <UFieldGroup role="group" aria-label="보기 방식">
        <UButton v-for="v in ([{ grid: false, icon: 'i-lucide-list', label: '목록 보기' }, { grid: true, icon: 'i-lucide-layout-grid', label: '그리드 보기' }] as const)" :key="v.label" size="sm" square
          :icon="v.icon" :aria-label="v.label" :title="v.label" :aria-pressed="gridView === v.grid" :color="gridView === v.grid ? 'primary' : 'neutral'" :variant="gridView === v.grid ? 'solid' : 'outline'" @click="gridView = v.grid" />
      </UFieldGroup>
    </div>

    <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <p v-if="busy && !items.length" class="py-8 text-center text-muted">불러오는 중…</p>
    <p v-else-if="!items.length" class="py-8 text-center text-muted">아직 보관함 항목이 없습니다. PC 탭 보관함에서 연동을 켜세요.</p>

    <div v-else-if="gridView" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="저장 항목">
      <p v-if="!shown.length" class="col-span-full py-8 text-center text-muted">표시할 항목이 없습니다.</p>
      <div v-for="item in shown" :key="item.id" class="relative flex flex-col overflow-hidden rounded-lg border border-default bg-elevated/40" :class="{ 'opacity-60': item.status === 'done' || item.deletedAt !== null }">
        <button type="button" class="text-left" :title="`${item.title}\n${item.url}`" @click="selecting ? toggle(item.id) : detailMode ? showDetail(item) : open(item)">
          <img v-if="imageOf(item)" :src="imageOf(item)" alt="" loading="lazy" referrerpolicy="no-referrer" class="aspect-[320/216] w-full bg-accented object-cover" />
          <span v-else class="grid aspect-[320/216] w-full place-items-center bg-accented text-muted"><UIcon name="i-lucide-image-off" class="size-6" /></span>
          <span class="line-clamp-2 px-2.5 pt-2 text-sm leading-snug">{{ titleOf(item) || '(제목 없음)' }}</span>
          <span v-if="item.rating != null" class="pointer-events-none absolute top-0 left-0 flex aspect-[320/216] w-full items-end p-1.5"><span class="rounded-md bg-black/65 px-1.5 text-xs font-semibold text-[#f5b301] tabular-nums">★{{ item.rating }}</span></span>
        </button>
        <div class="mt-auto flex items-center gap-1.5 px-2.5 pt-1 pb-1.5 text-xs text-muted">
          <UCheckbox v-if="selecting" :model-value="selected.has(item.id)" :aria-label="`${titleOf(item) || '제목 없음'} 선택`" @update:model-value="toggle(item.id)" />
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
        <UCheckbox v-if="selecting" :model-value="selected.has(item.id)" :aria-label="`${titleOf(item) || '제목 없음'} 선택`" @update:model-value="toggle(item.id)" />
        <span class="grid size-7 shrink-0 place-items-center rounded-md bg-accented text-xs font-bold text-toned" aria-hidden="true">{{ (domain(item.url).replace(/^www\./, '').charAt(0) || '#').toUpperCase() }}</span>
        <button type="button" class="min-w-0 flex-1 text-left" :title="`${item.title}\n${item.url}`" @click="selecting ? toggle(item.id) : detailMode ? showDetail(item) : open(item)">
          <span class="block truncate font-medium">{{ titleOf(item) || '(제목 없음)' }}</span>
          <span class="block truncate text-xs text-muted">{{ sub(item) }}</span>
        </button>
        <UDropdownMenu :items="menu(item)" :content="{ align: 'end' }">
          <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" aria-label="항목 메뉴" :disabled="saving.has(item.id)" />
        </UDropdownMenu>
      </li>
    </ul>
    <div v-if="pages > 1" class="flex justify-center">
      <UPagination v-model:page="page" :total="visible.length" :items-per-page="PER_PAGE" :sibling-count="1" size="sm" show-edges />
    </div>

    </template>
    <WorkDetailModal v-model:open="detailOpen" :title="titleOf(detail) || detail?.code || '작품 상세'">
      <template #body>
        <div v-if="detail" class="fc2-g">
          <div class="side">
            <img v-if="imageOf(detail)" :src="imageOf(detail)" alt="" referrerpolicy="no-referrer" />
            <div class="flex flex-wrap gap-2">
              <UButton v-if="detail.url" icon="i-lucide-external-link" variant="soft" @click="open(detail)">새 탭에서 열기</UButton>
              <NyaaPlay v-if="detail.codeKey && download?.transfer?.done" :key="detail.codeKey" :code-key="detail.codeKey" />
              <UButton icon="i-lucide-pencil" variant="soft" color="neutral" @click="editorOpen = true">편집</UButton>
            </div>
            <dl class="mini"><dt>별점</dt><dd><StarRating :model-value="detail.rating ?? null" label="별점" @update:model-value="v => rate(detail!, v)" /></dd></dl>
          </div>
          <dl class="main">
            <dt>품번</dt><dd>{{ detail.code || detail.codeKey || '품번 없음' }}</dd>
            <dt>업로드 날짜</dt><dd>{{ detail.supjav?.date || detail.fc2?.date || '날짜 미상' }}</dd>
            <dt>상태</dt><dd>{{ STATUS[detail.status] }}</dd>
          </dl>
          <dl class="sub"><template v-for="[k, v] in detailRows(detail).filter(([k]) => !['품번', '포스트 날짜', '상태'].includes(k))" :key="k"><dt>{{ k }}</dt><dd><template v-if="LINK_ROWS.includes(k)"><a v-for="(u, ui) in v.split('\n')" :key="u" :href="u" target="_blank" rel="noopener noreferrer" class="inline-block mr-3 text-primary hover:underline" :title="u">{{ linkText(k, u, ui, v.split('\n').length) }}</a></template><template v-else-if="NAME_ROWS.includes(k)"><button v-for="n in v.split(', ')" :key="n" type="button" class="mr-2 text-primary hover:underline" :title="`전체에서 ${n} 검색`" @click="searchFor(n)">{{ n }}</button></template><template v-else>{{ v }}</template></dd></template></dl>
          <div v-if="detail.codeKey && !detail.deletedAt" class="flex flex-wrap gap-2">
            <DbCollectButtons :key="detail.codeKey" :code-key="detail.codeKey" :code="detail.code || detail.codeKey"
              :fc2="/^\d+$/.test(detail.codeKey)" @changed="refresh" />
          </div>
          <NyaaDownload ref="download" v-if="detail.codeKey && !detail.deletedAt" :key="detail.codeKey" :code-key="detail.codeKey" />
          <p v-else-if="!detail.deletedAt" class="text-muted">다운로드하려면 편집에서 품번을 입력하세요.</p>
        </div>
      </template>
    </WorkDetailModal>
    <ItemEditor v-model:open="editorOpen" :item="detail as any" :busy="!!detail && saving.has(detail.id)" :suggest="suggest" :img-src="ppThumb" @save="saveItem" />
    <UModal v-model:open="editOpen" title="메모 / 태그" :description="titleOf(editing) || '(제목 없음)'">
      <template #body>
        <form class="flex flex-col gap-3" @submit.prevent="saveEdit">
          <UFormField label="메모"><UTextarea v-model="note" :rows="4" class="w-full" /></UFormField>
          <UFormField label="태그 (쉼표로 구분)"><UInput v-model="tagText" class="w-full" /></UFormField>
          <div class="flex justify-end gap-2">
            <UButton color="neutral" variant="ghost" @click="editing = null">취소</UButton>
            <UButton type="submit" :loading="!!editing && saving.has(editing.id)">저장</UButton>
          </div>
        </form>
      </template>
    </UModal>
    <UModal v-model:open="trashConfirm" title="휴지통 비우기" :description="`휴지통 항목 ${counts.trash}개를 완전히 지웁니다.`">
      <template #body>
        <p class="text-sm">연동된 모든 PC의 탭 보관함에서도 지워지며 되돌릴 수 없습니다.</p>
        <div class="mt-4 flex justify-end gap-2">
          <UButton color="neutral" variant="ghost" @click="trashConfirm = false">취소</UButton>
          <UButton color="error" @click="emptyTrash">완전히 지우기</UButton>
        </div>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.fc2-g dd{white-space:pre-line;overflow-wrap:anywhere}
</style>
