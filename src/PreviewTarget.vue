<script setup lang="ts">
// 프리뷰를 받을 PC 고르기(설정·작업 탭 공통, 고르면 바로 서버에 저장)
import { computed, ref } from 'vue'
const props = defineProps<{ data?: any }>()
const emit = defineEmits<{ saved: [data: any] }>()
const toast = useToast()
const busy = ref(false)
const now = computed<string>(() => props.data?.settings?.target || 'auto')
const items = computed(() => {
  const list: { id: string; name: string }[] = props.data?.clients ?? []
  return [{ label: '자동', value: 'auto' }, ...list.map(c => ({ label: c.name || 'PC', value: c.id })),
    ...(now.value !== 'auto' && !list.some(c => c.id === now.value) ? [{ label: `${props.data?.settings?.targetName || 'PC'} (연결 안 됨)`, value: now.value }] : [])]
})
// 펼칠 때 연결된 PC 목록을 새로
async function refresh(open: boolean) {
  if (!open) return
  const d = await fetch('/api/preview').then(r => r.ok ? r.json() : null).catch(() => null)
  if (d) emit('saved', d)
}
async function pick(v: string) {
  busy.value = true
  const name = (props.data?.clients ?? []).find((c: any) => c.id === v)?.name ?? null
  const r = await fetch('/api/preview/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ target: v === 'auto' ? '' : v, targetName: name }) }).catch(() => null)
  const d = await r?.json().catch(() => null)
  busy.value = false
  if (!r?.ok) { toast.add({ title: d?.error || '저장하지 못했습니다', color: 'error' }); return }
  emit('saved', d)
}
</script>
<template>
  <USelect :model-value="now" :items="items" :disabled="busy || !data" icon="i-lucide-monitor" class="w-52" aria-label="받을 PC" @update:open="refresh" @update:model-value="v => pick(String(v))" />
</template>
