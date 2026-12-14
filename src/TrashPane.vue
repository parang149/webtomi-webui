<script setup lang="ts">
// 휴지통 화면: 사이트 필터·선택·복원·영구 삭제·비우기(docs/trash-plan.md)
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { fmtSize, purgeTrash, restoreTrash, trashList, type TrashItem } from './trash-client'
import { workThumb } from './code'
import { trashModes, SITE_NAME, type TrashSite } from './trash-client'
import Reader from './Reader.vue'
const toast = useToast()
const items = ref<TrashItem[]>([]), total = ref(0), loading = ref(false), error = ref('')
const site = ref<'all' | TrashItem['site']>('all')
const selecting = ref(false)
const fullPath = ref(new Set<number>())
function togglePath(id: number) { const s = new Set(fullPath.value); if (!s.delete(id)) s.add(id); fullPath.value = s }
const onModes = computed(() => Object.keys(trashModes.value).map(k => SITE_NAME[k as TrashSite]).join(' · '))
const picked = ref(new Set<number>()), busy = ref(false), broken = ref(new Set<number>())
const SITES = [{ value: 'all', label: '전체' }, { value: 'hitomi', label: 'Hitomi' }, { value: 'ehentai', label: 'E-Hentai' }, { value: 'fc2', label: 'FC2' }, { value: 'reddit', label: 'Reddit' }] as const
const LABEL: Record<string, string> = { hitomi: 'Hitomi', ehentai: 'E-Hentai', fc2: 'FC2', reddit: 'Reddit' }
const shown = computed(() => items.value.filter(i => site.value === 'all' || i.site === site.value))
const count = (s: string) => s === 'all' ? items.value.length : items.value.filter(i => i.site === s).length
async function load() {
  loading.value = true; error.value = ''
  try { const v = await trashList(); items.value = v.items; total.value = v.size; picked.value = new Set([...picked.value].filter(id => v.items.some(i => i.id === id))) }
  catch (e) { error.value = e instanceof Error ? e.message : '휴지통을 읽지 못했습니다.' }
  finally { loading.value = false }
}
const onChange = () => void load()
onMounted(() => { void load(); window.addEventListener('hitomi-trash-changed', onChange) })
onUnmounted(() => window.removeEventListener('hitomi-trash-changed', onChange))
function thumb(i: TrashItem) {
  if (i.site === 'hitomi' || i.site === 'ehentai') return `/api/library/${encodeURIComponent((i.extra?.prefix || '') + i.trash)}/pages/0`
  if (i.site === 'fc2') return i.key ? workThumb(i.key) : ''
  return i.extra?.kind === 'video' ? '' : `/api/trash/${i.id}/file`
}
// 휴지통 안에서 열어 보기(기록 안 남김): 만화는 뷰어, FC2·Reddit은 보기 창
const viewing = ref<TrashItem | null>(null)
const isComic = (i: TrashItem) => i.site === 'hitomi' || i.site === 'ehentai'
const isVideo = (i: TrashItem) => i.site === 'fc2' || i.extra?.kind === 'video'
const readerBook = computed(() => viewing.value && isComic(viewing.value) ? { id: (viewing.value.extra?.prefix || '') + viewing.value.trash, title: viewing.value.title, pages: Math.max(1, Number(viewing.value.extra?.pages) || 1) } : null)
const fileUrl = (i: TrashItem) => `/api/trash/${i.id}/file`
async function restoreViewing() { const v = viewing.value; viewing.value = null; if (v) await restore([v.id]) }
function toggle(id: number) { const s = new Set(picked.value); if (!s.delete(id)) s.add(id); picked.value = s }
const date = (ms: number) => new Date(ms).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
async function restore(ids: number[]) {
  busy.value = true
  try { const v = await restoreTrash(ids); toast.add({ title: v.failed.length ? `복원 ${v.restored}개 · 실패 ${v.failed.length}개: ${v.failed[0]!.error}` : `복원 ${v.restored}개`, color: v.failed.length ? 'error' : 'success' }); picked.value = new Set() }
  catch (e) { toast.add({ title: e instanceof Error ? e.message : '복원하지 못했습니다.', color: 'error' }) }
  finally { busy.value = false }
}
async function purge(ids: number[] | 'all') {
  if (await purgeTrash(ids, ids === 'all' ? items.value.length : ids.length)) { picked.value = new Set(); toast.add({ title: '영구 삭제했습니다.', color: 'success' }) }
}
</script>

<template>
  <section class="trash">
    <div class="head">
      <h2 class="text-muted text-sm">{{ items.length }}개 · {{ fmtSize(total) }}</h2>
      <UButton variant="soft" color="neutral" icon="i-lucide-refresh-cw" :loading="loading" @click="load" aria-label="새로고침" />
    </div>
    <p class="text-sm" :class="onModes ? 'text-warning' : 'text-muted'">휴지통 모드: {{ onModes ? `${onModes} 켜짐` : '모두 꺼짐' }} · 켜고 끄기는 라이브러리 각 탭에서. 영구 삭제는 늘 비밀번호.</p>
    <div class="sites"><UButton v-for="s in SITES" :key="s.value" size="sm" color="neutral" :variant="site === s.value ? 'solid' : 'soft'" @click="site = s.value">{{ s.label }} {{ count(s.value) }}</UButton></div>
    <div class="bar">
      <UButton size="sm" color="neutral" :variant="selecting ? 'solid' : 'soft'" icon="i-lucide-list-checks" @click="selecting = !selecting; picked = new Set()">{{ selecting ? `${picked.size}개 선택` : '선택' }}</UButton>
      <template v-if="selecting">
      <UButton size="sm" variant="soft" color="neutral" @click="picked = new Set(shown.map(i => i.id))">전체 선택 ({{ shown.length }})</UButton>
      <UButton size="sm" variant="soft" color="neutral" :disabled="!picked.size" @click="picked = new Set()">해제</UButton>
      <UButton size="sm" color="primary" icon="i-lucide-undo-2" :disabled="!picked.size || busy" @click="restore([...picked])">복원 ({{ picked.size }})</UButton>
      <UButton size="sm" color="error" variant="soft" icon="i-lucide-trash-2" :disabled="!picked.size || busy" @click="purge([...picked])">영구 삭제 ({{ picked.size }})</UButton>
      </template>
      <UButton size="sm" color="error" variant="outline" class="ms-auto" :disabled="!items.length || busy" @click="purge('all')">휴지통 비우기</UButton>
    </div>
    <p v-if="error" class="text-error" role="alert">{{ error }}</p>
    <p v-else-if="!loading && !shown.length" class="empty">휴지통이 비어 있습니다.</p>
    <ul class="grid">
      <li v-for="i in shown" :key="i.id" :class="{ on: picked.has(i.id), sel: selecting }" @click="selecting ? toggle(i.id) : (viewing = i)">
        <div class="pic"><img v-if="thumb(i) && !broken.has(i.id)" :src="thumb(i)" alt="" loading="lazy" @error="broken = new Set([...broken, i.id])" /><video v-else-if="isVideo(i)" :src="`${fileUrl(i)}#t=10`" preload="metadata" muted playsinline /><UIcon v-else name="i-lucide-image" class="size-8 text-muted" /><UIcon v-if="isVideo(i)" name="i-lucide-play" class="play" /></div><span v-if="selecting" class="chk"><UIcon v-if="picked.has(i.id)" name="i-lucide-check" /></span>
        <div class="meta">
          <b class="title">{{ i.title }}</b>
          <span class="text-muted text-xs info">{{ LABEL[i.site] }}{{ i.site === 'reddit' ? (i.extra?.subreddit ? ` · ${i.extra.subreddit}` : '') : i.key ? ` · ${i.key}` : '' }} · {{ fmtSize(i.size) }} · {{ date(i.deletedAt) }}</span>
          <span class="text-muted text-xs path" :class="{ full: fullPath.has(i.id) }" :title="i.orig" @click.stop="togglePath(i.id)">{{ i.orig }}</span>
          <div v-if="!selecting" class="acts" @click.stop><UButton size="xs" variant="soft" color="neutral" icon="i-lucide-eye" @click="viewing = i">{{ isVideo(i) ? '재생' : '보기' }}</UButton><UButton size="xs" variant="soft" color="primary" :disabled="busy" @click="restore([i.id])">복원</UButton><UButton size="xs" variant="ghost" color="error" :disabled="busy" @click="purge([i.id])">영구 삭제</UButton></div>
        </div>
      </li>
    </ul>
    <Reader v-if="readerBook" :key="readerBook.id" :book="readerBook" trash-action="restore" no-record @trash="restoreViewing" @close="viewing = null" @detail="() => {}" />
    <UModal :open="!!viewing && !readerBook" :title="viewing?.title" :ui="{ content: 'sm:max-w-5xl', title: 'pe-10' }" @update:open="v => { if (!v) viewing = null }">
      <template #body><div v-if="viewing" class="view">
        <video v-if="isVideo(viewing)" :src="fileUrl(viewing)" controls autoplay playsinline />
        <img v-else :src="fileUrl(viewing)" alt="" />
        <p class="text-muted text-xs">휴지통 안 파일 · 본 횟수는 기록하지 않습니다. 바로 재생이 안 되는 형식(MKV 등)은 복원한 뒤 보세요.</p>
        <UButton color="primary" icon="i-lucide-undo-2" :disabled="busy" @click="restoreViewing">복원</UButton>
      </div></template>
    </UModal>
  </section>
</template>

<style scoped>
.trash{display:grid;gap:12px}
.head{display:flex;align-items:center;gap:8px}
.head h2{margin:0;flex:1;font-size:20px;font-weight:600}
.sites,.bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.empty{color:var(--ui-text-muted);padding:24px 0;text-align:center}
.grid{list-style:none;margin:0;padding:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
.grid li{position:relative;display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px;padding:8px;border:1px solid var(--ui-border);border-radius:10px;cursor:pointer}
.grid li.on{border-color:var(--ui-primary);background:color-mix(in srgb,var(--ui-primary) 10%,transparent)}
.pic{position:relative;width:96px;height:128px;border-radius:6px;overflow:hidden;background:var(--ui-bg-elevated);display:grid;place-items:center}
.grid li:not(.sel) .pic{cursor:zoom-in}.pic img,.pic video{width:100%;height:100%;object-fit:cover;pointer-events:none}.play{position:absolute;color:#fff;width:32px;height:32px;filter:drop-shadow(0 0 4px #000)}
.view{display:grid;gap:10px;justify-items:center}.view video,.view img{max-width:100%;max-height:70vh;border-radius:8px;background:#000}
.chk{position:absolute;top:12px;left:12px;width:22px;height:22px;border-radius:50%;border:2px solid #fff;background:#0008;display:grid;place-items:center;color:#fff}
.on .chk{background:var(--ui-primary)}
.meta{display:grid;gap:3px;align-content:start;min-width:0}
.title{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.3}
.path{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}.path.full{white-space:normal;overflow-wrap:anywhere}.info,.title{overflow-wrap:anywhere}.grid li{min-width:0;overflow:hidden}.trash{min-width:0;max-width:100%}
.acts{display:flex;gap:6px;margin-top:4px}
</style>
