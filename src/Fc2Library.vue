<script setup lang="ts">
// 라이브러리 › FC2 (docs/fc2-files-plan.md): 스캔한 영상 파일을 품번별로. 재생은 다음 단계.
import { computed, onMounted, ref, watch } from 'vue'
import type { Fc2Info } from './code'
import ViewToggle from './ViewToggle.vue'
import ItemEditor from './ItemEditor.vue'
import FacetBar, { emptyFacet, facetOf, facetOk, type Facet } from './FacetBar.vue'
import { codeFields } from './code'
import { editTaps } from './vault-client'
import { defineAsyncComponent } from 'vue'
const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue')) // 플레이어는 재생할 때만 불러옴

type File = { id: number; root: string; path: string; code: string | null; size: number; mtime: number; ext?: string | null; vcodec?: string | null; vtag?: string | null; acodec?: string | null; width?: number | null; height?: number | null; duration?: number | null }
const CODEC: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' }
// 세로 4K 등 높이 2304 넘는 H.264는 iPhone이 제대로 못 풂(2026-12 확인, HEVC로 바꾸면 됨)
const iphoneBad = (f: File) => f.vcodec === 'h264' && (f.height ?? 0) > 2304
const fmt = (f: File) => [f.ext?.toUpperCase(), f.vcodec ? CODEC[f.vcodec] || f.vcodec.toUpperCase() : '', f.width ? `${f.width}×${f.height}` : '', f.duration ? `${Math.round(f.duration / 60)}분` : ''].filter(Boolean).join(' · ')
type Info = { fc2: Fc2Info | null; thumb: string | null; title: string | null; item?: any }
type Group = { key: string; code: string | null; files: File[]; info?: Info; size: number; mtime: number; title: string; thumb: string; text: string }

const files = ref<File[]>([])
const info = ref<Record<string, Info>>({})
const watch_ = ref<Record<string, { count: number; last: number }>>({})
const loading = ref(false)
const error = ref('')
const q = ref('')
const root = ref('all')
const kind = ref<string>('all')
const limit = ref(60)
const detail = ref<Group>()
const playing = ref<File>()
const playingKey = ref('')
const editorOpen = ref(false)
const saving = ref(false)
async function saveItem(fields: Record<string, any>) {
  const it = detail.value?.info?.item
  if (!it || !Object.keys(fields).length) { editorOpen.value = false; return }
  const out: Record<string, any> = { ...fields }
  delete out.codeManual
  if ('title' in fields || 'codeManual' in fields) Object.assign(out, codeFields(fields.title ?? it.title, 'codeManual' in fields ? fields.codeManual || '' : it.codeManual || ''))
  if ('codeManual' in fields && !confirm('품번을 바꾸면 같은 품번 항목이 있을 때 하나로 합쳐집니다. 저장할까요?')) return
  if (fields.status === 'done' && it.status !== 'done') out.completedAt = Date.now()
  saving.value = true
  try { await editTaps(it.id, out as any); editorOpen.value = false; detail.value = undefined; await load() }
  catch (e) { toast.add({ title: '저장하지 못했습니다', description: String(e instanceof Error ? e.message : e), color: 'error' }) }
  finally { saving.value = false }
}
// 상세의 재생 버튼: 파일 이름 끝 번호(_1 -1 cd1 (1) ' 1')로 1·2…, 번호 없는 파일은 이름순으로 남은 번호
function parts(g: Group): { label: string; file: File }[] {
  const num = (f: File) => { const m = /(?:[_\- ]|cd|\()0*(\d{1,2})\)?$/i.exec(name(f.path).replace(/\.[^.]+$/, '')); return m ? Number(m[1]) : null }
  const withNum = g.files.map(f => ({ f, n: num(f) }))
  const used = new Set(withNum.map(x => x.n).filter(n => n != null))
  let next = 1
  for (const x of withNum.filter(x => x.n == null).sort((a, b) => a.f.path.localeCompare(b.f.path))) { while (used.has(next)) next++; x.n = next; used.add(next) }
  return withNum.sort((a, b) => a.n! - b.n! || a.f.path.localeCompare(b.f.path)).map(x => ({ label: String(x.n), file: x.f }))
}
function play(g: Group, f: File) { playing.value = f; playingKey.value = g.key }
// 10초 이상 재생되면 본 횟수 +1(서버), 화면에도 바로 반영
async function onWatched() {
  const key = playingKey.value
  const r = await fetch('/api/fc2/watched', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
  if (r.ok) watch_.value = { ...watch_.value, [key]: await r.json() }
}
const layout = ref<'grid' | 'list'>(localStorage.getItem('fc2-layout') === 'grid' ? 'grid' : 'list')
watch(layout, v => localStorage.setItem('fc2-layout', v))
const toast = useToast()
const fc2db = (c: string) => `https://fc2db.net/work/${c}/`
const fc2page = (c: string) => `https://adult.contents.fc2.com/article/${c}/`
// HTTP(LAN)에선 clipboard API가 없어 임시 입력칸으로 복사. 메뉴가 닫히며 포커스를 가져가므로 한 틱 뒤에, 열린 창(dialog) 안에 붙여서
function copy(text: string, what: string) {
  setTimeout(async () => {
    let ok = false
    try { await navigator.clipboard.writeText(text); ok = true } catch {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
      ;(document.querySelector('[role=dialog]') || document.body).append(t); t.focus(); t.select(); t.setSelectionRange(0, text.length)
      try { ok = document.execCommand('copy') } catch { ok = false }
      t.remove()
    }
    toast.add(ok ? { title: `${what} 복사함`, description: text, duration: 1500 } : { title: '복사하지 못했습니다', description: text, color: 'error' })
  }, 50)
}
function menu(g: Group) {
  const items: any[] = [{ label: '재생', icon: 'i-lucide-play', onSelect: () => play(g, g.files[0]) }, { label: '상세 보기', icon: 'i-lucide-info', onSelect: () => { detail.value = g } }]
  if (g.code) items.push({ label: 'FC2DB에서 열기', icon: 'i-lucide-external-link', to: fc2db(g.code), target: '_blank' }, { label: 'FC2에서 열기', icon: 'i-lucide-external-link', to: fc2page(g.code), target: '_blank' }, { label: '품번 복사', icon: 'i-lucide-copy', onSelect: () => copy(g.code!, '품번') })
  return items
}
const facet = ref<Facet>(emptyFacet())
// 상세에서 태그·판매자·출연자를 누르면 필터에 추가
function addFacet(key: keyof Facet, name: string) { detail.value = undefined; if (!facet.value[key].includes(name)) facet.value = { ...facet.value, [key]: [...facet.value[key], name] } }
const rows = computed(() => {
  const f = detail.value?.info?.fc2
  if (!f || f.hold) return []
  return ([['판매일', f.date], ['수록 시간', f.duration], ['모자이크', f.mosaic], ['판매원 품번', (f.makerCodes || []).map(m => m.site ? `${m.code} (${m.site})` : m.code).join(', ')]] as [string, string | null | undefined][]).filter(r => r[1])
})

const name = (p: string) => p.split('/').pop() || p
const size = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
const day = (ms: number) => new Date(ms).toLocaleDateString()

async function load() {
  loading.value = true; error.value = ''
  try {
    const r = await fetch('/api/fc2/library')
    if (!r.ok) throw new Error('불러오지 못했습니다.')
    const d = await r.json()
    files.value = d.files; info.value = d.info; watch_.value = d.watch || {}
  } catch (e) { error.value = e instanceof Error ? e.message : '불러오지 못했습니다.' }
  finally { loading.value = false }
}
onMounted(load)

const groups = computed<Group[]>(() => {
  const map = new Map<string, Group>()
  for (const f of files.value) {
    const key = f.code ?? `${f.root}/${f.path}`
    let g = map.get(key)
    if (!g) {
      const i = f.code ? info.value[f.code] : undefined
      const fc2 = i?.fc2 && !i.fc2.hold ? i.fc2 : null
      g = { key, code: f.code, files: [], info: i, size: 0, mtime: 0, title: fc2?.title || (i?.title && i.title !== f.code ? i.title : '') || name(f.path), thumb: fc2?.thumb || i?.thumb || '', text: '' }
      g.text = [g.title, f.code, fc2?.seller?.name, ...(fc2?.actors || []).map(a => a.name), ...(fc2?.tags || [])].filter(Boolean).join('\n').toLowerCase()
      map.set(key, g)
    }
    g.files.push(f); g.size += f.size; g.mtime = Math.max(g.mtime, f.mtime)
    g.text += '\n' + f.path.toLowerCase()
  }
  return [...map.values()].sort((a, b) => b.mtime - a.mtime)
})
const roots = computed(() => [{ value: 'all', label: '전체 폴더' }, ...[...new Set(files.value.map(f => f.root))].map(r => ({ value: r, label: r }))])
const KIND_TEST: Record<string, (f: File) => boolean> = { h264: f => f.vcodec === 'h264', hevc: f => f.vcodec === 'hevc', av1: f => f.vcodec === 'av1', mp4: f => f.ext === 'mp4', mkv: f => f.ext === 'mkv', iphone: iphoneBad, noprobe: f => !f.vcodec }
const KIND_LABELS: [string, string][] = [['h264', 'H.264'], ['hevc', 'HEVC'], ['av1', 'AV1'], ['mp4', 'MP4'], ['mkv', 'MKV'], ['iphone', 'iPhone 재생 주의'], ['noprobe', '코덱 정보 없음']]
const counts = computed(() => ({ all: groups.value.length, coded: groups.value.filter(g => g.code).length, nocode: groups.value.filter(g => !g.code).length, noinfo: groups.value.filter(g => g.code && !g.info?.fc2).length, seen: groups.value.filter(g => watch_.value[g.key]).length, unseen: groups.value.filter(g => !watch_.value[g.key]).length,
  ...Object.fromEntries(Object.entries(KIND_TEST).map(([k, t]) => [k, groups.value.filter(g => g.files.some(t)).length])) } as Record<string, number>))
const kinds = computed(() => [
  { value: 'all', label: '전체', n: counts.value.all }, { value: 'coded', label: '품번 있음', n: counts.value.coded },
  { value: 'nocode', label: '품번 없음', n: counts.value.nocode }, { value: 'noinfo', label: 'FC2 정보 없음', n: counts.value.noinfo },
  { value: 'seen', label: '본 것', n: counts.value.seen }, { value: 'unseen', label: '안 본 것', n: counts.value.unseen },
  ...KIND_LABELS.map(([value, label]) => ({ value, label, n: counts.value[value] })),
].map(k => ({ value: k.value, label: k.label, suffix: k.n.toLocaleString() })))
const visible = computed(() => base.value.filter(g => facetOk(facetOf(g.info?.fc2), facet.value)))
const facetList = computed(() => base.value.map(g => facetOf(g.info?.fc2)))
const base = computed(() => {
  const s = q.value.trim().toLowerCase()
  return groups.value.filter(g => (root.value === 'all' || g.files.some(f => f.root === root.value))
    && (kind.value === 'all' || (kind.value === 'coded' ? !!g.code : kind.value === 'nocode' ? !g.code : kind.value === 'seen' ? !!watch_.value[g.key] : kind.value === 'unseen' ? !watch_.value[g.key] : KIND_TEST[kind.value] ? g.files.some(KIND_TEST[kind.value]) : !!g.code && !g.info?.fc2))
    && (!s || g.text.includes(s)))
})
watch([q, root, kind, facet], () => { limit.value = 60 })
</script>

<template>
  <section class="fc2-library" aria-label="FC2 영상">
    <div class="fc2-bar">
      <UInput v-model="q" type="search" placeholder="제목·품번·출연자·판매자·태그·파일명" class="flex-1 min-w-48" aria-label="FC2 검색" />
      <USelect v-model="root" :items="roots" class="w-36" aria-label="폴더" />
      <USelect v-model="kind" :items="kinds" class="w-40" aria-label="종류">
        <template #item-trailing="{ item }"><span class="text-xs text-muted tabular-nums">{{ (item as any).suffix }}</span></template>
      </USelect>
      <UButton variant="soft" color="neutral" icon="i-lucide-refresh-cw" :loading="loading" @click="load">새로고침</UButton>
      <ViewToggle v-model="layout" label="FC2 보기 방식" />
    </div>
    <FacetBar v-model="facet" :list="facetList" storage-key="fc2-facet" />
    <p class="auth-help">{{ visible.length.toLocaleString() }}개 · 파일 {{ files.length.toLocaleString() }}개 · 폴더 설정과 스캔은 설정 › 라이브러리 › FC2 영상 폴더</p>
    <p v-if="error" role="alert" class="auth-help">{{ error }}</p>
    <p v-else-if="!loading && !files.length" class="empty">스캔한 FC2 파일이 없습니다. 설정 › 라이브러리에서 폴더를 추가하고 스캔하세요.</p>
    <ul :class="layout === 'grid' ? 'fc2-grid' : 'fc2-list'">
      <li v-for="g in visible.slice(0, limit)" :key="g.key" class="fc2-item">
        <div class="fc2-row">
          <button type="button" class="fc2-open" @click="detail = g">
            <img v-if="g.thumb" :src="g.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" />
            <span v-else class="no-thumb" aria-hidden="true">FC2</span>
            <span class="fc2-text">
              <b><UIcon v-if="watch_[g.key]" name="i-lucide-check-check" class="seen" :title="`${watch_[g.key].count}회 봄`" />{{ g.title }}</b>
              <small>
                <template v-if="g.code">FC2-PPV-{{ g.code }}</template><UBadge v-else color="warning" variant="subtle" size="sm">품번 없음</UBadge>
                · {{ g.files[0].root }}<template v-if="g.files.length > 1"> · 파일 {{ g.files.length }}개</template> · {{ size(g.size) }} · {{ day(g.mtime) }}<template v-if="watch_[g.key]"> · {{ watch_[g.key].count }}회 봄</template>
              </small>
              <small v-if="g.files[0].vcodec">{{ fmt(g.files[0]) }}<UBadge v-if="g.files.some(iphoneBad)" color="warning" variant="subtle" size="sm" class="ml-1">iPhone 주의</UBadge>
                <template v-if="g.info?.fc2?.seller"> · {{ g.info.fc2.seller.name }}</template>
              </small>
              <small v-if="g.info?.fc2?.tags?.length" class="tags">{{ g.info.fc2.tags.slice(0, 6).join(' · ') }}</small>
            </span>
          </button>
          <UDropdownMenu :items="menu(g)" :content="{ align: 'end' }">
            <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" aria-label="항목 메뉴" class="fc2-menu" />
          </UDropdownMenu>
        </div>
      </li>
    </ul>
    <UButton v-if="visible.length > limit" variant="soft" color="neutral" block @click="limit += 60">더 보기 ({{ (visible.length - limit).toLocaleString() }}개 남음)</UButton>
    <UModal :open="!!detail" :title="detail?.title" @update:open="v => { if (!v) detail = undefined }">
      <template #body>
        <div v-if="detail" class="fc2-detail">
          <img v-if="detail.thumb" :src="detail.thumb" alt="" referrerpolicy="no-referrer" />
          <div class="play-row">
            <UButton v-if="detail.files.length === 1" icon="i-lucide-play" @click="play(detail, detail.files[0])">재생</UButton>
            <template v-else><span class="text-muted">재생</span><UButton v-for="p in parts(detail)" :key="p.file.id" icon="i-lucide-play" :title="name(p.file.path)" @click="play(detail, p.file)">{{ p.label }}</UButton></template>
          </div>
          <dl>
            <template v-if="detail.code"><dt>품번</dt><dd>FC2-PPV-{{ detail.code }} <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-copy" aria-label="품번 복사" @click="copy(detail.code, '품번')" /></dd></template>
            <template v-if="watch_[detail.key]"><dt>본 횟수</dt><dd>{{ watch_[detail.key].count }}회 · 마지막 {{ new Date(watch_[detail.key].last).toLocaleString() }}</dd></template>
            <template v-else><dt>본 횟수</dt><dd>안 봄</dd></template>
            <template v-for="r in rows" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></template>
            <template v-if="detail.info?.fc2?.seller"><dt>판매자</dt><dd><UButton size="xs" variant="link" @click="addFacet('sellers', detail.info.fc2.seller.name)">{{ detail.info.fc2.seller.name }}</UButton></dd></template>
            <template v-if="detail.info?.fc2?.actors?.length"><dt>출연자</dt><dd><UButton v-for="a in detail.info.fc2.actors" :key="a.name" size="xs" variant="link" @click="addFacet('actors', a.name)">{{ a.name }}</UButton></dd></template>
            <template v-if="detail.info?.fc2?.tags?.length"><dt>태그</dt><dd class="tag-list"><UButton v-for="t in detail.info.fc2.tags" :key="t" size="xs" variant="soft" color="neutral" @click="addFacet('tags', t)">{{ t }}</UButton></dd></template>
            <template v-if="detail.info?.fc2?.hold"><dt>FC2 정보</dt><dd>보류 (fc2db·FC2 모두 없음)</dd></template>
            <template v-else-if="detail.code && !detail.info?.fc2"><dt>FC2 정보</dt><dd>아직 수집 안 함 (확장 FC2 정보 수집)</dd></template>
            <template v-if="detail.code"><dt>주소</dt><dd><a :href="fc2db(detail.code)" target="_blank" rel="noreferrer noopener">FC2DB</a> · <a :href="fc2page(detail.code)" target="_blank" rel="noreferrer noopener">FC2</a></dd></template>
            <dt>파일</dt><dd><div v-for="f in detail.files" :key="f.root + f.path" class="file-line"><span class="text-muted">{{ f.root }}</span> {{ f.path }} · {{ size(f.size) }} · {{ day(f.mtime) }}<template v-if="f.vcodec"> · {{ fmt(f) }}</template><UBadge v-if="iphoneBad(f)" color="warning" variant="subtle" size="sm" class="ml-1">iPhone 재생 주의(HEVC 변환 필요)</UBadge></div></dd>
          </dl>
          <UButton v-if="detail.info?.item" icon="i-lucide-pencil" variant="soft" class="justify-self-start" @click="editorOpen = true">편집</UButton>
        </div>
      </template>
    </UModal>
    <ItemEditor v-model:open="editorOpen" :item="detail?.info?.item || null" :busy="saving" @save="saveItem" />
    <UModal :open="!!playing" :title="playing ? name(playing.path) : ''" :ui="{ content: 'sm:max-w-5xl' }" @update:open="v => { if (!v) playing = undefined }">
      <template #body><Fc2Player v-if="playing" :id="playing.id" :name="name(playing.path)" @watched="onWatched" /></template>
    </UModal>
  </section>
</template>

<style scoped>
.fc2-library{display:grid;gap:10px}
.fc2-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fc2-list,.fc2-grid{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.fc2-grid{grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.fc2-row{display:flex;gap:4px;padding:6px;border-radius:10px;background:var(--ui-bg-elevated);align-items:center;position:relative}
.fc2-open{display:flex;gap:10px;flex:1;min-width:0;text-align:left;align-items:center}
.fc2-grid .fc2-row{padding:0;overflow:hidden;align-items:stretch}
.fc2-grid .fc2-open{flex-direction:column;align-items:stretch;gap:6px;padding-bottom:8px}
.fc2-grid .fc2-open img,.fc2-grid .no-thumb{width:100%;height:auto;aspect-ratio:16/9;border-radius:0}
.fc2-grid .fc2-text{padding:0 8px}
.fc2-grid .fc2-text b{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.fc2-grid .fc2-menu{position:absolute;top:4px;right:4px;background:rgb(0 0 0 / .55)}
.fc2-detail{display:grid;gap:10px}
.fc2-detail img{width:100%;border-radius:8px}
.fc2-detail dl{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:.9rem}
.fc2-detail dt{color:var(--ui-text-muted)}
.fc2-detail dd{margin:0;word-break:break-all}
.tag-list{display:flex;flex-wrap:wrap;gap:4px}
.file-line{font-size:.85rem}
.play-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.seen{color:var(--ui-text-muted);margin-right:4px;vertical-align:-2px}
.fc2-row img,.no-thumb{width:96px;height:54px;object-fit:cover;border-radius:6px;flex:none;background:var(--ui-bg-accented);display:grid;place-items:center;font-size:.75rem;color:var(--ui-text-muted)}
.fc2-text{display:grid;gap:2px;min-width:0}
.fc2-text b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc2-text small{color:var(--ui-text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
