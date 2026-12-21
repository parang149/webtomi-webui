<script setup lang="ts">
// 프리뷰 재생 창: FC2와 같은 플레이어 + 아래 [프리뷰 삭제](확인창 뒤 지움)
import { defineAsyncComponent, ref } from 'vue'
import DeleteConfirm from './DeleteConfirm.vue'
const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue'))
const props = defineProps<{ code: string; codeKey: string }>()
const emit = defineEmits<{ close: []; deleted: [] }>()
const ask = ref(false)
const busy = ref(false)
const toast = useToast()
async function del() {
  busy.value = true
  const r = await fetch(`/api/preview/item/${encodeURIComponent(props.codeKey)}`, { method: 'DELETE' }).catch(() => null)
  busy.value = false; ask.value = false
  if (!r?.ok) { toast.add({ title: '프리뷰를 지우지 못했습니다', color: 'error' }); return }
  toast.add({ title: '프리뷰를 지웠습니다', color: 'success' })
  emit('deleted'); emit('close')
}
</script>

<template>
  <UModal :open="true" :title="`${code} 프리뷰`" :ui="{ content: 'sm:max-w-5xl' }" @update:open="v => { if (!v) emit('close') }">
    <template #body>
      <Fc2Player :id="0" :name="code" :url="`/api/preview/item/${encodeURIComponent(codeKey)}/stream`" />
      <div class="flex justify-end mt-3"><UButton color="error" icon="i-lucide-trash-2" @click="ask = true">프리뷰 삭제</UButton></div>
      <DeleteConfirm :open="ask" title="프리뷰 삭제" :text="`${code} 프리뷰 영상을 지울까요?`" :busy="busy" @cancel="ask = false" @ok="del" />
    </template>
  </UModal>
</template>
