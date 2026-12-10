<script setup lang="ts">
// 검색(Hitomi·E-Hentai) 즐겨찾기: 종류별 드롭다운(고르면 조건 넣고 빼기, × 해제), 지금 조건에 넣은 이름 중 즐겨찾기 아닌 것은 ♡ 칩으로 추가.
import { computed } from 'vue'
import FavSelect from './FavSelect.vue'
import { FAV_LABEL, galleryFavs, isGalleryFav, setGalleryFav, type FavKind, type GalleryFav } from './gallery-fav'
const props = defineProps<{ applied: GalleryFav[]; on: (f: GalleryFav) => boolean; noUploader?: boolean }>()
const emit = defineEmits<{ toggle: [f: GalleryFav] }>()
const kinds = computed(() => (['artist', 'group', 'series', 'character', 'tag', 'uploader'] as FavKind[]).filter(k => !props.noUploader || k !== 'uploader').map(k => ({ key: k, label: FAV_LABEL[k] })))
const favs = computed(() => galleryFavs.value.filter(f => !props.noUploader || f.kind !== 'uploader'))
const adds = computed(() => props.applied.filter(f => !isGalleryFav(f.kind, f.name)))
</script>

<template>
  <div v-if="favs.length || adds.length" class="fav-row">
    <FavSelect :kinds="kinds" :favs="favs" :on="f => on(f as GalleryFav)" @toggle="f => emit('toggle', f as GalleryFav)" @remove="f => setGalleryFav(f.kind as FavKind, f.name, false)" />
    <div v-if="adds.length" class="fav-adds">
      <UButton v-for="f in adds" :key="'a' + f.kind + f.name" size="xs" variant="outline" color="error" :title="`${FAV_LABEL[f.kind]} 즐겨찾기에 넣기`" @click="setGalleryFav(f.kind, f.name, true)">♡ {{ f.name }}</UButton>
    </div>
  </div>
</template>

<style scoped>
.fav-row{display:grid;gap:6px;padding:6px 0}
.fav-adds{display:flex;gap:4px;flex-wrap:wrap}
</style>
