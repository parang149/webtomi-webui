<script setup lang="ts">
import { onMounted, ref } from 'vue'
import FolderRow from './FolderRow.vue'
import { nyaa, type NyaaSettings, type Slot } from './nyaa'
const props = defineProps<{ busy?: boolean; selected?: Slot; /** 마지막에 고른 저장 위치를 이 이름으로 기억하고 미리 고름 */ remember?: string }>()
const emit = defineEmits<{ choose: [slot: Slot] }>()
const slots = ref<Slot[]>([])
const recent = ref<string[]>([])
const temporary = ref<Slot>({ name: '임시 경로', id: '', path: '' })
const error = ref('')
// 저장 위치 id는 설정을 저장할 때마다 바뀌어 경로로 기억
const memory = () => 'nyaa-slot-' + props.remember
function pick(slot: Slot) {
  if (props.remember) try { localStorage.setItem(memory(), slot.path) } catch { /* 저장 제한 */ }
  emit('choose', slot)
}
function listDirs(path: string) {
  return nyaa<{ path: string; parent: string | null; dirs: { name: string; path: string }[] }>('dirs', { path })
}
onMounted(async () => {
  try {
    const settings = await nyaa<NyaaSettings>('settings')
    slots.value = settings.slots
    recent.value = settings.recent ?? []
    if (props.remember && !props.selected) {
      const last = slots.value.find(s => s.path === localStorage.getItem(memory()))
      if (last) emit('choose', last)
    }
  }
  catch (e) { error.value = String(e) }
})
</script>
<template>
    <div class="flex flex-wrap gap-2">
      <UButton class="detail-action" v-for="s in slots" :key="s.id" :title="s.path" :aria-pressed="s.id === selected?.id"
        :disabled="!!busy" :variant="s.id === selected?.id ? 'solid' : 'soft'" @click="pick(s)">{{ s.name }}</UButton>
      <UButton class="detail-action" :variant="selected === temporary ? 'solid' : 'soft'" :disabled="!!busy" @click="emit('choose', temporary)">임시 경로</UButton>
    </div>
    <template v-if="selected === temporary">
      <USelect v-if="recent.length" :items="recent" :model-value="recent.includes(temporary.path) ? temporary.path : undefined"
        placeholder="최근 임시 경로" aria-label="최근 임시 경로" :disabled="!!busy" class="w-full min-w-0"
        @update:model-value="path => { if (path) temporary.path = path }" />
      <FolderRow v-model:path="temporary.path" path-only source="qBittorrent" :busy="!!busy" :browse="listDirs" />
    </template>
    <p v-if="selected?.path" class="text-xs text-muted break-all">저장 위치 · {{ selected.path }}</p>

    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
</template>
