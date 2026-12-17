<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import { nyaa } from './nyaa'

const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue'))
const props = defineProps<{ codeKey: string }>()
type Video = { id: number; name: string }
const files = ref<Video[]>([])
const playing = ref<Video>()
const busy = ref(false)
const error = ref('')

async function play() {
  if (busy.value) return
  busy.value = true
  try {
    files.value = await nyaa<Video[]>('videos', { key: props.codeKey })
    playing.value = files.value[0]
    if (!playing.value) error.value = '재생할 영상을 찾지 못했습니다. 다운로드 폴더가 서버의 FC2 라이브러리에 연결되어 있는지 확인하세요.'
  } catch {
    error.value = '다운로드 완료 기록이나 영상 파일을 확인하지 못했습니다.'
  } finally { busy.value = false }
}
function close() {
  playing.value = undefined
  files.value = []
  error.value = ''
}
</script>

<template>
  <UButton size="xs" icon="i-lucide-play" variant="soft" :loading="busy" @click.stop="play">재생</UButton>
  <UModal v-if="playing || error" :open="true" :title="playing?.name || '영상 재생'"
    :ui="{ content: 'sm:max-w-5xl', title: 'pe-10 break-all' }" @update:open="open => { if (!open) close() }">
    <template #body>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-else-if="playing">
        <USelect v-if="files.length > 1" class="w-full mb-3" aria-label="영상 선택" :items="files"
          value-key="id" label-key="name" :model-value="playing.id"
          @update:model-value="id => playing = files.find(f => f.id === id)" />
        <Fc2Player :key="playing.id" :id="playing.id" :name="playing.name" />
      </template>
    </template>
  </UModal>
</template>
