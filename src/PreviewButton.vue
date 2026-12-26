<script setup lang="ts">
// 본편이 없는 작품의 프리뷰(docs/preview-plan.md): 있으면 보기, 없으면 서버 받을 목록에 넣기
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import PreviewModal from './PreviewModal.vue'
import { speedText } from './preview-speed'
const props = defineProps<{ code: string; codeKey: string }>()
type Entry = { status: string; pct?: number; bytes?: number; speed?: number; message?: string | null; key: string }
const exists = ref(false)
const entry = ref<Entry | null>(null)
const order = ref(0)
const paused = ref(false)
const open = ref(false)
const busy = ref(false)
const toast = useToast()
async function load() {
  const [i, o] = await Promise.all([
    fetch(`/api/preview/item/${encodeURIComponent(props.codeKey)}`).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch('/api/preview').then(r => r.ok ? r.json() : null).catch(() => null),
  ])
  exists.value = !!i?.exists
  entry.value = i?.entry ?? null
  paused.value = !!o?.paused
  order.value = (o?.items ?? []).filter((x: Entry) => x.status === 'waiting').findIndex((x: Entry) => x.key === props.codeKey) + 1
}
async function add() {
  busy.value = true
  const r = await fetch('/api/preview/queue', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: props.code, key: props.codeKey }) }).catch(() => null)
  busy.value = false
  if (!r?.ok) { toast.add({ title: (await r?.json().catch(() => null))?.error || '받을 목록에 넣지 못했습니다', color: 'error' }); return }
  toast.add({ title: '프리뷰 받을 목록에 넣었습니다' + (paused.value ? ' · 작업 탭에서 시작하세요' : ''), color: 'success' })
  void load()
}
const label = computed(() => {
  const e = entry.value
  if (e?.status === 'running') return `프리뷰 받는 중 ${e.pct ?? 0}%${e.bytes ? ` · ${speedText(e.speed)}` : ''}`
  if (e?.status === 'waiting') return paused.value ? `프리뷰 대기 ${order.value}번째 · 일시정지` : `프리뷰 대기 ${order.value}번째`
  return ''
})
let off = () => {}
onMounted(() => { void load(); off = onLive('preview', coalesce(load)) })
onUnmounted(() => off())
</script>

<template>
  <UButton v-if="exists" size="sm" variant="soft" icon="i-lucide-clapperboard" @click="open = true">프리뷰 보기</UButton>
  <UBadge v-else-if="label" color="info" variant="subtle" class="tabular-nums">{{ label }}</UBadge>
  <UButton v-else size="sm" variant="soft" color="neutral" icon="i-lucide-download" :loading="busy" @click="add">프리뷰 다운로드</UButton>
  <span v-if="!exists && entry?.status === 'error'" :class="['text-xs', /취소[함됨]$/.test(entry.message || '') ? 'text-muted' : 'text-error']">{{ /취소[함됨]$/.test(entry.message || '') ? '' : '실패: ' }}{{ entry.message }}</span>
  <PreviewModal v-if="open" :code="code" :code-key="codeKey" @close="open = false" @deleted="load" />
</template>
