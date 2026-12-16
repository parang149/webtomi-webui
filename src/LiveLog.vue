<script setup lang="ts">
// 터미널형 실시간 로그: 서버 메모리 최근 2,000줄 + SSE 새 줄
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

type Line = { id: number; at: number; level: string; area: string; message: string }
const lines = ref<Line[]>([])
const paused = ref(false)
const held = ref<Line[]>([])
const follow = ref(true)
const area = ref('all')
const level = ref('all')
const q = ref('')
const box = ref<HTMLElement>()
let es: EventSource | null = null

const LEVELS = [{ value: 'all', label: '단계 전체' }, { value: '오류', label: '오류' }, { value: '경고', label: '경고 이상' }, { value: '정보', label: '정보 이상' }, { value: '동작', label: '동작만' }]
const RANK: Record<string, number> = { 오류: 0, 경고: 1, 정보: 2, 동작: 3 }
const areas = computed(() => [{ value: 'all', label: '영역 전체' }, ...[...new Set(lines.value.map(l => l.area))].sort().map(a => ({ value: a, label: a }))])
const shown = computed(() => {
  const s = q.value.trim().toLowerCase()
  return lines.value.filter(l => (area.value === 'all' || l.area === area.value)
    && (level.value === 'all' || (level.value === '동작' ? l.level === '동작' : RANK[l.level] <= RANK[level.value]))
    && (!s || l.message.toLowerCase().includes(s))).slice(-2000)
})
const time = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { hour12: false })

function push(l: Line) {
  if (paused.value) { held.value.push(l); return }
  lines.value.push(l)
  if (lines.value.length > 3000) lines.value.splice(0, lines.value.length - 2000)
}
function resume() { paused.value = false; lines.value.push(...held.value); held.value = []; toBottom() }
function toBottom() { follow.value = true; void nextTick(() => { if (box.value) box.value.scrollTop = box.value.scrollHeight }) }
function onScroll() { const b = box.value; if (b) follow.value = b.scrollHeight - b.scrollTop - b.clientHeight < 40 }
watch(() => shown.value.length, () => { if (follow.value) toBottom() })

onMounted(async () => {
  try { const r = await fetch('/api/logs/live'); if (r.ok) lines.value = await r.json() } catch { /* 무시 */ }
  toBottom()
  es = new EventSource('/api/logs/stream')
  es.onmessage = e => { try { push(JSON.parse(e.data)) } catch { /* 무시 */ } }
})
onUnmounted(() => es?.close())
</script>

<template>
  <div class="grid gap-2">
    <div class="flex flex-wrap gap-2 items-center">
      <USelect v-model="area" :items="areas" class="w-36" aria-label="영역" />
      <USelect v-model="level" :items="LEVELS" class="w-32" aria-label="단계" />
      <UInput v-model="q" icon="i-lucide-search" placeholder="글자 찾기" class="flex-1 min-w-40"><template v-if="q" #trailing><UButton type="button" color="neutral" variant="link" size="sm" icon="i-lucide-x" aria-label="검색어 지우기" @click="q = ''" /></template></UInput>
      <UButton size="sm" variant="soft" color="neutral" :icon="paused ? 'i-lucide-play' : 'i-lucide-pause'" @click="paused ? resume() : (paused = true)">{{ paused ? `계속 (${held.length}줄 쌓임)` : '일시정지' }}</UButton>
      <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-arrow-down-to-line" :disabled="follow" @click="toBottom">맨 아래로</UButton>
      <UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-eraser" @click="lines = []; held = []">지우기</UButton>
    </div>
    <div ref="box" class="term" @scroll="onScroll">
      <div v-for="l in shown" :key="l.id" class="ln" :data-l="l.level"><span class="t">{{ time(l.at) }}</span> <span class="a">[{{ l.area }}]</span> {{ l.message }}</div>
      <div v-if="!shown.length" class="ln" data-l="동작">아직 로그가 없습니다.</div>
    </div>
  </div>
</template>

<style scoped>
.term{height:min(65vh,640px);overflow:auto;background:#0c0c0c;color:#e6e6e6;border-radius:8px;padding:8px 10px;font:12.5px/1.5 ui-monospace,SFMono-Regular,Consolas,'D2Coding',monospace}
.ln{white-space:pre-wrap;word-break:break-all}.t{color:#7d7d7d}.a{color:#8ab4f8}
.ln[data-l="오류"]{color:#ff7b72}.ln[data-l="경고"]{color:#e3b341}.ln[data-l="정보"]{color:#f0f0f0}.ln[data-l="동작"]{color:#9a9a9a}
</style>
