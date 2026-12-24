<script setup lang="ts">
// 휴지통 경고창(한 곳): 기본 선택은 [취소], 휴지통 모드가 아니면 비밀번호, 영구 삭제는 개수 입력. 옮긴 뒤 10초 되돌리기 알림.
import { computed, nextTick, ref, watch } from 'vue'
import { modeOn, restoreTrash, trashAsk, trashModes, undoNotice } from './trash-client'
const toast = useToast()
const password = ref(''), typed = ref(''), err = ref(''), busy = ref(false)
const cancelBtn = ref<any>(null)
const a = computed(() => trashAsk.value)
const needPassword = computed(() => { void trashModes.value; return a.value?.kind !== 'move' || !a.value.site || !modeOn(a.value.site) })
const needCount = computed(() => a.value?.kind === 'purge')
const ready = computed(() => (!needPassword.value || password.value.length > 0) && (!needCount.value || typed.value.trim() === String(a.value?.count)))
watch(a, v => { password.value = ''; typed.value = ''; err.value = ''; busy.value = false; if (v) nextTick(() => setTimeout(() => cancelBtn.value?.$el?.focus?.(), 50)) })
function close(ok: boolean) { const v = a.value; trashAsk.value = null; v?.done(ok) }
async function go() {
  if (!a.value || !ready.value || busy.value) return
  busy.value = true; err.value = ''
  try { await a.value.run(needPassword.value ? password.value : ''); close(true) }
  catch (e) { err.value = e instanceof Error ? e.message : String(e); password.value = '' }
  finally { busy.value = false }
}
watch(undoNotice, n => {
  if (!n) return
  toast.add({ title: n.text, color: 'success', icon: 'i-lucide-trash-2', duration: 10000, actions: [{ label: '되돌리기', color: 'neutral', variant: 'solid', onClick: async () => {
    try { const v = await restoreTrash(n.ids); toast.add({ title: v.failed.length ? `되돌림 ${v.restored}개 · 실패 ${v.failed.length}개` : `되돌림 ${v.restored}개`, color: v.failed.length ? 'error' : 'success' }) }
    catch (e) { toast.add({ title: e instanceof Error ? e.message : '되돌리지 못했습니다.', color: 'error' }) }
  } }] })
})
const okLabel = computed(() => a.value?.kind === 'purge' ? '영구 삭제' : a.value?.kind === 'mode' ? '켜기' : '휴지통으로')
</script>

<template>
  <UModal :open="!!a" :title="a?.title" :ui="{ overlay: 'z-[1200]', content: 'z-[1201] w-[min(400px,calc(100%-32px))] max-w-none rounded-2xl' }" @update:open="v => { if (!v && !busy) close(false) }">
    <template #content>
      <form v-if="a" class="tc" @submit.prevent>
        <h2><UIcon :name="a.kind === 'purge' ? 'i-lucide-triangle-alert' : a.kind === 'mode' ? 'i-lucide-lock-open' : 'i-lucide-trash-2'" :class="a.kind === 'purge' ? 'text-error' : 'text-warning'" class="size-5" /> {{ a.title }}</h2>
        <p>{{ a.text }}</p>
        <label v-if="needCount" class="fld"><span>확인하려면 개수 <b>{{ a.count }}</b>을(를) 입력하세요</span><UInput v-model="typed" inputmode="numeric" autocomplete="off" /></label>
        <label v-if="needPassword" class="fld"><span>{{ a.kind === 'mode' ? 'WEBUI 비밀번호' : (a.kind === 'purge' ? 'WEBUI 비밀번호' : '휴지통 모드가 꺼져 있어 WEBUI 비밀번호가 필요합니다') }}</span><UInput v-model="password" type="password" autocomplete="current-password" /></label>
        <p v-if="err" class="text-error text-sm" role="alert">{{ err }}</p>
        <div class="acts">
          <UButton ref="cancelBtn" type="button" variant="outline" color="neutral" :disabled="busy" @click="close(false)">취소</UButton>
          <UButton type="button" :color="a.kind === 'purge' ? 'error' : a.kind === 'mode' ? 'primary' : 'warning'" :loading="busy" :disabled="!ready" @click="go">{{ okLabel }}</UButton>
        </div>
      </form>
    </template>
  </UModal>
</template>

<style scoped>
.tc{padding:22px;display:grid;gap:10px}
.tc h2{margin:0;font-size:20px;font-weight:600;display:flex;gap:8px;align-items:center}
.tc p{margin:0}
.fld{display:grid;gap:6px;font-size:14px}
.acts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:6px}
.acts button{min-height:44px;justify-content:center}
</style>
