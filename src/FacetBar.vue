<script lang="ts">
// 태그·출연자·레이블·판매자 필터(라이브러리 FC2·TAPS 공용). 태그·출연자는 고른 것 모두 가진 것(AND), 레이블·판매자는 고른 것 중 하나(OR).
export type Facet = { tags: string[]; sellers: string[]; actors: string[]; labels: string[] }
export type FacetEntry = { tags: string[]; sellers: string[]; actors: string[]; label: string | null }
/** 즐겨찾기(라이브러리 FC2): kind tag·actor·seller·label → 필터 칸 */
export type Favorite = { kind: 'tag' | 'actor' | 'seller' | 'label'; name: string }
export const FAV_KEY = { tag: 'tags', actor: 'actors', seller: 'sellers', label: 'labels' } as const
export const favHit = (e: FacetEntry, f: Favorite) => f.kind === 'tag' ? e.tags.includes(f.name) : f.kind === 'actor' ? e.actors.includes(f.name) : f.kind === 'seller' ? e.sellers.includes(f.name) : e.label === f.name
export const emptyFacet = (): Facet => ({ tags: [], sellers: [], actors: [], labels: [] })
export function facetOk(e: FacetEntry, s: Facet) {
  return s.tags.every(t => e.tags.includes(t)) && s.actors.every(a => e.actors.includes(a)) && (!s.sellers.length || e.sellers.some(x => s.sellers.includes(x)))
    && (!s.labels?.length || (!!e.label && s.labels.includes(e.label)))
}
import { repNames } from './actors'
type Fc2Like = { hold?: boolean; tags?: string[]; seller?: { name: string } | null; sellerAlt?: { name: string }[]; actors?: { name: string }[] } | null | undefined
type MetaLike = { missing?: boolean; genres?: string[]; actors?: string[]; label?: string | null } | null | undefined
/** fc2·작품 정보(meta) → 필터 칸. 레이블: FC2 품번이면 'FC2', 아니면 meta.label(docs/av-meta-plan.md) */
export function facetOf(fc2: Fc2Like, meta?: MetaLike, isFc2 = false, tags?: string[] | null): FacetEntry {
  const f = fc2 && !fc2.hold ? fc2 : null
  const m = meta && !meta.missing ? meta : null
  return {
    // 태그 칸 하나(docs/tags-unify-plan.md): 항목 tags, supjav 표시는 뺌
    tags: [...new Set((tags || []))],
    sellers: [...new Set([f?.seller?.name, ...(f?.sellerAlt || []).map(a => a.name)].filter((x): x is string => !!x))],
    actors: repNames([...(f?.actors || []).map(a => a.name), ...(m?.actors || [])]),
    label: isFc2 ? 'FC2' : m?.label || null,
  }
}
</script>

<script setup lang="ts">
import { computed, watch } from 'vue'
import FavSelect from './FavSelect.vue'
const props = defineProps<{ list?: FacetEntry[]; counts?: Record<keyof Facet, [string, number][]>; storageKey: string; favorites?: Favorite[]; /** 즐겨찾기 가능한 종류(없으면 전부) */ favKinds?: Favorite['kind'][] }>()
// 즐겨찾기 칩: 누르면 그 조건을 필터에 넣고 빼기
const favOn = (f: Favorite) => sel.value[FAV_KEY[f.kind]].includes(f.name)
function favToggle(f: Favorite) {
  const k = FAV_KEY[f.kind], cur = sel.value[k]
  sel.value = { ...sel.value, [k]: cur.includes(f.name) ? cur.filter(x => x !== f.name) : [...cur, f.name] }
}
const favCount = (f: Favorite) => props.counts ? counted.value[FAV_KEY[f.kind]].get(f.name) ?? 0 : (props.list || []).filter(e => favHit(e, f)).length
// 필터로 고른 이름 옆 ♡ → 즐겨찾기(이미 즐겨찾기면 안 보임)
const emit = defineEmits<{ fav: [kind: Favorite['kind'], name: string, on: boolean] }>()
const isFav = (kind: Favorite['kind'], name: string) => !!props.favorites?.some(f => f.kind === kind && f.name === name)
const KIND_LABEL = { tag: '태그', actor: '출연자', seller: '판매자', label: '레이블' } as const
const picked = computed(() => (['tag', 'actor', 'seller', 'label'] as const).flatMap(k => sel.value[FAV_KEY[k]].map(n => [k, n] as const)))
const unpick = (k: Favorite['kind'], v: string) => { const key = FAV_KEY[k]; sel.value = { ...sel.value, [key]: sel.value[key].filter(x => x !== v) } }
const sel = defineModel<Facet>({ required: true })

// 저장된 선택 불러오기·저장
try { const saved = JSON.parse(localStorage.getItem(props.storageKey) || 'null'); if (saved?.tags) sel.value = { ...emptyFacet(), ...saved } } catch { /* 없음 */ }
watch(sel, v => localStorage.setItem(props.storageKey, JSON.stringify(v)), { deep: true })

// 개수: 지금 고른 조건을 만족하는 것 중에서 셈(더 고르면 남는 개수)
const counted = computed(() => {
  const m = { tags: new Map<string, number>(), sellers: new Map<string, number>(), actors: new Map<string, number>(), labels: new Map<string, number>() }
  const add = (map: Map<string, number>, k: string) => map.set(k, (map.get(k) || 0) + 1)
  if (props.counts) { for (const k of ['tags', 'sellers', 'actors', 'labels'] as const) for (const [v, c] of props.counts[k] || []) m[k].set(v, c); return m }
  for (const e of props.list || []) {
    if (!facetOk(e, sel.value)) continue
    new Set(e.tags).forEach(t => add(m.tags, t)); new Set(e.actors).forEach(a => add(m.actors, a)); new Set(e.sellers).forEach(x => add(m.sellers, x)); if (e.label) add(m.labels, e.label)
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
const labelItems = computed(() => items('labels'))
const any = computed(() => sel.value.tags.length + sel.value.sellers.length + sel.value.actors.length + sel.value.labels.length > 0)
</script>

<template>
  <div class="facet-bar">
    <div class="filter-grid">
      <div class="filter-col">
        <USelectMenu v-model="sel.tags" :items="tagItems" value-key="value" multiple placeholder="태그" class="w-full" aria-label="태그 필터">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
          <template #default>{{ sel.tags.length ? `태그 ${sel.tags.length}개` : '태그' }}</template>
        </USelectMenu>
        <FavSelect block :kinds="[{ key: 'tag', label: '태그' }]" :favs="favorites ?? []" :on="f => favOn(f as Favorite)" :count="f => favCount(f as Favorite)" @toggle="f => favToggle(f as Favorite)" @remove="f => emit('fav', f.kind as Favorite['kind'], f.name, false)" />
      </div>
      <div class="filter-col">
        <USelectMenu v-model="sel.actors" :items="actorItems" value-key="value" multiple placeholder="출연자" class="w-full" aria-label="출연자 필터">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
          <template #default>{{ sel.actors.length ? `출연자 ${sel.actors.length}명` : '출연자' }}</template>
        </USelectMenu>
        <FavSelect block :kinds="[{ key: 'actor', label: '출연자' }]" :favs="favorites ?? []" :on="f => favOn(f as Favorite)" :count="f => favCount(f as Favorite)" @toggle="f => favToggle(f as Favorite)" @remove="f => emit('fav', f.kind as Favorite['kind'], f.name, false)" />
      </div>
      <div class="filter-col">
        <USelectMenu v-model="sel.labels" :items="labelItems" value-key="value" multiple placeholder="레이블" class="w-full" aria-label="레이블 필터">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
          <template #default>{{ sel.labels.length ? `레이블 ${sel.labels.length}개` : '레이블' }}</template>
        </USelectMenu>
        <FavSelect block :kinds="[{ key: 'label', label: '레이블' }]" :favs="favorites ?? []" :on="f => favOn(f as Favorite)" :count="f => favCount(f as Favorite)" @toggle="f => favToggle(f as Favorite)" @remove="f => emit('fav', f.kind as Favorite['kind'], f.name, false)" />
      </div>
      <div class="filter-col">
        <USelectMenu v-model="sel.sellers" :items="sellerItems" value-key="value" multiple placeholder="판매자" class="w-full" aria-label="판매자 필터">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
          <template #default>{{ sel.sellers.length ? `판매자 ${sel.sellers.length}명` : '판매자' }}</template>
        </USelectMenu>
        <FavSelect block :kinds="[{ key: 'seller', label: '판매자' }]" :favs="favorites ?? []" :on="f => favOn(f as Favorite)" :count="f => favCount(f as Favorite)" @toggle="f => favToggle(f as Favorite)" @remove="f => emit('fav', f.kind as Favorite['kind'], f.name, false)" />
      </div>
      <UButton v-if="any" size="sm" variant="ghost" color="neutral" icon="i-lucide-x" class="justify-self-start" @click="sel = emptyFacet()">필터 해제</UButton>
    </div>
    <div v-if="any" class="facet-chips" aria-label="적용된 필터">
      <span v-for="[k, v] in picked" :key="'s' + k + v" class="chip-pair">
        <UButton size="xs" icon="i-lucide-x" :title="`${KIND_LABEL[k]} 빼기`" @click="unpick(k, v)">{{ KIND_LABEL[k] }}: {{ v }}</UButton>
        <button v-if="favorites && (!favKinds || favKinds.includes(k)) && !isFav(k, v)" type="button" class="chip-heart" :aria-label="`${v} 즐겨찾기`" title="즐겨찾기" @click="emit('fav', k, v, true)">♡</button>
      </span>
    </div>
  </div>
</template>

<style scoped>
.facet-bar{display:grid;gap:6px}
.facet-selects{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.facet-chips{display:flex;gap:4px;flex-wrap:wrap}
.chip-pair{display:inline-flex;align-items:center}
.chip-heart{color:#f43f5e;padding:0 4px;font-size:.95rem;line-height:1;cursor:pointer}
</style>
