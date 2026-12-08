<script setup lang="ts">
// 설정 › DB 하위 탭(docs/db-order-plan.md): 배우 / FC2 DB모드 / DB설정, 주소 #settings/db/{actors|fc2db|setting}
import { computed, ref, watch } from 'vue'
import EqualTabs from './EqualTabs.vue'
import ActorsPane from './ActorsPane.vue'
import Fc2DbSettings from './Fc2DbSettings.vue'
import DbOrder from './DbOrder.vue'
import { fc2DbMode, setFc2DbMode } from './fc2-db-mode'
const ALL = [{ label: '배우', value: 'actors' }, { label: 'FC2 DB모드', value: 'fc2db' }, { label: 'DB설정', value: 'setting' }]
// FC2 DB모드 탭은 DB설정의 스위치를 켰을 때만
const SUBS = computed(() => ALL.filter(s => s.value !== 'fc2db' || fc2DbMode.value))
const first = location.hash.split('/')[2] || ''
const sub = ref<string>(ALL.some(s => s.value === first) ? first : 'actors')
watch(fc2DbMode, on => { if (!on && sub.value === 'fc2db') sub.value = 'setting' })
watch(sub, v => history.replaceState(history.state, '', `#settings/db/${v}`), { immediate: true })
</script>

<template>
  <div class="grid gap-4">
    <EqualTabs v-model="sub" :items="SUBS" label="DB 설정 항목" />
    <ActorsPane v-if="sub === 'actors'" />
    <Fc2DbSettings v-else-if="sub === 'fc2db' && fc2DbMode" />
    <div v-else class="grid gap-5">
      <USwitch :model-value="fc2DbMode" label="FC2 DB모드" description="켜면 'FC2 DB모드' 탭이 생깁니다. 라이브러리에 안 보이는 폴더를 스캔해 DB를 미리 만들고 확인합니다." @update:model-value="v => setFc2DbMode(!!v)" />
      <DbOrder />
    </div>
  </div>
</template>
