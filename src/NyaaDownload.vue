<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import NyaaProgress from './NyaaProgress.vue'
import { nyaa, type Slot, type Result, type NyaaSettings, type Transfer } from './nyaa'
const props = defineProps<{ codeKey: string }>()
const slots = ref<Slot[]>()
const selected = ref<Slot>()
const results = ref<Result[]>()
const loading = ref(false)
const sending = ref('')
const transfer = ref<Transfer | null>()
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
  try { slots.value = (await nyaa<NyaaSettings>('settings')).slots }
  catch (e) { error.value = String(e) }
})
async function choose(slot: Slot) {
  if (sending.value) return
  selected.value = slot
  error.value = ''
  if (results.value || loading.value) return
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
    const res = await nyaa<{ status?: 'sent' | 'registered' | 'unknown' }>('add', { key: props.codeKey, hash, slot: slot.id })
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
    <p v-if="transfer?.done" role="status" class="font-semibold text-success">✓ 다운로드 완료</p>
    <template v-else-if="transfer">
      <h3 class="font-semibold">다운로드 현황</h3>
      <NyaaProgress :items="[transfer]" />
    </template>
    <template v-else-if="transfer === null">
    <h3 class="font-semibold">다운로드</h3>
    <p v-if="slots && !slots.length" class="text-muted">설정 → Nyaa에서 저장 경로를 추가하세요.</p>
    <div v-else class="flex flex-wrap gap-2">
      <UButton v-for="s in slots" :key="s.id" :title="s.path" :aria-pressed="s.id === selected?.id"
        :disabled="!!sending" :variant="s.id === selected?.id ? 'solid' : 'soft'" @click="choose(s)">{{ s.name }}</UButton>
    </div>
    <p v-if="selected" class="text-xs text-muted break-all">저장 위치 · {{ selected.path }}</p>
    <p v-if="loading" role="status">Sukebei 검색 중…</p>
    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
    <template v-if="results">
      <div class="flex justify-between items-center">
        <strong>{{ results.length ? '검색 결과 ' + results.length + '건' : '검색 결과가 없습니다.' }}</strong>
        <UButton v-if="selected" variant="ghost" size="xs" :disabled="!!sending" @click="results = undefined; choose(selected)">다시 검색</UButton>
      </div>
      <div v-for="item in results" :key="item.hash" class="border-t border-default pt-3">
        <p class="break-all" :class="{ 'text-success': item.kind === 'trusted', 'text-error': item.kind === 'remake' }">{{ item.title }}</p>
        <div class="mt-1 flex flex-wrap gap-2 items-center text-xs text-muted">
          <span>{{ item.size }}</span><span class="text-success">시드 {{ item.seeds }}</span><span>리치 {{ item.peers }}</span>
          <UButton class="ml-auto" size="sm" :loading="sending === item.hash" :disabled="!!sending" @click="download(item.hash)">받기</UButton>
        </div>
      </div>
    </template>
    </template>
  </section>
</template>
