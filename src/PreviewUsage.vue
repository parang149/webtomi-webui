<script setup lang="ts">
// 프리뷰 사용량: 쓴 용량 / 한도(GB, 0 = 제한 없음)
import { computed } from 'vue'
const props = defineProps<{ size: number; limit: number }>()
const gb = computed(() => props.size / 1073741824)
const pct = computed(() => props.limit ? Math.min(100, gb.value / props.limit * 100) : 0)
</script>
<template>
  <div class="grid gap-1">
    <p class="text-sm text-muted tabular-nums">사용량 {{ gb.toFixed(1) }}{{ limit ? ` / ${limit}GB` : 'GB (제한 없음)' }}</p>
    <UProgress v-if="limit" :model-value="pct" :color="pct >= 90 ? 'warning' : 'primary'" size="sm" aria-label="프리뷰 사용량" />
  </div>
</template>
