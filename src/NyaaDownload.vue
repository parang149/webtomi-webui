<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import NyaaPath from './NyaaPath.vue'
import NyaaProgress from './NyaaProgress.vue'
import SupjavFull from './SupjavFull.vue'
import { nyaa, titleColor, type SearchHit, type Slot, type Result, type Transfer } from './nyaa'
const props = defineProps<{ codeKey: string; /** supjav에서 받을 때 쓸 품번(없으면 codeKey) */ code?: string; hit?: SearchHit; /** 이미 파일이 있음: 받기 칸을 버튼 뒤에 숨김 */ owned?: boolean; /** 토렌트가 새로 등록됐을 때(다음 작품으로 넘어간 뒤에도 부르게 emit 대신 함수로) */ registered?: (key: string) => void }>()
// 일반 nyaa.si 토렌트는 품번이 없어 '다른 토렌트' 대신 같은 것을 다시 받기만
const plain = !!props.hit?.torrent.startsWith('nyaa-')
const warning = ref('')
const selected = ref<Slot>()
const results = ref<Result[]>()
const loading = ref(false)
const sending = ref('')
const transfer = ref<Transfer | null>()
const full = ref<InstanceType<typeof SupjavFull>>()
/** 토렌트든 supjav든 받기로 한 작품인지 */
const taken = computed(() => !!transfer.value || !!full.value?.active)
defineExpose({ transfer, taken })
const error = ref('')
// 다른 토렌트로 다시 받기: 등록된 뒤 예전 것을 지울지 물어봄
const again = ref(false)
const old = ref<{ hash: string; name: string } | null>(null)
const removing = ref(false)
const removeError = ref('')
const toast = useToast()
function start() { again.value = true; error.value = ''; results.value = undefined; selected.value = undefined }
function stopAgain() { again.value = false; error.value = ''; results.value = undefined; selected.value = undefined }
async function removeOld() {
  if (!old.value || removing.value) return
  removing.value = true; removeError.value = ''
  try {
    const r = await nyaa<{ removed: boolean }>('remove-old', { key: props.codeKey, hash: old.value.hash })
    toast.add({ title: r.removed ? '예전 토렌트와 파일을 지웠습니다' : '예전 토렌트가 이미 없습니다', color: 'success' })
    old.value = null
  } catch (e) { removeError.value = e instanceof Error ? e.message : String(e) }
  finally { removing.value = false }
}
const refresh = coalesce(async () => {
  const next = await nyaa<Transfer | null>('progress', { key: props.codeKey })
  if (again.value) { transfer.value = next; return }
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
  if (!slot || sending.value || (transfer.value && !again.value)) return
  sending.value = hash
  error.value = ''
  try {
    const source = props.hit?.sourcePage
    if (source) {
      // 이름 정렬 중 오래된 결과는 서버 마그넷 캐시에서 빠질 수 있다.
      const data = await nyaa<{ items: SearchHit[] }>('browse', source)
      if (!data.items.some(item => item.hash === hash)) throw new Error('목록이 변경됐습니다. 다시 검색하세요.')
    }
    const res = await nyaa<{ status: string; historyFailed?: boolean; old?: { hash: string; name: string } | null }>('add', {
      again: again.value,
      key: props.hit ? '' : props.codeKey, hash, slot: slot.id, path: slot.id ? undefined : slot.path,
    })
    if (res.historyFailed) warning.value = '최근 경로를 저장하지 못했습니다.'
    results.value = undefined
    selected.value = undefined
    if (res.status === 'unknown') error.value = '전송 확인 불가 · qBittorrent 목록을 확인하세요.'
    else { props.registered?.(props.codeKey); again.value = false; removeError.value = ''; old.value = res.old ?? null; await refresh() }
  } catch (e) { error.value = String(e) }
  finally { sending.value = '' }
}
</script>

<template>
  <section class="grid min-w-0 gap-3 border-t border-default pt-3">
    <p v-if="warning" role="status" class="text-warning">{{ warning }}</p>
    <p v-if="transfer?.done && !again" role="status" class="font-semibold text-success">✓ 다운로드 완료</p>
    <template v-else-if="transfer && !again">
      <h3 class="font-semibold">다운로드 현황</h3>
      <NyaaProgress :items="[transfer]" />
    </template>
    <template v-else-if="again || (transfer === null && !owned)">
    <div class="flex items-center justify-between gap-2"><h3 class="font-semibold">{{ again ? (plain ? '다시 받기' : '다른 토렌트 받기') : '다운로드' }}</h3>
      <UButton v-if="again" size="xs" variant="ghost" color="neutral" :disabled="!!sending" @click="stopAgain">그만두기</UButton></div>
    <NyaaPath :remember="hit ? (plain ? 'nyaa' : 'sukebei') : undefined" :busy="!!sending" :selected="selected" @choose="choose" />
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
          <span>{{ item.size }}</span><span class="text-success">시드 {{ item.seeds }}</span><UBadge v-if="item.got" size="sm" color="warning" variant="soft">받았던 것</UBadge><span>리치 {{ item.peers }}</span>
          <UButton class="detail-action ml-auto" size="sm" :loading="sending === item.hash" :disabled="!!sending || !selected?.path.trim()" @click="download(item.hash)">받기</UButton>
        </div>
      </div>
    </template>
    </template>
    <UButton v-if="!again && !(plain && transfer && !transfer.done) && (transfer || (transfer === null && owned))" class="justify-self-start" size="sm" variant="soft" color="neutral" icon="i-lucide-refresh-cw" @click="start">{{ plain ? '다시 받기' : '다른 토렌트 받기' }}</UButton>
    <SupjavFull v-if="!plain && codeKey" ref="full" :key="codeKey" :code="code || hit?.code || codeKey" :code-key="codeKey" :registered="registered" />
    <UModal :open="!!old" title="예전에 받은 것은 어떻게 할까요?" :ui="{ content: 'w-[min(420px,calc(100%-32px))] max-w-none rounded-2xl' }" @update:open="v => { if (!v && !removing) old = null }">
      <template #content>
        <div class="grid gap-2 p-5">
          <h2 class="m-0 text-xl font-semibold">예전에 받은 것은 어떻게 할까요?</h2>
          <p class="m-0 break-all">{{ old?.name }}</p>
          <p class="m-0 text-sm text-muted">새 토렌트는 등록됐습니다. 삭제하면 qBittorrent에서 이 토렌트와 파일이 지워지고 되돌릴 수 없습니다.</p>
          <p v-if="removeError" role="alert" class="m-0 text-sm text-error">{{ removeError }}</p>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <UButton size="lg" block color="error" :loading="removing" @click="removeOld">파일까지 삭제</UButton>
            <UButton size="lg" block variant="outline" color="neutral" :disabled="removing" @click="old = null">그대로 두기</UButton>
          </div>
        </div>
      </template>
    </UModal>
  </section>
</template>
