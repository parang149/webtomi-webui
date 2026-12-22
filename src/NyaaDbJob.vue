<script setup lang="ts">
// DB 받기 진행 표시·정지·재시작·취소. 기본 = Nyaa·TAPS 선택 DB 갱신(/api/meta/nyaa), work = 작업 모드 DB 미리 받기(/api/meta/work)
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { coalesce, onLive } from './live'
import DeleteConfirm from './DeleteConfirm.vue'
type DbJob = { running: boolean; stop: boolean; done: number; total: number; current?: string; ok: number; missing: number; failed: number; restUntil?: number | null }
const props = defineProps<{ work?: boolean; title?: string; /** 끝난 작업은 안 보임 */ activeOnly?: boolean }>()
const api = props.work ? '/api/meta/work' : '/api/meta/nyaa'
const busy = defineModel<boolean>('busy', { default: false })
const job = ref<DbJob | null>(null)
const unfinished = computed(() => !!job.value && job.value.done < job.value.total)
watch(unfinished, v => busy.value = v, { immediate: true })
const changing = ref(false)
const toast = useToast()
const read = coalesce(async () => { const r = await fetch(api, { cache: 'no-store' }); if (r.ok) job.value = await r.json() })
async function toggle() {
  if (!job.value || changing.value) return
  changing.value = true
  try {
    const r = await fetch(job.value.running ? (props.work ? api + '/stop' : '/api/meta/stop?nyaa=1') : (props.work ? api + '/resume' : api), { method: 'POST' })
    if (!r.ok) throw new Error((await r.json()).error)
  } catch (e) { toast.add({ title: String(e), color: 'error' }) }
  finally { await read(); changing.value = false }
}
const asking = ref(false)
async function cancel() {
  changing.value = true
  try {
    const r = await fetch(api, { method: 'DELETE' })
    if (!r.ok) throw new Error((await r.json()).error)
  } catch (e) { toast.add({ title: String(e), color: 'error' }) }
  finally { asking.value = false; await read(); changing.value = false }
}
let offs: (() => void)[] = []
onMounted(() => { void read(); offs = [onLive(props.work ? 'workdb' : 'nyaajob', read), onLive('sync', read)] })
onUnmounted(() => offs.forEach(f => f()))
defineExpose({ read })
</script>

<template>
  <div v-if="job?.total && (unfinished || !activeOnly)" class="flex flex-wrap items-center gap-2 text-sm min-w-0">
    <div class="grid gap-1 grow min-w-0" role="status">
      <span class="break-all">{{ title ?? 'DB' }} {{ !unfinished ? '수집 완료' : !job.running ? '정지됨' : job.stop ? '정지 중…' : '수집 중' }}
        {{ job.done }}/{{ job.total }} ({{ Math.floor(100 * job.done / job.total) }}%) {{ job.current }}</span>
      <UProgress :model-value="job.done" :max="job.total" size="sm" aria-label="DB 수집 진행률" />
      <span class="text-xs text-muted">성공 {{ job.ok }} · 정보 없음 {{ job.missing }} · 실패 {{ job.failed }}</span>
      <span v-if="unfinished && job.restUntil && job.restUntil > Date.now()" class="text-xs text-warning">paipancon이 요청을 거절해 쉬는 중 · {{ new Date(job.restUntil).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }) }}쯤 이어서</span>
    </div>
    <UButton v-if="unfinished" size="sm" variant="soft" :loading="changing" :disabled="job.running && job.stop"
      :color="job.running ? 'error' : 'neutral'" :icon="job.running ? 'i-lucide-square' : 'i-lucide-refresh-cw'" @click="toggle">
      {{ !job.running ? '재시작' : job.stop ? '정지 중…' : '정지' }}
    </UButton>
    <UButton v-if="unfinished" size="sm" variant="soft" color="error" icon="i-lucide-x" :disabled="changing" @click="asking = true">취소</UButton>
    <DeleteConfirm :open="asking" title="DB 갱신 취소" :text="`남은 ${job.total - job.done}개를 수집하지 않고 작업을 지울까요? 이미 받은 정보는 남습니다.`" :busy="changing" @cancel="asking = false" @ok="cancel" />
  </div>
</template>
