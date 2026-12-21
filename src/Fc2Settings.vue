<script setup lang="ts">
// 설정 › FC2: DB 요약 · 트랜스코딩 · 영상 폴더(+MetaTube)
import { computed, onMounted, ref } from 'vue'
import Fc2Folders from './Fc2Folders.vue'
import PreviewSettings from './PreviewSettings.vue'
import TranscodeSettings from './TranscodeSettings.vue'

type Storage = { covers: { files: number; size: number } }
const lib = ref<any>(), store = ref<Storage>(), error = ref('')
const size = (n = 0) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)}GB` : `${(n / 1024 ** 2).toFixed(0)}MB`
async function json(url: string, init?: RequestInit) {
  const r = await fetch(url, init); const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `오류 ${r.status}`); return d
}
async function load() {
  error.value = ''
  try { const [l, s] = await Promise.all([json('/api/fc2/library'), json('/api/fc2/storage')]); lib.value = l; store.value = s }
  catch (e) { error.value = String((e as Error).message || e) }
}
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
    <h3>DB 요약 <UButton size="xs" variant="soft" color="neutral" icon="i-lucide-refresh-cw" @click="load">새로고침</UButton></h3>
    <p v-if="error" role="alert">{{ error }}</p>
    <dl class="fc2-stats"><template v-for="[k, v] in stats" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
    <h3>트랜스코딩</h3>
    <TranscodeSettings />
    <h3>영상 폴더</h3>
    <Fc2Folders />
    <PreviewSettings />
  </section>
</template>
<style scoped>
.fc2-settings{display:grid;gap:12px}.fc2-settings h3{display:flex;align-items:center;gap:8px;margin:8px 0 0;font-size:16px}.fc2-settings p{margin:0}
.fc2-stats{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:0;font-size:14px}.fc2-stats dt{color:var(--ui-text-muted)}.fc2-stats dd{margin:0}
</style>
