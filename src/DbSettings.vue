<script setup lang="ts">
// 설정 › DB 하위 탭(docs/db-order-plan.md): 배우 / FC2DB / DB설정, 주소 #settings/db/{actors|fc2db|setting}
import { computed, onMounted, ref, watch } from 'vue'
import EqualTabs from './EqualTabs.vue'
import ActorsPane from './ActorsPane.vue'
import Fc2Library from './Fc2Library.vue'
import DbOrder from './DbOrder.vue'
import DbClean from './DbClean.vue'
import { fc2DbMode, setFc2DbMode } from './fc2-db-mode'
import { tapsTitleCode, titleCode } from './fc2-groups'
import { onLive, coalesce } from './live'
// 그림 없는 작품을 영상 장면으로 썸네일 자동 생성(서버 저장, 기본 끔)
const shotMode = ref<boolean>()
const shotError = ref(false)
async function screenshots(enabled?: boolean) {
  try {
    const r = await fetch('/api/meta/screenshots', enabled === undefined ? { cache:'no-store' } : {
      method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ enabled }),
    })
    if (!r.ok) throw new Error()
    shotMode.value = await r.json()
    shotError.value = false
  } catch { shotError.value = true }
}
onMounted(() => screenshots())
const frameThumb = ref(false)
onMounted(async () => { try { const r = await fetch('/api/fc2/frame-thumb'); if (r.ok) frameThumb.value = !!(await r.json()).on } catch { /* 그대로 */ } })
async function setFrameThumb(on: boolean) {
  const r = await fetch('/api/fc2/frame-thumb', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) }).catch(() => null)
  if (r?.ok) frameThumb.value = on
}
// 대표 썸네일 미리 받기(파일 있는 작품 중 썸네일이 없거나 새 후보가 있는 것, 하나씩)
type TQ = { running: boolean; left: number; total: number; done: number; saved: number; failed: number }
const tq = ref<TQ | null>(null)
const tqLoad = async () => { const r = await fetch('/api/thumbs/prefetch').catch(() => null); if (r?.ok) tq.value = await r.json() }
async function tqStart(stop = false) {
  const r = await fetch(stop ? '/api/thumbs/prefetch/stop' : '/api/thumbs/prefetch', { method: 'POST' }).catch(() => null)
  if (r?.ok) tq.value = await r.json()
}
onMounted(tqLoad)
onLive('thumbjob', coalesce(tqLoad))
onLive('sync', coalesce(tqLoad))
const ALL = [{ label: '배우', value: 'actors' }, { label: 'FC2DB', value: 'fc2db' }, { label: 'DB설정', value: 'setting' }]
// FC2DB 탭은 DB설정의 스위치를 켰을 때만
const SUBS = computed(() => ALL.filter(s => s.value !== 'fc2db' || fc2DbMode.value))
const first = location.hash.split('/')[2] || ''
const sub = ref<string>(ALL.some(s => s.value === first) ? first : 'actors')
watch(fc2DbMode, on => { if (!on && sub.value === 'fc2db') sub.value = 'setting' })
watch(sub, v => history.replaceState(history.state, '', `#settings/db/${v}`), { immediate: true })
</script>

<template>
  <div class="grid gap-4">
    <EqualTabs v-model="sub" :items="SUBS" label="DB 설정 항목" />
    <ActorsPane v-if="sub === 'actors'" />
    <Fc2Library db-only v-else-if="sub === 'fc2db' && fc2DbMode" />
    <div v-else class="grid gap-5">
      <USwitch :model-value="fc2DbMode" label="FC2DB" description="폴더 등록 없이 저장된 작품 정보를 조회하고 편집하는 탭을 표시합니다." @update:model-value="v => setFc2DbMode(!!v)" />
      <USwitch :model-value="shotMode ?? false" :disabled="shotMode === undefined" label="샘플 이미지 캐시 설정"
        description="끄면 펼칠 때 FANZA·FC2 샘플 이미지와 영상을 브라우저에 하루 동안 캐싱합니다. 켜면 DB 수집 시 서버에 영구 저장합니다. 이미 저장한 파일은 유지됩니다." @update:model-value="screenshots" />
      <p v-if="shotError" role="alert" class="text-error">스크린샷 설정을 확인하지 못했습니다.</p>
      <USwitch :model-value="frameThumb" label="그림 없는 작품 썸네일 자동 생성" description="DB 정보에 그림이 없는 작품은 영상 20% 장면으로 썸네일을 만들어 저장합니다(한 번에 하나씩). 서버에 저장." @update:model-value="v => setFrameThumb(!!v)" />
      <div class="flex flex-wrap items-center gap-2 text-sm">
        <UButton v-if="!tq?.running" size="sm" color="neutral" variant="soft" icon="i-lucide-image-down" label="썸네일 미리 받기" @click="tqStart()" />
        <UButton v-else size="sm" color="error" variant="soft" icon="i-lucide-square" label="정지" @click="tqStart(true)" />
        <span v-if="tq && tq.total" class="text-muted">작품 {{ tq.done }} / {{ tq.total }} · 저장 {{ tq.saved }} · 실패 {{ tq.failed }}</span>
        <span v-else class="text-muted">썸네일이 없거나 더 큰 후보가 생긴 작품의 대표 썸네일을 하나씩 받아 둡니다.</span>
      </div>
      <USwitch v-model="titleCode" label="제목 앞 품번" description="라이브러리 FC2·DB 보기에서 제목 맨 앞의 그 작품 품번을 그대로 보여 줌(끄면 뗌). 이 브라우저에만 저장." />
      <USwitch v-model="tapsTitleCode" label="TAPS 제목 앞 품번" description="TAPS 목록·상세창·작업 모드에서 켜면 모든 제목 앞에 품번을 붙이고, 끄면 모두 뗌. 이 브라우저에만 저장." />
      <DbOrder />
      <div class="grid gap-2">
        <h3 class="font-semibold">DB 정리</h3>
        <p class="text-sm text-muted">작품을 지우면 그 작품에만 나오던 배우가 빈 배우가 되니, 작품 DB 정리를 먼저 하세요.</p>
        <div class="flex flex-wrap gap-2"><DbClean kind="works" /><DbClean kind="actors" /></div>
      </div>
    </div>
  </div>
</template>
