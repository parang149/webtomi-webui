<script setup lang="ts">
import { onMounted, ref } from 'vue'
import FolderRow from './FolderRow.vue'
import { nyaa, type NyaaSettings, type Slot } from './nyaa'
defineProps<{ busy?: boolean; selected?: Slot }>()
const emit = defineEmits<{ choose: [slot: Slot] }>()
const slots = ref<Slot[]>([])
const recent = ref<string[]>([])
const temporary = ref<Slot>({ name: '임시 경로', id: '', path: '' })
const error = ref('')
function listDirs(path: string) {
  return nyaa<{ path: string; parent: string | null; dirs: { name: string; path: string }[] }>('dirs', { path })
}
onMounted(async () => {
  try {
    const settings = await nyaa<NyaaSettings>('settings')
    slots.value = settings.slots
    recent.value = settings.recent ?? []
  }
  catch (e) { error.value = String(e) }
})
</script>
<template>
    <div class="flex flex-wrap gap-2">
      <UButton class="detail-action" v-for="s in slots" :key="s.id" :title="s.path" :aria-pressed="s.id === selected?.id"
        :disabled="!!busy" :variant="s.id === selected?.id ? 'solid' : 'soft'" @click="emit('choose', s)">{{ s.name }}</UButton>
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
