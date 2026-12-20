<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ codeKey: string; shots: string[] }>()
const expanded = ref(false)
const current = ref(-1)
const failed = ref(new Set<number>())
watch(() => props.shots.join('\n'), () => {
  expanded.value = false
  current.value = -1
  failed.value.clear()
})
function src(i: number) {
  return '/api/meta/screenshots/' + encodeURIComponent(props.codeKey) + '/' + i + '?v=' + encodeURIComponent(props.shots[i].split('/').pop() || '')
}
function move(by: number) {
  const i = current.value + by
  if (i >= 0 && i < props.shots.length) current.value = i
}
let x = 0
function arrows(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  e.stopPropagation()
  move(e.key === 'ArrowRight' ? 1 : -1)
}
watch(() => current.value >= 0, (open, _, cleanup) => {
  if (!open) return
  window.addEventListener('keydown', arrows, true)
  cleanup(() => window.removeEventListener('keydown', arrows, true))
})
function swipe(e: TouchEvent) {
  const delta = e.changedTouches[0].clientX - x
  if (Math.abs(delta) > 50 && !e.touches.length) move(delta < 0 ? 1 : -1)
}
</script>

<template>
  <div class="col-span-full min-w-0">
    <UButton color="neutral" variant="soft" :aria-expanded="expanded" :icon="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" @click="expanded = !expanded">
      스크린샷 {{ shots.length }}장
    </UButton>
    <div v-if="expanded" class="mt-2 flex gap-2 overflow-x-auto pb-2">
      <button v-for="(_, i) in shots" :key="i" class="w-36 aspect-video shrink-0 rounded overflow-hidden bg-elevated cursor-pointer" @click="current = i">
        <span v-if="failed.has(i)" class="text-xs">불러오기 실패</span>
        <img v-else loading="lazy" :src="src(i)" :alt="'스크린샷 ' + (i+1)" class="size-full object-contain" @error="failed.add(i)" />
      </button>
    </div>
    <UModal :open="current >= 0" :title="`스크린샷 ${current+1} / ${shots.length}`" :ui="{ content:'sm:max-w-5xl' }"
      @update:open="v => { if (!v) current = -1 }">
      <template #body>
        <div v-if="current >= 0"
          @touchstart.passive.stop="x = $event.touches[0].clientX" @touchend.passive.stop="swipe">
          <img :key="current" :src="src(current)" class="w-full max-h-[70dvh] object-contain" alt="스크린샷을 불러오지 못했습니다." />
          <div class="mt-3 flex justify-center gap-3">
            <UButton variant="soft" :disabled="!current" icon="i-lucide-chevron-left" @click="move(-1)">이전</UButton>
            <UButton variant="soft" :disabled="current === shots.length-1" trailing-icon="i-lucide-chevron-right" @click="move(1)">다음</UButton>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
