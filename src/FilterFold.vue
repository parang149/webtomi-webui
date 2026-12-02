<script setup lang="ts">
// 필터 칸 접기·펴기(Hitomi 검색 '상세 조건'과 같은 모양). 펼침 상태는 storageKey로 기억, 접혀 있으면 적용 중인 필터 수 표시
import { ref, watch } from 'vue'
const props = defineProps<{ storageKey: string; active?: number; label?: string }>()
const open = ref(localStorage.getItem(props.storageKey) !== '0')
watch(open, v => localStorage.setItem(props.storageKey, v ? '1' : '0'))
</script>

<template>
  <div class="filter-fold">
    <UCollapsible v-model:open="open">
      <UButton type="button" variant="ghost" color="neutral" block class="group" trailing-icon="i-lucide-chevron-down"
        :ui="{ base: 'justify-between px-0', trailingIcon: 'transition-transform duration-200 group-data-[state=open]:rotate-180' }">
        <span>{{ label || '필터·정렬' }}<span v-if="!open && active" class="fold-count">{{ active }}</span></span>
      </UButton>
      <template #content><div class="fold-body"><slot /></div></template>
    </UCollapsible>
  </div>
</template>

<style scoped>
.filter-fold{padding:0 12px;border-radius:12px;background:var(--ui-bg-elevated)}
.fold-body{display:grid;gap:8px;padding-bottom:12px}
.fold-count{margin-left:6px;padding:0 6px;border-radius:999px;background:var(--ui-primary);color:var(--ui-bg);font-size:.75rem}
</style>
