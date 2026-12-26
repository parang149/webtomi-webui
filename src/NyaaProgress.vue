<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Transfer } from './nyaa'

const props = defineProps<{ items: Transfer[]; summary?: boolean }>()
const emit = defineEmits<{ detail: [key: string, keys: string[]] }>()
const states: Record<string, string> = {
  downloading: '받는 중', forcedDL: '강제 받기', metaDL: '정보 받는 중', forcedMetaDL: '정보 받는 중',
  stalledDL: '연결 대기', queuedDL: '대기', pausedDL: '일시 정지', stoppedDL: '정지',
  checkingDL: '검사 중', checkingResumeData: '검사 중', allocating: '공간 할당 중', moving: '이동 중',
  error: '오류', missingFiles: '파일 없음', unknown: '확인 중', sent: '전송 완료', syncing: '등록 확인 중',
  canceled: '취소', missing: '목록 확인 중', offline: '연결 재시도 중',
}
function speed(bytes: number | null) {
  if (bytes == null || bytes < 0) return '—'
  const i = Math.min(3, Math.floor(Math.log2(Math.max(1, bytes)) / 10))
  return (bytes / 1024 ** i).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + ' ' + ['B', 'KiB', 'MiB', 'GiB'][i] + '/s'
}
function eta(seconds: number | null) {
  if (seconds == null || seconds < 0 || seconds >= 8640000) return '—'
  if (seconds < 60) return seconds + '초'
  const m = Math.floor(seconds / 60)
  return m < 60 ? `${m}분 ${seconds % 60}초` : `${Math.floor(m / 60)}시간 ${m % 60}분`
}
const headers = { key: '품번·이름', progress: '진행률', path: '저장 경로', state: '상태', added: '추가 날짜' }
const columns = [
  { accessorKey: 'key', header: headers.key },
  { accessorKey: 'progress', header: headers.progress },
  { accessorKey: 'path', header: headers.path },
  { accessorKey: 'state', header: headers.state },
  { accessorKey: 'speed', header: '받기 속도' },
  { accessorKey: 'eta', header: '남은 시간' },
  { accessorKey: 'added', header: headers.added },
]
const total = computed(() => props.items.reduce((sum, t) => sum + (t.speed || 0), 0))
const cell = 'border border-accented px-1.5 py-2 text-center text-[13px] whitespace-normal [overflow-wrap:anywhere]'
type SortKey = keyof typeof headers
const sort = ref<SortKey>('added')
const desc = ref(true)
const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
function toggle(key: SortKey) {
  desc.value = sort.value === key ? !desc.value : key === 'added'
  sort.value = key
}
function sortValue(t: Transfer, key: SortKey) {
  if (key === 'state') return t.done ? '완료' : states[t.state] || t.state
  return t[key] ?? ''
}
const rows = computed(() => {
  if (!props.summary) return props.items
  const key = sort.value
  return [...props.items].sort((a, b) => {
    const x = sortValue(a, key)
    const y = sortValue(b, key)
    if (x === '' || y === '') return Number(x === '') - Number(y === '')
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y))
    return desc.value ? -order : order
  })
})
function stateColor(state: string) {
  if (['downloading', 'forcedDL', 'metaDL', 'forcedMetaDL'].includes(state)) return 'text-blue-600 dark:text-blue-400'
  if (['pausedDL', 'stoppedDL'].includes(state)) return 'text-orange-600 dark:text-orange-400'
  if (['canceled', 'error', 'missingFiles'].includes(state)) return 'text-error'
  return 'text-muted'
}
const ui = {
  base: 'w-full min-w-[720px] table-fixed border-collapse tabular-nums',
  th: cell + ' bg-elevated nth-[2]:w-[15%] nth-[3]:w-[21%] last:w-[18%]',
  td: cell + ' nth-[3]:text-left',
}
</script>

<template>
  <div v-if="summary" class="flex flex-wrap items-center justify-between gap-2 mb-2">
    <span class="text-sm text-muted">전체 {{ items.length }}건 · ↓ {{ speed(total) }}</span>
    <slot />
  </div>
  <UTable class="min-w-0 overflow-x-auto" caption="토렌트 다운로드 현황" :data="rows" :columns="columns"
    :ui="ui">
    <template v-for="(label, key) in headers" :key="key" #[`${key}-header`]>
      <button v-if="summary" type="button" class="cursor-pointer hover:text-primary" @click="toggle(key)">
        {{ label }}{{ sort === key ? (desc ? ' ↓' : ' ↑') : '' }}
      </button>
      <span v-else>{{ label }}</span>
    </template>
    <template #key-cell="{ row }">
      <span v-if="row.original.key.startsWith('nyaa:')" :class="row.original.name ? 'text-left line-clamp-3 break-all' : 'text-muted'" :title="row.original.name || row.original.key">{{ row.original.name || '품번 없음 · ' + row.original.key.slice(5, 13) }}</span>
      <button v-else-if="summary" type="button" class="cursor-pointer text-primary hover:underline"
        :aria-label="row.original.key + ' 상세 보기'" @click="emit('detail', row.original.key, rows.map(t => t.key).filter(key => !key.startsWith('nyaa:')))">{{ row.original.key }}</button>
      <span v-else>{{ row.original.key }}</span>
    </template>
    <template #progress-cell="{ row: { original: t } }">
      <div v-if="t.progress != null" class="relative">
        <UProgress :model-value="t.progress * 100" aria-label="진행률"
          :ui="{ base: 'h-5 rounded-md bg-slate-700', indicator: 'bg-emerald-700' }" />
        <span class="absolute inset-0 grid place-items-center text-xs font-semibold text-white">{{ Math.floor(t.progress * 1000) / 10 }}%</span>
      </div>
      <span v-else>—</span>
    </template>
    <template #path-cell="{ row }">{{ row.original.path || '—' }}</template>
    <template #state-cell="{ row: { original: t } }">
      <span v-if="t.done" class="text-success font-semibold">✓ 완료</span>
      <span v-else :class="stateColor(t.state)">{{ states[t.state] || t.state }}</span>
    </template>
    <template #speed-cell="{ row }">{{ speed(row.original.speed) }}</template>
    <template #eta-cell="{ row }">{{ eta(row.original.eta) }}</template>
    <template #added-cell="{ row: { original: t } }">{{ t.added ? new Date(t.added * 1000).toLocaleString('sv-SE', { hour12: false }).slice(0, 16) : '—' }}</template>
  </UTable>
</template>
