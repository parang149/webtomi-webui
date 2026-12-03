<script setup lang="ts">
// 라이브러리 Hitomi·E-Hentai 필터(작가·그룹·원작·캐릭터·태그, 고른 것 모두 가진 것)와 즐겨찾기 칩. FC2 FacetBar와 같은 모양.
import { computed, watch } from 'vue'
import { emptyFilters, type Filters } from './search-filters'
import { FAV_LABEL, favHits, galleryFavs, isGalleryFav, setGalleryFav, type GalleryEntry, type GalleryFav } from './gallery-fav'
const props = defineProps<{ list: GalleryEntry[]; storageKey: string }>()
const sel = defineModel<Filters>({ required: true })
const KEYS = ['artist', 'group', 'series', 'character', 'tag'] as const
try { const saved = JSON.parse(localStorage.getItem(props.storageKey) || 'null'); if (saved?.tag) sel.value = { ...emptyFilters(), ...saved } } catch { /* 없음 */ }
watch(sel, v => localStorage.setItem(props.storageKey, JSON.stringify(v)), { deep: true })

const ok = (e: GalleryEntry) => KEYS.every(k => sel.value[k].every(v => e[k].includes(v)))
const counted = computed(() => {
  const m = Object.fromEntries(KEYS.map(k => [k, new Map<string, number>()])) as Record<keyof Filters, Map<string, number>>
  for (const e of props.list) if (ok(e)) for (const k of KEYS) new Set(e[k]).forEach(v => m[k].set(v, (m[k].get(v) || 0) + 1))
  return m
})
const items = computed(() => Object.fromEntries(KEYS.map(k => {
  const map = counted.value[k]
  const list = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, n]) => ({ label: v, value: v, suffix: n.toLocaleString() }))
  for (const v of sel.value[k]) if (!map.has(v)) list.unshift({ label: v, value: v, suffix: '0' })
  return [k, list]
})) as Record<keyof Filters, { label: string; value: string; suffix: string }[]>)
const top = computed(() => items.value.tag.slice(0, 15))
const any = computed(() => KEYS.some(k => sel.value[k].length))
const toggle = (k: keyof Filters, v: string) => { const s = sel.value[k]; sel.value = { ...sel.value, [k]: s.includes(v) ? s.filter(x => x !== v) : [...s, v] } }
const picked = computed(() => KEYS.flatMap(k => sel.value[k].filter(v => k !== 'tag' || !top.value.some(t => t.value === v)).map(v => [k, v] as const)))
// 업로더는 라이브러리 필터 칸이 없어 칩만(누르면 개수만 보임)
const favs = computed(() => galleryFavs.value.filter(f => f.kind !== 'uploader'))
const favOn = (f: GalleryFav) => f.kind !== 'uploader' && sel.value[f.kind].includes(f.name)
const favCount = (f: GalleryFav) => props.list.filter(e => favHits(e, f)).length
</script>

<template>
  <div class="facet-bar">
    <div class="facet-selects">
      <USelectMenu v-for="k in KEYS" :key="k" v-model="sel[k]" :items="items[k]" value-key="value" multiple :placeholder="FAV_LABEL[k]" :class="k === 'tag' ? 'w-44' : 'w-36'" :aria-label="`${FAV_LABEL[k]} 필터`">
        <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
        <template #default>{{ sel[k].length ? `${FAV_LABEL[k]} ${sel[k].length}개` : FAV_LABEL[k] }}</template>
      </USelectMenu>
      <UButton v-if="any" size="sm" variant="ghost" color="neutral" icon="i-lucide-x" @click="sel = emptyFilters()">필터 해제</UButton>
    </div>
    <div v-if="favs.length" class="facet-chips" aria-label="즐겨찾기">
      <span v-for="f in favs" :key="f.kind + f.name" class="chip-pair">
        <UButton size="xs" :variant="favOn(f) ? 'solid' : 'soft'" :color="favOn(f) ? 'primary' : 'error'" :title="FAV_LABEL[f.kind]" @click="f.kind !== 'uploader' && toggle(f.kind, f.name)">♥ {{ f.name }} <span class="opacity-70 tabular-nums">{{ favCount(f) }}</span></UButton>
        <button type="button" class="chip-heart" :aria-label="`${f.name} 즐겨찾기 해제`" title="즐겨찾기 해제" @click="setGalleryFav(f.kind, f.name, false)">×</button>
      </span>
    </div>
    <div v-if="top.length || any" class="facet-chips">
      <span v-for="[k, v] in picked" :key="'s' + k + v" class="chip-pair">
        <UButton size="xs" icon="i-lucide-x" :title="FAV_LABEL[k]" @click="toggle(k, v)">{{ v }}</UButton>
        <button v-if="!isGalleryFav(k, v)" type="button" class="chip-heart" :aria-label="`${v} 즐겨찾기`" title="즐겨찾기" @click="setGalleryFav(k, v, true)">♡</button>
      </span>
      <span v-for="t in top" :key="t.value" class="chip-pair">
        <UButton size="xs" :variant="sel.tag.includes(t.value) ? 'solid' : 'soft'" :color="sel.tag.includes(t.value) ? 'primary' : 'neutral'" @click="toggle('tag', t.value)">{{ t.label }} <span class="opacity-70 tabular-nums">{{ t.suffix }}</span></UButton>
        <button v-if="sel.tag.includes(t.value) && !isGalleryFav('tag', t.value)" type="button" class="chip-heart" :aria-label="`${t.value} 즐겨찾기`" title="즐겨찾기" @click="setGalleryFav('tag', t.value, true)">♡</button>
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
