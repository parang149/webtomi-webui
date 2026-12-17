<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import { nyaa, type Transfer } from './nyaa'
import NyaaProgress from './NyaaProgress.vue'

import TapsPane from './TapsPane.vue'

const detailKey = ref('')
const items = ref<Transfer[]>()
const error = ref('')
const refresh = coalesce(async () => {
  try {
    items.value = await nyaa<Transfer[]>('progress')
    error.value = ''
  } catch (e) { error.value = String(e) }
})
const clearing = ref(false)
async function clearFinished() {
  clearing.value = true
  try {
    await nyaa('clear')
    await refresh()
  } catch (e) { error.value = String(e) }
  finally { clearing.value = false }
}
const off = [onLive('nyaa', refresh), onLive('sync', refresh)]
onMounted(refresh)
onUnmounted(() => off.forEach(stop => stop()))
</script>

<template>
  <p v-if="error" role="alert">{{ error }}</p>
  <NyaaProgress v-if="items?.length" :items="items" summary @detail="detailKey = $event">
    <UButton size="sm" color="neutral" variant="soft" :loading="clearing"
      :disabled="!items.some(t => t.done || t.state === 'canceled')" @click="clearFinished">완료·취소 정리</UButton>
  </NyaaProgress>
  <p v-else-if="!error">{{ items ? 'TAPS에서 등록한 다운로드가 없습니다.' : '불러오는 중…' }}</p>
  <TapsPane v-if="detailKey" :key="detailKey" :detail-key="detailKey" @close="message => { detailKey = ''; error = message || '' }" />
</template>
