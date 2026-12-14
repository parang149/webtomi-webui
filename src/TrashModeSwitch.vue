<script setup lang="ts">
// 휴지통 모드 토글(사이트마다, 그 탭 도구 줄): 켤 때 비밀번호, 최대 1시간, 이 브라우저만
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { loadTrashMode, trashModeOff, trashModeOn, trashModes, SITE_NAME, type TrashSite } from './trash-client'
const props = defineProps<{ site: TrashSite }>()
const now = ref(Date.now())
let t = 0
onMounted(() => { void loadTrashMode(); t = window.setInterval(() => { now.value = Date.now() }, 15000) })
onUnmounted(() => clearInterval(t))
const until = computed(() => { const v = trashModes.value[props.site] ?? 0; return v > now.value ? v : 0 })
const left = computed(() => until.value ? Math.max(1, Math.ceil((until.value - now.value) / 60000)) : 0)
</script>

<template>
  <UButton size="sm" :variant="until ? 'solid' : 'soft'" :color="until ? 'warning' : 'neutral'" icon="i-lucide-trash-2" :title="until ? `${SITE_NAME[site]} 휴지통 모드 켜짐 · ${left}분 남음 (누르면 끔)` : `${SITE_NAME[site]} 휴지통 모드 켜기`" :aria-pressed="!!until" @click="until ? trashModeOff(site) : trashModeOn(site)">{{ until ? `휴지통 모드 ${left}분` : '휴지통 모드' }}</UButton>
</template>
