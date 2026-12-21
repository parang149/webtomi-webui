<script setup lang="ts">
// TAPS 상세창 안 프리뷰: 있으면 바로 플레이어(자동 재생은 설정 › 프리뷰), 없으면 받기 버튼·진행
import { defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { coalesce, onLive } from './live'
import PreviewButton from './PreviewButton.vue'
import DeleteConfirm from './DeleteConfirm.vue'
const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue'))
const props = defineProps<{ code: string; codeKey: string; poster?: string }>()
const exists = ref<boolean | null>(null)
const autoPlay = ref(false)
const ask = ref(false)
async function load() {
  const i = await fetch(`/api/preview/item/${encodeURIComponent(props.codeKey)}`).then(r => r.ok ? r.json() : null).catch(() => null)
  exists.value = !!i?.exists
}
async function remove() {
  ask.value = false
  await fetch(`/api/preview/item/${encodeURIComponent(props.codeKey)}`, { method: 'DELETE' }).catch(() => null)
  void load()
}
let off = () => {}
onMounted(async () => {
  autoPlay.value = !!(await fetch('/api/preview').then(r => r.ok ? r.json() : null).catch(() => null))?.settings?.autoPlay
  void load(); off = onLive('preview', coalesce(load))
})
onUnmounted(() => off())
watch(() => props.codeKey, load)
</script>

<template>
  <div v-if="exists" class="grid w-full basis-full gap-2">
    <Fc2Player :id="0" :name="code" :url="`/api/preview/item/${encodeURIComponent(codeKey)}/stream`" :no-autoplay="!autoPlay" :poster="poster" />
    <div><UButton size="xs" color="error" variant="soft" icon="i-lucide-trash-2" @click="ask = true">프리뷰 삭제</UButton></div>
    <DeleteConfirm :open="ask" title="프리뷰 삭제" :text="`${code} 프리뷰 영상을 지울까요?`" @cancel="ask = false" @ok="remove" />
  </div>
  <div v-else-if="exists === false" class="grid w-full basis-full gap-2">
    <img v-if="poster" :src="poster" alt="" referrerpolicy="no-referrer" class="w-full aspect-video object-contain bg-black" />
    <div><PreviewButton :code="code" :code-key="codeKey" /></div>
  </div>
</template>
