<script setup lang="ts">
// 정렬 드롭다운: 다른 정렬을 고르면 그 정렬의 기본 방향, 지금 정렬을 다시 고르면 오름차순↔내림차순
import { computed } from 'vue'

export type SortOption = { value: string; label: string; desc?: boolean }
const sort = defineModel<string>({ required: true })
const direction = defineModel<'asc' | 'desc'>('direction', { required: true })
const props = defineProps<{ options: SortOption[]; label?: string; size?: 'xs' | 'sm' | 'md' }>()

const UP = 'i-lucide-arrow-up'
const DOWN = 'i-lucide-arrow-down'
const arrow = computed(() => direction.value === 'asc' ? UP : DOWN)
const current = computed(() => props.options.find(o => o.value === sort.value) ?? props.options[0])
function pick(o: SortOption) {
  if (o.value === sort.value) direction.value = direction.value === 'asc' ? 'desc' : 'asc'
  else { sort.value = o.value; direction.value = o.desc ? 'desc' : 'asc' }
}
const items = computed(() => props.options.map(o => ({
  label: o.label,
  arrow: o.value === sort.value ? arrow.value : undefined,
  onSelect: () => pick(o),
})))
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'start' }" :ui="{ content: 'min-w-(--reka-dropdown-menu-trigger-width)' }">
    <UButton :size="size" color="neutral" variant="outline" class="w-full justify-between font-normal"
      :aria-label="`${label ?? '정렬'}: ${current?.label} ${direction === 'asc' ? '오름차순' : '내림차순'}`">
      <span class="truncate">{{ current?.label }}</span><UIcon :name="arrow" class="size-4 shrink-0 text-primary" />
    </UButton>
    <template #item-trailing="{ item }"><UIcon v-if="(item as any).arrow" :name="(item as any).arrow" class="size-4 shrink-0 text-primary" /></template>
  </UDropdownMenu>
</template>
