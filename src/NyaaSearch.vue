<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, ref, watch } from 'vue'
import { nyaa, titleColor, type SearchHit } from './nyaa'
import { loadTaps, type VaultItem } from './vault-client'
import { coalesce, onLive } from './live'
import { thumbOf, titleOf, workThumb } from './code'
import DbCollectButtons from './DbCollectButtons.vue'
import WorkDetailModal from './WorkDetailModal.vue'
import WorkSummary from './WorkSummary.vue'
import { keyStep, swipeBlocked, swipeStep } from './swipe-nav'
import NyaaDownload from './NyaaDownload.vue'
import NyaaBatch from './NyaaBatch.vue'
import NyaaPlay from './NyaaPlay.vue'

const input = ref('')
const categories = [
  ['0_0','전체 카테고리'], ['1_0','Art'], ['1_1','Art - Anime'], ['1_2','Art - Doujinshi'],
  ['1_3','Art - Games'], ['1_4','Art - Manga'], ['1_5','Art - Pictures'],
  ['2_0','Real Life'], ['2_1','Real Life - Photobooks and Pictures'], ['2_2','Real Life - Videos'],
].map(([value,label]) => ({ value, label }))
const category = ref('0_0')
const trusted = ref(false)
const filters = computed(() => ({ category: category.value, trusted: trusted.value }))
const query = ref('')
const page = ref(1)
const pages = ref(1)
const applied = ref(filters.value)
const busy = ref(false)
const download = ref<InstanceType<typeof NyaaDownload>>()
const error = ref('')
const results = ref<SearchHit[]>()
const checked = ref(new Set<string>())
const selecting = ref(false)
function pick(hit: SearchHit) {
  if (!selecting.value) { selected.value = hit; return }
  if (busy.value || batching.value) return
  if (!checked.value.delete(hit.hash)) checked.value.add(hit.hash)
}
const batching = ref(false)
const chosen = computed(() => results.value?.filter(hit => checked.value.has(hit.hash)) || [])
function togglePage(value: boolean | 'indeterminate') {
  checked.value = new Set(value === true ? results.value?.map(hit => hit.hash) : [])
}
const marked = ref(new Set<string>())
const active = ref(new Set<string>())
const viewed = ref(new Set<string>())
const states = {
  active: { label:'다운로드 중', row:'bg-blue-500/15', badge:'bg-blue-600' },
  done: { label:'완료', row:'bg-green-500/15', badge:'bg-green-700' },
  viewed: { label:'확인', row:'bg-purple-500/15', badge:'bg-purple-600' },
}
function status(hit: SearchHit) {
  if (active.value.has(hit.key)) return states.active
  if (marked.value.has(hit.key)) return states.done
  if (viewed.value.has(hit.hash)) return states.viewed
}
const pageKeys = computed(() => new Set(results.value?.map(hit => hit.key)))
const nameClass = (hit: SearchHit) => [titleColor(hit), marked.value.has(hit.key) ? 'brightness-[.6]' : ''].join(' ')
const refreshMarks = coalesce(async () => {
  const keys = pageKeys.value
  if (!keys.size) return
  const data = await nyaa<{marked:string[]; active:string[]; viewed:string[]}>('marked', {
    keys:[...keys], hashes:results.value?.map(hit => hit.hash),
  })
  if (keys !== pageKeys.value) return
  marked.value = new Set(data.marked)
  active.value = new Set(data.active)
  for (const hash of data.viewed) viewed.value.add(hash)
})
watch(results, () => { checked.value.clear(); void refreshMarks() })
const selected = ref<SearchHit>()
const work = ref<VaultItem & { recentMissing?: boolean }>()
const dbError = ref('')
const thumbStamp = ref(0)
const thumb = computed(() => {
  const item = work.value
  if (!item?.codeKey) return ''
  return thumbStamp.value ? workThumb(item.codeKey) + '?t=' + thumbStamp.value : thumbOf(item)
})
const hasInfo = computed(() => {
  const i = work.value
  return !!(i && (thumbOf(i) || (i.fc2 && !i.fc2.missing && !i.fc2.hold) || (i.meta && !i.meta.error && !i.meta.missing)))
})
async function readWork() {
  const hit = selected.value
  if (!hit?.code) return
  try {
    const item = await nyaa<VaultItem>('work', { title: hit.title })
    if (selected.value === hit) { work.value = item; dbError.value = '' }
  } catch (e) { if (selected.value === hit) dbError.value = String(e) }
}
async function refreshWork() {
  const hit = selected.value
  if (!hit?.code || !work.value) return
  try {
    const [item] = await loadTaps(hit.key)
    if (selected.value === hit && item) work.value = item
  } catch { /* 기존 정보 유지 */ }
}
const columns = [
  { accessorKey: 'title', header: '이름' },
  { accessorKey: 'size', header: '용량' },
  { accessorKey: 'seeds', header: '시드' },
  { accessorKey: 'peers', header: '리치' },
  { accessorKey: 'completed', header: '완료 수' },
  { accessorKey: 'date', header: '등록 날짜' },
] satisfies { accessorKey: keyof SearchHit; header: string }[]
type Field = typeof columns[number]['accessorKey']
const tableColumns = [{ id: 'select' }, ...columns]
type Page = { items: SearchHit[]; next: boolean; pages?: number }
const sort = ref<Field>('date')
const desc = ref(true)
const tableTop = ref<HTMLElement>()
const reading = ref(0)
let controller: AbortController | undefined
let titles: SearchHit[] | undefined
const titlePageSize = 75
const compare = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })

async function readTitles(term: string, signal: AbortSignal, options: typeof filters.value) {
  const all = new Map<string, SearchHit>()
  for (let p = 1; ; p++) {
    signal.throwIfAborted()
    reading.value = p
    const sourcePage = { query: term, page: p, ...options }
    const data = await nyaa<Page>('browse', sourcePage, signal)
    const count = all.size
    for (const item of data.items) all.set(item.hash, { ...item, sourcePage })
    if (!data.next) break
    if (count === all.size) throw new Error('같은 페이지가 반복되어 정렬을 중단했습니다.')
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  return [...all.values()].sort((a, b) => compare.compare(a.title, b.title))
}
async function search(target = 1, term = input.value.trim(), field = sort.value, down = desc.value, reload = false) {
  if (batching.value) return
  const options = reload ? filters.value : applied.value
  controller?.abort()
  const task = new AbortController()
  controller = task
  busy.value = true
  reading.value = 0
  error.value = ''
  try {
    let data: Page
    let sorted: SearchHit[] | undefined
    if (field === 'title') {
      sorted = !reload && term === query.value && titles ? titles : await readTitles(term, task.signal, options)
      const start = (target - 1) * titlePageSize
      const end = Math.min(start + titlePageSize, sorted.length)
      const items = down ? sorted.slice(sorted.length - end, sorted.length - start).reverse() : sorted.slice(start, end)
      data = { items, next: end < sorted.length, pages: Math.ceil(sorted.length / titlePageSize) }
    } else {
      data = await nyaa<Page>('browse', { query: term, page: target, sort: field, desc: down, ...options }, task.signal)
    }
    if (task.signal.aborted) return
    titles = sorted
    sort.value = field
    desc.value = down
    results.value = data.items
    query.value = term
    const moved = page.value !== target
    page.value = target
    applied.value = options
    pages.value = Math.max(target, data.pages ?? target + Number(data.next))
    if (moved) {
      await nextTick()
      tableTop.value?.scrollIntoView({ block: 'start' })
    }
  } catch (e) { if (!task.signal.aborted) error.value = String(e) }
  finally {
    if (controller === task) {
      busy.value = false
      reading.value = 0
    }
  }
}
function toggle(field: Field) {
  void search(1, query.value, field, field === sort.value ? !desc.value : field !== 'title')
}
function reset() {
  category.value = '0_0'
  trusted.value = false
  input.value = ''
  void search(1, '', 'date', true, true)
}
const toast = useToast()
type DbJob = { running:boolean; stop:boolean; done:number; total:number; current?:string; ok:number; missing:number; failed:number }
const job = ref<DbJob | null>(null)
const unfinished = computed(() => !!job.value && job.value.done < job.value.total)
const changing = ref(false)
const readJob = coalesce(async () => {
  const r = await fetch('/api/meta/nyaa', { cache:'no-store' })
  if (r.ok) job.value = await r.json()
})
async function toggleJob() {
  if (!job.value || changing.value) return
  changing.value = true
  try {
    const r = await fetch(job.value.running ? '/api/meta/stop?nyaa=1' : '/api/meta/nyaa', { method:'POST' })
    if (!r.ok) throw new Error((await r.json()).error)
  } catch(e) { toast.add({ title:String(e), color:'error' }) }
  finally { await readJob(); changing.value = false }
}
const index = computed(() => results.value?.findIndex(i => i.hash === selected.value?.hash) ?? -1)
const detailBody = ref<HTMLElement>()
function move(step: number) {
  const item = results.value?.[index.value + step]
  if (!item) {
    toast.add({ title: step < 0 ? '첫 번째 항목입니다' : '마지막 항목입니다', duration: 1500 })
    return
  }
  selected.value = item
  detailBody.value?.scrollIntoView({ block:'start' })
}
function arrows(e: KeyboardEvent) {
  if (!selected.value || e.defaultPrevented || e.repeat || document.querySelectorAll('[role=dialog]').length !== 1) return
  const step = keyStep(e)
  if (step) { e.preventDefault(); move(step) }
}
let start: Touch | undefined
function touchStart(e: TouchEvent) {
  start = e.touches.length === 1 && !swipeBlocked(e.target) && !(e.target as Element).closest('button,video') ? e.touches[0] : undefined
}
function touchEnd(e: TouchEvent) {
  if (!start) return
  const dx = e.changedTouches[0].clientX - start.clientX
  const dy = e.changedTouches[0].clientY - start.clientY
  start = undefined
  const step = swipeStep(dx,dy)
  if (step) move(step)
}
let offMarks: (() => void)[] = []
const storageKey = 'nyaa-search-v1'
let visible = false
let previousDetail: string | undefined
let position = 0
let saveTimer = 0
let restoreFrame = 0
function rememberScroll() {
  if (!visible || selected.value || restoreFrame || document.hidden) return
  position = window.scrollY
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(save, 300)
}
function saveWhenHidden() {
  if (document.hidden) save()
}
function save() {
  clearTimeout(saveTimer)
  if (!visible || !results.value) return
  const snapshot = JSON.stringify({
    input: input.value, filters: filters.value, applied: applied.value, query: query.value,
    page: page.value, pages: pages.value, sort: sort.value, desc: desc.value,
    items: results.value, hash: selected.value?.hash ?? previousDetail, position,
  })
  try { sessionStorage.setItem(storageKey, snapshot) } catch { /* 저장 제한 */ }
  try { localStorage.setItem(storageKey, snapshot) } catch { /* 현재 탭 기록 유지 */ }
}
function restore() {
  try {
    const state = JSON.parse(sessionStorage.getItem(storageKey) || localStorage.getItem(storageKey) || 'null')
    if (!Array.isArray(state?.items)) return
    input.value = state.input
    category.value = state.filters.category
    trusted.value = state.filters.trusted
    applied.value = state.applied
    query.value = state.query
    page.value = state.page
    pages.value = state.pages
    sort.value = state.sort
    desc.value = state.desc
    position = Number(state.position) || 0
    const sourcePage = { query: state.query, page: state.page, sort: state.sort, desc: state.desc, ...state.applied }
    results.value = state.items.map((hit: SearchHit) => ({ ...hit, sourcePage: hit.sourcePage ?? sourcePage }))
    return state.hash as string | undefined
  } catch { return }
}
watch([results, selected, input, filters], save)
onActivated(() => {
  visible = true
  if (!results.value) previousDetail = restore()
  window.addEventListener('scroll', rememberScroll)
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', saveWhenHidden)
  restoreFrame = requestAnimationFrame(() => {
    restoreFrame = 0
    window.scrollTo({ top: position, behavior: 'instant' })
    if (previousDetail) {
      const hit = results.value?.find(item => item.hash === previousDetail)
      if (hit) {
        // 닫을 때 검색 탭 버튼 대신 원래 목록 행으로 포커스를 돌린다.
        document.querySelector<HTMLElement>(`[data-nyaa-hit="${CSS.escape(hit.hash)}"]`)?.focus({ preventScroll: true })
        selected.value = hit
      }
    }
    previousDetail = undefined
  })
  if (results.value) void refreshMarks()
  void readJob()
  offMarks = [onLive('nyaajob', readJob), onLive('sync', readJob), onLive('sync', refreshMarks), onLive('vault', refreshMarks), onLive('nyaa', data => {
    const event = JSON.parse(data)
    if (event.viewed) viewed.value.add(event.viewed)
    if (event.cleared || pageKeys.value.has(event.key)) void refreshMarks()
  })]
})
onDeactivated(() => {
  save()
  visible = false
  cancelAnimationFrame(restoreFrame)
  previousDetail = selected.value?.hash ?? previousDetail
  selected.value = undefined
  window.removeEventListener('scroll', rememberScroll)
  window.removeEventListener('pagehide', save)
  document.removeEventListener('visibilitychange', saveWhenHidden)
  offMarks.forEach(stop => stop())
  controller?.abort()
})
const uploaderFailed = ref(false)
watch(selected, (hit, _, cleanup) => {
  uploaderFailed.value = false
  if (hit) {
    if (!hit.uploader && hit.torrent) {
      const task = new AbortController()
      cleanup(() => task.abort())
      void nyaa<string>('uploader', hit.torrent, task.signal).then(name => {
        if (task.signal.aborted) return
        hit.uploader = name
        save()
      }).catch(() => { if (!task.signal.aborted) uploaderFailed.value = true })
    }
    if (!viewed.value.has(hit.hash)) {
      void nyaa('view', hit.hash).then(() => viewed.value.add(hit.hash))
        .catch(() => toast.add({ title:'확인 기록 저장 실패', color:'error' }))
    }
    window.addEventListener('keydown', arrows)
    cleanup(() => window.removeEventListener('keydown', arrows))
  }
  work.value = undefined
  dbError.value = ''
  thumbStamp.value = 0
  if (!hit?.code) return
  const offVault = onLive('vault', refreshWork)
  const offThumb = onLive('thumb', data => {
    if (JSON.parse(data).key === hit.key) thumbStamp.value = Date.now()
  })
  cleanup(() => { offVault(); offThumb() })
  void readWork()
})
</script>

<template>
  <section class="grid min-w-0 gap-3">
    <form class="grid grid-cols-[min(40%,14rem)_minmax(0,1fr)_auto] items-center gap-2" @submit.prevent="search(1, input.trim(), sort, desc, true)">
      <USelect v-model="category" :disabled="batching" :items="categories" class="w-full min-w-0" aria-label="카테고리" />
      <UInput v-model="input" class="w-full min-w-0" icon="i-lucide-search" aria-label="Nyaa 검색어" :maxlength="250">
        <template v-if="input" #trailing>
          <UButton type="button" variant="link" color="neutral" icon="i-lucide-x" aria-label="검색어 지우기" @click="input = ''" />
        </template>
      </UInput>
      <UButton type="submit" :loading="busy" :disabled="batching">검색</UButton>
      <div class="col-span-full flex flex-wrap items-center justify-between gap-2">
        <UCheckbox v-model="trusted" :disabled="batching" label="신뢰할 수 있는 업로더만" />
        <UButton type="button" size="sm" variant="soft" color="neutral" icon="i-lucide-rotate-ccw" :disabled="batching" @click="reset">필터 초기화</UButton>
      </div>
    </form>
    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
    <div v-if="reading" class="flex items-center gap-3 text-sm" role="status">
      이름순 정렬 중 · {{ reading }} 페이지
      <UButton size="sm" color="neutral" variant="soft" @click="controller?.abort()">취소</UButton>
    </div>
      <div ref="tableTop" class="scroll-mt-32 flex flex-wrap items-center gap-2">
        <UButton v-if="results" size="sm" icon="i-lucide-list-checks" color="neutral" :variant="selecting ? 'solid' : 'soft'"
          :disabled="busy || batching" :aria-pressed="selecting" @click="selecting = !selecting; checked.clear()">
          {{ selecting ? '선택 종료' : '선택' }}
        </UButton>
        <span v-if="results" class="text-sm text-muted break-all">{{ query || '최신 목록' }} · {{ results.length }}건</span>
        <div v-if="job?.total" class="flex flex-wrap items-center gap-2 text-sm grow basis-80 min-w-0">
          <div class="grid gap-1 grow min-w-0" role="status">
            <span class="break-all">DB {{ !unfinished ? '수집 완료' : !job.running ? '중지됨' : job.stop ? '중지 중…' : '수집 중' }}
              {{ job.done }}/{{ job.total }} ({{ Math.floor(100 * job.done / job.total) }}%) {{ job.current }}</span>
            <UProgress :model-value="job.done" :max="job.total" size="sm" aria-label="DB 수집 진행률" />
            <span class="text-xs text-muted">성공 {{ job.ok }} · 정보 없음 {{ job.missing }} · 실패 {{ job.failed }}</span>
          </div>
          <UButton v-if="unfinished" size="sm" variant="soft" :loading="changing" :disabled="job.running && job.stop"
            :color="job.running ? 'error' : 'neutral'" :icon="job.running ? 'i-lucide-square' : 'i-lucide-refresh-cw'" @click="toggleJob">
            {{ !job.running ? '재시작' : job.stop ? '중지 중…' : '중지' }}
          </UButton>
        </div>
      </div>
    <template v-if="results">
      <NyaaBatch v-if="selecting" v-model:running="batching" :items="chosen" :disabled="busy" :db-busy="unfinished" @started="readJob" @clear="checked.clear()" />
      <UTable :data="results" :columns="selecting ? tableColumns : columns" caption="Nyaa 검색 결과" empty="검색 결과가 없습니다."
        :meta="{ class: { tr: row => status(row.original)?.row ?? '' } }"
        class="min-w-0 overflow-x-auto" :ui="{ base: 'min-w-[740px] w-full', th: 'px-2 bg-elevated', td: 'px-2 py-3 text-sm' }">
        <template #select-header>
          <UCheckbox aria-label="현재 페이지 전체 선택" title="현재 페이지 전체 선택" :disabled="busy || batching || !results.length"
            :model-value="!chosen.length ? false : chosen.length === results.length ? true : 'indeterminate'" @update:model-value="togglePage" />
        </template>
        <template #select-cell="{ row }">
          <UCheckbox :aria-label="row.original.title + ' 선택'" :disabled="busy || batching" :model-value="checked.has(row.original.hash)"
            @update:model-value="v => v ? checked.add(row.original.hash) : checked.delete(row.original.hash)" />
        </template>
        <template v-for="col in columns" :key="col.accessorKey" #[`${col.accessorKey}-header`]>
          <button class="cursor-pointer hover:text-primary" type="button" :disabled="busy || batching" @click="toggle(col.accessorKey)">
            {{ col.header }}{{ sort === col.accessorKey ? (desc ? ' ↓' : ' ↑') : '' }}
          </button>
        </template>
        <template #title-cell="{ row }">
          <button type="button" class="block min-w-72 w-full text-left whitespace-normal break-all hover:underline cursor-pointer"
            :data-nyaa-hit="row.original.hash" @click="pick(row.original)">
            <UBadge v-if="status(row.original)" size="sm" class="mr-2 text-white" :class="status(row.original)?.badge">{{ status(row.original)?.label }}</UBadge>
            <span :class="nameClass(row.original)">{{ row.original.title }}</span>
          </button>
        </template>
        <template #seeds-cell="{ row }"><span class="text-success">{{ row.original.seeds }}</span></template>
        <template #peers-cell="{ row }"><span class="text-error">{{ row.original.peers }}</span></template>
      </UTable>
      <nav class="pager" aria-label="검색 결과 페이지">
        <UPagination :page="page" :total="pages" :items-per-page="1" :sibling-count="1" :disabled="busy || batching" show-edges color="neutral" active-color="primary" :ui="{ first: 'max-sm:hidden', last: 'max-sm:hidden' }" @update:page="p => search(p, query)" />
      </nav>
    </template>
    <WorkDetailModal :open="!!selected" :title-class="selected && nameClass(selected)" :title="work?.fc2?.title || work?.meta?.title || (work && titleOf(work)) || selected?.code || '토렌트 상세'" @update:open="open => { if (!open) selected = undefined }">
      <template #body>
        <div v-if="selected" ref="detailBody" class="fc2-g" @touchstart.passive="touchStart" @touchend.passive="touchEnd">
          <WorkSummary :item="work" :code="selected.code" :image="thumb" copy-labels>
            <template v-if="download?.transfer?.done || work?.url" #side>
            <div class="flex flex-wrap gap-2">
              <UButton v-if="work?.url && /^https?:/.test(work.url)" :to="work.url" target="_blank" icon="i-lucide-external-link" variant="soft">새 탭에서 열기</UButton>
              <NyaaPlay v-if="download?.transfer?.done" :key="selected.key" :code-key="selected.key" />
            </div>
            </template>
          </WorkSummary>
          <dl class="sub">
            <dt>토렌트</dt><dd><span :class="nameClass(selected)">{{ selected.title }}</span></dd>
            <dt>업로더</dt><dd>{{ selected.uploader || (uploaderFailed || !selected.torrent ? '확인 불가' : '조회 중…') }}</dd>
            <dt>용량</dt><dd>{{ selected.size }}</dd>
            <dt>등록 날짜</dt><dd>{{ selected.date }}</dd>
            <dt>시드 / 리치</dt><dd>{{ selected.seeds }} / {{ selected.peers }}</dd>
            <dt>완료 수</dt><dd>{{ selected.completed }}</dd>
          </dl>
          <div v-if="selected.code" class="flex flex-wrap items-center gap-2">
            <DbCollectButtons v-if="work" :key="selected.key" :code-key="selected.key" :code="selected.code"
              :fc2="/^\d+$/.test(selected.key)" :auto="!hasInfo && !work.recentMissing" @changed="refreshWork" />
            <template v-else-if="dbError">{{ dbError }}<UButton size="sm" variant="soft" @click="readWork">다시 조회</UButton></template>
            <span v-else>DB 조회 중…</span>
          </div>
          <NyaaDownload ref="download" :key="selected.hash" :code-key="selected.key" :hit="selected" />
        </div>
      </template>
      <template #footer>
        <UButton variant="soft" icon="i-lucide-chevron-left" @click="move(-1)">이전</UButton>
        <span class="text-sm tabular-nums">{{ index + 1 }} / {{ results?.length }}</span>
        <UButton variant="soft" trailing-icon="i-lucide-chevron-right" @click="move(1)">다음</UButton>
      </template>
    </WorkDetailModal>
  </section>
</template>
