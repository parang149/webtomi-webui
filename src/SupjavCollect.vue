<script setup lang="ts">
// supjav 목록 원격 수집: 서버가 PC 확장에 시키고, 새 글은 보관함 동기화로 들어옴
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { coalesce, onLive } from './live'
type Mode = 'new' | 'date' | 'fill' | 'nyaa'
type Result = { reason?: string; pages?: number; added?: number; updated?: number; filled?: number; records?: number }
type Run = { id: string; active: boolean; auto: boolean; status: string; message?: string; stop?: boolean; progress?: { page?: number; step?: number; limit?: number; added?: number }; result?: Result }
type Auto = { enabled: boolean; hours: number; maxPages: number; target: string | null; lastAt: number; last: null | { at: number; auto: boolean; status: string; message?: string; result?: Result } }
type View = { run: Run | null; auto: Auto; clients: { id: string; name: string }[] }
const KEY = 'supjav-remote'
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } })()
const form = reactive({ mode: (['date', 'fill', 'nyaa'].includes(saved.mode) ? saved.mode : 'new') as Mode, maxPages: Number(saved.maxPages) || 5, fillPages: Number(saved.fillPages) || 150, untilDate: String(saved.untilDate || ''), target: String(saved.target || 'auto') })
watch(form, v => localStorage.setItem(KEY, JSON.stringify(v)))
const MODES = [{ label: '새 글만', value: 'new' }, { label: '날짜까지', value: 'date' }, { label: '빈 칸 채우기', value: 'fill' }, { label: 'nyaa 기록 처리', value: 'nyaa' }]
const open = ref(false), busy = ref(false), error = ref('')
const view = ref<View | null>(null)
const auto = reactive({ enabled: false, hours: 24, maxPages: 5, target: 'auto' })
const run = computed(() => view.value?.run ?? null)
const active = computed(() => !!run.value?.active)
const targets = (now: string) => {
  const list = view.value?.clients ?? []
  return [{ label: '자동', value: 'auto' }, ...list.map(c => ({ label: c.name || 'PC', value: c.id })), ...(now !== 'auto' && !list.some(c => c.id === now) ? [{ label: '연결 안 된 PC', value: now }] : [])]
}
const toast = useToast()
const describe = (r?: Result) => [`새 글 ${r?.added ?? 0}개`, `갱신 ${r?.updated ?? 0}개`, r?.filled ? `빈 칸 ${r.filled}개` : '', r?.records ? `기록 연결 ${r.records}개` : '', `${r?.pages ?? 0}쪽`, r?.reason === 'stopped' ? '중지함' : ''].filter(Boolean).join(' · ')
const status = computed(() => {
  const r = run.value
  if (!r?.active) return ''
  if (r.status === 'challenge') return 'PC에서 확인 필요'
  if (r.stop) return '멈추는 중…'
  const p = r.progress
  return p?.step ? `${p.step}/${p.limit}쪽 · 새 글 ${p.added ?? 0}개` : '시작하는 중…'
})
const lastText = computed(() => {
  const l = view.value?.auto.last
  return l ? `${new Date(l.at).toLocaleString()} · ${l.auto ? '자동' : '수동'} · ${l.status === 'done' ? describe(l.result) : l.message || '실패'}` : '아직 없음'
})
function take(v: View, form = false) {
  const was = view.value?.run
  view.value = v
  if (form) Object.assign(auto, { enabled: v.auto.enabled, hours: v.auto.hours, maxPages: v.auto.maxPages, target: v.auto.target || 'auto' })
  if (was?.active && v.run && v.run.id === was.id && !v.run.active) {
    const ok = v.run.status === 'done'
    toast.add({ title: ok ? 'supjav 수집 끝' : 'supjav 수집 실패', description: ok ? describe(v.run.result) : v.run.message, color: ok ? 'success' : 'error' })
  }
}
async function call(path = '', method = 'GET', body?: unknown) {
  const r = await fetch('/api/supjav-collect' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const d = await r.json().catch(() => null)
  if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`)
  return d as View
}
const load = coalesce(async () => take(await call()))
async function act(fn: () => Promise<void>) {
  busy.value = true; error.value = ''
  try { await fn() } catch (e) { error.value = e instanceof Error ? e.message : String(e) } finally { busy.value = false }
}
const show = () => { open.value = true; void act(async () => take(await call(), true)) }
const start = () => act(async () => take(await call('', 'POST', { mode: form.mode, maxPages: form.mode === 'new' ? form.maxPages : form.mode === 'date' ? undefined : form.fillPages, untilDate: form.mode === 'date' ? form.untilDate : undefined, target: form.target === 'auto' ? undefined : form.target })))
const stop = () => act(async () => take(await call('/stop', 'POST')))
const saveAuto = () => act(async () => { take(await call('/auto', 'PUT', { ...auto, target: auto.target === 'auto' ? null : auto.target }), true); toast.add({ title: '자동 수집 설정을 저장했습니다', color: 'success' }) })
// 끄면 [저장]이 숨으므로 바로 저장(간격·쪽 수는 저장돼 있던 값 그대로)
const toggleAuto = (on: boolean) => { const a = view.value?.auto; if (!on && a?.enabled) void act(async () => { try { take(await call('/auto', 'PUT', { enabled: false, hours: a.hours, maxPages: a.maxPages, target: a.target }), true); toast.add({ title: '자동 수집을 껐습니다', color: 'success' }) } catch (e) { auto.enabled = true; throw e } }) }
let offs: (() => void)[] = []
onMounted(() => { offs = [onLive('supjav', () => void load()), onLive('sync', () => void load())] })
onBeforeUnmount(() => offs.forEach(f => f()))
</script>

<template>
  <UButton size="sm" :color="run?.active && run.status === 'challenge' ? 'warning' : 'neutral'" variant="soft" icon="i-lucide-download" class="tabular-nums" @click="show">{{ active ? `supjav ${status}` : 'supjav 수집' }}</UButton>
  <UModal v-model:open="open" title="supjav 수집" description="서버에 연결된 PC 브라우저의 확장이 목록을 수집합니다.">
    <template #body>
      <div class="grid gap-4">
        <div class="flex flex-wrap items-end gap-2">
          <UFormField label="범위"><USelect v-model="form.mode" :items="MODES" :disabled="active" class="w-40" /></UFormField>
          <UFormField v-if="form.mode === 'new'" label="최대 쪽"><UInputNumber v-model="form.maxPages" :min="1" :max="100" :disabled="active" class="w-28" /></UFormField>
          <UFormField v-else-if="form.mode === 'date'" label="이 날짜까지"><UInput v-model="form.untilDate" type="date" :disabled="active" /></UFormField>
          <UFormField v-else label="최대 쪽"><UInputNumber v-model="form.fillPages" :min="1" :max="200" :disabled="active" class="w-28" /></UFormField>
          <UFormField label="수집 PC"><USelect v-model="form.target" :items="targets(form.target)" :disabled="active" class="w-36" /></UFormField>
        </div>
        <UButton v-if="active" block color="error" variant="soft" :loading="busy" :disabled="run?.stop" @click="stop">{{ run?.stop ? '멈추는 중…' : '중지' }}</UButton>
        <UButton v-else block :loading="busy" :disabled="!view?.clients.length || (form.mode === 'date' && !form.untilDate)" @click="start">수집 시작</UButton>
        <p v-if="active" class="text-sm tabular-nums" role="status">{{ run?.status === 'challenge' ? 'PC 브라우저에 확인 화면이 떴습니다. 3분 안에 직접 통과하면 이어서 수집합니다.' : status }}</p>
        <p v-else-if="view && !view.clients.length" class="text-sm text-warning">연결된 PC가 없습니다. PC에서 브라우저를 켜고 확장 연동을 확인하세요.</p>
        <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
        <p class="text-sm text-muted">마지막 수집: {{ lastText }}</p>
        <USeparator />
        <USwitch v-model="auto.enabled" :disabled="busy || !view" label="자동 수집" description="새 글만 수집합니다. 때가 됐을 때 PC가 꺼져 있으면 다시 연결됐을 때 수집합니다." @update:model-value="toggleAuto" />
        <div v-if="auto.enabled" class="flex flex-wrap items-end gap-2">
          <UFormField label="간격(시간)"><UInputNumber v-model="auto.hours" :min="1" :max="168" class="w-28" /></UFormField>
          <UFormField label="최대 쪽"><UInputNumber v-model="auto.maxPages" :min="1" :max="100" class="w-28" /></UFormField>
          <UFormField label="수집 PC"><USelect v-model="auto.target" :items="targets(auto.target)" class="w-36" /></UFormField>
          <UButton variant="soft" :loading="busy" @click="saveAuto">저장</UButton>
        </div>
        <p v-if="auto.enabled && !view?.auto.enabled" class="text-sm text-muted">저장을 누르면 자동 수집이 시작됩니다.</p>
      </div>
    </template>
  </UModal>
</template>
