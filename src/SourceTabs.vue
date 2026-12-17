<script setup lang="ts">
import { historySources } from './reading-history'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

const source = defineModel<typeof historySources[number]['id'] | 'reddit' | 'fc2' | 'torrent'>({ required: true })
const props = defineProps<{ label: string; torrent?: boolean; reddit?: boolean; fc2?: boolean; noAll?: boolean }>()
const tabs = computed(() => [...historySources.filter(t => !(props.noAll && t.id === 'all')), ...(props.torrent ? [{ id: 'torrent' as const, label: 'Torrent' }] : []), ...(props.reddit ? [{ id: 'reddit' as const, label: 'Reddit' }] : []), ...(props.fc2 ? [{ id: 'fc2' as const, label: 'FC2' }] : [])])
const items = computed(() => tabs.value.map(tab => ({ label: tab.label, value: tab.id, avatar: ['all','toon','torrent'].includes(tab.id) ? undefined : { src: `/${tab.id}-favicon.png`, size: '3xs' as const }, icon: tab.id === 'toon' ? 'i-lucide-book-open' : undefined })))
// 칸이 많으면 글자가 잘리지 않게 폭을 두고 가로로 밀어 넘김(주 메뉴와 같음), 고른 탭은 보이게
const ui = { root: 'w-full', list: 'w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', trigger: 'flex-1 shrink-0 min-w-[96px] justify-center' }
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
.source-tabs{margin-bottom:12px}
</style>
