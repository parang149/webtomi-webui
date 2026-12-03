<script setup lang="ts">
// 설정 › FC2: DB 요약 · 재생 캐시 · 영상 폴더(+MetaTube)
import { computed, onMounted, ref } from 'vue'
import Fc2Folders from './Fc2Folders.vue'
import { fc2DbMode, setFc2DbMode } from './fc2-db-mode'
type Storage = { cache: { files: number; used: number; gb: number; hours: number }; covers: { files: number; size: number } }
const lib = ref<any>(), store = ref<Storage>(), error = ref(''), busy = ref(''), msg = ref('')
const gb = ref(15), hours = ref(1)
const size = (n = 0) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)}GB` : `${(n / 1024 ** 2).toFixed(0)}MB`
async function json(url: string, init?: RequestInit) {
  const r = await fetch(url, init); const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `오류 ${r.status}`); return d
}
function setStore(s: Storage) { store.value = s; gb.value = s.cache.gb; hours.value = s.cache.hours }
async function load() {
  error.value = ''
  try { const [l, s] = await Promise.all([json('/api/fc2/library'), json('/api/fc2/storage')]); lib.value = l; setStore(s) }
  catch (e) { error.value = String((e as Error).message || e) }
}
async function run(kind: string, init: RequestInit, done: string) {
  busy.value = kind; msg.value = ''
  try { setStore(await json('/api/fc2/cache', init)); msg.value = done } catch (e) { msg.value = String((e as Error).message || e) } finally { busy.value = '' }
}
const saveCache = () => run('save', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gb: gb.value, hours: hours.value }) }, '저장했습니다.')
const clearCache = () => { if (confirm('재생 캐시를 모두 지울까요? 원본 영상은 건드리지 않습니다.')) run('clear', { method: 'DELETE' }, '캐시를 비웠습니다.') }
const stats = computed(() => {
  const l = lib.value; if (!l) return []
  const files: any[] = l.files ?? [], info = l.info ?? {}
  const groups = new Map<string, any>()
  for (const f of files) if (f.key) groups.set(f.key, f)
  let fc2 = 0, fc2Info = 0, other = 0, meta = 0, missing = 0, rated = 0
  for (const [key, f] of groups) {
    const i = info[key]
    if (i?.item?.rating != null) rated++
    if (f.site === 'fc2') { fc2++; if (i?.fc2 && !i.fc2.missing && !i.fc2.hold) fc2Info++ }
    else { other++; if (i?.meta?.missing) missing++; else if (i?.meta) meta++ }
  }
  return [
    ['파일', `${files.length.toLocaleString()}개 · ${size(files.reduce((a, f) => a + (f.size || 0), 0))}`],
    ['품번 있음 / 없음', `${files.filter(f => f.key).length.toLocaleString()} / ${files.filter(f => !f.key).length.toLocaleString()}개 파일`],
    ['작품(품번)', `${groups.size.toLocaleString()}개 · FC2 ${fc2} · 그 밖 ${other}`],
    ['FC2 정보', `있음 ${fc2Info} · 없음 ${fc2 - fc2Info}`],
    ['작품 정보(MetaTube)', `있음 ${meta} · 못 찾음 ${missing} · 아직 ${other - meta - missing}`],
    ['작품 정보 썸네일', store.value ? `${store.value.covers.files.toLocaleString()}개 · ${size(store.value.covers.size)}` : '-'],
    ['별점 매김', `${rated}개`],
    ['즐겨찾기', `${(l.favorites ?? []).length}개`],
    ['본 작품', `${Object.keys(l.watch ?? {}).length}개`],
    ['코덱 정보 없음', `${files.filter(f => !f.vcodec).length}개 파일`],
  ]
})
onMounted(load)
</script>
<template>
  <section class="fc2-settings">
    <USwitch :model-value="fc2DbMode" label="DB 모드" description="켜면 'FC2 DB모드' 탭이 생깁니다. 거기서 라이브러리에 안 보이는 폴더를 스캔해 DB를 미리 만들고 확인합니다." @update:model-value="v => setFc2DbMode(!!v)" />
    <h3>DB 요약 <UButton size="xs" variant="soft" color="neutral" icon="i-lucide-refresh-cw" @click="load">새로고침</UButton></h3>
    <p v-if="error" role="alert">{{ error }}</p>
    <dl class="fc2-stats"><template v-for="[k, v] in stats" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
    <h3>재생 캐시</h3>
    <p class="auth-help">바로 재생이 안 되는 영상(소리가 MP3·AC3 등인 MKV, AVI 등)을 '재생 준비'로 다시 담은 파일입니다. 서버 data/fc2-cache에만 있고, 원본 영상 폴더는 건드리지 않습니다. 마지막으로 재생한 뒤 유효 시간이 지나거나 최대 용량을 넘으면 오래된 것부터 지웁니다.</p>
    <p>사용 중 {{ store ? `${store.cache.files}개 · ${size(store.cache.used)}` : '-' }}</p>
    <div class="cache-row">
      <label>최대 용량(GB)<UInputNumber v-model="gb" :min="1" :max="2000" /></label>
      <label>유효 시간(시간)<UInputNumber v-model="hours" :min="0.1" :max="720" :step="0.5" /></label>
    </div>
    <div class="cache-row">
      <UButton variant="soft" :loading="busy === 'save'" :disabled="!!busy" @click="saveCache">저장</UButton>
      <UButton variant="soft" color="error" icon="i-lucide-trash-2" :loading="busy === 'clear'" :disabled="!!busy || !store?.cache.files" @click="clearCache">캐시 비우기</UButton>
      <span v-if="msg" role="status">{{ msg }}</span>
    </div>
    <h3>영상 폴더</h3>
    <Fc2Folders />
  </section>
</template>
<style scoped>
.fc2-settings{display:grid;gap:12px}.fc2-settings h3{display:flex;align-items:center;gap:8px;margin:8px 0 0;font-size:16px}.fc2-settings p{margin:0}
.fc2-stats{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:0;font-size:14px}.fc2-stats dt{color:var(--ui-text-muted)}.fc2-stats dd{margin:0}
.cache-row{display:flex;flex-wrap:wrap;align-items:end;gap:10px}.cache-row label{display:grid;gap:6px}
</style>
