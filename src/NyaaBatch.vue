<script setup lang="ts">
import { computed, ref } from 'vue'
import { nyaa, type SearchHit, type Slot } from './nyaa'
import NyaaPath from './NyaaPath.vue'
import PreviewMany from './PreviewMany.vue'

const props = defineProps<{ items: SearchHit[]; disabled: boolean; dbBusy: boolean; /** 일반 nyaa: 품번·DB·프리뷰 없음 */ plain?: boolean }>()
const emit = defineEmits<{ clear: []; started: [] }>()
const pathOpen = ref(false)
const slot = ref<Slot>()
const running = defineModel<boolean>('running', { required:true })
const status = ref('')
const failed = ref<string[]>([])
const unique = computed(() => {
  const byKey = new Map<string, SearchHit>()
  for (const hit of props.items) if (!byKey.has(hit.key)) byKey.set(hit.key,hit)
  return [...byKey.values()]
})
const coded = computed(() => unique.value.filter(h => h.code))
function start() {
  slot.value = undefined
  pathOpen.value = true
}
async function run(destination?: Slot) {
  if (running.value || props.disabled) return
  const hits = destination ? unique.value : coded.value
  if (!hits.length) return
  const skipped = props.items.length - hits.length
  running.value = true
  pathOpen.value = false
  failed.value = []
  const keys: string[] = []
  const sources = new Map<number,Set<string>>()
  let registered=0, sent=0, duplicates=skipped
  try {
    for (const [i,hit] of hits.entries()) {
      status.value = (destination ? '다운로드 등록' : 'DB 갱신 준비') + ' · ' + (i+1) + '/' + hits.length
      try {
        if (!destination) {
          const work = await nyaa<{codeKey:string}>('work', {title:hit.title})
          keys.push(work.codeKey)
          continue
        }
        const source = hit.sourcePage
        if (source && !sources.has(source.page)) {
          const page = await nyaa<{items:SearchHit[]}>('browse',source)
          sources.set(source.page,new Set(page.items.map(h=>h.hash)))
        }
        if (source && !sources.get(source.page)?.has(hit.hash)) throw new Error('검색 결과가 변경됐습니다.')
        const result = await nyaa<{status:string}>('add-selected', {
          key:'', hash:hit.hash, slot:destination.id, path:destination.id ? undefined : destination.path
        })
        if (result.status === 'duplicate') duplicates++
        else if (result.status === 'registered') registered++
        else if (result.status === 'sent') sent++
        else throw new Error('전송 확인 불가 · qBittorrent를 확인하세요.')
      } catch(e) { failed.value.push((hit.code || hit.title) + ' · ' + String(e)) }
    }
    if (destination) {
      status.value = `등록 ${registered}건 · 전송 ${sent}건 · 중복 제외 ${duplicates}건`
    } else {
      if (keys.length) {
        const r = await fetch('/api/meta/refetch-many', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({keys,nyaa:true})})
        if (!r.ok) throw new Error((await r.json().catch(()=>null))?.error || 'DB 갱신을 시작하지 못했습니다.')
        emit('started')
      }
      status.value = `DB 갱신 요청 ${keys.length}건 · 품번 없음/중복 제외 ${skipped}건`
    }
    if (!failed.value.length) emit('clear')
  } catch(e) { status.value = String(e) }
  finally { running.value = false }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <span class="text-sm">선택 {{ items.length }}건</span>
    <UButton size="sm" icon="i-lucide-download" :disabled="disabled || running || !items.length" @click="start">선택 다운로드</UButton>
    <UButton v-if="!plain" size="sm" variant="soft" icon="i-lucide-refresh-cw" :disabled="disabled || dbBusy || running || !coded.length" @click="run()">선택 DB 갱신</UButton>
    <PreviewMany v-if="!plain" :items="coded.map(h => ({ code: h.code!, key: h.key }))" :disabled="disabled || running" @done="emit('clear')" />
    <span role="status" class="text-sm text-muted">{{ status }}</span>
  </div>
  <details v-if="failed.length" class="text-sm text-error">
    <summary>실패 또는 확인 필요 {{ failed.length }}건</summary>
    <p v-for="(msg,i) in failed" :key="i" class="break-all">{{ msg }}</p>
  </details>
  <UModal v-model:open="pathOpen" title="선택 다운로드" :description="plain ? '이미 받은 토렌트는 제외합니다.' : '같은 품번은 목록의 첫 항목만 등록하며 이미 받은 항목은 제외합니다.'">
    <template #body>
      <div class="grid gap-3">
        <NyaaPath :remember="plain ? 'nyaa' : 'sukebei'" :selected="slot" @choose="slot = $event" />
        <p v-if="slot?.path.trim()">선택 {{ items.length }}건 중 최대 {{ unique.length }}건을 이 경로에 다운로드할까요?</p>
      </div>
    </template>
    <template #footer>
      <UButton :disabled="!slot?.path.trim() || disabled || !items.length" @click="slot && run(slot)">다운로드 확인</UButton>
      <UButton color="neutral" variant="ghost" @click="pathOpen=false">취소</UButton>
    </template>
  </UModal>
</template>
