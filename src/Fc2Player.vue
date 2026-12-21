<script setup lang="ts">
// FC2 영상 재생(Video.js 10). mp4는 원본 그대로, mkv 등은 서버가 mkvgo로 HLS 조각을 바로 만들어 재생(hlsjs-video),
// 그게 안 되는 소리(mp3 등)는 서버가 mp4로 다시 담아(data/fc2-cache) 재생.
// 키: ←/→ 10초, ↑/↓ 볼륨, F·Enter 전체화면, Space 재생/일시정지 (플레이어 안은 Video.js 단축키, 창 다른 곳은 onKey)
import '@videojs/html/video/player'
import '@videojs/html/video/skin'
import './video-skin-tweak'
import '@videojs/html/ui/hotkey'
import '@videojs/html/media/hlsjs-video'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ id: number; name: string; url?: string; noAutoplay?: boolean; poster?: string }>()
// url이 있으면(프리뷰 MP4) 그 주소를 바로 재생, 영상 정보·변환 없음
const streamSrc = computed(() => props.url || `/api/fc2/file/${props.id}/stream`)
const emit = defineEmits<{ watched: [] }>()
// 실제로 재생된 시간이 10초를 넘으면 한 번만 '봤음'(창을 열 때마다 1회)
let played = 0, lastT = -1, counted = false
function onTime(e: Event) {
  const v = e.target as HTMLVideoElement
  if (!v.paused && lastT >= 0 && v.currentTime > lastT && v.currentTime - lastT < 2) played += v.currentTime - lastT
  lastT = v.currentTime
  if (!counted && played >= 10) { counted = true; emit('watched') }
}
type Probe = { container: string; vcodec: string | null; vtag: string | null; acodec: string | null; duration: number; direct: boolean; fps?: number; width?: number | null; height?: number | null }
const probe = ref<Probe>()
const ready = ref(false)
const hls = ref(false)
const hlsFailed = ref(false)
const error = ref('')
const player = ref<HTMLElement>()
let timer = 0
// 플레이어 방식(설정 › 디버그, 비교용): skin=Video.js 스킨 / flat=스킨에서 유리 효과·둥근 모서리 뺌 / native=브라우저 기본 컨트롤
const mode = localStorage.getItem('fc2-player-mode') || 'skin'
// 놓친 프레임(브라우저 getVideoPlaybackQuality): 부드러움 비교용
const drop = ref<{ d: number; t: number } | null>(null)
let qTimer = 0
function quality() {
  const el = player.value?.querySelector('video, hlsjs-video') as any
  const v = el?.getVideoPlaybackQuality ? el : el?.querySelector?.('video') || el?.shadowRoot?.querySelector?.('video')
  const q = v?.getVideoPlaybackQuality?.(); if (q) drop.value = { d: q.droppedVideoFrames, t: q.totalVideoFrames }
}

const codecName = computed(() => [probe.value?.vcodec, probe.value?.acodec].filter(Boolean).join(' + ').toUpperCase())
// 이 기기(브라우저)가 영상 코덱을 열 수 있는지 미리 확인
const unsupported = computed(() => {
  const v = probe.value?.vcodec
  const type = v === 'hevc' ? 'video/mp4; codecs="hvc1.1.6.L93.B0"' : v === 'av1' ? 'video/mp4; codecs="av01.0.05M.08"' : v === 'h264' ? 'video/mp4; codecs="avc1.640028"' : ''
  return !!type && !document.createElement('video').canPlayType(type)
})
const useHls = computed(() => !ready.value && hls.value && !hlsFailed.value)
// 실시간 변환(docs/transcode-plan.md 2단계): 이 기기가 못 여는 코덱·iPhone 세로 4K H.264면 자동, 아니면 버튼으로
type Tc = { sid: string; url: string; device: string; decode: string; height: number }
const tc = ref<Tc | null>(null)
const tcBusy = ref(false)
const iphoneRisk = computed(() => /iPhone|iPad/.test(navigator.userAgent) && probe.value?.vcodec === 'h264' && (probe.value?.height || 0) > 2304)
async function startTc() {
  tcBusy.value = true; error.value = ''
  try {
    const r = await fetch('/api/transcode/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: props.id }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || '변환을 시작하지 못했습니다.')
    tc.value = d; await nextTick(); player.value?.focus()
  } catch (e) { error.value = e instanceof Error ? e.message : '변환을 시작하지 못했습니다.' } finally { tcBusy.value = false }
}
function stopTc() { if (tc.value) void fetch(`/api/transcode/s/${tc.value.sid}`, { method: 'DELETE', keepalive: true }); tc.value = null }
const src = computed(() => tc.value ? tc.value.url : `/api/fc2/file/${props.id}/hls/master.m3u8`)
const playing = computed(() => !!tc.value || ready.value || useHls.value)
// 바로 재생(HLS)이 실패하면 실시간 변환으로
function onHlsErr() { if (tc.value) { error.value = '변환 재생에 실패했습니다.'; return } hlsFailed.value = true; void startTc() }

async function load() {
  error.value = ''
  if (props.url) { probe.value = { container: 'mp4', vcodec: 'h264', vtag: null, acodec: 'aac', duration: 0, direct: true }; ready.value = true; await nextTick(); player.value?.focus(); return }
  try {
    const r = await fetch(`/api/fc2/file/${props.id}`)
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || '영상 정보를 읽지 못했습니다.')
    probe.value = d.probe; ready.value = d.ready; hls.value = !!d.hls
    // 바로 재생·MKV 바로 재생이 안 되거나, 이 기기가 못 여는 코덱·iPhone 세로 4K H.264면 실시간 변환
    if (!tc.value && (unsupported.value || iphoneRisk.value || (!ready.value && !hls.value))) await startTc()
    else if (ready.value || useHls.value) { await nextTick(); player.value?.focus() }
  } catch (e) { error.value = e instanceof Error ? e.message : '영상 정보를 읽지 못했습니다.' }
}
// 플레이어 밖(재생 창 안 다른 곳)에 포커스가 있어도 단축키: 플레이어 안·입력 칸·별점(←→)·메뉴는 제외
function onKey(e: KeyboardEvent) {
  const box = player.value; if (!box || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
  const t = e.target as HTMLElement | null
  if (t && (box.contains(t) || t.closest('input,textarea,select,[contenteditable="true"],[role="slider"],[role="listbox"],[role="menu"],[role="combobox"]'))) return
  const v = box.querySelector('video, hlsjs-video') as HTMLVideoElement | null; if (!v) return
  const k = e.key
  if ((k === ' ' || k === 'Enter') && t?.closest('button,a')) return // 버튼 위에서는 원래 동작(누르기)
  if (k === 'ArrowLeft' || k === 'ArrowRight') v.currentTime = Math.max(0, v.currentTime + (k === 'ArrowLeft' ? -10 : 10))
  else if (k === 'ArrowUp' || k === 'ArrowDown') { v.volume = Math.min(1, Math.max(0, v.volume + (k === 'ArrowUp' ? 0.1 : -0.1))); v.muted = false }
  else if (k === ' ') { if (v.paused) void v.play(); else v.pause() }
  else if (k === 'f' || k === 'F' || k === 'Enter') { if (document.fullscreenElement) void document.exitFullscreen(); else void box.requestFullscreen?.() }
  else return
  e.preventDefault(); e.stopPropagation()
}
onMounted(() => { load(); window.addEventListener('keydown', onKey, true); qTimer = window.setInterval(quality, 1000) })
onBeforeUnmount(() => { stopTc(); clearTimeout(timer); clearInterval(qTimer); window.removeEventListener('keydown', onKey, true) })
</script>

<template>
  <div class="fc2-player">
    <p v-if="error" role="alert" class="auth-help">{{ error }}</p>
    <template v-else-if="probe">
      <p v-if="unsupported" role="alert" class="auth-help">이 기기(브라우저)는 {{ probe.vcodec?.toUpperCase() }} 영상을 재생하지 못할 수 있습니다.</p>
      <div v-if="mode === 'native' && playing" ref="player" tabindex="-1" class="player-box">
        <video v-if="ready && !tc" class="player-skin" controls :src="streamSrc" playsinline :autoplay="!noAutoplay" :poster="poster" preload="metadata" @timeupdate="onTime" @seeking="lastT = -1" />
        <hlsjs-video v-else :key="src" class="player-skin" controls :src="src" playsinline :autoplay="!noAutoplay" :poster="poster" @timeupdate="onTime" @seeking="lastT = -1" @error="onHlsErr" />
      </div>
      <video-player v-else-if="playing" ref="player" tabindex="-1" class="player-box">
        <video-skin :class="['player-skin', { flat: mode === 'flat' }]">
          <video v-if="ready && !tc" :src="streamSrc" playsinline :autoplay="!noAutoplay" :poster="poster" preload="metadata" @timeupdate="onTime" @seeking="lastT = -1" />
          <hlsjs-video v-else :key="src" :src="src" playsinline :autoplay="!noAutoplay" :poster="poster" @timeupdate="onTime" @seeking="lastT = -1" @error="onHlsErr" />
        </video-skin>
        <media-hotkey keys="Enter" action="toggleFullscreen" />
      </video-player>
      <p v-else class="auth-help">{{ hlsFailed ? '바로 재생(HLS)에 실패해 변환합니다. ' : '' }}{{ tcBusy ? '변환 준비 중…' : '이 파일은 바로 재생할 수 없습니다. [변환해서 보기]를 누르세요.' }}</p>
      <div v-if="!url" class="flex flex-wrap items-center gap-2">
        <UButton v-if="!tc" size="xs" variant="soft" color="neutral" icon="i-lucide-cpu" :loading="tcBusy" @click="startTc">변환해서 보기</UButton>
        <UButton v-else size="xs" variant="soft" color="neutral" icon="i-lucide-file-video" @click="stopTc">원본으로 보기</UButton>
        <span v-if="tc" class="text-xs text-primary">변환 재생 · {{ tc.device }} · 풀기 {{ tc.decode }} · {{ tc.height }}p</span>
        <span v-else-if="iphoneRisk" class="text-xs text-warning">이 기기에선 세로 4K H.264가 떨릴 수 있습니다.</span>
        <span class="ms-auto"><slot name="menu" /></span>
      </div>
      <p v-if="!url" class="auth-help">{{ name }} · {{ codecName }}<template v-if="probe.fps"> · {{ +probe.fps.toFixed(2) }}fps</template> · {{ Math.round(probe.duration / 60) }}분<template v-if="drop"> · 놓친 프레임 {{ drop.d }} / {{ drop.t }}</template> · ←/→ 10초 · ↑/↓ 볼륨 · F·Enter 전체화면 · Space 재생/일시정지</p>
    </template>
    <p v-else class="auth-help"><UIcon name="i-lucide-loader-circle" class="animate-spin" /> 영상 정보를 읽는 중…</p>
  </div>
</template>

<style scoped>
.fc2-player{display:grid;gap:8px}
.player-box{display:block;outline:none}
.player-skin{display:block;width:100%;aspect-ratio:16/9;background:#000}
.player-skin video,.player-skin hlsjs-video{display:block;width:100%;height:100%}
</style>

<style>
/* 플레이어는 모든 모서리 직각(영상 칸·재생 막대·버튼) */
video-skin, video-skin * { --media-border-radius: 0 !important; --media-video-border-radius: 0 !important; border-radius: 0 !important }
/* 비교용 '효과 끈 스킨': 유리(흐림) 효과·둥근 모서리 없음 */
video-skin.flat, video-skin.flat * { --media-backdrop-filter-surface: none !important; --media-backdrop-filter-indicator: none !important; --media-backdrop-filter-dialog: none !important; --media-border-radius: 0 !important; --media-video-border-radius: 0 !important; backdrop-filter: none !important }
</style>
