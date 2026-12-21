<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref } from 'vue'
import { nyaa } from './nyaa'

const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue'))
const props = defineProps<{ codeKey: string }>()
type Video = { id: number; name: string }
const files = ref<Video[]>([])
const playing = ref<Video>()
const busy = ref(false)
const error = ref('')

onMounted(load)
async function load() {
  if (busy.value) return
  busy.value = true
  try {
    files.value = await nyaa<Video[]>('videos', { key: props.codeKey })
    error.value = files.value.length ? '' : '설정 → Nyaa 경로 매핑과 FC2 라이브러리 폴더를 확인하세요.'
  } catch {
    error.value = '다운로드 완료 기록이나 영상 파일을 확인하지 못했습니다.'
  } finally { busy.value = false }
}
function close() {
  playing.value = undefined
  error.value = ''
}
</script>

<template>
  <UButton v-if="files.length" class="detail-action" icon="i-lucide-play" variant="soft" @click.stop="playing = files[0]">재생</UButton>
  <UButton v-else icon="i-lucide-refresh-cw" variant="soft" color="neutral" :loading="busy" @click.stop="load">{{ busy ? '영상 확인 중' : '영상 다시 찾기' }}</UButton>
  <p v-if="error" class="text-xs text-muted w-full" role="status">{{ error }}</p>
  <UModal v-if="playing" :open="true" :title="playing?.name || '영상 재생'"
    :ui="{ content: 'sm:max-w-5xl', title: 'pe-10 break-all' }" @update:open="open => { if (!open) close() }">
    <template #body>
      <template v-if="playing">
        <USelect v-if="files.length > 1" class="w-full mb-3" aria-label="영상 선택" :items="files"
          value-key="id" label-key="name" :model-value="playing.id"
          @update:model-value="id => playing = files.find(f => f.id === id)" />
        <Fc2Player :key="playing.id" :id="playing.id" :name="playing.name" />
      </template>
    </template>
  </UModal>
</template>
