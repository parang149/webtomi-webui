<script setup lang="ts">
import { watch } from 'vue'
import { onMounted, onUnmounted } from 'vue'
import { activeToasts, notify } from './notifications'
import { coalesce, onLive } from './live'

const toast = useToast()
{
  watch(activeToasts, (notices, previous) => {
    const existing = new Set(previous.map(notice => notice.id))
    for (const notice of notices) {
      if (existing.has(notice.id)) continue
      toast.add({ title: notice.message, color: notice.failed ? 'error' : 'success', icon: notice.failed ? 'i-lucide-circle-alert' : 'i-lucide-circle-check', duration: notice.failed ? 6000 : 3000 })
    }
  })
}

type Job = { source?: string; id: number; title: string; status: string }
let previous: Map<string, string> | undefined
let stopped = false

async function poll() {
  try {
    const response = await fetch('/api/downloads')
    if (!response.ok || stopped) return
    const jobs: Job[] = await response.json()
    if (stopped) return
    const current = new Map<string, string>()
    for (const job of jobs) {
      const key = `${job.source ?? 'hitomi'}:${job.id}`
      current.set(key, job.status)
      if (!previous || previous.get(key) === job.status) continue
      if (job.status === 'completed') notify('download', `다운로드 완료 · ${job.title}`)
      if (job.status === 'failed') notify('download', `다운로드 실패 · ${job.title}`, true)
    }
    previous = current
  } catch {
    // Keep the last successful snapshot across connection interruptions.
  }
}
// 받기 작업이 바뀌었다는 실시간 알림이 올 때만 다시 읽음(주기적으로 묻지 않음)
const refresh = coalesce(poll)
let offs: (() => void)[] = []
onMounted(() => { void refresh(); offs = [onLive('downloads', refresh), onLive('sync', refresh)] })
onUnmounted(() => { stopped = true; for (const f of offs) f(); activeToasts.value = [] })
</script>

<template><!-- Toasts render through UApp. --></template>


