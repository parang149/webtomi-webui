<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { nyaa, type Slot, type Result, type NyaaSettings } from './nyaa'
const props = defineProps<{ codeKey: string }>()
const slots = ref<Slot[]>()
const selected = ref<Slot>()
const results = ref<Result[]>()
const loading = ref(false)
const sending = ref('')
const added = ref<Record<string, string>>({})
const error = ref('')
onMounted(async () => {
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
  if (!slot || sending.value || added.value[hash]) return
  sending.value = hash
  error.value = ''
  try {
    const res = await nyaa<{ status?: 'sent' | 'registered' | 'unknown' }>('add', { key: props.codeKey, hash, slot: slot.id })
    const label = res.status === 'sent' ? '전송 완료' : res.status === 'unknown' ? '전송 확인 불가 · qBittorrent 목록 확인' : '✓ 등록 완료'
    added.value[hash] = slot.name + ' · ' + label
  } catch (e) { error.value = String(e) }
  finally { sending.value = '' }
}
</script>

<template>
  <section class="grid min-w-0 gap-3 border-t border-default pt-3">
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
          <span v-if="added[item.hash]" role="status" class="ml-auto text-primary">{{ added[item.hash] }}</span>
          <UButton v-else class="ml-auto" size="sm" :loading="sending === item.hash" :disabled="!!sending" @click="download(item.hash)">받기</UButton>
        </div>
      </div>
    </template>
  </section>
</template>
