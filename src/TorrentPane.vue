<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import { nyaa, type Transfer } from './nyaa'
import NyaaProgress from './NyaaProgress.vue'

import TapsPane from './TapsPane.vue'

const detailKeys = ref<string[]>([])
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
const toast = useToast()
const discovering = ref(false)
async function discover() {
  if (discovering.value) return
  discovering.value = true
  try {
    const changed = await nyaa<boolean>('discover', {})
    await refresh()
    toast.add({ title: changed ? '외부 토렌트를 가져왔습니다.' : '새로 가져올 품번이 없습니다.' })
  } catch (e) { error.value = String(e) }
  finally { discovering.value = false }
}
const off = [onLive('nyaa', refresh), onLive('sync', refresh)]
onMounted(refresh)
onUnmounted(() => off.forEach(stop => stop()))
</script>

<template>
  <p v-if="error" role="alert">{{ error }}</p>
  <NyaaProgress v-if="items" :items="items" summary @detail="(key, keys) => { detailKeys = keys; detailKey = key }">
    <div class="flex gap-2">
    <UButton size="sm" variant="soft" icon="i-lucide-import" :loading="discovering" :disabled="clearing" @click="discover">가져오기</UButton>
    <UButton size="sm" color="neutral" variant="soft" :loading="clearing"
      :disabled="discovering || !items.some(t => t.done || t.state === 'canceled')" @click="clearFinished">완료·취소 정리</UButton>
    </div>
  </NyaaProgress>
  <p v-else-if="!error">불러오는 중…</p>
  <TapsPane v-if="detailKey" :key="detailKey" :detail-key="detailKey" :detail-keys="detailKeys" @select="detailKey = $event" @close="message => { detailKey = ''; error = message || '' }" />
</template>
