<script setup lang="ts">
// 검색(Hitomi·E-Hentai) 즐겨찾기 칩 줄: ♥ 칩 누르면 조건 넣고 빼기(toggle), × 해제, 지금 조건에 넣은 이름 옆 ♡로 추가.
import { computed } from 'vue'
import { FAV_LABEL, galleryFavs, isGalleryFav, setGalleryFav, type GalleryFav } from './gallery-fav'
const props = defineProps<{ applied: GalleryFav[]; on: (f: GalleryFav) => boolean; noUploader?: boolean }>()
const emit = defineEmits<{ toggle: [f: GalleryFav] }>()
const favs = computed(() => galleryFavs.value.filter(f => !props.noUploader || f.kind !== 'uploader'))
const adds = computed(() => props.applied.filter(f => !isGalleryFav(f.kind, f.name)))
</script>

<template>
  <div v-if="favs.length || adds.length" class="fav-chips" aria-label="즐겨찾기">
    <span v-for="f in favs" :key="f.kind + f.name" class="chip-pair">
      <UButton size="xs" :variant="on(f) ? 'solid' : 'soft'" :color="on(f) ? 'primary' : 'error'" :title="`${FAV_LABEL[f.kind]} · 누르면 조건에 넣고 빼기`" @click="emit('toggle', f)">♥ {{ f.name }}</UButton>
      <button type="button" class="chip-heart" :aria-label="`${f.name} 즐겨찾기 해제`" title="즐겨찾기 해제" @click="setGalleryFav(f.kind, f.name, false)">×</button>
    </span>
    <UButton v-for="f in adds" :key="'a' + f.kind + f.name" size="xs" variant="outline" color="error" :title="`${FAV_LABEL[f.kind]} 즐겨찾기에 넣기`" @click="setGalleryFav(f.kind, f.name, true)">♡ {{ f.name }}</UButton>
  </div>
</template>

<style scoped>
.fav-chips{display:flex;gap:4px;flex-wrap:wrap;padding:6px 0}
.chip-pair{display:inline-flex;align-items:center}
.chip-heart{color:#f43f5e;padding:0 4px;font-size:.95rem;line-height:1;cursor:pointer}
</style>
