<script setup lang="ts">
// Hitomi·E-Hentai DB 데스크톱 연동(docs/hitomi-sync-plan.md): 서버 hitomi.sqlite3가 기준, 데스크톱 앱이 이 주소로 붙음
import { computed, onMounted, ref } from 'vue'

type Status = { token: string | null; works: number; clients: { id: string; name: string; last_seen: number }[] }
const status = ref<Status | null>(null)
const busy = ref(false)
const message = ref('')
const address = computed(() => status.value?.token ? `${window.location.origin}/api/hitomi-sync/${status.value.token}` : '')

async function update(method: 'GET' | 'POST' | 'DELETE') {
  busy.value = true
  message.value = ''
  try {
    const response = await fetch('/api/settings/hitomi-sync', { method, cache: 'no-store' })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body?.error || `HTTP ${response.status}`)
    status.value = body
  } catch (error) { message.value = `데스크톱 연동 설정을 처리하지 못했습니다. ${String(error)}` }
  finally { busy.value = false }
}
onMounted(() => update('GET'))
</script>

<template>
  <div class="search-preferences">
    <h3>데스크톱 앱 연동 (Hitomi·E-Hentai DB)</h3>
    <p>{{ status?.token ? `사용 중 · 서버 작품 ${status.works}개` : '꺼짐' }}</p>
    <label v-if="address">데스크톱 앱에 넣을 주소<UInput :model-value="address" readonly spellcheck="false" @focus="($event.target as HTMLInputElement).select()" /></label>
    <p v-if="address">연동하면 서버 DB가 기준이 되고 데스크톱 앱은 서버 내용을 받아 씁니다. 주소에 인증 토큰이 들어 있어, 재발급하면 모든 PC 연결이 끊깁니다.</p>
    <ul v-if="status?.clients.length" class="vault-clients">
      <li v-for="client in status.clients" :key="client.id">{{ client.name || client.id.slice(0, 8) }} · 마지막 접속 {{ new Date(client.last_seen).toLocaleString('ko-KR') }}</li>
    </ul>
    <div class="work-tabs">
      <UButton variant="outline" color="neutral" :disabled="busy" @click="update('POST')">{{ status?.token ? '토큰 재발급' : '연동 사용' }}</UButton>
      <UButton v-if="status?.token" variant="outline" color="neutral" :disabled="busy" @click="update('DELETE')">연동 끄기</UButton>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
  </div>
</template>

<style scoped>.vault-clients{margin:0;padding-left:18px;font-size:14px;color:var(--muted)}h3{margin:16px 0 0;font-size:16px}</style>
