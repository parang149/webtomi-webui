<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { redditDisplayMode as mode } from './reddit-display'
import { loadReddit, redditRequest, redditStatus } from './reddit-client'
const interval = ref(3), savingInterval = ref(false), intervalMessage = ref('')
watch(() => redditStatus.value?.config.request_interval, value => { interval.value = value ?? 3 }, { immediate: true })
onMounted(() => { void loadReddit().catch(e => { intervalMessage.value = String(e) }) })
async function saveInterval() {
  if (savingInterval.value || redditStatus.value?.busy) return
  savingInterval.value = true; intervalMessage.value = ''
  try {
    if (!Number.isFinite(interval.value) || interval.value < 0 || interval.value > 3) throw new Error('0~3초로 입력하세요.')
    const requestedInterval = interval.value
    await loadReddit()
    await redditRequest('status', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...redditStatus.value!.config, request_interval: requestedInterval }) })
    await loadReddit(); intervalMessage.value = '저장 완료 · 다음 실제 목록 조회부터 적용됩니다.'
  } catch (e) { intervalMessage.value = String(e) } finally { savingInterval.value = false }
}
</script>
<template>
  <section class="pull-debug">
    <h3>Reddit 갤러리</h3>
    <label>실제 Reddit 목록 요청 간격 (0~3초)<UInputNumber v-model="interval" :min="0" :max="3" :step="0.5" :disabled="savingInterval || redditStatus?.busy" /></label>
    <div><UButton variant="soft" :loading="savingInterval" :disabled="!redditStatus || redditStatus.busy" @click="saveInterval">요청 간격 저장</UButton></div>
    <p class="auth-help">기본 3초. gallery-dl의 목록 조회 요청 사이 간격이며, 미디어 다운로드 대기는 유지됩니다.</p>
    <p v-if="intervalMessage" role="status">{{ intervalMessage }}</p>
    <p class="auth-help">표시 방식은 실제 Reddit 갤러리에 즉시 적용되며 이 브라우저에 저장됩니다.</p>
    <div class="debug-options">
      <label>표시 방식<USelect v-model="mode" :items="[{label:'현재 방식 · 전체 카드 유지',value:'current'},{label:'새 방식 · 가상 스크롤',value:'virtual'},{label:'페이지 방식',value:'pages'}]" class="w-full" /></label>
    </div>
  </section>
</template>
<style scoped>
.pull-debug{display:grid;gap:12px;min-width:0}.pull-debug h3,.pull-debug p{margin:0}.debug-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.debug-options label{display:grid;gap:6px;min-width:0}@media(max-width:540px){.debug-options{grid-template-columns:1fr}}
</style>
