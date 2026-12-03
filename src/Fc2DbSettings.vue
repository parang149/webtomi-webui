<script setup lang="ts">
// 설정 › FC2 DB모드: DB 제작 폴더(스캔만) + DB 보기(라이브러리 FC2 화면, DB 폴더 파일만)
import Fc2Folders from './Fc2Folders.vue'
import Fc2Library from './Fc2Library.vue'
</script>
<template>
  <section class="fc2-db">
    <Fc2Folders db />
    <h3>DB 보기</h3>
    <Fc2Library db-only />
  </section>
</template>
<style scoped>
.fc2-db{display:grid;gap:12px}.fc2-db h3{margin:8px 0 0;font-size:16px}
</style>
