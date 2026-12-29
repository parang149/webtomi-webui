<script setup lang="ts">
// 토렌트 시더가 없을 때: supjav에서 본편을 최고 화질로 받아 고른 FC2 영상 폴더(하위 폴더 포함) 안 품번 폴더에 저장(서버 preview/full.rs)
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import { fullText } from './preview-speed'
import FolderRow from './FolderRow.vue'
import { makeServerDir, serverDirs } from './server-dirs'
const props = defineProps<{ code: string; codeKey: string; /** 새로 받기 시작했을 때(작업 모드 다운로드 수) */ registered?: (key: string) => void }>()
const info = ref<any>()
const busy = ref(false)
const toast = useToast()
const base = computed(() => `/api/preview/full/${encodeURIComponent(props.codeKey)}?code=${encodeURIComponent(props.code)}`)
async function load() { info.value = await fetch(base.value).then(r => r.ok ? r.json() : null).catch(() => null) ?? info.value }
const entry = computed(() => info.value?.entry)
const live = computed(() => entry.value?.status === 'running' || entry.value?.status === 'waiting')
// 저장할 곳: 켜 둔 FC2 영상 폴더나 그 하위 폴더(마지막에 고른 것 기억)
type Root = { id: number; name: string; path: string; reason?: string | null }
const roots = ref<Root[]>()
const dir = ref('')
const usable = computed(() => roots.value?.filter(r => !r.reason) ?? [])
/** 비교용: 구분자를 /로, Windows 경로는 대소문자 무시 */
const norm = (p: string) => { const s = p.trim().replace(/\\/g, '/').replace(/\/+$/, ''); return /^([a-z]:|\/\/)/i.test(s) ? s.toLowerCase() : s }
const rootOf = (p: string) => roots.value?.filter(r => { const a = norm(p), b = norm(r.path); return !a.split('/').includes('..') && (a === b || a.startsWith(b + '/')) }).sort((a, b) => b.path.length - a.path.length)[0]
const place = computed(() => {
  const r = rootOf(dir.value)
  return r ? [r.name, ...norm(dir.value) === norm(r.path) ? [] : dir.value.replace(/\\/g, '/').slice(norm(r.path).length + 1).split('/').filter(Boolean)].join(' / ') : '폴더 고르기'
})
async function loadRoots() {
  const list = await fetch('/api/preview/full-roots').then(r => r.ok ? r.json() : null).catch(() => null)
  if (!Array.isArray(list)) return
  roots.value = list
  const saved = localStorage.getItem('supjav-dir') ?? ''
  dir.value = saved && rootOf(saved) && !rootOf(saved)!.reason ? saved : usable.value[0]?.path ?? ''
}
function pickDir(path: string) { dir.value = path; localStorage.setItem('supjav-dir', path) }
/** 맨 위는 영상 폴더 목록, 그 밖으로는 못 나감 */
async function browse(path: string) {
  if (!path.trim()) return { path: '', parent: null, readonly: null, dirs: (roots.value ?? []).map(r => ({ name: `${r.name} · ${r.reason ?? r.path}`, path: r.path })) }
  if (!rootOf(path)) throw new Error('FC2 영상 폴더 안에서만 고를 수 있습니다.')
  const d = await serverDirs(path)
  return roots.value?.some(r => norm(r.path) === norm(d.path)) ? { ...d, parent: '' } : d
}
async function add() {
  busy.value = true
  const r = await fetch('/api/preview/full', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: props.code, key: props.codeKey, dir: dir.value }) }).catch(() => null)
  const d = await r?.json().catch(() => null)
  busy.value = false
  if (!r?.ok) { toast.add({ title: r?.status === 404 || r?.status === 405 ? '서버를 0.8.38 이상으로 업데이트하세요' : d?.error || '받을 목록에 넣지 못했습니다', color: 'error' }); return }
  toast.add({ title: 'supjav 본편을 받을 목록에 넣었습니다' + (d?.paused ? ' · 작업 › 프리뷰에서 시작하세요' : ''), color: 'success' })
  props.registered?.(props.codeKey)
  void load()
}
async function cancel() { await fetch(`/api/preview/queue/${encodeURIComponent(entry.value.key)}/cancel`, { method: 'POST' }).catch(() => null); void load() }
defineExpose({ active: computed(() => live.value || (info.value?.files ?? 0) > 0) })
let off = () => {}
onMounted(() => { void load(); void loadRoots(); off = onLive('preview', coalesce(load)) })
onUnmounted(() => off())
</script>

<template>
  <div class="grid min-w-0 gap-2">
    <p v-if="info?.files && !live" role="status" class="text-sm text-success break-all">✓ supjav 본편 {{ info.files }}개 · {{ info.folder }}</p>
    <div v-if="live" class="flex items-center gap-2">
      <UBadge color="info" variant="subtle" class="min-w-0 tabular-nums whitespace-normal">{{ entry.status === 'waiting' ? `supjav 대기 중${info.paused ? ' · 일시정지' : ''}` : `supjav ${fullText(entry)}` }}</UBadge>
      <UButton size="sm" variant="soft" color="error" class="shrink-0" @click="cancel">취소</UButton>
    </div>
    <div v-else-if="!info?.files || entry?.status === 'error'" class="flex flex-wrap items-center gap-2">
      <UButton :disabled="!info?.files && roots && !usable.length" size="sm" variant="soft" color="neutral" icon="i-lucide-cloud-download" :loading="busy" @click="add">{{ entry?.status === 'error' ? 'supjav 본편 다시 받기' : 'supjav 본편 받기' }}</UButton>
      <FolderRow v-if="!info?.files && usable.length" path-only :path="dir" :trigger="place" :start="usable[0]?.path" :busy="busy" :browse="browse" :create="makeServerDir" @update:path="pickDir" />
      <span v-if="!info?.files && roots && !usable.length" class="text-xs text-muted">{{ roots.length ? `저장할 수 있는 FC2 영상 폴더가 없습니다 (${roots.map(r => `${r.name}: ${r.reason}`).join(', ')})` : '설정 › FC2에서 영상 폴더를 먼저 추가하세요' }}</span>
    </div>
    <p v-if="entry?.status === 'error'" :class="['m-0 text-xs break-all', /취소[함됨]$/.test(entry.message || '') ? 'text-muted' : 'text-error']">{{ entry.message }}</p>
  </div>
</template>
