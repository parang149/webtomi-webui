<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{ codeKey: string; shots: string[]; open?: boolean }>()
const expanded = ref(!!props.open)
const current = ref(-1)
const failed = ref(new Set<number>())
const shown = ref<number[]>()
const indices = computed(() => shown.value ?? props.shots.map((_,i) => i))
const comparing = ref(false)
const movie = (i:number) => /\.mp4$/i.test(props.shots[i])
const grid = (i:number) => props.shots[i].endsWith('/grid.jpg')
const sample = (i:number) => !grid(i) && !/\.(gif|mp4|webp)$/i.test(props.shots[i])
const picked = computed(() => indices.value[current.value])
watch(() => props.shots.join('\n'), () => {
  expanded.value = !!props.open
  current.value = -1
  failed.value.clear()
  shown.value = undefined
})
function src(i: number) {
  return '/api/meta/screenshots/' + encodeURIComponent(props.codeKey) + '/' + i + '?v=' + encodeURIComponent(props.shots[i].split('/').pop() || '')
}
function move(by: number) {
  const i = current.value + by
  if (i >= 0 && i < indices.value.length) current.value = i
}

// 같은 작품의 정지 사진만 비교한다. 확대용 원본은 브라우저 캐시를 재사용한다.
function fingerprint(img: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  function pixels(w:number, h:number) {
    ctx.drawImage(img,0,0,w,h)
    return ctx.getImageData(0,0,w,h).data
  }
  const rgb = pixels(32,32)
  const small = pixels(17,16)
  const gray = (p:number) => small[p]*299 + small[p+1]*587 + small[p+2]*114
  const bits = Uint8Array.from({length:256}, (_,i) => {
    const p = (i + Math.floor(i/16))*4
    return Number(gray(p) > gray(p+4))
  })
  return { rgb, bits, area: img.naturalWidth * img.naturalHeight }
}
type Print = ReturnType<typeof fingerprint>
function same(a:Print,b:Print) {
  let diff = 0
  for (let i=0;i<256;i++) if (a.bits[i] !== b.bits[i] && ++diff > 12) return false
  let sum = 0
  for (let i=0;i<a.rgb.length;i++) sum += Math.abs(a.rgb[i]-b.rgb[i])
  return sum <= 6*32*32*3
}
watch([expanded, () => props.shots.join('\n')], async ([open], _, cleanup) => {
  comparing.value = false
  if (!open || shown.value || !/^\d+$/.test(props.codeKey)) return
  let canceled = false
  cleanup(() => { canceled = true })
  comparing.value = true
  const photos = indices.value.filter(sample)
  const prints = new Map<number,Print>()
  let cursor = 0
  async function read() {
    while (!canceled && cursor < photos.length) {
      const i = photos[cursor++]
      const img = new Image()
      img.src = src(i)
      try { await img.decode(); if (!canceled) prints.set(i,fingerprint(img)) }
      catch { /* 실패한 사진은 목록에서 다시 시도 */ }
    }
  }
  await Promise.all([read(),read(),read()])
  if (canceled) return
  const kept:number[] = []
  for (const i of photos) {
    const a = prints.get(i)
    const match = a && kept.findIndex(j => prints.has(j) && same(a,prints.get(j)!))
    if (match === undefined || match < 0) kept.push(i)
    else if (a && a.area > prints.get(kept[match])!.area) kept[match] = i
  }
  const at = picked.value
  shown.value = [...kept,...indices.value.filter(i => !sample(i))]
  if (current.value >= 0) current.value = Math.max(0, shown.value.indexOf(at))
  comparing.value = false
})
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
      {{ /^\d+$/.test(codeKey) ? '샘플 이미지·영상' : '스크린샷' }}<template v-if="shown || !/^\d+$/.test(codeKey)"> {{ indices.length }}{{ shown ? '개' : '장' }}</template>
    </UButton>
    <p v-if="comparing && !open" role="status" class="text-sm text-muted">사진 중복 확인 중…</p>
    <div v-else-if="expanded" class="mt-2 flex gap-2 overflow-x-auto pb-2">
      <button v-for="(i,j) in indices" :key="i" class="relative w-36 aspect-video shrink-0 rounded overflow-hidden bg-elevated cursor-pointer" @click="current = j">
        <span v-if="failed.has(i)" class="text-xs">불러오기 실패</span>
        <video v-else-if="movie(i)" :src="src(i)" muted autoplay loop playsinline class="size-full object-contain" @error="failed.add(i)" />
        <img v-else loading="lazy" :src="src(i)" :alt="'스크린샷 ' + (i+1)" class="size-full object-contain" @error="failed.add(i)" />
        <span v-if="grid(i) || movie(i)" class="absolute bottom-0 right-0 bg-black/70 text-white text-xs px-1">{{ grid(i) ? '모음' : '영상' }}</span>
      </button>
    </div>
    <UModal :open="current >= 0" :title="`샘플 ${current+1} / ${indices.length}`" :ui="{ content:'sm:max-w-5xl' }"
      @update:open="v => { if (!v) current = -1 }">
      <template #body>
        <div v-if="current >= 0"
          @touchstart.passive.stop="x = $event.touches[0].clientX" @touchend.passive.stop="swipe">
          <video v-if="movie(picked)" :key="picked" :src="src(picked)" muted autoplay loop playsinline controls class="w-full max-h-[70dvh]" />
          <img v-else :key="picked" :src="src(picked)" class="w-full max-h-[70dvh] object-contain" alt="스크린샷을 불러오지 못했습니다." />
          <div class="mt-3 flex justify-center gap-3">
            <UButton variant="soft" :disabled="!current" icon="i-lucide-chevron-left" @click="move(-1)">이전</UButton>
            <UButton variant="soft" :disabled="current === indices.length-1" trailing-icon="i-lucide-chevron-right" @click="move(1)">다음</UButton>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
