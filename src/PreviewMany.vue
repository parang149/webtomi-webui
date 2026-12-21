<script setup lang="ts">
// 선택한 작품을 프리뷰 받을 목록에 한꺼번에(본편·받은 기록·프리뷰 있음·이미 목록은 서버가 건너뜀)
import { ref } from 'vue'
const props = defineProps<{ items: { code: string; key: string }[]; disabled?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const busy = ref(false)
const toast = useToast()
async function run() {
  busy.value = true
  const r = await fetch('/api/preview/queue-many', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: props.items }) }).catch(() => null)
  const d = await r?.json().catch(() => null)
  busy.value = false
  if (!r?.ok) { toast.add({ title: d?.error || '프리뷰 목록에 넣지 못했습니다', color: 'error' }); return }
  toast.add({ title: `프리뷰 ${d.added}개 넣음 · ${d.skipped}개 건너뜀` + (d.paused && d.added ? ' · 작업 탭에서 시작하세요' : ''), color: 'success' })
  emit('done')
}
</script>

<template>
  <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-clapperboard" :loading="busy" :disabled="disabled || !items.length" @click="run">프리뷰 다운로드</UButton>
</template>
