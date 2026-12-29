<script setup lang="ts">
import { ref } from 'vue'
type Dirs = { path: string; parent: string | null; dirs: { name: string; path: string }[]; readonly?: boolean | null }
const name = defineModel<string>('name', { default: '' })
const path = defineModel<string>('path', { required: true })
const props = defineProps<{ busy: boolean; pathOnly?: boolean; source?: string; start?: string; /** 있으면 경로 칸 대신 이 글자의 버튼 하나만 */ trigger?: string; /** 있으면 [새 폴더]가 나옴 */ create?: (path: string, name: string) => Promise<string>; browse: (path: string) => Promise<Dirs> }>()
const emit = defineEmits<{ remove: [] }>()
const picker = ref<{ dirs?: Dirs; input: string; error: string; loading: boolean }>()
// 정한 폴더 → 기본 경로(start) → 최상위 목록 순으로 열리는 곳에서 시작
async function openPicker() {
  fresh.value = undefined
  picker.value = { input: path.value, error: '', loading: false }
  let missing = ''
  for (const from of new Set([path.value.trim() || props.start || '', props.start || '', ''])) {
    await browse(from)
    if (!picker.value || picker.value.dirs) break
    if (from && from === path.value.trim()) missing = picker.value.error
  }
  if (picker.value?.dirs && missing) picker.value.error = missing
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
// 새 폴더: 지금 보는 폴더 안에 만들고 그 안으로 들어감
const fresh = ref<string>()
async function make() {
  const state = picker.value, name = fresh.value?.trim()
  if (!state?.dirs?.path || state.loading || !name || !props.create) return
  state.loading = true
  state.error = ''
  let made = ''
  try { made = await props.create(state.dirs.path, name) }
  catch (e) { state.error = e instanceof Error ? e.message : '폴더를 만들지 못했습니다.' }
  finally { state.loading = false }
  if (made) { fresh.value = undefined; await browse(made) }
}
function choose() {
  if (!picker.value?.dirs?.path) return
  path.value = picker.value.dirs.path
  picker.value = undefined
}
</script>

<template>
  <UButton v-if="trigger" type="button" size="sm" variant="outline" color="neutral" icon="i-lucide-folder" class="max-w-full min-w-0" :disabled="busy" @click="openPicker"><span class="truncate">{{ trigger }}</span></UButton>
  <div v-else class="root-row">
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
          <div v-if="create && fresh !== undefined" class="picker-path">
            <UInput v-model="fresh" class="flex-1 min-w-0" maxlength="100" autofocus placeholder="새 폴더 이름" aria-label="새 폴더 이름" @keydown.enter.prevent="make" />
            <UButton type="button" :disabled="picker.loading || !fresh.trim()" @click="make">만들기</UButton>
            <UButton type="button" variant="ghost" color="neutral" @click="fresh = undefined">취소</UButton>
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
        <UButton v-if="create && fresh === undefined" type="button" variant="soft" color="neutral" icon="i-lucide-folder-plus" class="ml-auto" :disabled="!picker?.dirs?.path || picker.loading || picker.dirs.readonly === true" @click="fresh = ''">새 폴더</UButton>
      </template>
    </UModal>
</template>

<style scoped>
.root-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.picker{display:grid;gap:8px}
.picker-path{display:flex;gap:6px;align-items:center}
.picker-list{list-style:none;margin:0;padding:0;max-height:50vh;overflow:auto}
</style>
