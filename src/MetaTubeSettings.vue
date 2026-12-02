<script setup lang="ts">
// MetaTube(FC2 외 작품 정보, docs/av-meta-plan.md): 설치·켜기·품번 시험 조회·가져오기 진행
import { onBeforeUnmount, onMounted, ref } from 'vue'

type Job = { running: boolean; total: number; done: number; ok: number; missing: number; failed: number; current: string | null; finished_at: number | null }
type Status = { installed: boolean; version: string | null; enabled: boolean; proxy?: boolean; proxyError?: string | null; running: boolean; job: Job }
const st = ref<Status>()
const busy = ref('')
const error = ref('')
const code = ref('')
const result = ref<any>()
let timer = 0

async function req(path: string, init?: RequestInit) {
  const r = await fetch(path, init)
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
  return d
}
async function load() {
  window.clearTimeout(timer)
  try { st.value = await req('/api/meta/status') } catch (e) { error.value = String(e instanceof Error ? e.message : e) }
  if (st.value?.job.running) timer = window.setTimeout(load, 2000)
}
async function run(name: string, f: () => Promise<unknown>) {
  busy.value = name; error.value = ''
  try { await f() } catch (e) { error.value = String(e instanceof Error ? e.message : e) } finally { busy.value = ''; await load() }
}
const install = () => run('install', () => req('/api/meta/install', { method: 'POST' }))
const toggle = (on: boolean) => run('enable', () => req('/api/meta/enabled', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: on }) }))
const setProxy = (on: boolean) => run('proxy', () => req('/api/meta/proxy', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: on }) }))
const collect = () => run('collect', () => req(st.value?.job.running ? '/api/meta/stop' : '/api/meta/collect', { method: 'POST' }))
const lookup = () => run('lookup', async () => { result.value = undefined; result.value = await req('/api/meta/lookup?code=' + encodeURIComponent(code.value.trim())) })
const when = (ms: number | null) => ms ? new Date(ms).toLocaleString() : ''
onMounted(load)
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
  <section class="meta-box">
    <h4>작품 정보 (MetaTube)</h4>
    <p class="auth-help">FC2가 아닌 작품(10musume·1pondo·카리비안·HEYZO·Tokyo-Hot·일반 품번)의 제목·출연자·레이블·태그·표지를 가져옵니다. FC2는 대상이 아닙니다(확장 FC2 정보 수집). 켜 두면 스캔이 끝날 때마다 파일 있는 품번 중 정보가 없는 것을 차례로 가져옵니다.</p>
    <div class="row">
      <span class="auth-help">{{ st?.installed ? `설치됨 ${st.version || ''}` : '설치 안 됨' }}<template v-if="st?.running"> · 실행 중</template></span>
      <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="busy === 'install'" :disabled="!!busy" @click="install">{{ st?.installed ? '업데이트' : '설치' }}</UButton>
      <USwitch :model-value="!!st?.enabled" :disabled="!st?.installed || !!busy" label="켜기" @update:model-value="toggle" />
      <UButton size="sm" variant="soft" :color="st?.job.running ? 'error' : 'primary'" :icon="st?.job.running ? 'i-lucide-square' : 'i-lucide-refresh-cw'" :disabled="!st?.enabled || !!busy" @click="collect">{{ st?.job.running ? `정지 (${st.job.done}/${st.job.total})` : '지금 가져오기' }}</UButton>
    </div>
    <div class="row">
      <USwitch :model-value="!!st?.proxy" :disabled="!st?.installed || !!busy" label="Reddit 프록시(VPN) 사용" @update:model-value="setProxy" />
    </div>
    <p class="auth-help">켜면 MetaTube 작품 정보·썸네일 요청이 설정 › 네트워크의 Reddit 전용 프록시로 나갑니다. 프록시가 꺼져 있거나 연결이 안 되면 직접 연결하지 않고 실패합니다.</p>
    <p v-if="st?.proxyError" role="alert" class="auth-help">{{ st.proxyError }}</p>
    <p v-if="st?.job.running" role="status" class="auth-help">가져오는 중 {{ st.job.done }}/{{ st.job.total }} · {{ st.job.current }}</p>
    <p v-else-if="st?.job.finished_at" class="auth-help">마지막 {{ when(st.job.finished_at) }} · 가져옴 {{ st.job.ok }} · 못 찾음 {{ st.job.missing }} · 실패 {{ st.job.failed }}</p>
    <form v-if="st?.enabled" class="row" @submit.prevent="lookup">
      <UInput v-model="code" placeholder="품번 시험 조회 (예: SONE-778, 010826_01-10MU)" class="grow" />
      <UButton type="submit" size="sm" variant="outline" color="neutral" :loading="busy === 'lookup'" :disabled="!code.trim() || !!busy">조회</UButton>
    </form>
    <div v-if="result" class="auth-help result">
      <div>{{ result.code }}<template v-if="result.meta?.missing"> · 찾지 못함</template></div>
      <template v-if="result.meta && !result.meta.missing">
        <div>{{ result.title }} {{ result.meta.title }}</div>
        <div>레이블 {{ result.meta.label || '-' }} · {{ result.meta.date || '' }} · {{ result.meta.duration || '' }} · 출처 {{ result.meta.provider }}</div>
        <div v-if="result.meta.actors?.length">출연 {{ result.meta.actors.join(', ') }}</div>
        <div v-if="result.meta.genres?.length">태그 {{ result.meta.genres.join(' · ') }}</div>
      </template>
    </div>
    <p v-if="error" class="auth-help text-error">{{ error }}</p>
  </section>
</template>

<style scoped>
.meta-box{display:grid;gap:8px;margin-top:12px}
.meta-box h4{margin:0;font-weight:600}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.grow{flex:1;min-width:200px}
.result{display:grid;gap:2px}
</style>
