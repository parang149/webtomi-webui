<script setup lang="ts">
// 작품 정보 가져오기 순서(docs/db-order-plan.md): 목록에 있는 출처만, 위에서부터 먼저
import { computed, onMounted, ref } from 'vue'
import SortList from './SortList.vue'
type Order = { fc2: string[]; jav: string[]; site: string[] }
const toast = useToast()
const order = ref<Order | null>(null), def = ref<Order | null>(null), saved = ref('')
const providers = ref<string[]>(['FANZA', 'DUGA', 'JavBus', 'MGS'])
const LABEL: Record<string, string> = { fc2db: 'FC2DB', paipancon: 'paipancon', fc2: 'MetaTube FC2', site: '그 사이트(10musume·1Pondo·HEYZO·Heydouga·Tokyo-Hot·H4610 등 품번의 사이트)', '*': '그 밖 출처 아무거나' }
const labelOf = (v: string) => LABEL[v] || v
const dirty = computed(() => !!order.value && JSON.stringify(order.value) !== saved.value)
onMounted(async () => {
  const r = await fetch('/api/settings/db-order').then(r => r.ok ? r.json() : null).catch(() => null)
  if (r) { order.value = r.order; def.value = r.default; saved.value = JSON.stringify(r.order) }
  const p = await fetch('/api/meta/providers').then(r => r.ok ? r.json() : null).catch(() => null)
  const names = p ? Object.keys(p.movie_providers || p.movieProviders || p || {}) : []
  if (names.length) providers.value = names.filter(n => n !== 'FC2' && !/^\d/.test(n)).sort((a, b) => a.localeCompare(b))
})
async function save() {
  const r = await fetch('/api/settings/db-order', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order.value) }).catch(() => null)
  if (!r?.ok) { toast.add({ title: '저장하지 못했습니다.', color: 'error' }); return }
  saved.value = JSON.stringify(order.value); toast.add({ title: '가져오기 순서를 저장했습니다. 다음 가져오기·재수집부터 씁니다.', color: 'success' })
}
</script>

<template>
  <section class="grid gap-5">
    <p class="text-sm text-muted">작품 정보를 어디서 먼저 가져올지 정합니다. 목록에 있는 출처만 쓰고, 위에 있을수록 먼저 봅니다. 손잡이를 끌거나 ↑↓로 순서, [−]로 빼기, [+ 출처 추가]로 넣기. JavBus 등이 국내 망에서 막히면 설정 › 네트워크 VPN 프록시에서 'MetaTube'를 체크하세요.</p>
    <p v-if="!order" class="text-sm text-muted">불러오는 중…</p>
    <template v-else>
      <div class="grid gap-2"><h3 class="font-semibold">FC2 품번</h3><p class="text-xs text-muted">모두 읽어 합칩니다(출연자·태그는 전부, 제목·판매일·대표 판매자는 위 출처 값).</p><SortList v-model="order.fc2" :options="['fc2db', 'paipancon', 'fc2']" :label-of="labelOf" /></div>
      <div class="grid gap-2"><h3 class="font-semibold">일반 JAV(ABC-123, Tokyo-Hot)</h3><p class="text-xs text-muted">위에서부터 그 품번이 있는 첫 출처 하나에서 가져옵니다.</p><SortList v-model="order.jav" :options="[...providers, '*']" :label-of="labelOf" /></div>
      <div class="grid gap-2"><h3 class="font-semibold">사이트 품번(10musume·1Pondo·HEYZO·Heydouga·Tokyo-Hot·H4610·Caribbean·Pacopacomama)</h3><p class="text-xs text-muted">'그 사이트'는 품번에 따라 자동으로 바뀝니다. 첫 출처 하나에서 가져옵니다.</p><SortList v-model="order.site" :options="['site', ...providers, '*']" :label-of="labelOf" /></div>
      <div class="flex gap-2"><UButton :disabled="!dirty" @click="save">저장</UButton><UButton variant="ghost" color="neutral" :disabled="!def" @click="order = JSON.parse(JSON.stringify(def))">기본값으로</UButton></div>
    </template>
  </section>
</template>
