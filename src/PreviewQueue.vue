<script setup lang="ts">
const hms = (d?: number) => { if (!d) return ''; const s = Math.round(d); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }
// 작업 › 작업 › 프리뷰: 서버가 하나씩 확장에 보내 받는 목록(docs/preview-plan.md)
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import PreviewModal from './PreviewModal.vue'
import PreviewUsage from './PreviewUsage.vue'
import PreviewTarget from './PreviewTarget.vue'
import { speedText } from './preview-speed'
type Item = { code: string; key: string; status: 'waiting' | 'running' | 'done' | 'error'; pct?: number; bytes?: number; size?: number; source?: string; quality?: string; duration?: number; pc?: string | null; speed?: number; message?: string | null; full?: boolean; folder?: string; cd?: number; cds?: number; at?: number; doneAt?: number }
const items = ref<Item[]>([])
const paused = ref(false)
const data = ref<any>()
const size = ref(0), limit = ref(0), blocked = ref('')
const fill = (d: any) => { data.value = d; items.value = d.items ?? []; paused.value = !!d.paused; size.value = d.size ?? 0; limit.value = d.limitGb ?? 0; blocked.value = d.blocked ?? '' }
const playing = ref<Item>()
const toast = useToast()
const mb = (n?: number) => n ? `${(n / 1048576).toFixed(0)}MB` : ''
const ORDER = { running: 0, waiting: 1, error: 2, done: 3 }
const sorted = computed(() => [...items.value].sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.status === 'waiting' ? +!!b.full - +!!a.full : (b.doneAt ?? 0) - (a.doneAt ?? 0))))
// 본편을 프리뷰보다 먼저 받음
const waiting = computed(() => items.value.filter(x => x.status === 'waiting').sort((a, b) => +!!b.full - +!!a.full))
const waitNo = (it: Item) => waiting.value.indexOf(it) + 1
async function load() {
  const d = await fetch('/api/preview').then(r => r.ok ? r.json() : null).catch(() => null)
  if (d) fill(d)
}
async function call(path: string, method = 'POST') {
  const r = await fetch(path, { method }).catch(() => null)
  if (!r?.ok) { toast.add({ title: (await r?.json().catch(() => null))?.error || '실패했습니다', color: 'error' }); return }
  const d = await r.json().catch(() => null)
  if (d?.items) fill(d)
}
const act = (it: Item, a: string) => call(`/api/preview/queue/${encodeURIComponent(it.key)}/${a}`)
let off = () => {}
onMounted(() => { void load(); off = onLive('preview', coalesce(load)) })
onUnmounted(() => off())
// 직접 취소했거나 작업 모드를 새로 시작해 취소된 것(오류 아님)
const cancelled = (m?: string | null) => /취소[함됨]$/.test(m || '')
</script>

<template>
  <div class="grid gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <UButton v-if="paused" icon="i-lucide-play" @click="call('/api/preview/run')">시작</UButton>
      <UButton v-else variant="soft" color="neutral" icon="i-lucide-pause" @click="call('/api/preview/pause')">모두 멈춤</UButton>
      <UButton variant="soft" color="neutral" icon="i-lucide-trash-2" @click="call('/api/preview/queue', 'DELETE')">완료·실패 기록 지우기</UButton>
      <PreviewTarget :data="data" @saved="fill" />
      <span class="text-sm text-muted">{{ paused ? '일시정지' : blocked ? '기다리는 중' : '진행 중' }} · 대기 {{ items.filter(i => i.status === 'waiting').length }}개</span>
    </div>
    <PreviewUsage :size="size" :limit="limit" />
    <UAlert v-if="blocked && !paused" color="warning" variant="soft" icon="i-lucide-circle-alert" :description="blocked" />
    <p v-if="!items.length" class="text-muted">받을 프리뷰가 없습니다. 본편이 없는 작품의 상세창에서 [프리뷰 다운로드]를 누르세요.</p>
    <UCard v-for="it in sorted" :key="it.key" :ui="{ body: 'p-3 sm:p-3 grid gap-2' }">
      <div class="flex flex-wrap items-center gap-2 [&>*]:shrink-0">
        <UBadge color="primary" variant="soft">{{ it.code }}</UBadge>
        <UBadge v-if="it.full" color="warning" variant="soft">본편</UBadge>
        <UBadge v-if="it.status === 'running'" color="info" variant="subtle">{{ it.full && (it.cds ?? 1) > 1 && !it.message ? `${it.cd}/${it.cds} ` : '' }}받는 중</UBadge>
        <UBadge v-else-if="it.status === 'waiting'" color="neutral" variant="subtle">대기 {{ waitNo(it) }}번째</UBadge>
        <UBadge v-else-if="it.status === 'done'" color="success" variant="subtle">완료</UBadge>
        <UBadge v-else-if="cancelled(it.message)" color="neutral" variant="subtle">취소됨</UBadge>
        <UBadge v-else color="error" variant="subtle">실패</UBadge>
        <span class="text-sm text-muted tabular-nums min-w-0 !shrink flex-1 truncate">{{ [it.status === 'running' && it.pc, it.source, it.quality, hms(it.duration), mb(it.status === 'done' ? it.size : it.bytes)].filter(Boolean).join(' · ') }}</span>
        <span v-if="it.status === 'running' && it.bytes" class="text-sm font-semibold tabular-nums">{{ speedText(it.speed) }}</span>
        <UButton v-if="it.status === 'running'" size="sm" variant="soft" color="error" @click="act(it, 'cancel')">취소</UButton>
        <UButton v-if="it.status === 'waiting'" size="sm" variant="soft" color="neutral" @click="act(it, 'remove')">목록에서 빼기</UButton>
        <UButton v-if="it.status === 'error'" size="sm" variant="soft" @click="act(it, 'retry')">다시 받기</UButton>
        <UButton v-if="it.status === 'done' && !it.full" size="sm" variant="soft" icon="i-lucide-clapperboard" @click="playing = it">프리뷰 보기</UButton>
        <UButton v-if="it.status === 'done' || it.status === 'error'" size="sm" variant="ghost" color="neutral" @click="act(it, 'remove')">기록 지우기</UButton>
      </div>
      <UProgress v-if="it.status === 'running'" :model-value="it.pct ?? 0" status />
      <p v-if="it.full && it.folder && it.status !== 'running'" class="text-sm text-muted break-all">{{ it.folder }}</p>
      <p v-if="it.message" class="text-sm" :class="it.status === 'error' && !cancelled(it.message) ? 'text-error' : 'text-muted'">{{ it.message }}</p>
    </UCard>
    <PreviewModal v-if="playing" :code="playing.code" :code-key="playing.key" @close="playing = undefined" @deleted="load" />
  </div>
</template>
