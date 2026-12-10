<script setup lang="ts">
// DB 정리(docs/db-delete-cleanup-plan.md 3): 작품 DB / 배우 DB 따로. 찾기 → 종류별 개수·목록 → 체크한 것만, 정리 전 서버가 백업
import { computed, ref } from 'vue'
import { actorApi, loadActors } from './actors'

const props = defineProps<{ kind: 'works' | 'actors' }>()
const toast = useToast()
type CleanItem = { key?: string; id?: number; code?: string; title?: string; name?: string }
const ALL = [
  { k: 'files', label: '사라진 파일 기록', hint: '스캔 때 있었다가 지워진 파일', on: true },
  { k: 'works', label: '빈 작품', hint: '파일이 하나도 없는 작품 정보', on: true },
  { k: 'touched', label: '빈 작품(별점·메모·편집 있음)', hint: '직접 손댄 정보도 같이 사라집니다', on: false },
  { k: 'actors', label: '빈 배우', hint: '파일 있는 작품에 안 나오고 손댄 정보 없는 배우', on: true },
]
const KINDS = computed(() => ALL.filter(c => props.kind === 'actors' ? c.k === 'actors' : c.k !== 'actors'))
const title = computed(() => props.kind === 'actors' ? '배우 DB 정리' : '작품 DB 정리')
const clean = ref<any>(null), open = ref(false), busy = ref(false), pick = ref<string[]>([])
const n = (k: string) => !clean.value ? 0 : k === 'files' ? clean.value.files : clean.value[k].length
async function start() {
  open.value = true; clean.value = null; pick.value = KINDS.value.filter(c => c.on).map(c => c.k)
  const r = await actorApi('/api/db/clean')
  if (r.ok) clean.value = r.data; else { open.value = false; toast.add({ title: r.error || '찾지 못했습니다.', color: 'error' }) }
}
async function run() {
  busy.value = true
  const r = await actorApi('/api/db/clean', 'POST', { kinds: pick.value.filter(k => n(k)) })
  busy.value = false
  if (!r.ok) { toast.add({ title: r.error || '정리 실패', color: 'error' }); return }
  open.value = false
  toast.add({ title: props.kind === 'actors' ? `배우 DB 정리 끝 · 배우 ${r.data.actors}` : `작품 DB 정리 끝 · 파일 기록 ${r.data.files} · 작품 ${r.data.works}`, color: 'success' })
  await loadActors()
}
</script>

<template>
  <UButton size="lg" variant="solid" color="error" icon="i-lucide-eraser" @click="start">{{ title }}</UButton>
  <UModal :open="open" :title="title" :ui="{ content: 'sm:max-w-lg' }" @update:open="v => { if (!v && !busy) open = false }">
    <template #body>
      <p v-if="!clean" class="text-sm text-muted">찾는 중…</p>
      <div v-else class="grid gap-3">
        <p class="text-sm"><UIcon name="i-lucide-triangle-alert" class="text-error align-middle" /> 고른 것을 DB에서 지웁니다. 영상 파일은 그대로이고, 다시 스캔해서 파일이 있으면 다시 생깁니다(별점·메모·태그는 안 돌아옴). 정리 전에 서버가 DB를 백업합니다.</p>
        <div v-for="c in KINDS" :key="c.k" class="grid gap-1">
          <UCheckbox :model-value="pick.includes(c.k)" :disabled="!n(c.k)" :label="`${c.label} ${n(c.k).toLocaleString()}`" :description="c.hint" @update:model-value="v => pick = v ? [...pick, c.k] : pick.filter(x => x !== c.k)" />
          <details v-if="c.k !== 'files' && n(c.k)" class="ms-6 text-xs text-muted"><summary class="cursor-pointer">목록 보기</summary>
            <div class="max-h-40 overflow-auto">{{ clean[c.k].slice(0, 300).map((x: CleanItem) => x.name || x.code || x.key).join(', ') }}<template v-if="n(c.k) > 300"> 외 {{ n(c.k) - 300 }}</template></div>
          </details>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex justify-end gap-2 w-full"><UButton variant="ghost" color="neutral" :disabled="busy" @click="open = false">취소</UButton><UButton color="error" icon="i-lucide-eraser" :loading="busy" :disabled="!clean || !pick.some(k => n(k))" @click="run">정리</UButton></div>
    </template>
  </UModal>
</template>
