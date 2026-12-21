<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import NyaaPath from './NyaaPath.vue'
import NyaaProgress from './NyaaProgress.vue'
import { nyaa, titleColor, type SearchHit, type Slot, type Result, type Transfer } from './nyaa'
const props = defineProps<{ codeKey: string; hit?: SearchHit }>()
const warning = ref('')
const selected = ref<Slot>()
const results = ref<Result[]>()
const loading = ref(false)
const sending = ref('')
const transfer = ref<Transfer | null>()
defineExpose({ transfer })
const error = ref('')
const refresh = coalesce(async () => {
  const next = await nyaa<Transfer | null>('progress', { key: props.codeKey })
  if (next) {
    results.value = undefined
    selected.value = undefined
    error.value = ''
  } else if (transfer.value?.done) {
    error.value = ''
  } else if (transfer.value) {
    error.value = 'qBittorrent 목록에서 토렌트를 찾지 못했습니다.'
  }
  transfer.value = next
})
const off = [onLive('nyaa', data => { const event = JSON.parse(data); if (event.cleared || event.key === props.codeKey) void refresh() }), onLive('sync', refresh)]
onUnmounted(() => off.forEach(stop => stop()))
onMounted(async () => {
  void refresh().finally(() => { if (transfer.value === undefined) transfer.value = null })
})
async function choose(slot: Slot) {
  if (sending.value) return
  selected.value = slot
  error.value = ''
  if (props.hit || results.value || loading.value) return
  loading.value = true
  try { results.value = await nyaa<Result[]>('search', { key: props.codeKey }) }
  catch (e) { error.value = String(e) }
  finally { loading.value = false }
}
async function download(hash: string) {
  const slot = selected.value
  if (!slot || sending.value || transfer.value) return
  sending.value = hash
  error.value = ''
  try {
    const source = props.hit?.sourcePage
    if (source) {
      // 이름 정렬 중 오래된 결과는 서버 마그넷 캐시에서 빠질 수 있다.
      const data = await nyaa<{ items: SearchHit[] }>('browse', source)
      if (!data.items.some(item => item.hash === hash)) throw new Error('목록이 변경됐습니다. 다시 검색하세요.')
    }
    const res = await nyaa<{ status: string; historyFailed?: boolean }>('add', {
      key: props.hit ? '' : props.codeKey, hash, slot: slot.id, path: slot.id ? undefined : slot.path,
    })
    if (res.historyFailed) warning.value = '최근 경로를 저장하지 못했습니다.'
    results.value = undefined
    selected.value = undefined
    if (res.status === 'unknown') error.value = '전송 확인 불가 · qBittorrent 목록을 확인하세요.'
    else await refresh()
  } catch (e) { error.value = String(e) }
  finally { sending.value = '' }
}
</script>

<template>
  <section class="grid min-w-0 gap-3 border-t border-default pt-3">
    <p v-if="warning" role="status" class="text-warning">{{ warning }}</p>
    <p v-if="transfer?.done" role="status" class="font-semibold text-success">✓ 다운로드 완료</p>
    <template v-else-if="transfer">
      <h3 class="font-semibold">다운로드 현황</h3>
      <NyaaProgress :items="[transfer]" />
    </template>
    <template v-else-if="transfer === null">
    <h3 class="font-semibold">다운로드</h3>
    <NyaaPath :busy="!!sending" :selected="selected" @choose="choose" />
    <UButton v-if="hit && selected" :disabled="!selected.path.trim()" class="detail-action justify-self-start" icon="i-lucide-download" :loading="!!sending" @click="download(hit.hash)">다운로드</UButton>
    <p v-if="loading" role="status">Sukebei 검색 중…</p>
    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
    <template v-if="results">
      <div class="flex justify-between items-center">
        <strong>{{ results.length ? '검색 결과 ' + results.length + '건' : '검색 결과가 없습니다.' }}</strong>
        <UButton v-if="selected" variant="ghost" size="xs" :disabled="!!sending" @click="results = undefined; choose(selected)">다시 검색</UButton>
      </div>
      <div v-for="item in results" :key="item.hash" class="border-t border-default pt-3">
        <p class="break-all" :class="titleColor(item)">{{ item.title }}</p>
        <div class="mt-1 flex flex-wrap gap-2 items-center text-xs text-muted">
          <span>{{ item.size }}</span><span class="text-success">시드 {{ item.seeds }}</span><span>리치 {{ item.peers }}</span>
          <UButton class="detail-action ml-auto" size="sm" :loading="sending === item.hash" :disabled="!!sending || !selected?.path.trim()" @click="download(item.hash)">받기</UButton>
        </div>
      </div>
    </template>
    </template>
  </section>
</template>
