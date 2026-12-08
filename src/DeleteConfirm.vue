<script setup lang="ts">
// 삭제 경고창(docs/db-delete-cleanup-plan.md): 지우기 전에 늘 띄움
defineProps<{ open: boolean; title: string; text: string; note?: string; busy?: boolean }>()
const emit = defineEmits<{ cancel: []; ok: [] }>()
</script>

<template>
  <UModal :open="open" :title="title" :ui="{ content: 'w-[min(400px,calc(100%-32px))] max-w-none rounded-2xl' }" @update:open="v => { if (!v) emit('cancel') }">
    <template #content>
      <div class="dc">
        <h2><UIcon name="i-lucide-triangle-alert" class="text-error size-5" /> {{ title }}</h2>
        <p>{{ text }}</p>
        <p v-if="note" class="text-warning text-sm">{{ note }}</p>
        <p class="text-muted text-sm">되돌릴 수 없습니다.</p>
        <div class="acts">
          <UButton variant="outline" color="neutral" :disabled="busy" @click="emit('cancel')">취소</UButton>
          <UButton color="error" :loading="busy" @click="emit('ok')">삭제</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.dc{padding:22px;display:grid;gap:8px}
.dc h2{margin:0;font-size:20px;font-weight:600;display:flex;gap:8px;align-items:center}
.dc p{margin:0}
.acts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}
.acts button{min-height:44px;justify-content:center}
</style>
