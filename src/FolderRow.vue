<script setup lang="ts">
import { ref } from 'vue'
type Dirs = { path: string; parent: string | null; dirs: { name: string; path: string }[]; readonly?: boolean | null }
const name = defineModel<string>('name', { default: '' })
const path = defineModel<string>('path', { required: true })
const props = defineProps<{ busy: boolean; pathOnly?: boolean; source?: string; browse: (path: string) => Promise<Dirs> }>()
const emit = defineEmits<{ remove: [] }>()
const picker = ref<{ dirs?: Dirs; input: string; error: string; loading: boolean }>()
function openPicker() {
  picker.value = { input: path.value, error: '', loading: false }
  void browse(path.value)
}
async function browse(input: string) {
  const state = picker.value
  if (!state || state.loading) return
  state.loading = true
  state.error = ''
  try {
    state.dirs = await props.browse(input)
    const order = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
    state.dirs.dirs.sort((a, b) => order.compare(a.name, b.name))
    state.input = state.dirs.path
  } catch (e) { state.error = e instanceof Error ? e.message : '폴더를 열 수 없습니다.' }
  finally { state.loading = false }
}
function choose() {
  if (!picker.value?.dirs?.path) return
  path.value = picker.value.dirs.path
  picker.value = undefined
}
</script>

<template>
  <div class="root-row">
    <slot />
    <UInput v-if="!pathOnly" v-model="name" maxlength="40" class="w-28" placeholder="이름" aria-label="폴더 이름" />
    <UInput v-model="path" :disabled="busy" placeholder="경로" class="flex-1 min-w-0" aria-label="폴더 경로" />
    <UButton type="button" variant="soft" icon="i-lucide-folder-open" :disabled="busy" @click="openPicker">선택</UButton>
    <UButton v-if="!pathOnly" type="button" variant="ghost" color="neutral" square icon="i-lucide-x" :disabled="busy" :aria-label="`${name} 빼기`" @click="emit('remove')" />
  </div>
    <UModal :open="!!picker" :title="(source || '서버') + ' 폴더 선택'" :description="(source || '서버') + '에서 보이는 폴더입니다.'" @update:open="v => { if (!v) picker = undefined }">
      <template #body>
        <div v-if="picker" class="picker">
          <div class="picker-path">
            <UButton type="button" variant="ghost" color="neutral" square icon="i-lucide-arrow-up" :disabled="picker.loading || picker.dirs?.parent == null" aria-label="위로" @click="browse(picker.dirs!.parent!)" />
            <UInput v-model="picker.input" class="flex-1 min-w-0" placeholder="경로 직접 입력" aria-label="경로" @keydown.enter.prevent="browse(picker.input)" />
            <UButton type="button" variant="soft" :disabled="picker.loading" @click="browse(picker.input)">이동</UButton>
          </div>
          <p v-if="picker.loading" role="status" class="auth-help"><UIcon name="i-lucide-loader-circle" class="animate-spin" /> 불러오는 중…</p>
          <p v-if="picker.error" role="alert" class="auth-help">{{ picker.error }}</p>
          <p v-if="picker.dirs?.readonly === true" class="auth-help">읽기 전용 연결입니다.</p>
          <ul class="picker-list" :aria-busy="picker.loading">
            <li v-for="d in picker.dirs?.dirs || []" :key="d.path">
              <UButton type="button" variant="ghost" color="neutral" icon="i-lucide-folder" class="w-full justify-start" @click="browse(d.path)">{{ d.name }}</UButton>
            </li>
            <li v-if="picker.dirs && !picker.dirs.dirs.length" class="auth-help">하위 폴더 없음</li>
          </ul>
        </div>
      </template>
      <template #footer>
        <UButton type="button" :disabled="!picker?.dirs?.path || picker.loading || picker.input !== picker.dirs.path" @click="choose">이 폴더 선택</UButton>
        <UButton type="button" variant="ghost" color="neutral" @click="picker = undefined">취소</UButton>
      </template>
    </UModal>
</template>

<style scoped>
.root-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.picker{display:grid;gap:8px}
.picker-path{display:flex;gap:6px;align-items:center}
.picker-list{list-style:none;margin:0;padding:0;max-height:50vh;overflow:auto}
</style>
