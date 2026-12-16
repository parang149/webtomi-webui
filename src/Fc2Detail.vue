<script setup lang="ts">
// FC2 작품 상세창(docs/fc2-detail-split-plan.md): 라이브러리·DB 보기·설정 › DB 배우 탭 공용. 재생 창·편집 창 포함
import { coalesce, onLive } from './live'
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { codeFields, urlTitleOf, fmtDuration, ppThumb, srcOf, SRC_COLOR, tagSrc } from './code'
import ItemEditor from './ItemEditor.vue'
import StarRating from './StarRating.vue'
import { actorOf } from './actors'
import { buildSuggest } from './suggest'
import { editTaps } from './vault-client'
import { keyStep } from './swipe-nav'
import { useSwipeFollow } from './swipe-follow'
import { useBackGuard } from './back-guard'
import BackConfirm from './BackConfirm.vue'
import DeleteConfirm from './DeleteConfirm.vue'
import { copyText, fname as name, refetchOne, shownTitle, type File, type Group, type Watch } from './fc2-groups'
import type { Facet } from './FacetBar.vue'
import { sendToTrash } from './trash-client'
const Fc2Player = defineAsyncComponent(() => import('./Fc2Player.vue')) // 플레이어는 재생할 때만 불러옴

// nav: 목록 안 차례(있으면 ‹ ›·←→·스와이프), filterable: 판매자·태그 누르면 필터(없으면 복사)
const props = defineProps<{ group?: Group; views: Watch; nav?: { index: number; total: number } | null; filterable?: boolean; items?: any[]; thumbSrc?: (u: string) => string; trashable?: boolean }>()
const emit = defineEmits<{ close: []; step: [d: number]; filter: [key: keyof Facet, name: string]; actor: [id: number]; changed: [quiet?: boolean]; watched: [key: string, w: { count: number; last: number }] }>()
const g = computed(() => props.group)
const { backAsk, backLeave, backStay } = useBackGuard(() => !!g.value, () => emit('close'))
const toast = useToast()
const mobile = ref(window.matchMedia('(max-width: 639px)').matches)

const CODEC: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' }
// 세로 4K 등 높이 2304 넘는 H.264는 iPhone이 제대로 못 풂(2026-12 확인, HEVC로 바꾸면 됨)
const iphoneBad = (f: File) => f.vcodec === 'h264' && (f.height ?? 0) > 2304
const fmt = (f: File) => [f.ext?.toUpperCase(), f.vcodec ? CODEC[f.vcodec] || f.vcodec.toUpperCase() : '', f.width ? `${f.width}×${f.height}` : '', f.fps ? `${+f.fps.toFixed(2)}fps` : '', f.duration ? `${Math.round(f.duration / 60)}분` : ''].filter(Boolean).join(' · ')
const size = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
const day = (ms: number) => new Date(ms).toLocaleDateString()
const codeLabel = (x: Group) => x.site === 'fc2' ? `FC2-PPV-${x.code}` : x.code || ''
const fc2db = (c: string) => `https://fc2db.net/work/${c}/`
const fc2page = (c: string) => `https://adult.contents.fc2.com/article/${c}/`
const ppPage = (c: string) => `https://paipancon.com/fc2daily/detail/FC2-PPV-${c}`
const copy = (text: string, what: string) => copyText(text, what, toast)
const srcToast = (x: Group, field: 'actors' | 'tags' | 'seller', n: string) => toast.add({ title: n, description: srcOf(x.info?.fc2, field, n)?.title || '출처 기록 없음' })
/** 상세 이름 버튼 모양: 출처 하나면 그 색(soft), 여럿·기록 없음은 기본(link 또는 base), 직접 넣음은 회색 테두리. 마우스 올리면 출처 */
const sb = (x: Group, field: 'actors' | 'tags' | 'seller', n: string, base: 'soft' | 'link' = 'link') => { const s = srcOf(x.info?.fc2, field, n); return s ? { color: s.color as any, variant: s.variant, title: s.title } : { color: 'neutral' as const, variant: base } }
const dots = (x: Group, field: 'actors' | 'tags' | 'seller', n: string) => srcOf(x.info?.fc2, field, n)?.dots || []
// 태그 칸 하나(docs/tags-unify-plan.md): 항목 tags(supjav 표시 뺌) + 옛 칸이 남아 있으면 합침
const tagsOf = (x: Group): string[] => [...new Set<string>((x.info?.item?.tags || []))]
const tb = (x: Group, t: string) => { const s = tagSrc(x.info?.item, t); return s ? { color: s.color as any, variant: s.variant, title: s.title } : { color: 'neutral' as const, variant: 'soft' as const } }
const rows = computed(() => {
  const f = g.value?.info?.fc2
  if (!f || f.hold) return []
  return ([['판매일', f.date], ['수록 시간', fmtDuration(f.duration)], ['모자이크', f.mosaic], ['판매원 품번', (f.makerCodes || []).map(m => m.site ? `${m.code} (${m.site})` : m.code).join(', ')]] as [string, string | null | undefined][]).filter(r => r[1])
})
// 판매자·태그·레이블: 목록이면 필터에 넣고, 아니면(배우 탭) 이름 복사
function pick(key: keyof Facet, n: string) { if (props.filterable) emit('filter', key, n); else copy(n, '이름') }
const aLabel = (n: string) => { const a = actorOf(n); return { name: a && !a.ignored && !a.members?.length ? a.name : n, orig: a && a.name !== n ? n : '', warn: !!a && a.warn && !a.ok && !a.ignored && !a.members?.length } }
function openActor(n: string) { const a = actorOf(n); if (a) emit('actor', a.id); else toast.add({ title: '배우 DB에 아직 없습니다. 잠시 뒤 다시 누르세요.' }) }
// 보관함 항목의 supjav 주소(대표 주소 + 다른 주소)
function supjavUrls(x: Group): string[] {
  const it = x.info?.item
  return [...new Set([it?.url, ...(Array.isArray(it?.urls) ? it.urls : [])])].filter((u): u is string => typeof u === 'string' && /^https:\/\/supjav\.com\//.test(u))
}
// 상세의 재생 버튼: 파일 이름 끝 번호(_1 -1 cd1 (1) ' 1')로 1·2…, 번호 없는 파일은 이름순으로 남은 번호
function parts(x: Group): { label: string; file: File }[] {
  const num = (f: File) => { const m = /(?:[_\- ]|cd|\()0*(\d{1,2})\)?$/i.exec(name(f.path).replace(/\.[^.]+$/, '')); return m ? Number(m[1]) : null }
  const withNum = x.files.map(f => ({ f, n: num(f) }))
  const used = new Set(withNum.map(y => y.n).filter(n => n != null))
  let next = 1
  for (const y of withNum.filter(y => y.n == null).sort((a, b) => a.f.path.localeCompare(b.f.path))) { while (used.has(next)) next++; y.n = next; used.add(next) }
  return withNum.sort((a, b) => a.n! - b.n! || a.f.path.localeCompare(b.f.path)).map(y => ({ label: String(y.n), file: y.f }))
}

// 별점: 누르면 바로 저장(실패하면 되돌림)
const ratingOf = (x?: Group) => (x?.info?.item?.rating ?? null) as number | null
async function rate(x: Group | undefined, v: number | null) {
  const it = x?.info?.item
  if (!it) return
  const old = it.rating ?? null
  it.rating = v
  try { await editTaps(it.id, { rating: v }) }
  catch (e) { it.rating = old; toast.add({ title: '별점을 저장하지 못했습니다', description: String(e instanceof Error ? e.message : e), color: 'error' }) }
}

// 재생 창: 목록 ⋮ 메뉴에서도 열 수 있게 play를 밖으로
const playing = ref<File>()
const playingGroup = ref<Group>()
function play(x: Group, f: File) { playing.value = f; playingGroup.value = x }
// 휴지통으로(docs/trash-plan.md): 작품 전체 또는 파일 하나. 다 옮기면 상세창 닫음
async function trashFiles(x: Group, files: File[]) {
  const what = files.length === x.files.length ? `「${x.code ? (x.site === 'fc2' || !x.site ? `FC2-PPV-${x.code}` : x.code) : name(files[0]!.path)}」 파일 ${files.length}개` : `「${name(files[0]!.path)}」`
  if (!await sendToTrash(files.map(f => ({ site: 'fc2' as const, file: f.id })), what, 'fc2')) return
  if (playing.value && files.some(f => f.id === playing.value!.id)) playing.value = undefined
  emit('changed')
  if (files.length === x.files.length) emit('close')
}
defineExpose({ play })
// 10초 이상 재생되면 본 횟수 +1(서버), 화면에도 바로 반영
async function onWatched() {
  const key = playingGroup.value?.key; if (!key) return
  const r = await fetch('/api/fc2/watched', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
  if (r.ok) emit('watched', key, await r.json())
}

// 편집
const editorOpen = ref(false)
const saving = ref(false)
const suggest = computed(() => editorOpen.value && props.items ? buildSuggest(props.items) : null)
async function saveItem(fields: Record<string, any>) {
  const it = g.value?.info?.item
  if (!it || !Object.keys(fields).length) { editorOpen.value = false; return }
  const out: Record<string, any> = { ...fields }
  delete out.codeManual
  if ('codeManual' in fields) Object.assign(out, codeFields(urlTitleOf(it) || it.title || '', 'codeManual' in fields ? fields.codeManual || '' : it.codeManual || '', it.url || '', 'codeManual' in fields ? '' : it.code || ''))
  if ('codeManual' in fields && !confirm('품번을 바꾸면 같은 품번 항목이 있을 때 하나로 합쳐집니다. 저장할까요?')) return
  if (fields.status === 'done' && it.status !== 'done') out.completedAt = Date.now()
  saving.value = true
  try { await editTaps(it.id, out as any); if ('codeManual' in fields) await setFileCode(fields.codeManual || null, false); editorOpen.value = false; emit('changed', true) }
  catch (e) { toast.add({ title: '저장하지 못했습니다', description: String(e instanceof Error ? e.message : e), color: 'error' }) }
  finally { saving.value = false }
}

// 파일 품번 직접 지정(docs/file-code-plan.md): 그 작품 파일 전부. 편집 창 품번을 바꿔도 같이(파일과 연결이 안 끊기게)
async function setFileCode(code: string | null, notify = true) {
  const x = g.value; if (!x?.files.length) return
  const r = await fetch('/api/fc2/files/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: x.files.map(f => f.id), code }) }).catch(() => null)
  const j = await r?.json().catch(() => null)
  if (!r?.ok) { toast.add({ title: '품번을 저장하지 못했습니다', description: j?.error || '', color: 'error' }); return }
  if (notify) { toast.add({ title: code ? `품번 ${j?.code} 넣음` : '품번 직접 지정 해제', description: code ? '작품 정보를 가져오는 중입니다. 잠시 뒤 다시 열어 보세요.' : '', duration: 4000 }); emit('changed', true) }
}
// 품번 없는 작품 등록: 품번 = 파일 이름, 정보 가져오기 안 함, 썸네일 = 영상 20% 장면 → 편집 창 열기
const regBusy = ref(false); let wantEdit = false
async function register() {
  const x = g.value; if (!x?.files.length || regBusy.value) return
  regBusy.value = true
  const r = await fetch('/api/fc2/files/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: x.files.map(f => f.id) }) }).catch(() => null)
  const j = await r?.json().catch(() => null); regBusy.value = false
  if (!r?.ok) { toast.add({ title: '등록하지 못했습니다', description: j?.error || '', color: 'error' }); return }
  wantEdit = true; emit('changed', true)
}
watch(() => g.value?.info?.item, it => { if (it && wantEdit) { wantEdit = false; editorOpen.value = true } })
// 편집 창 썸네일 고르기: 영상 장면 다섯 장
const frameBase = computed(() => { const f = g.value?.files[0]; return f ? `/api/fc2/file/${f.id}/frame/` : undefined })
// 작품 페이지 주소로 가져오기: 품번이 다르면 확인 뒤 다시(force)
const SRC_NAME: Record<string, string> = { fc2db: 'FC2DB', paipancon: 'paipancon', fc2: 'MetaTube FC2', page: '페이지 제목·그림' }
async function fetchUrl(url: string, force = false): Promise<void> {
  const key = g.value?.key; if (!key) return
  const r = await fetch('/api/meta/from-url', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, url, force }) }).catch(() => null)
  const j = await r?.json().catch(() => null)
  if (r?.status === 409 && !force) { if (confirm(`주소의 품번(${j?.code})이 이 작품과 다릅니다. 그래도 가져올까요?`)) return fetchUrl(url, true); return }
  if (!r?.ok) { toast.add({ title: '가져오지 못했습니다', description: j?.error || '', color: 'error' }); return }
  const s = String(j?.source || '')
  toast.add({ title: '작품 정보를 가져왔습니다', description: SRC_NAME[s] || (s.startsWith('metatube:') ? `MetaTube ${s.slice(9)}` : s), duration: 4000 })
  emit('changed', true)
}
// 썸네일 올린 뒤 편집 창을 닫으면 목록 다시 읽기(저장 안 해도)
let thumbUp = false
watch(editorOpen, o => { if (!o && thumbUp) { thumbUp = false; emit('changed', true) } })
const clearFrames = () => { const f = g.value?.files[0]; if (f) fetch(`/api/fc2/file/${f.id}/frames`, { method: 'DELETE', headers: { 'x-hitomi-request': '1' } }).catch(() => {}) }
function askCode() {
  const c = prompt("품번을 넣으세요.\n예: 081615_131-1PON, HEYZO 3640, SONE-778\n품번이 없는 영상은 아무 이름(예: myfans-kuzu-01)을 넣고 편집 창에서 정보를 넣은 뒤 'DB 정보 채워짐'을 켜세요.")
  if (c?.trim()) setFileCode(c.trim())
}

// 상세 창 버튼: 진행 중 표시, 끝나면 목록을 다시 읽어 달라고(changed)
const dBusy = ref('')
async function ppActors() {
  const x = g.value; if (!x) return
  dBusy.value = 'pp'
  try {
    const res = await fetch(`/api/fc2/paipancon-actors/${encodeURIComponent(x.code!)}`, { method: 'POST' })
    const r = await res.json().catch(() => ({})) as { hidden?: boolean; actors?: { name: string }[]; error?: string }
    if (!res.ok || !r.actors) throw new Error(r.error || `HTTP ${res.status}`)
    if (r.actors.length) { toast.add({ title: `출연자: ${r.actors.map(a => a.name).join(', ')}`, color: 'success' }); emit('changed') }
    else toast.add({ title: r.hidden ? '이번에도 가려져 있습니다. 나중에 다시 눌러 보세요.' : 'paipancon에 출연자 정보가 없습니다.', color: 'warning' })
  } catch (e) { toast.add({ title: e instanceof Error ? e.message : String(e), color: 'error' }) } finally { dBusy.value = '' }
}
// DB에서 삭제(docs/db-delete-cleanup-plan.md 1): 경고창 뒤 보관함 항목·사라진 파일 기록·본 횟수·썸네일
const delOpen = ref(false), delBusy = ref(false)
async function delWork() {
  const x = g.value; if (!x?.code) return
  delBusy.value = true
  const r = await fetch(`/api/db/work/${encodeURIComponent(x.key)}/delete`, { method: 'POST' }).catch(() => null)
  delBusy.value = false
  if (!r?.ok) { toast.add({ title: '삭제하지 못했습니다.', color: 'error' }); return }
  delOpen.value = false; editorOpen.value = false; toast.add({ title: 'DB에서 삭제했습니다.' }); emit('changed'); emit('close')
}
async function detailRefetch() { const x = g.value; if (!x) return; dBusy.value = 'refetch'; try { if (await refetchOne(x, toast)) emit('changed') } finally { dBusy.value = '' } }
// FC2HUB·supjav에서 이 작품 하나 받기(서버 작업): 끝날 때까지 2초마다 확인
const SITE_NAME: Record<string, string> = { supjav: 'supjav', javten: 'FC2HUB' }
let bTimer = 0
async function detailFetch(site: string) {
  const x = g.value; if (!x?.code) return
  const target = localStorage.getItem('fc2-cmd-target') || 'auto'
  const r = await fetch('/api/vault-batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ site, codes: [x.code], target: target === 'auto' ? null : target }) }).catch(() => null)
  const d = await r?.json().catch(() => ({})) ?? {}
  if (!r?.ok) { toast.add({ title: d.error || '받기를 시작하지 못했습니다', color: 'error' }); return }
  dBusy.value = site
  const poll = async () => {
    const b = await fetch('/api/vault-batch').then(r => r.ok ? r.json() : null).catch(() => null)
    if (b?.running && b.id === d.id) return // 다음 jobs 알림 때
    offBatch(); dBusy.value = ''
    if (b && b.id === d.id) {
      localStorage.setItem('fc2-batch-seen', b.id)
      toast.add({ title: `${SITE_NAME[site]}에서 받기 끝 · 받음 ${b.ok} · 없음 ${b.missing} · 실패 ${b.error}${b.message ? ` · ${b.message}` : ''}`, color: b.error || b.message ? 'warning' : 'success', duration: 6000 })
    }
    emit('changed')
  }
  offBatch(); offBatch = onLive('jobs', coalesce(poll))
  bTimer = window.setTimeout(poll, 1000)
}
let offBatch = () => {}
onUnmounted(() => { window.clearTimeout(bTimer); offBatch() })

// 넘기기: 스크롤 위치(설정 › 디버그 fc2-detail-scroll keep이면 유지)
const dBody = ref<HTMLElement>()
let stick = false, keep: { bottom: boolean; top: number } | null = null
function go(d: number) {
  if (!props.nav || !g.value || dBusy.value || editorOpen.value || playing.value) return
  const box = dBody.value?.closest('[data-slot="body"]') as HTMLElement | null | undefined
  if (box) { const top = box.scrollTop; keep = localStorage.getItem('fc2-detail-scroll') === 'keep' ? { top, bottom: top > 0 && top + box.clientHeight >= box.scrollHeight - 4 } : { top: 0, bottom: false } }
  emit('step', d)
}
watch(() => g.value?.key, () => {
  const k = keep; keep = null; if (!k) return
  stick = k.bottom
  void nextTick(() => { const box = dBody.value?.closest('[data-slot="body"]') as HTMLElement | null | undefined; if (box) box.scrollTop = k.bottom ? box.scrollHeight : k.top })
})
// 맨 아래 유지: 썸네일이 늦게 뜨면 높이가 바뀌므로 한 번 더 맞춤
function onThumb() { if (!stick) return; stick = false; const box = dBody.value?.closest('[data-slot="body"]') as HTMLElement | null | undefined; if (box) box.scrollTop = box.scrollHeight }
function onKey(e: KeyboardEvent) { if (!g.value || !props.nav) return; const d = keyStep(e); if (d) { e.preventDefault(); go(d) } }
useSwipeFollow(dBody, d => !!props.nav && !!g.value && !dBusy.value && !editorOpen.value && !playing.value && props.nav.index + d >= 0 && props.nav.index + d < props.nav.total, d => go(d))
const mq = window.matchMedia('(max-width: 639px)'); const onMq = () => { mobile.value = mq.matches }
onMounted(() => { window.addEventListener('keydown', onKey); mq.addEventListener('change', onMq) })
onUnmounted(() => { window.removeEventListener('keydown', onKey); mq.removeEventListener('change', onMq) })
</script>

<template>
  <div class="contents">
    <UModal :open="!!g" :title="shownTitle(g)" :fullscreen="mobile" :ui="{ content: 'sm:max-w-3xl', title: 'pe-10', footer: 'justify-center gap-3 py-2' }" @update:open="v => { if (!v) emit('close') }">
      <template v-if="g && nav" #footer><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-chevron-left" aria-label="이전 작품" :disabled="nav.index <= 0 || !!dBusy" @click="go(-1)" /><span class="text-sm text-muted">{{ nav.index + 1 }} / {{ nav.total.toLocaleString() }}</span><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-chevron-right" aria-label="다음 작품" :disabled="nav.index >= nav.total - 1 || !!dBusy" @click="go(1)" /></template>
      <template #body>
        <div v-if="g" ref="dBody" class="fc2-g">
          <div class="side">
          <img v-if="g.thumb" :src="thumbSrc ? thumbSrc(g.thumb) : g.thumb" alt="" referrerpolicy="no-referrer" @load="(e: Event) => { (e.target as HTMLImageElement).style.visibility = ''; onThumb() }" @error="(e: Event) => ((e.target as HTMLImageElement).style.visibility = 'hidden')" />
          <div class="play-row">
            <UButton v-if="g.files.length === 1" icon="i-lucide-play" @click="play(g, g.files[0])">재생</UButton>
            <template v-else><span class="text-muted">재생</span><UButton v-for="p in parts(g)" :key="p.file.id" icon="i-lucide-play" :title="name(p.file.path)" @click="play(g, p.file)">{{ p.label }}</UButton></template>
          </div>
            <dl class="mini">
              <template v-if="g.info?.item"><dt>별점</dt><dd><StarRating :model-value="ratingOf(g)" label="별점" @update:model-value="v => rate(g, v)" /></dd></template>
              <template v-if="views[g.key]"><dt>본 횟수</dt><dd>{{ views[g.key].count }}회 · 마지막 {{ new Date(views[g.key].last).toLocaleString() }}</dd></template>
              <template v-else><dt>본 횟수</dt><dd>안 봄</dd></template>
            </dl>
          </div>
          <dl class="main">
            <template v-if="g.code"><dt>품번</dt><dd>{{ codeLabel(g) }} <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-copy" aria-label="품번 복사" @click="copy(g.code, '품번')" /></dd></template>
            <template v-for="r in rows" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></template>
            <template v-if="g.info?.fc2?.seller"><dt>판매자</dt><dd class="tag-list"><UButton v-for="n in [g.info.fc2.seller.name, ...(g.info.fc2.sellerAlt || []).map(a => a.name)]" :key="n" size="xs" v-bind="sb(g, 'seller', n)" @contextmenu.prevent="srcToast(g, 'seller', n)" @click="pick('sellers', n)"><span v-for="(c, i) in dots(g, 'seller', n)" :key="i" class="src-dot" :style="{ background: c }" />{{ n }}</UButton><span v-if="g.info.fc2.sellerAlt?.length" class="text-xs text-muted">(첫 이름이 대표, 나머지는 다른 출처 이름)</span></dd></template>
            <template v-if="g.info?.fc2?.actors?.length"><dt>출연자</dt><dd><UButton v-for="a in g.info.fc2.actors" :key="a.name" size="xs" v-bind="sb(g, 'actors', a.name)" @contextmenu.prevent="srcToast(g, 'actors', a.name)" @click="openActor(a.name)"><span v-for="(c, i) in dots(g, 'actors', a.name)" :key="i" class="src-dot" :style="{ background: c }" /><template v-if="aLabel(a.name).warn">⚠ </template>{{ aLabel(a.name).name }}<small v-if="aLabel(a.name).orig" class="opacity-70">({{ aLabel(a.name).orig }})</small></UButton></dd></template>
            <template v-else-if="g.info?.fc2?.actorsHidden"><dt>출연자</dt><dd class="flex flex-wrap items-center gap-2"><span class="text-sm text-warning">paipancon에서 가려져 아직 못 읽음</span><UButton size="xs" variant="soft" icon="i-lucide-refresh-cw" :loading="dBusy === 'pp'" :disabled="!!dBusy" @click="ppActors()">paipancon에서 다시 불러오기</UButton></dd></template>
            <template v-if="g.site !== 'fc2'">
              <template v-if="tagsOf(g).length"><dt>태그</dt><dd class="tag-list"><UButton v-for="t in tagsOf(g)" :key="t" size="xs" v-bind="tb(g, t)" @contextmenu.prevent="toast.add({ title: t, description: tagSrc(g.info?.item, t)?.title || '출처 기록 없음' })" @click="pick('tags', t)"><span v-for="(c, i) in tagSrc(g.info?.item, t)?.dots || []" :key="i" class="src-dot" :style="{ background: c }" />{{ t }}</UButton></dd></template>
              <template v-for="m in [g.info?.meta]" :key="'m'">
                <template v-if="m && !m.missing && !m.error">
                  <template v-if="m.label"><dt>레이블</dt><dd><UButton size="xs" variant="link" @click="pick('labels', m.label)">{{ m.label }}</UButton><span v-if="m.maker && m.maker !== m.label" class="text-muted"> ({{ m.maker }})</span></dd></template>
                  <template v-if="m.maker && !m.label"><dt>메이커</dt><dd>{{ m.maker }}</dd></template>
                  <template v-if="m.mosaic"><dt>모자이크</dt><dd>{{ m.mosaic }}</dd></template>
                  <template v-if="m.makerCodes?.length"><dt>판매원 품번</dt><dd>{{ m.makerCodes.map(x => x.site ? `${x.code} (${x.site})` : x.code).join(', ') }}</dd></template>
                  <template v-if="m.series"><dt>시리즈</dt><dd>{{ m.series }}</dd></template>
                  <template v-if="m.date"><dt>판매일</dt><dd>{{ m.date }}</dd></template>
                  <template v-if="m.duration"><dt>수록 시간</dt><dd>{{ fmtDuration(m.duration) }}</dd></template>
                  <template v-if="m.actors?.length"><dt>출연자</dt><dd><UButton v-for="a in m.actors" :key="a" size="xs" variant="link" @click="openActor(a)"><template v-if="aLabel(a).warn">⚠ </template>{{ aLabel(a).name }}<small v-if="aLabel(a).orig" class="opacity-70">({{ aLabel(a).orig }})</small></UButton></dd></template>
                  <template v-if="m.provider"><dt>정보 출처</dt><dd>{{ m.provider }} (MetaTube)</dd></template>
                  <template v-if="m.homepage && /^https?:\/\//.test(m.homepage)"><dt>주소</dt><dd><a :href="m.homepage" target="_blank" rel="noreferrer noopener">{{ m.provider }}</a></dd></template>
                </template>
                <template v-else-if="m?.missing"><dt>작품 정보</dt><dd>찾지 못함 (7일 뒤 다시 시도)</dd></template>
                <template v-else-if="m?.error"><dt>작품 정보</dt><dd>가져오기 실패: {{ m.error }}</dd></template>
                <template v-else-if="g.code"><dt>작품 정보</dt><dd>아직 안 가져옴 (설정 › FC2 폴더 › MetaTube)</dd></template>
              </template>
            </template>
          </dl>
          <dl class="sub">
            <template v-if="g.info?.fc2?.hold"><dt>FC2 정보</dt><dd>보류 (fc2db·FC2 모두 없음)</dd></template>
            <template v-else-if="g.code && g.site === 'fc2' && !g.info?.fc2"><dt>FC2 정보</dt><dd>아직 수집 안 함 (확장 FC2 정보 수집)</dd></template>
            <template v-if="g.code && g.site === 'fc2'"><dt>주소</dt><dd><a :href="fc2db(g.code)" target="_blank" rel="noreferrer noopener">FC2DB</a> · <a :href="fc2page(g.code)" target="_blank" rel="noreferrer noopener">FC2</a> · <a :href="ppPage(g.code)" target="_blank" rel="noreferrer noopener">paipancon</a> · <a :href="g.info?.fc2?.javtenUrl || `https://javten.com/search?kw=${g.code}`" target="_blank" rel="noreferrer noopener" :title="g.info?.fc2?.javtenUrl ? 'FC2HUB 작품 페이지' : 'FC2HUB 품번 검색'">FC2HUB</a> · <a :href="supjavUrls(g)[0] || `https://supjav.com/ja/?s=${g.code}`" target="_blank" rel="noreferrer noopener" :title="supjavUrls(g)[0] ? 'supjav 글' : 'supjav 품번 검색'">supjav</a></dd></template>
            <template v-if="g.info?.fc2"><dt>출처 색</dt><dd class="flex flex-wrap items-center gap-1 text-xs"><UBadge v-for="(c, k) in SRC_COLOR" :key="k" size="sm" variant="soft" :color="(c.color as any)">{{ c.label }}</UBadge><UBadge size="sm" variant="outline" color="neutral">직접 넣음</UBadge><span class="text-muted">· 점 = 그 이름을 준 출처(여럿일 때)</span></dd></template>
            <dt>파일</dt><dd><div v-for="f in g.files" :key="f.root + f.path" class="file-line"><span class="text-muted">{{ f.root }}</span> {{ f.path }}<small v-if="f.manual" class="text-muted"> (품번 직접 지정)</small> · {{ size(f.size) }} · {{ day(f.mtime) }}<template v-if="f.vcodec"> · {{ fmt(f) }}</template><UBadge v-if="iphoneBad(f)" color="warning" variant="subtle" size="sm" class="ml-1">iPhone 재생 주의(HEVC 변환 필요)</UBadge></div></dd>
          </dl>
          <div class="flex flex-wrap gap-2">
            <UButton v-if="g.info?.item" size="sm" variant="soft" icon="i-lucide-pencil" @click="editorOpen = true">편집</UButton>
            <template v-else><UButton size="sm" variant="soft" icon="i-lucide-pencil" @click="askCode">품번 넣기</UButton><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-file-plus" :loading="regBusy" @click="register">품번 없이 작품으로 등록</UButton></template>
            <UButton v-if="g.code" size="sm" variant="soft" icon="i-lucide-refresh-cw" :loading="dBusy === 'refetch'" :disabled="!!dBusy && dBusy !== 'refetch'" @click="detailRefetch()">{{ dBusy === 'refetch' ? '가져오는 중…' : '작품 정보 재수집' }}</UButton>
            <template v-if="g.code && g.site === 'fc2'">
              <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="dBusy === 'javten'" :disabled="(!!dBusy && dBusy !== 'javten')" @click="detailFetch('javten')">{{ dBusy === 'javten' ? '가져오는 중…' : 'FC2HUB에서 받기' }}</UButton>
              <UButton size="sm" variant="soft" icon="i-lucide-download" :loading="dBusy === 'supjav'" :disabled="(!!dBusy && dBusy !== 'supjav')" @click="detailFetch('supjav')">{{ dBusy === 'supjav' ? '가져오는 중…' : 'supjav에서 받기' }}</UButton>
            </template>
            <UDropdownMenu v-if="trashable && g.files.length" :items="[{ label: '작품 전체 휴지통으로', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => trashFiles(g!, g!.files) }]" :content="{ align: 'end' }"><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-ellipsis-vertical" aria-label="더 보기" /></UDropdownMenu>
          </div>
        </div>
      </template>
    </UModal>
    <ItemEditor v-model:open="editorOpen" :item="g?.info?.item || null" :busy="saving" :suggest="suggest" :img-src="ppThumb" :frame-base="frameBase" :upload-url="g?.info?.item && g?.key ? `/api/thumb/${encodeURIComponent(g.key)}/upload` : undefined" @uploaded="thumbUp = true" :fetch-url="g?.info?.item && g?.key ? fetchUrl : undefined" @save="saveItem" @clear-frames="clearFrames"><template #extra><UButton v-if="g?.info?.item" type="button" icon="i-lucide-trash-2" variant="ghost" color="error" class="me-auto" @click="delOpen = true">DB에서 삭제</UButton></template></ItemEditor>
    <UModal :open="!!playing" :title="playing ? name(playing.path) : ''" :ui="{ content: 'sm:max-w-5xl', title: 'pe-10' }" @update:open="v => { if (!v) playing = undefined }">
      <template #body><Fc2Player v-if="playing" :id="playing.id" :name="name(playing.path)" @watched="onWatched"><template v-if="trashable && playingGroup" #menu><UDropdownMenu :items="[{ label: '이 파일 휴지통으로', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => { if (playing && playingGroup) void trashFiles(playingGroup, [playing]) } }]" :content="{ align: 'end' }"><UButton size="xs" variant="soft" color="neutral" icon="i-lucide-ellipsis-vertical" aria-label="더 보기" /></UDropdownMenu></template></Fc2Player>
        <div v-if="playingGroup?.info?.item" class="player-rating"><StarRating :model-value="ratingOf(playingGroup)" label="별점" @update:model-value="v => rate(playingGroup, v)" /></div></template>
    </UModal>
    <DeleteConfirm :open="delOpen" title="DB에서 삭제할까요?" :text="`${g?.code || ''} 작품 정보·별점·편집 내용·본 횟수를 지웁니다. 영상 파일은 그대로입니다.`" :note="g?.files.length ? '파일이 있어 다음 스캔 때 정보 없이 다시 생기고, 정보는 다시 가져옵니다.' : undefined" :busy="delBusy" @cancel="delOpen = false" @ok="delWork" />
    <BackConfirm :open="backAsk" @stay="backStay" @leave="backLeave" />
  </div>
</template>

<style scoped>
.player-rating{display:flex;justify-content:center;margin-top:10px}
.fc2-g dd a{color:var(--ui-primary)}
.fc2-g dd a:hover{text-decoration:underline}
.fc2-g dd a::after{content:' ↗';font-size:.8em}
.fc2-g{display:grid;gap:12px}
.side{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;align-content:start;min-width:0}
.side>img{max-width:100%;max-height:60vh;object-fit:contain;justify-self:start;width:auto}
.fc2-g .mini{grid-template-columns:5em 1fr;align-items:center}
.fc2-g .sub{font-size:.8rem;padding-top:8px;border-top:1px solid var(--ui-border)}
.fc2-g .sub dd{color:var(--ui-text-muted)}
.fc2-g .main dt{min-width:5em}
@media(min-width:640px){.fc2-g{grid-template-columns:minmax(0,2fr) minmax(0,3fr);align-items:start}.fc2-g>:not(.side):not(.main){grid-column:1/-1}}
.fc2-g img{width:100%;border-radius:8px}
.fc2-g dl{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:.9rem}
.fc2-g dt{color:var(--ui-text-muted)}
.fc2-g dd{margin:0;word-break:break-all}
.tag-list{display:flex;flex-wrap:wrap;gap:4px}
.file-line{font-size:.85rem}
.play-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.fc2-pager{display:flex;justify-content:center;margin:8px 0}.detail-nav{display:flex;align-items:center;justify-content:center;gap:12px}
.src-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: -2px; }
</style>
