<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { coalesce, onLive } from './live'
import { refetchOne } from './fc2-groups'
const props = defineProps<{ codeKey: string; code: string; fc2: boolean; info?: DetailInfo }>()
import { needsDetailDb, type DetailInfo } from './detail-db'
onMounted(() => {
  if (props.codeKey && needsDetailDb(props.info, Number(localStorage.getItem('db-miss:' + props.codeKey)))) void detailRefetch()
})
const emit = defineEmits<{ changed: [] }>()
const dBusy = defineModel<string>('busy', { default: '' })
const toast = useToast()
async function detailRefetch() { const x = { key: props.codeKey, code: props.code }; dBusy.value = 'refetch'; try { if (await refetchOne(x, toast)) emit('changed') } finally { dBusy.value = '' } }
// FC2HUB·supjav에서 이 작품 하나 받기(서버 작업): 작업 알림으로 확인
const SITE_NAME: Record<string, string> = { supjav: 'supjav', javten: 'FC2HUB' }
let bTimer = 0
async function detailFetch(site: string) {
  dBusy.value = site
  const target = localStorage.getItem('fc2-cmd-target') || 'auto'
  const r = await fetch('/api/vault-batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ site, codes: [props.code], target: target === 'auto' ? null : target }) }).catch(() => null)
  const d = await r?.json().catch(() => ({})) ?? {}
  if (disposed) return
  if (!r?.ok) { dBusy.value = ''; toast.add({ title: d.error || '받기를 시작하지 못했습니다', color: 'error' }); return }
  const poll = async () => {
    const b = await fetch('/api/vault-batch').then(r => r.ok ? r.json() : null).catch(() => null)
    if (b?.running && b.id === d.id) return // 다음 jobs 알림 때
    if (disposed || dBusy.value !== site) return
    window.clearTimeout(bTimer); offBatch(); dBusy.value = ''
    if (b && b.id === d.id) {
      localStorage.setItem('fc2-batch-seen', b.id)
      toast.add({ title: `${SITE_NAME[site]}에서 받기 끝 · 받음 ${b.ok} · 없음 ${b.missing} · 실패 ${b.error}${b.message ? ` · ${b.message}` : ''}`, color: b.error || b.message ? 'warning' : 'success', duration: 6000 })
    }
    emit('changed')
  }
  offBatch(); offBatch = onLive('jobs', coalesce(poll))
  bTimer = window.setTimeout(poll, 1000)
}
let offBatch = () => {}
let disposed = false
onUnmounted(() => { disposed = true; window.clearTimeout(bTimer); offBatch(); dBusy.value = '' })

</script>

<template>
  <UButton size="sm" variant="soft" icon="i-lucide-refresh-cw" :loading="dBusy === 'refetch'" :disabled="!!dBusy && dBusy !== 'refetch'" @click="detailRefetch()">{{ dBusy === 'refetch' ? '가져오는 중…' : '작품 정보 재수집' }}</UButton>
  <template v-if="fc2">
    <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="dBusy === 'javten'" :disabled="(!!dBusy && dBusy !== 'javten')" @click="detailFetch('javten')">{{ dBusy === 'javten' ? '가져오는 중…' : 'FC2HUB에서 받기' }}</UButton>
    <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="dBusy === 'supjav'" :disabled="(!!dBusy && dBusy !== 'supjav')" @click="detailFetch('supjav')">{{ dBusy === 'supjav' ? '가져오는 중…' : 'supjav에서 받기' }}</UButton>
  </template>
</template>
