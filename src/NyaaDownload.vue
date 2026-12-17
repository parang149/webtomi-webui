<script setup lang="ts">
import NyaaPlay from './NyaaPlay.vue'
import { onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import FolderRow from './FolderRow.vue'
import NyaaProgress from './NyaaProgress.vue'
import { nyaa, titleColor, type SearchHit, type Slot, type Result, type NyaaSettings, type Transfer } from './nyaa'
const props = defineProps<{ codeKey: string; hit?: SearchHit }>()
const slots = ref<Slot[]>([])
const recent = ref<string[]>([])
const temporary = ref<Slot>({ name: '임시 경로', id: '', path: '' })
const warning = ref('')
function listDirs(path: string) {
  return nyaa<{ path: string; parent: string | null; dirs: { name: string; path: string }[] }>('dirs', { path })
}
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
  try {
    const settings = await nyaa<NyaaSettings>('settings')
    slots.value = settings.slots
    recent.value = settings.recent ?? []
  }
  catch (e) { error.value = String(e) }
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
    <div v-if="transfer?.done" class="flex items-center gap-3">
      <span role="status" class="font-semibold text-success">✓ 다운로드 완료</span>
      <NyaaPlay :code-key="codeKey" />
    </div>
    <template v-else-if="transfer">
      <h3 class="font-semibold">다운로드 현황</h3>
      <NyaaProgress :items="[transfer]" />
    </template>
    <template v-else-if="transfer === null">
    <h3 class="font-semibold">다운로드</h3>
    <div class="flex flex-wrap gap-2">
      <UButton v-for="s in slots" :key="s.id" :title="s.path" :aria-pressed="s.id === selected?.id"
        :disabled="!!sending" :variant="s.id === selected?.id ? 'solid' : 'soft'" @click="choose(s)">{{ s.name }}</UButton>
      <UButton :variant="selected === temporary ? 'solid' : 'soft'" :disabled="!!sending" @click="choose(temporary)">임시 경로</UButton>
    </div>
    <template v-if="selected === temporary">
      <USelect v-if="recent.length" :items="recent" :model-value="recent.includes(temporary.path) ? temporary.path : undefined"
        placeholder="최근 임시 경로" aria-label="최근 임시 경로" :disabled="!!sending" class="w-full min-w-0"
        @update:model-value="path => { if (path) temporary.path = path }" />
      <FolderRow v-model:path="temporary.path" path-only source="qBittorrent" :busy="!!sending" :browse="listDirs" />
    </template>
    <p v-if="selected?.path" class="text-xs text-muted break-all">저장 위치 · {{ selected.path }}</p>
    <UButton v-if="hit && selected" :disabled="!selected.path.trim()" class="justify-self-start" icon="i-lucide-download" :loading="!!sending" @click="download(hit.hash)">다운로드</UButton>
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
          <UButton class="ml-auto" size="sm" :loading="sending === item.hash" :disabled="!!sending || !selected?.path.trim()" @click="download(item.hash)">받기</UButton>
        </div>
      </div>
    </template>
    </template>
  </section>
</template>
