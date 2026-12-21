<script setup lang="ts">
import { historySources } from './reading-history'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

const source = defineModel<typeof historySources[number]['id'] | 'reddit' | 'fc2' | 'torrent' | 'preview'>({ required: true })
const props = defineProps<{ label: string; torrent?: boolean; preview?: boolean; reddit?: boolean; fc2?: boolean; noAll?: boolean }>()
const tabs = computed(() => [...historySources.filter(t => !(props.noAll && t.id === 'all')), ...(props.torrent ? [{ id: 'torrent' as const, label: 'Torrent' }] : []), ...(props.preview ? [{ id: 'preview' as const, label: '프리뷰' }] : []), ...(props.reddit ? [{ id: 'reddit' as const, label: 'Reddit' }] : []), ...(props.fc2 ? [{ id: 'fc2' as const, label: 'FC2' }] : [])])
const items = computed(() => tabs.value.map(tab => ({ label: tab.label, value: tab.id, avatar: ['all','toon','torrent','preview'].includes(tab.id) ? undefined : { src: `/${tab.id}-favicon.png`, size: '3xs' as const }, icon: tab.id === 'toon' ? 'i-lucide-book-open' : tab.id === 'preview' ? 'i-lucide-clapperboard' : undefined })))
// 칸이 많으면 글자가 잘리지 않게 폭을 두고 가로로 밀어 넘김(주 메뉴와 같음), 고른 탭은 보이게
// 바깥 div가 가로 스크롤(휴대폰에서 탭 목록 자체의 overflow는 밀리지 않아 왼쪽 탭이 잘렸음), 목록은 내용만큼 넓게
const ui = { root: 'w-max min-w-full', list: 'w-max min-w-full justify-start', trigger: 'flex-1 shrink-0 min-w-[112px] justify-center' }
const box = ref<HTMLElement>()
function show() { nextTick(() => box.value?.querySelector<HTMLElement>('[role=tab][data-state=active]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })) }
watch([source, items], show)
onMounted(show)
</script>

<template>
  <div ref="box" class="source-tabs">
    <UTabs :items="items" :model-value="source" :content="false" :aria-label="label" :ui="ui"
      @update:model-value="value => { const next = tabs.find(item => item.id === value)?.id; if (next) source = next }" />
  </div>
</template>

<style scoped>
.source-tabs{margin-bottom:12px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;touch-action:pan-x pan-y}.source-tabs::-webkit-scrollbar{display:none}
</style>
