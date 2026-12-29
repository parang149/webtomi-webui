<script setup lang="ts">
// 설정 › FC2 › 프리뷰(docs/preview-plan.md)
import { onMounted, ref } from 'vue'
import FolderRow from './FolderRow.vue'
import { makeServerDir, serverDirs } from './server-dirs'
import PreviewUsage from './PreviewUsage.vue'
import PreviewTarget from './PreviewTarget.vue'
const dir = ref(''), defaultDir = ref(''), quality = ref('720'), autoDelete = ref('off'), autoPlay = ref(false), count = ref(0), size = ref(0)
const data = ref<any>()
const limitGb = ref(100), savedLimit = ref(100), keepDays = ref(0), keepHold = ref(false), parallel = ref(2), workPages = ref(1)
const confirm = ref(false)
const toast = useToast()
const QUALITY = [{ label: '원본(가장 높은 화질)', value: 'src' }, { label: '1080p', value: '1080' }, { label: '720p', value: '720' }, { label: '480p', value: '480' }]
const AUTO = [{ label: '지우지 않음', value: 'off' }, { label: '본편 다운로드 시작 때(토렌트 등록 확인)', value: 'download' }, { label: '본편 라이브러리 등록 후(스캔에서 파일 확인)', value: 'library' }]
function fill(d: any) {
  if (!d) return
  dir.value = d.settings?.dir ?? ''; defaultDir.value = (d.defaultDir ?? '').replace(/^\\\\\?\\(?!UNC)/, ''); quality.value = d.settings?.quality ?? '720'
  autoDelete.value = d.settings?.autoDelete ?? 'off'; autoPlay.value = !!d.settings?.autoPlay; count.value = d.count ?? 0; size.value = d.size ?? 0
  limitGb.value = savedLimit.value = d.limitGb ?? 100; keepDays.value = d.settings?.keepDays ?? 0; keepHold.value = !!d.settings?.keepHold; parallel.value = d.parallel ?? 2; workPages.value = d.workPages ?? 1
}
onMounted(async () => { const d = await fetch('/api/preview').then(r => r.ok ? r.json() : null).catch(() => null); data.value = d; fill(d) })
async function save() {
  const r = await fetch('/api/preview/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dir: dir.value, quality: quality.value, autoDelete: autoDelete.value, autoPlay: autoPlay.value, limitGb: limitGb.value ?? 100, keepDays: keepDays.value ?? 0, keepHold: keepHold.value, parallel: parallel.value ?? 2, workPages: workPages.value ?? 1 }) }).catch(() => null)
  const d = await r?.json().catch(() => null)
  if (!r?.ok) { toast.add({ title: d?.error || '저장하지 못했습니다', color: 'error' }); return }
  data.value = d; fill(d); toast.add({ title: '저장했습니다', color: 'success' })
}
async function purge() {
  confirm.value = false
  const r = await fetch('/api/preview', { method: 'DELETE' }).catch(() => null)
  const d = await r?.json().catch(() => null)
  if (!r?.ok) { toast.add({ title: d?.error || '정리하지 못했습니다', color: 'error' }); return }
  fill(d); toast.add({ title: '프리뷰를 모두 지웠습니다', color: 'success' })
}
</script>

<template>
  <section class="grid gap-3">
    <h3 class="font-semibold">프리뷰</h3>
    <p class="text-sm text-muted">본편이 없는 작품을 확장이 nJAV(없으면 supjav)에서 받아 저장합니다. 지금 {{ count }}개</p>
    <PreviewUsage :size="size" :limit="savedLimit" />
    <UFormField label="저장 폴더" :help="`비우면 ${defaultDir} (컨테이너에 /preview를 따로 연결하면 그곳)`">
      <FolderRow path-only :path="dir" :busy="false" :start="defaultDir" :browse="serverDirs" :create="makeServerDir" @update:path="dir = $event" />
    </UFormField>
    <p v-if="data?.clash" role="alert" class="text-sm text-error break-all">{{ data.clash }}</p>
    <UFormField label="화질"><USelect v-model="quality" :items="QUALITY" class="w-full sm:w-72" /></UFormField>
    <UFormField label="받을 PC" help="고르면 바로 저장됩니다. 고른 PC가 꺼져 있으면 켜질 때까지 기다립니다."><PreviewTarget :data="data" @saved="d => data = d" /></UFormField>
    <div class="flex flex-wrap gap-3">
      <UFormField label="동시에 받는 개수" help="1~5개 · 2~3개 권장"><UInputNumber v-model="parallel" :min="1" :max="5" class="w-36" /></UFormField>
      <UFormField label="작업 모드에서 미리 받을 페이지" help="1페이지 = 50개"><UInputNumber v-model="workPages" :min="1" :max="10" class="w-36" /></UFormField>
    </div>
    <USwitch v-model="autoPlay" label="TAPS 작업 모드에서 프리뷰 바로 재생" />
    <UFormField label="본편이 들어오면 프리뷰 자동 삭제" help="TAPS 작업 모드 중에는 자동 삭제하지 않습니다."><USelect v-model="autoDelete" :items="AUTO" class="w-full sm:w-96" /></UFormField>
    <div class="flex flex-wrap gap-3">
      <UFormField label="최대 용량(GB)" help="0이면 제한 없음"><UInputNumber v-model="limitGb" :min="0" :max="100000" class="w-36" /></UFormField>
      <UFormField label="보관 기간(일)" help="마지막으로 본 뒤 · 0이면 끔"><UInputNumber v-model="keepDays" :min="0" :max="3650" class="w-36" /></UFormField>
    </div>
    <USwitch v-model="keepHold" label="보류 작품 프리뷰는 자동으로 지우지 않기" />
    <p class="text-sm text-muted">한도를 넘으면 완료·본편 있음 → 본 것 → 안 본 것 → 작업 모드에서 받은 것 순서로, 오래된 것부터 지웁니다.</p>
    <div class="flex flex-wrap gap-2">
      <UButton @click="save">저장</UButton>
      <UButton color="error" variant="soft" icon="i-lucide-trash-2" :disabled="!count" @click="confirm = true">프리뷰 정리</UButton>
    </div>
    <UModal v-if="confirm" :open="true" title="프리뷰를 모두 지울까요?" @update:open="v => confirm = v">
      <template #body><p>프리뷰 {{ count }}개({{ (size / 1073741824).toFixed(2) }}GB)를 지웁니다. 되돌릴 수 없습니다.</p></template>
      <template #footer><div class="flex gap-2 justify-end w-full"><UButton color="error" @click="purge">모두 지우기</UButton><UButton color="neutral" variant="soft" autofocus @click="confirm = false">취소</UButton></div></template>
    </UModal>
  </section>
</template>
