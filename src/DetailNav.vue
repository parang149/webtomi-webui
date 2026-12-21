<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { keyStep } from './swipe-nav'
import { useSwipeFollow } from './swipe-follow'

const props = defineProps<{ index: number; total: number; busy?: boolean; gestures?: boolean }>()
const emit = defineEmits<{ step: [delta: number] }>()
const counter = ref<HTMLElement>()
const body = ref<HTMLElement>()
let dialog: HTMLElement | null = null
function can(d: number) {
  return !props.busy && props.index >= 0 && props.index + d >= 0 && props.index + d < props.total
}
function onKey(e: KeyboardEvent) {
  const d = keyStep(e)
  if (!d || e.defaultPrevented || !can(d) || (e.target as Element).closest('[role="dialog"]') !== dialog) return
  e.preventDefault()
  emit('step', d)
}
if (props.gestures) {
  useSwipeFollow(body, can, d => { if (can(d)) emit('step', d) })
  onMounted(() => {
    dialog = counter.value?.closest<HTMLElement>('[role="dialog"]') ?? null
    body.value = dialog?.querySelector<HTMLElement>('[data-slot="body"]') ?? undefined
    dialog?.addEventListener('keydown', onKey)
  })
  onUnmounted(() => dialog?.removeEventListener('keydown', onKey))
}
</script>

<template>
  <UButton variant="soft" icon="i-lucide-chevron-left" :disabled="busy || index <= 0" @click="$emit('step', -1)">이전</UButton>
  <span ref="counter" class="text-sm tabular-nums">{{ index + 1 }} / {{ total.toLocaleString() }}</span>
  <UButton variant="soft" trailing-icon="i-lucide-chevron-right" :disabled="busy || index >= total - 1" @click="$emit('step', 1)">다음</UButton>
</template>
