<script setup lang="ts">
// 서버 작업 진행 칸(작품 정보 가져오기·재수집·배우 한 번에 가져오기 공용)
import { computed, onUnmounted, ref } from 'vue'

export type JobState = {
  running: boolean; total: number; done: number; ok?: number; missing?: number; failed?: number; skipped?: number; photo?: number
  current?: string | null; note?: string | null; startedAt?: number | null; started_at?: number | null; finishedAt?: number | null; finished_at?: number | null
  sources?: Record<string, number>; recent?: { code: string; result: string; source: string; reason: string; at: number }[]
}
const props = defineProps<{ job: JobState; title: string; unit?: string }>()
const emit = defineEmits<{ stop: []; close: []; open: [code: string] }>()

const now = ref(Date.now())
const timer = window.setInterval(() => { now.value = Date.now() }, 1000)
onUnmounted(() => clearInterval(timer))
const showList = ref(false)
const failOnly = ref(false)

const started = computed(() => props.job.startedAt ?? props.job.started_at ?? 0)
const ended = computed(() => props.job.finishedAt ?? props.job.finished_at ?? 0)
const elapsed = computed(() => started.value ? ((props.job.running ? now.value : ended.value || now.value) - started.value) / 1000 : 0)
const pct = computed(() => props.job.total ? Math.round(props.job.done / props.job.total * 100) : 0)
const eta = computed(() => {
  const worked = props.job.done - (props.job.skipped || 0)
  if (!props.job.running || worked < 3 || !elapsed.value) return ''
  return dur(elapsed.value / worked * (props.job.total - props.job.done))
})
function dur(s: number) { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}시간 ${m}분` : m ? `${m}분 ${s % 60}초` : `${s}초` }
const recent = computed(() => (props.job.recent || []).filter(r => !failOnly.value || r.result === 'failed'))
const label: Record<string, string> = { ok: '가져옴', missing: '못 찾음', failed: '실패' }
</script>

<template>
  <div class="jp" role="status">
    <div class="flex flex-wrap items-center gap-2">
      <b class="text-sm">{{ title }} {{ job.running ? '중' : '끝' }}</b>
      <span class="text-sm text-muted">{{ job.done }}/{{ job.total }} ({{ pct }}%) · {{ dur(elapsed) }}<template v-if="eta"> · 남은 시간 약 {{ eta }}</template></span>
      <span class="flex-1" />
      <UButton v-if="job.running" size="xs" color="error" variant="soft" icon="i-lucide-square" @click="emit('stop')">정지</UButton>
      <UButton v-else size="xs" color="neutral" variant="ghost" icon="i-lucide-x" aria-label="닫기" @click="emit('close')" />
    </div>
    <UProgress :model-value="pct" size="sm" />
    <div class="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      <span class="ok">성공 {{ job.ok || 0 }}</span>
      <span class="miss">못 찾음 {{ job.missing || 0 }}</span>
      <span class="fail">실패 {{ job.failed || 0 }}</span>
      <span v-if="job.skipped" class="text-muted">건너뜀 {{ job.skipped }}</span>
      <span v-if="job.photo" class="text-muted">사진 새로 {{ job.photo }}</span>
      <span v-for="(n, s) in job.sources" :key="s" class="text-muted">{{ s }} {{ n }}</span>
    </div>
    <p v-if="job.running && job.current" class="text-sm text-muted truncate">지금: {{ job.current }}</p>
    <p v-if="job.note" class="text-sm warn">{{ job.note }}</p>
    <div v-if="job.recent?.length">
      <div class="flex items-center gap-2">
        <UButton size="xs" variant="link" color="neutral" :icon="showList ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" @click="showList = !showList">최근 결과 {{ job.recent.length }}</UButton>
        <UCheckbox v-if="showList" v-model="failOnly" label="실패만" size="xs" />
      </div>
      <ul v-if="showList" class="list">
        <li v-for="r in recent" :key="r.at + r.code">
          <button type="button" class="code" @click="emit('open', r.code)">{{ r.code }}</button>
          <span :class="r.result === 'ok' ? 'ok' : r.result === 'failed' ? 'fail' : 'miss'">{{ label[r.result] || r.result }}</span>
          <span v-if="r.source" class="text-muted">{{ r.source }}</span>
          <span v-if="r.reason" class="text-muted reason">{{ r.reason }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.jp{display:grid;gap:6px;padding:10px 12px;border-radius:8px;background:var(--ui-bg-elevated)}
.ok{color:var(--ui-success)}.miss{color:var(--ui-warning)}.fail{color:var(--ui-error)}.warn{color:var(--ui-warning)}
.list{display:grid;gap:2px;max-height:240px;overflow:auto;font-size:.85rem}.list li{display:flex;gap:8px;align-items:baseline;min-width:0}
.code{font-weight:600;cursor:pointer;white-space:nowrap}.code:hover{text-decoration:underline}.reason{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
