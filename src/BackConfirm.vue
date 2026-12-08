<script setup lang="ts">
// 상세창 뒤로 가기 확인(뷰어 확인창과 같은 크기·모양)
defineProps<{ open: boolean }>()
const emit = defineEmits<{ stay: []; leave: [] }>()
</script>

<template>
  <UModal :open="open" title="상세창을 닫을까요?" :ui="{ content: 'w-[min(360px,calc(100%-32px))] max-w-none rounded-2xl' }" @update:open="v => { if (!v) emit('stay') }">
    <template #content>
      <div class="bc">
        <h2>상세창을 닫을까요?</h2>
        <p>뒤로 가기 동작이 감지되었습니다.</p>
        <div class="acts">
          <UButton variant="outline" color="neutral" @click="emit('stay')">계속 보기</UButton>
          <UButton @click="emit('leave')">닫기</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.bc{padding:22px}
.bc h2{margin:0;font-size:20px;font-weight:600}
.bc p{margin:8px 0 20px}
.acts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.acts button{min-height:44px;padding:8px;justify-content:center}
</style>
