<script setup lang="ts">
import { ref, watch } from 'vue'
// 라이브러리 FC2·DB 보기 상세창에서 이전·다음으로 넘길 때 스크롤(이 브라우저에만 저장)
const mode = ref(localStorage.getItem('fc2-detail-scroll') === 'keep' ? 'keep' : 'top')
watch(mode, v => localStorage.setItem('fc2-detail-scroll', v))
const items = [{ label: '맨 위로 (기본)', value: 'top' }, { label: '위치 기억 (맨 아래면 맨 아래)', value: 'keep' }]
</script>
<template>
  <UFormField label="FC2 상세창 넘길 때 스크롤" description="위치 기억: 맨 아래에서 넘기면 다음 작품도 맨 아래, 중간이면 같은 위치.">
    <USelect v-model="mode" :items="items" class="w-full sm:w-80" />
  </UFormField>
</template>
