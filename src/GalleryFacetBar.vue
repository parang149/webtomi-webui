<script setup lang="ts">
// 라이브러리 Hitomi·E-Hentai 필터(작가·그룹·원작·캐릭터·태그, 고른 것 모두 가진 것), 즐겨찾기 드롭다운, 적용된 필터 칩. FC2 FacetBar와 같은 모양.
import { computed, watch } from 'vue'
import FavSelect from './FavSelect.vue'
import { emptyFilters, type Filters } from './search-filters'
import { FAV_LABEL, favHits, galleryFavs, isGalleryFav, setGalleryFav, type GalleryEntry, type GalleryFav } from './gallery-fav'
const props = defineProps<{ list?: GalleryEntry[]; counts?: Record<keyof Filters, [string, number][]>; storageKey: string }>()
const sel = defineModel<Filters>({ required: true })
const KEYS = ['artist', 'group', 'series', 'character', 'tag'] as const
try { const saved = JSON.parse(localStorage.getItem(props.storageKey) || 'null'); if (saved?.tag) sel.value = { ...emptyFilters(), ...saved } } catch { /* 없음 */ }
watch(sel, v => localStorage.setItem(props.storageKey, JSON.stringify(v)), { deep: true })

const ok = (e: GalleryEntry) => KEYS.every(k => sel.value[k].every(v => e[k].includes(v)))
const counted = computed(() => {
  const m = Object.fromEntries(KEYS.map(k => [k, new Map<string, number>()])) as Record<keyof Filters, Map<string, number>>
  if (props.counts) { for (const k of KEYS) for (const [v, c] of props.counts[k] || []) m[k].set(v, c); return m }
  for (const e of props.list || []) if (ok(e)) for (const k of KEYS) new Set(e[k]).forEach(v => m[k].set(v, (m[k].get(v) || 0) + 1))
  return m
})
const items = computed(() => Object.fromEntries(KEYS.map(k => {
  const map = counted.value[k]
  const list = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, n]) => ({ label: v, value: v, suffix: n.toLocaleString() }))
  for (const v of sel.value[k]) if (!map.has(v)) list.unshift({ label: v, value: v, suffix: '0' })
  return [k, list]
})) as Record<keyof Filters, { label: string; value: string; suffix: string }[]>)
const any = computed(() => KEYS.some(k => sel.value[k].length))
const toggle = (k: keyof Filters, v: string) => { const s = sel.value[k]; sel.value = { ...sel.value, [k]: s.includes(v) ? s.filter(x => x !== v) : [...s, v] } }
const picked = computed(() => KEYS.flatMap(k => sel.value[k].map(v => [k, v] as const)))
const favs = computed(() => galleryFavs.value.filter(f => f.kind !== 'uploader'))
const favOn = (f: { kind: string; name: string }) => f.kind !== 'uploader' && sel.value[f.kind as keyof Filters].includes(f.name)
const favCount = (f: { kind: string; name: string }) => props.counts ? (f.kind === 'uploader' ? 0 : counted.value[f.kind as keyof Filters].get(f.name) ?? 0) : (props.list || []).filter(e => favHits(e, f as GalleryFav)).length
</script>

<template>
  <div class="facet-bar">
    <div class="filter-grid">
      <div v-for="k in KEYS" :key="k" class="filter-col">
        <USelectMenu v-model="sel[k]" :items="items[k]" value-key="value" multiple :placeholder="FAV_LABEL[k]" class="w-full" :aria-label="`${FAV_LABEL[k]} 필터`">
          <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
          <template #default>{{ sel[k].length ? `${FAV_LABEL[k]} ${sel[k].length}개` : FAV_LABEL[k] }}</template>
        </USelectMenu>
        <FavSelect block :kinds="[{ key: k, label: FAV_LABEL[k] }]" :favs="favs" :on="favOn" :count="favCount" @toggle="f => toggle(f.kind as keyof Filters, f.name)" @remove="f => setGalleryFav(f.kind as GalleryFav['kind'], f.name, false)" />
      </div>
      <UButton v-if="any" size="sm" variant="ghost" color="neutral" icon="i-lucide-x" class="justify-self-start" @click="sel = emptyFilters()">필터 해제</UButton>
    </div>
    <div v-if="any" class="facet-chips" aria-label="적용된 필터">
      <span v-for="[k, v] in picked" :key="'s' + k + v" class="chip-pair">
        <UButton size="xs" icon="i-lucide-x" :title="`${FAV_LABEL[k]} 빼기`" @click="toggle(k, v)">{{ FAV_LABEL[k] }}: {{ v }}</UButton>
        <button v-if="!isGalleryFav(k, v)" type="button" class="chip-heart" :aria-label="`${v} 즐겨찾기`" title="즐겨찾기" @click="setGalleryFav(k, v, true)">♡</button>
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
