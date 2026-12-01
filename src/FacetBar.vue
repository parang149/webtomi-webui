<script lang="ts">
// 태그·판매자·출연자 필터(라이브러리 FC2·TAPS 공용). 태그·출연자는 고른 것 모두 가진 것(AND), 판매자는 고른 것 중 하나(OR).
export type Facet = { tags: string[]; sellers: string[]; actors: string[] }
export type FacetEntry = { tags: string[]; seller: string | null; actors: string[] }
export const emptyFacet = (): Facet => ({ tags: [], sellers: [], actors: [] })
export function facetOk(e: FacetEntry, s: Facet) {
  return s.tags.every(t => e.tags.includes(t)) && s.actors.every(a => e.actors.includes(a)) && (!s.sellers.length || (!!e.seller && s.sellers.includes(e.seller)))
}
/** fc2 정보 → 필터 칸(보류·없음은 빈 칸) */
export function facetOf(fc2: { hold?: boolean; tags?: string[]; seller?: { name: string } | null; actors?: { name: string }[] } | null | undefined): FacetEntry {
  if (!fc2 || fc2.hold) return { tags: [], seller: null, actors: [] }
  return { tags: fc2.tags || [], seller: fc2.seller?.name || null, actors: (fc2.actors || []).map(a => a.name) }
}
</script>

<script setup lang="ts">
import { computed, watch } from 'vue'
const props = defineProps<{ list: FacetEntry[]; storageKey: string }>()
const sel = defineModel<Facet>({ required: true })

// 저장된 선택 불러오기·저장
try { const saved = JSON.parse(localStorage.getItem(props.storageKey) || 'null'); if (saved?.tags) sel.value = { ...emptyFacet(), ...saved } } catch { /* 없음 */ }
watch(sel, v => localStorage.setItem(props.storageKey, JSON.stringify(v)), { deep: true })

// 개수: 지금 고른 조건을 만족하는 것 중에서 셈(더 고르면 남는 개수)
const counted = computed(() => {
  const m = { tags: new Map<string, number>(), sellers: new Map<string, number>(), actors: new Map<string, number>() }
  const add = (map: Map<string, number>, k: string) => map.set(k, (map.get(k) || 0) + 1)
  for (const e of props.list) {
    if (!facetOk(e, sel.value)) continue
    new Set(e.tags).forEach(t => add(m.tags, t)); new Set(e.actors).forEach(a => add(m.actors, a)); if (e.seller) add(m.sellers, e.seller)
  }
  return m
})
const items = (key: keyof Facet) => {
  const map = counted.value[key]
  const list = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, n]) => ({ label: v, value: v, suffix: n.toLocaleString() }))
  for (const v of sel.value[key]) if (!map.has(v)) list.unshift({ label: v, value: v, suffix: '0' }) // 고른 것은 항상 보이게
  return list
}
const tagItems = computed(() => items('tags'))
const sellerItems = computed(() => items('sellers'))
const actorItems = computed(() => items('actors'))
const top = computed(() => tagItems.value.slice(0, 15))
const any = computed(() => sel.value.tags.length + sel.value.sellers.length + sel.value.actors.length > 0)
const toggle = (t: string) => { const s = sel.value.tags; sel.value = { ...sel.value, tags: s.includes(t) ? s.filter(x => x !== t) : [...s, t] } }
</script>

<template>
  <div class="facet-bar">
    <div class="facet-selects">
      <USelectMenu v-model="sel.tags" :items="tagItems" value-key="value" multiple placeholder="태그" class="w-44" aria-label="태그 필터">
        <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        <template #default>{{ sel.tags.length ? `태그 ${sel.tags.length}개` : '태그' }}</template>
      </USelectMenu>
      <USelectMenu v-model="sel.actors" :items="actorItems" value-key="value" multiple placeholder="출연자" class="w-40" aria-label="출연자 필터">
        <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        <template #default>{{ sel.actors.length ? `출연자 ${sel.actors.length}명` : '출연자' }}</template>
      </USelectMenu>
      <USelectMenu v-model="sel.sellers" :items="sellerItems" value-key="value" multiple placeholder="판매자" class="w-40" aria-label="판매자 필터">
        <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        <template #default>{{ sel.sellers.length ? `판매자 ${sel.sellers.length}명` : '판매자' }}</template>
      </USelectMenu>
      <UButton v-if="any" size="sm" variant="ghost" color="neutral" icon="i-lucide-x" @click="sel = emptyFacet()">필터 해제</UButton>
    </div>
    <div v-if="top.length || any" class="facet-chips">
      <UButton v-for="v in [...sel.sellers, ...sel.actors]" :key="'s' + v" size="xs" icon="i-lucide-x" @click="sel = { ...sel, sellers: sel.sellers.filter(x => x !== v), actors: sel.actors.filter(x => x !== v) }">{{ v }}</UButton>
      <UButton v-for="v in sel.tags.filter(t => !top.some(x => x.value === t))" :key="'t' + v" size="xs" icon="i-lucide-x" @click="toggle(v)">{{ v }}</UButton>
      <UButton v-for="t in top" :key="t.value" size="xs" :variant="sel.tags.includes(t.value) ? 'solid' : 'soft'" :color="sel.tags.includes(t.value) ? 'primary' : 'neutral'" @click="toggle(t.value)">{{ t.label }} <span class="opacity-70 tabular-nums">{{ t.suffix }}</span></UButton>
    </div>
  </div>
</template>

<style scoped>
.facet-bar{display:grid;gap:6px}
.facet-selects{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.facet-chips{display:flex;gap:4px;flex-wrap:wrap}
</style>
