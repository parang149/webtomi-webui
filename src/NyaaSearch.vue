<script setup lang="ts">
import { nextTick, onActivated, onDeactivated, ref, watch } from 'vue'
import { nyaa, titleColor, type SearchHit } from './nyaa'
import { loadTaps, type VaultItem } from './vault-client'
import { onLive } from './live'
import { thumbOf, titleOf } from './code'
import WorkDetailModal from './WorkDetailModal.vue'
import NyaaDownload from './NyaaDownload.vue'
import NyaaPlay from './NyaaPlay.vue'

const input = ref('')
const query = ref('')
const page = ref(1)
const next = ref(false)
const busy = ref(false)
const download = ref<InstanceType<typeof NyaaDownload>>()
const error = ref('')
const results = ref<SearchHit[]>()
const selected = ref<SearchHit>()
const work = ref<VaultItem>()
const columns = [
  { accessorKey: 'title', header: '이름' },
  { accessorKey: 'size', header: '용량' },
  { accessorKey: 'seeds', header: '시드' },
  { accessorKey: 'peers', header: '리치' },
  { accessorKey: 'completed', header: '완료 수' },
  { accessorKey: 'date', header: '등록 날짜' },
] satisfies { accessorKey: keyof SearchHit; header: string }[]
type Field = typeof columns[number]['accessorKey']
type Page = { items: SearchHit[]; next: boolean }
const sort = ref<Field>('date')
const desc = ref(true)
const tableTop = ref<HTMLElement>()
const reading = ref(0)
let controller: AbortController | undefined
let titles: SearchHit[] | undefined
const titlePageSize = 75
const compare = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })

async function readTitles(term: string, signal: AbortSignal) {
  const all = new Map<string, SearchHit>()
  for (let p = 1; ; p++) {
    signal.throwIfAborted()
    reading.value = p
    const sourcePage = { query: term, page: p }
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
      sorted = !reload && term === query.value && titles ? titles : await readTitles(term, task.signal)
      const start = (target - 1) * titlePageSize
      const end = Math.min(start + titlePageSize, sorted.length)
      const items = down ? sorted.slice(sorted.length - end, sorted.length - start).reverse() : sorted.slice(start, end)
      data = { items, next: end < sorted.length }
    } else {
      data = await nyaa<Page>('browse', { query: term, page: target, sort: field, desc: down }, task.signal)
    }
    if (task.signal.aborted) return
    titles = sorted
    sort.value = field
    desc.value = down
    results.value = data.items
    query.value = term
    const moved = page.value !== target
    page.value = target
    next.value = data.next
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
onActivated(() => { if (!results.value && !busy.value) void search() })
onDeactivated(() => { selected.value = undefined; controller?.abort() })
watch(selected, (hit, _, cleanup) => {
  work.value = undefined
  if (!hit?.code) return
  async function update() {
    try {
      const items = await loadTaps(hit!.key)
      if (selected.value === hit) work.value = items.find(i => i.codeKey === hit!.key && !i.deletedAt)
    } catch { /* DB 조회 실패 시에도 다운로드 가능 */ }
  }
  cleanup(onLive('vault', update))
  void update()
})
</script>

<template>
  <section class="grid min-w-0 gap-3">
    <form class="flex gap-2" @submit.prevent="search(1, input.trim(), sort, desc, true)">
      <UInput v-model="input" class="flex-1 min-w-0" icon="i-lucide-search" aria-label="Nyaa 검색어"
        placeholder="Sukebei 품번·이름 검색 (빈칸은 최신 목록)" :maxlength="250">
        <template v-if="input" #trailing>
          <UButton type="button" variant="link" color="neutral" icon="i-lucide-x" aria-label="검색어 지우기" @click="input = ''" />
        </template>
      </UInput>
      <UButton type="submit" :loading="busy">검색</UButton>
    </form>
    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
    <div v-if="reading" class="flex items-center gap-3 text-sm" role="status">
      이름순 정렬 중 · {{ reading }} 페이지
      <UButton size="sm" color="neutral" variant="soft" @click="controller?.abort()">취소</UButton>
    </div>
    <template v-if="results">
      <div ref="tableTop" class="scroll-mt-32">
        <span class="text-sm text-muted break-all">{{ query || '최신 목록' }} · {{ results.length }}건</span>

      </div>
      <UTable :data="results" :columns="columns" caption="Nyaa 검색 결과" empty="검색 결과가 없습니다."
        class="min-w-0 overflow-x-auto" :ui="{ base: 'min-w-[740px] w-full', th: 'px-2 bg-elevated', td: 'px-2 py-3 text-sm' }">
        <template v-for="col in columns" :key="col.accessorKey" #[`${col.accessorKey}-header`]>
          <button class="cursor-pointer hover:text-primary" type="button" :disabled="busy" @click="toggle(col.accessorKey)">
            {{ col.header }}{{ sort === col.accessorKey ? (desc ? ' ↓' : ' ↑') : '' }}
          </button>
        </template>
        <template #title-cell="{ row }">
          <button type="button" class="block min-w-72 w-full text-left whitespace-normal break-all hover:underline cursor-pointer"
            :class="titleColor(row.original)" @click="selected = row.original">{{ row.original.title }}</button>
        </template>
        <template #seeds-cell="{ row }"><span class="text-success">{{ row.original.seeds }}</span></template>
        <template #peers-cell="{ row }"><span class="text-error">{{ row.original.peers }}</span></template>
      </UTable>
      <nav aria-label="검색 결과 페이지" class="flex justify-center gap-3 items-center text-sm">
          <UButton size="sm" variant="soft" :disabled="busy || page === 1" @click="search(page - 1, query)">이전</UButton>
          {{ page }} 페이지
          <UButton size="sm" variant="soft" :disabled="busy || !next" @click="search(page + 1, query)">다음</UButton>
      </nav>
    </template>
    <WorkDetailModal :open="!!selected" title="토렌트 상세" @update:open="open => { if (!open) selected = undefined }">
      <template #body>
        <div v-if="selected" class="fc2-g">
          <div v-if="(work && thumbOf(work)) || download?.transfer?.done" class="side">
            <img v-if="work && thumbOf(work)" :src="thumbOf(work)" alt="" referrerpolicy="no-referrer" />
            <div class="flex flex-wrap gap-2">
              <UButton v-if="work?.url && /^https?:/.test(work.url)" :to="work.url" target="_blank" icon="i-lucide-external-link" variant="soft">새 탭에서 열기</UButton>
              <NyaaPlay v-if="download?.transfer?.done" :key="selected.key" :code-key="selected.key" />
            </div>
          </div>
          <dl :class="{ main: (work && thumbOf(work)) || download?.transfer?.done }">
            <dt>이름</dt><dd :class="titleColor(selected)">{{ selected.title }}</dd>
            <dt>품번</dt><dd>{{ selected.code || '품번 없음' }}</dd>
            <template v-if="work"><dt>DB</dt><dd>{{ titleOf(work) || work.code }}</dd></template>
            <dt>용량</dt><dd>{{ selected.size }}</dd>
            <dt>등록 날짜</dt><dd>{{ selected.date }}</dd>
            <dt>시드 / 리치</dt><dd>{{ selected.seeds }} / {{ selected.peers }}</dd>
            <dt>완료 수</dt><dd>{{ selected.completed }}</dd>
          </dl>
          <NyaaDownload ref="download" :key="selected.hash" :code-key="selected.key" :hit="selected" />
        </div>
      </template>
    </WorkDetailModal>
  </section>
</template>
