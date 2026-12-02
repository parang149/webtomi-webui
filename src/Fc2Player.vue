<script setup lang="ts">
// FC2 영상 재생(Video.js 10). mp4는 원본 그대로, mkv 등은 서버가 mkvgo로 HLS 조각을 바로 만들어 재생(hlsjs-video),
// 그게 안 되는 소리(mp3 등)는 서버가 mp4로 다시 담아(data/fc2-cache) 재생.
// 키: ←/→ 10초, ↑/↓ 볼륨, F·Enter 전체화면, Space 재생/일시정지 (Video.js 기본 스킨 단축키 + Enter)
import '@videojs/html/video/player'
import '@videojs/html/video/skin'
import '@videojs/html/ui/hotkey'
import '@videojs/html/ui/volume-slider'
import '@videojs/html/media/hlsjs-video'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ id: number; name: string }>()
const emit = defineEmits<{ watched: [] }>()
// 실제로 재생된 시간이 10초를 넘으면 한 번만 '봤음'(창을 열 때마다 1회)
let played = 0, lastT = -1, counted = false
function onTime(e: Event) {
  const v = e.target as HTMLVideoElement
  if (!v.paused && lastT >= 0 && v.currentTime > lastT && v.currentTime - lastT < 2) played += v.currentTime - lastT
  lastT = v.currentTime
  if (!counted && played >= 10) { counted = true; emit('watched') }
}
type Probe = { container: string; vcodec: string | null; vtag: string | null; acodec: string | null; duration: number; direct: boolean }
type Prep = { running: boolean; done: number; duration: number; error: string | null }
const probe = ref<Probe>()
const ready = ref(false)
const hls = ref(false)
const hlsFailed = ref(false)
const prep = ref<Prep | null>(null)
const error = ref('')
const player = ref<HTMLElement>()
let timer = 0

const codecName = computed(() => [probe.value?.vcodec, probe.value?.acodec].filter(Boolean).join(' + ').toUpperCase())
// 이 기기(브라우저)가 영상 코덱을 열 수 있는지 미리 확인
const unsupported = computed(() => {
  const v = probe.value?.vcodec
  const type = v === 'hevc' ? 'video/mp4; codecs="hvc1.1.6.L93.B0"' : v === 'av1' ? 'video/mp4; codecs="av01.0.05M.08"' : v === 'h264' ? 'video/mp4; codecs="avc1.640028"' : ''
  return !!type && !document.createElement('video').canPlayType(type)
})
const useHls = computed(() => !ready.value && hls.value && !hlsFailed.value)
const percent = computed(() => prep.value?.duration ? Math.min(100, Math.round(prep.value.done / prep.value.duration * 100)) : 0)

async function load() {
  error.value = ''
  try {
    const r = await fetch(`/api/fc2/file/${props.id}`)
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || '영상 정보를 읽지 못했습니다.')
    probe.value = d.probe; ready.value = d.ready; prep.value = d.prep; hls.value = !!d.hls
    clearTimeout(timer)
    if (prep.value?.running) timer = window.setTimeout(load, 1000)
    else if (ready.value || useHls.value) { await nextTick(); player.value?.focus() }
  } catch (e) { error.value = e instanceof Error ? e.message : '영상 정보를 읽지 못했습니다.' }
}
async function prepare() {
  error.value = ''
  const r = await fetch(`/api/fc2/file/${props.id}/prepare`, { method: 'POST' })
  if (!r.ok) { error.value = (await r.json().catch(() => ({}))).error || '준비를 시작하지 못했습니다.'; return }
  await load()
}
onMounted(load)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="fc2-player">
    <p v-if="error" role="alert" class="auth-help">{{ error }}</p>
    <template v-else-if="probe">
      <p v-if="unsupported" role="alert" class="auth-help">이 기기(브라우저)는 {{ probe.vcodec?.toUpperCase() }} 영상을 재생하지 못할 수 있습니다.</p>
      <video-player v-if="ready || useHls" ref="player" tabindex="-1" class="player-box">
        <video-skin class="player-skin">
          <video v-if="ready" :src="`/api/fc2/file/${id}/stream`" playsinline autoplay preload="metadata" @timeupdate="onTime" @seeking="lastT = -1" />
          <hlsjs-video v-else :src="`/api/fc2/file/${id}/hls/master.m3u8`" playsinline autoplay @timeupdate="onTime" @seeking="lastT = -1" @error="hlsFailed = true" />
        </video-skin>
        <media-hotkey keys="Enter" action="toggleFullscreen" />
        <div class="vol-bar"><UIcon name="i-lucide-volume-2" /><media-volume-slider class="vol" aria-label="볼륨" /></div>
      </video-player>
      <div v-else class="prep">
        <p v-if="hlsFailed" role="alert" class="auth-help">바로 재생(HLS)에 실패했습니다. 재생 준비로 재생하세요.</p>
        <p>이 파일({{ probe.container.split(',')[0] }} · {{ codecName }})은 브라우저용 mp4로 다시 담아야 재생할 수 있습니다. 영상은 그대로 복사하고 원본은 건드리지 않습니다(서버 캐시에 저장).</p>
        <template v-if="prep?.running">
          <UProgress :model-value="percent" />
          <p class="auth-help">다시 담는 중 {{ percent }}%</p>
        </template>
        <p v-else-if="prep?.error" role="alert" class="auth-help">{{ prep.error }}</p>
        <UButton v-if="!prep?.running" icon="i-lucide-play" @click="prepare">재생 준비</UButton>
      </div>
      <p class="auth-help">{{ name }} · {{ codecName }} · {{ Math.round(probe.duration / 60) }}분 · ←/→ 10초 · ↑/↓ 볼륨 · F·Enter 전체화면 · Space 재생/일시정지</p>
    </template>
    <p v-else class="auth-help"><UIcon name="i-lucide-loader-circle" class="animate-spin" /> 영상 정보를 읽는 중…</p>
  </div>
</template>

<style scoped>
.fc2-player{display:grid;gap:8px}
.player-box{display:block;outline:none}
.player-skin{display:block;width:100%;aspect-ratio:16/9;background:#000}
.player-skin video,.player-skin hlsjs-video{display:block;width:100%;height:100%}
.vol-bar{display:flex;align-items:center;gap:8px;padding:6px 2px;color:var(--ui-text-muted)}
.vol{display:block;position:relative;width:160px;height:20px;cursor:pointer;touch-action:none}
.vol::after{content:'';position:absolute;left:0;right:0;top:8px;height:4px;border-radius:2px;background:var(--ui-bg-accented)}
.vol::before{content:'';position:absolute;left:0;top:8px;height:4px;border-radius:2px;width:var(--media-slider-fill);background:var(--ui-primary);z-index:1}
.prep{display:grid;gap:8px;padding:16px;border-radius:10px;background:var(--ui-bg-elevated)}
</style>
