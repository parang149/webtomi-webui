<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { nyaa, type NyaaSettings } from './nyaa'
import FolderRow from './FolderRow.vue'

const config = ref<NyaaSettings>()
const password = ref('')
const busy = ref(false)
const message = ref('')
const error = ref('')
function listDirs(path: string) {
  return nyaa<{ path: string; parent: string | null; dirs: { name: string; path: string }[] }>('dirs', {
    url: config.value?.url, username: config.value?.username, password: password.value, path,
  })
}
onMounted(async () => {
  try { config.value = await nyaa<NyaaSettings>('settings') }
  catch (e) { error.value = String(e) }
})
async function submit(test: boolean) {
  if (!config.value || busy.value) return
  busy.value = true
  message.value = error.value = ''
  try {
    const data = { ...config.value, password: password.value }
    if (test) {
      const result = await nyaa<{ version: string }>('test', data)
      message.value = 'qBittorrent ' + result.version + ' 연결 성공'
    } else {
      config.value = await nyaa<NyaaSettings>('settings', data)
      password.value = ''
      message.value = 'Nyaa 설정을 저장했습니다.'
    }
  } catch (e) { error.value = String(e) }
  finally { busy.value = false }
}
</script>

<template>
  <div class="grid gap-5">
    <fieldset v-if="config" :disabled="busy" class="grid gap-3 min-w-0">
      <legend class="font-semibold mb-3">qBittorrent WebUI</legend>
      <UFormField label="서버에서 접속할 주소"><UInput v-model="config.url" placeholder="http://qbittorrent:8080" class="w-full" /></UFormField>
      <div class="grid sm:grid-cols-2 gap-3">
        <UFormField label="계정"><UInput v-model="config.username" autocomplete="off" class="w-full" /></UFormField>
        <UFormField label="비밀번호"><UInput v-model="password" type="password" autocomplete="new-password" :placeholder="config.passwordSet ? '저장됨 · 주소나 계정 변경 시 다시 입력' : ''" class="w-full" /></UFormField>
      </div>
      <div class="flex items-center justify-between mt-2">
        <strong>저장 경로</strong>
        <UButton icon="i-lucide-plus" variant="soft" @click="config.slots.push({ id: '', name: '', path: '' })">경로 추가</UButton>
      </div>
      <p class="text-sm text-muted">qBittorrent 컨테이너에서 보이는 절대 경로를 입력하세요. 이름은 TAPS 다운로드 버튼에 표시됩니다.</p>
      <FolderRow v-for="(slot, i) in config.slots" :key="i" v-model:name="slot.name" v-model:path="slot.path"
        source="qBittorrent" :busy="busy" :browse="listDirs" @remove="config.slots.splice(i, 1)" />
      <div class="flex gap-2">
        <UButton variant="soft" color="neutral" @click="submit(true)">연결 확인</UButton>
        <UButton @click="submit(false)">저장</UButton>
      </div>
    </fieldset>
    <p v-if="message" role="status" class="text-sm text-primary">{{ message }}</p>
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
  </div>
</template>
