<script setup lang="ts">
defineProps<{ index: number; total: number; busy?: boolean }>()
defineEmits<{ step: [delta: number] }>()
</script>

<template>
  <UButton variant="soft" icon="i-lucide-chevron-left" :disabled="busy || index <= 0" @click="$emit('step', -1)">이전</UButton>
  <span class="text-sm tabular-nums">{{ index + 1 }} / {{ total.toLocaleString() }}</span>
  <UButton variant="soft" trailing-icon="i-lucide-chevron-right" :disabled="busy || index >= total - 1" @click="$emit('step', 1)">다음</UButton>
</template>
