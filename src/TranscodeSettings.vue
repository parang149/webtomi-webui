<script setup lang="ts">
// 트랜스코딩: 설정 › FC2 = 장치/해상도/화질 고르기, 설정 › 디버그(test) = 장치 시험 결과·다시 시험·속도 재기
import { onMounted, ref } from 'vue'
defineProps<{ test?: boolean }>()
type Cand = { kind: string; label: string; encoder: string; encode: boolean; decode: string[]; error: string | null }
type Conf = { device: string; max_height: number; quality: string }
type State = { conf: Conf; cands: Cand[]; active: Cand | null; fellBack: boolean; probing: boolean }
type Bench = { codec: string; file: string; height: number; device: string; decode: string; speed: number | null; fps: number | null }
const st = ref<State | null>(null)
const busy = ref('')
const msg = ref('')
const benches = ref<Record<string, Bench | string>>({})
const DEVICES = [{ value: 'auto', label: '자동' }, { value: 'cpu', label: 'CPU' }, { value: 'vaapi', label: 'Intel/AMD VAAPI' }, { value: 'qsv', label: 'Intel QSV' }, { value: 'nvenc', label: 'NVIDIA' }]
const HEIGHTS = [{ value: 720, label: '최대 720p' }, { value: 1080, label: '최대 1080p' }, { value: 0, label: '원본 크기' }]
const QUALITY = [{ value: 'normal', label: '화질 보통' }, { value: 'high', label: '화질 높음' }]
const CODEC = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' } as Record<string, string>
async function call(url: string, init?: RequestInit) {
  const r = await fetch(url, init); const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
  return d
}
async function load() { try { st.value = await call('/api/transcode') } catch (e) { msg.value = (e as Error).message } }
async function save(patch: Partial<Conf>) {
  if (!st.value) return
  try { st.value = await call('/api/transcode', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...st.value.conf, ...patch }) }) } catch (e) { msg.value = (e as Error).message }
}
async function probe() {
  busy.value = 'probe'; msg.value = ''
  try { st.value = await call('/api/transcode/probe', { method: 'POST' }) } catch (e) { msg.value = (e as Error).message } finally { busy.value = '' }
}
async function bench(codec: string) {
  busy.value = codec
  try { benches.value[codec] = await call('/api/transcode/bench', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codec }) }) }
  catch (e) { benches.value[codec] = (e as Error).message } finally { busy.value = '' }
}
onMounted(load)
</script>

<template>
  <div class="tc">
    <p v-if="!test" class="auth-help">브라우저에서 그대로 재생 안 되는 영상을 서버가 H.264로 바꿔 보낼 때 쓸 장치입니다. 서버를 켤 때마다 장치를 시험해 자동으로 고릅니다. (실제 변환 재생은 다음 단계)</p>
    <p v-if="msg" role="alert" class="text-error text-sm">{{ msg }}</p>
    <template v-if="st">
      <p class="text-sm">지금 장치: <b>{{ st.active?.label || '없음' }}</b>
        <template v-if="st.active"> · 그래픽으로 풀기 {{ st.active.kind === 'cpu' ? '-' : st.active.decode.map(c => CODEC[c]).join('·') || '없음' }}</template>
        <span v-if="st.fellBack" class="text-warning"> · 고른 장치를 쓸 수 없어 자동으로 바꿈</span>
        <span v-if="st.probing" class="text-muted"> · 시험 중…</span></p>
      <div v-if="!test" class="filter-grid">
        <USelect :model-value="st.conf.device" :items="DEVICES" aria-label="변환 장치" @update:model-value="(v: any) => save({ device: v })" />
        <USelect :model-value="st.conf.max_height" :items="HEIGHTS" aria-label="최대 해상도" @update:model-value="(v: any) => save({ max_height: v })" />
        <USelect :model-value="st.conf.quality" :items="QUALITY" aria-label="화질" @update:model-value="(v: any) => save({ quality: v })" />
      </div>
      <template v-else>
      <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-refresh-cw" :loading="busy === 'probe'" :disabled="!!busy" class="justify-self-start" @click="probe">다시 시험</UButton>
      <table class="tc-table">
        <thead><tr><th>장치</th><th>만들기</th><th>그래픽으로 풀기</th></tr></thead>
        <tbody><tr v-for="c in st.cands" :key="c.label">
          <td>{{ c.label }}</td>
          <td>{{ c.encode ? '✓' : '✗' }}<small v-if="c.error" class="text-muted block">{{ c.error }}</small></td>
          <td>{{ !c.encode ? '-' : c.kind === 'cpu' ? `CPU로 ${c.decode.map(x => CODEC[x]).join('·')}` : c.decode.map(x => CODEC[x]).join('·') || '없음' }}</td>
        </tr></tbody>
      </table>
      <div class="flex flex-wrap gap-2 items-center"><span class="text-sm">속도 재기(그 코덱 영상 중 가장 큰 것 앞 60초, 파일 안 만듦)</span>
        <UButton v-for="(l, k) in CODEC" :key="k" size="sm" variant="soft" color="neutral" icon="i-lucide-gauge" :loading="busy === k" :disabled="!!busy" @click="bench(k)">{{ l }}</UButton>
      </div>
      <ul v-if="Object.keys(benches).length" class="text-sm grid gap-1">
        <li v-for="(b, k) in benches" :key="k"><b>{{ CODEC[k] }}</b>:
          <template v-if="typeof b === 'string'"><span class="text-error">{{ b }}</span></template>
          <template v-else><b :class="(b.speed || 0) >= 1 ? 'text-success' : 'text-error'">{{ b.speed ?? '?' }}배속</b> ({{ b.fps ?? '?' }}fps) · {{ b.device }} · 풀기 {{ b.decode }} · {{ b.height }}p · <span class="text-muted">{{ b.file }}</span>
            <span class="text-muted">· {{ (b.speed || 0) >= 1 ? '실시간 가능' : '실시간 어려움' }}</span></template>
        </li>
      </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.tc{display:grid;gap:10px}
.tc-table{width:100%;border-collapse:collapse;font-size:.85rem}
.tc-table th,.tc-table td{text-align:left;padding:4px 6px;border-bottom:1px solid var(--ui-border);vertical-align:top}
</style>
