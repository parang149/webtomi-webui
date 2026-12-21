<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { useBackGuard } from './back-guard'
import BackConfirm from './BackConfirm.vue'
const props = defineProps<{ title: string; titleClass?: string; noGuard?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
// 뒤로 가기 하면 닫을지 물음(Fc2Detail은 자기 것을 씀)
const { backAsk, backLeave, backStay } = useBackGuard(() => open.value && !props.noGuard, () => { open.value = false })
const mq = window.matchMedia('(max-width: 639px)')
const mobile = ref(mq.matches)
const resize = () => { mobile.value = mq.matches }
mq.addEventListener('change', resize)
onUnmounted(() => mq.removeEventListener('change', resize))
</script>

<template>
  <UModal v-model:open="open" :title="title" :fullscreen="mobile"
    :ui="{ content: 'work-detail sm:max-w-3xl', title: 'pe-10 ' + (titleClass || ''), footer: 'justify-center gap-3 py-2' }">
    <template #body><slot name="body" /></template>
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </UModal>
  <BackConfirm v-if="!noGuard" :open="backAsk" @stay="backStay" @leave="backLeave" />
</template>

<style>
.fc2-g dd a{color:var(--ui-primary)}
.fc2-g dd a:hover{text-decoration:underline}
.fc2-g dd a::after{content:' ↗';font-size:.8em}
.fc2-g{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.fc2-g .side{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;align-content:start;min-width:0}
.fc2-g .side>img{max-width:100%;max-height:60vh;object-fit:contain;justify-self:start;width:auto}
.fc2-g .mini{grid-template-columns:5em 1fr;align-items:center}
.fc2-g .sub{font-size:.8rem;padding-top:8px;border-top:1px solid var(--ui-border)}
.fc2-g .sub dd{color:var(--ui-text-muted)}
.fc2-g .main dt{min-width:5em}
@media(min-width:640px){.fc2-g{grid-template-columns:minmax(0,2fr) minmax(0,3fr);align-items:start}.fc2-g>:not(.side):not(.main){grid-column:1/-1}}
.fc2-g img{width:100%;border-radius:8px}
.fc2-g dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;margin:0;font-size:.9rem}
.fc2-g dt{color:var(--ui-text-muted)}
.fc2-g dd{margin:0;word-break:break-all}
</style>
