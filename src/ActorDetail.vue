<script setup lang="ts">
// 배우 상세(배우 DB): 대표 이름·예명·출처·프로필(MetaTube)·확인 필요 처리 + 라이브러리 안 그 배우 작품
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { keyStep } from './swipe-nav'
import { useSwipeFollow } from './swipe-follow'
import { useBackGuard } from './back-guard'
import BackConfirm from './BackConfirm.vue'
import DeleteConfirm from './DeleteConfirm.vue'
import StarRating from './StarRating.vue'
import { ppThumb, SRC_COLOR } from './code'
import { actorApi, actorById, actorKey, actorOf, actors, actorTagCounts, loadActors, putActor, savePresets, tagPresets, type Actor } from './actors'
import SuggestInput from './SuggestInput.vue'

const mq = window.matchMedia('(max-width: 639px)'); const mobile = ref(mq.matches); const onMq = () => { mobile.value = mq.matches }; mq.addEventListener('change', onMq); onUnmounted(() => mq.removeEventListener('change', onMq))
const props = defineProps<{ id: number | null; filterable?: boolean; startEdit?: boolean; works?: { key: string; code?: string | null; title: string; thumb?: string | null; db?: boolean }[]; nav?: { index: number; total: number } | null }>()
const emit = defineEmits<{ close: []; filter: [name: string]; open: [key: string, db?: boolean]; step: [d: number]; tag: [t: string] }>()
const toast = useToast()
const a = computed<Actor | undefined>(() => props.id == null ? undefined : actorById.value.get(props.id))
const { backAsk, backLeave, backStay } = useBackGuard(() => !!a.value, () => emit('close'))
const alias = ref('')
const note = ref('')
const busy = ref('')
const editing = ref(false)
const big = ref(false)
const tagOpen = ref(false)
const tagText = ref('')
const menu = computed(() => [[
  ...(a.value?.links.some(l => l.source === 'fc2db') ? [{ label: 'FC2DB에서 사진·예명 가져오기', icon: 'i-lucide-download', onSelect: () => fromFc2db() }] : []),
  { label: 'MetaTube에서 정보 가져오기', icon: 'i-lucide-download', onSelect: () => search() },
], [{ label: '이름 나누기', icon: 'i-lucide-split', onSelect: () => openSplit() }, { label: editing.value ? '편집 끝' : '편집', icon: 'i-lucide-pencil', onSelect: () => { editing.value = !editing.value } }], [{ label: '배우 삭제', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { delOpen.value = true } }]])
const results = ref<any[] | null>(null)
const showOthers = ref(false)
const chosen = ref<any>(null)
const members = ref<number[]>([])
const grouping = ref(false)
watch(() => props.id, () => { tagOpen.value = false; tagText.value = ''; editing.value = !!props.startEdit; big.value = false; alias.value = ''; results.value = null; chosen.value = null; grouping.value = false; note.value = a.value?.note || ''; members.value = a.value?.members || [] }, { immediate: true })

const INFO: [string, string][] = [['birthday', '생일'], ['debut_date', '데뷔'], ['height', '키'], ['measurements', '사이즈'], ['cup_size', '컵'], ['blood_type', '혈액형'], ['nationality', '국적'], ['hobby', '취미'], ['skill', '특기'], ['summary', '소개'], ['provider', '정보 출처']]
const info = computed(() => INFO.map(([k, l]) => [l, a.value?.info?.[k]] as const).filter(([, v]) => v !== undefined && v !== '').map(([l, v]) => [l, l === '키' ? `${v}cm` : l === '정보 출처' ? `${v} (MetaTube)` : String(v)]))
const linkOf = (l: { source: string; id: string }) => l.source === 'fc2db' ? `https://fc2db.net/actress/${encodeURIComponent(l.id)}/` : l.source === 'paipancon' ? `https://paipancon.com/fc2daily/actor/${encodeURIComponent(l.id)}` : ''
const missing = computed<{ code: string; title: string; thumb?: string | null }[]>(() => { const have = new Set((props.works || []).map(w => w.code).filter(Boolean)); return (a.value?.info?.fc2dbWorks || []).filter((w: any) => !have.has(w.code)) })
const options = computed(() => actors.value.filter(x => x.id !== props.id && !x.members?.length).map(x => ({ label: x.name, value: x.id })))

// 배우 삭제(docs/db-delete-cleanup-plan.md 2): 경고창 뒤. 이름이 작품에 남아 있으면 다시 생김
const delOpen = ref(false)
const delWorks = computed(() => (a.value?.works?.lib || 0) + (a.value?.works?.db || 0))
async function delActor() {
  const x = a.value; if (!x) return
  const r = await run('del', `/api/actors/${x.id}/delete`, 'POST')
  if (!r.ok) return
  delOpen.value = false
  const i = actors.value.findIndex(y => y.id === x.id); if (i >= 0) actors.value.splice(i, 1)
  toast.add({ title: `${x.name} 배우를 삭제했습니다.` }); emit('close')
}
async function run(tag: string, path: string, method: string, body?: unknown) {
  busy.value = tag
  const r = await actorApi(path, method, body)
  busy.value = ''
  if (!r.ok) toast.add({ title: r.error || '실패', color: 'error' })
  return r
}
// 태그(docs/actor-tags-plan.md 2): 평소에도 '+ 태그'로 넣기·빼기, 자동완성 = 모든 배우 태그 + 자주 쓰는 태그, ☆/★ 자주 쓰는 태그 등록
const tagSuggest = computed(() => { const have = new Set((a.value?.tags || []).map(t => t.toLowerCase())); const seen = new Set<string>(); return [...actorTagCounts.value, ...tagPresets.value.map(name => ({ name, n: 0 }))].filter(t => { const k = t.name.toLowerCase(); if (have.has(k) || seen.has(k)) return false; seen.add(k); return true }) })
const hasTag = (t: string) => (a.value?.tags || []).some(x => x.toLowerCase() === t.toLowerCase())
const isPreset = (t: string) => tagPresets.value.some(x => x.toLowerCase() === t.toLowerCase())
async function setTags(tags: string[]) { await patch({ tags }) }
async function addTags() { const add = tagText.value.split(/[,，]/).map(t => t.trim()).filter(t => t && !hasTag(t)); tagText.value = ''; if (add.length) await setTags([...(a.value?.tags || []), ...add]) }
const tagEnter = (e: KeyboardEvent) => setTimeout(() => { if (!e.defaultPrevented) void addTags() })
const toggleTag = (t: string) => setTags(hasTag(t) ? (a.value?.tags || []).filter(x => x.toLowerCase() !== t.toLowerCase()) : [...(a.value?.tags || []), t])
async function togglePreset(t: string) { const r = await savePresets(isPreset(t) ? tagPresets.value.filter(x => x.toLowerCase() !== t.toLowerCase()) : [...tagPresets.value, t]); if (!r.ok) toast.add({ title: r.error || '저장하지 못했습니다', color: 'error' }) }
async function patch(body: Record<string, unknown>) { const r = await run('patch', `/api/actors/${props.id}`, 'PATCH', body); if (r.ok) putActor(r.data); return r }
async function merge(other: number) {
  const r = await run('merge', '/api/actors/merge', 'POST', { into: props.id, from: [other] })
  if (r.ok) { await loadActors(true); toast.add({ title: '합쳤습니다.', color: 'success' }) }
}
async function addAlias() {
  const n = alias.value.trim(); if (!n) return
  const r = await actorApi(`/api/actors/${props.id}/names`, 'POST', { name: n })
  if (r.ok) { putActor(r.data); alias.value = '' }
  else if (r.other != null) { if (confirm(`${r.error}\n(그 배우의 이름·작품이 이 배우로 합쳐집니다)`)) { await merge(r.other); alias.value = '' } }
  else toast.add({ title: r.error || '실패', color: 'error' })
}
async function split(n: string) {
  if (!confirm(`'${n}'을(를) 새 배우로 뗄까요?`)) return
  const r = await run('split', `/api/actors/${props.id}/split`, 'POST', { name: n })
  if (r.ok) { putActor(r.data.from); putActor(r.data.new) }
}
async function toggleFav() {
  if (!a.value) return
  const on = !a.value.fav
  if ((await patch({ fav: on })).ok) await fetch('/api/fc2/favorites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'actor', name: a.value.name, on }) }).catch(() => {})
}
async function search() {
  if (!a.value) return
  results.value = null
  for (const q of [a.value.name, ...a.value.names.filter(n => n !== a.value!.name)].slice(0, 3)) {
    const r = await run('mt', `/api/actors/metatube/search?q=${encodeURIComponent(q)}&id=${a.value?.id ?? ''}`, 'GET')
    if (!r.ok) return
    const list: any[] = r.data.results || []
    if (list.length) {
      // 묻지 않고 바로 저장: 이름·예명이 정확히 같은 후보 먼저, 없으면 첫 후보. 나머지는 '다른 후보'로
      const keys = new Set(a.value.names.map(actorKey))
      const best = list.find(x => [x.name, ...(x.aliases || [])].some((n: string) => keys.has(actorKey(n)))) || list[0]
      await apply(best, list)
      return
    }
  }
  results.value = []
  toast.add({ title: 'MetaTube에서 찾지 못했습니다.', color: 'warning' })
}
async function apply(x: any, all?: any[]) {
  const r = await run('mt', `/api/actors/${props.id}/metatube`, 'POST', { provider: x.provider, id: x.id })
  if (!r.ok) return
  putActor(r.data.actor)
  const pool = all || [...(results.value || []), chosen.value].filter(Boolean)
  chosen.value = x; results.value = pool.filter(y => y !== x && !(y.provider === x.provider && y.id === x.id)); showOthers.value = false
  const sk = (r.data.skipped || []).map((s: any) => `${s.name}(${s.owner})`)
  toast.add({ title: `MetaTube 정보를 넣었습니다(${x.name} · ${x.provider}).`, description: [r.data.photo ? '' : r.data.thumb ? '사진이 없어 최근 작품 썸네일로 넣음' : '사진 없음', sk.length ? `다른 배우 이름이라 건너뜀: ${sk.join(', ')}` : ''].filter(Boolean).join(' · ') || undefined, color: 'success' })
}
// 사진 고르기: 서버 후보(FC2DB·MetaTube·작품 썸네일) + 지금 본 MetaTube 검색 후보 사진
type Cand = { src: string; url?: string | null; key?: string | null }
const pickOpen = ref(false)
const cands = ref<Cand[]>([])
const fileIn = ref<HTMLInputElement>()
const candImg = (c: Cand) => c.url ? (ppThumb(c.url) || c.url) : `/api/thumb/${encodeURIComponent(c.key || '')}`
// 사진 후보: 처음 12개, 창 아래로 스크롤하면 다음 작품 썸네일을 더 불러옴
const candNext = ref<number | null>(null)
let candSeen = new Set<string>(), candBusy = false, candEl: Element | null = null, candIo: IntersectionObserver | null = null
const addCands = (list: Cand[]) => { cands.value = [...cands.value, ...list.filter(c => { const k = c.url || c.key || ''; if (!k || candSeen.has(k)) return false; candSeen.add(k); return true })] }
async function openPick() {
  pickOpen.value = true; cands.value = []; candSeen = new Set(); candNext.value = null
  const r = await actorApi(`/api/actors/${props.id}/photos`)
  const more = (results.value || []).flatMap((x: any) => (x.images || []).map((u: string) => ({ src: `MetaTube ${x.provider} · ${x.name}`, url: u })))
  addCands([...(r.ok ? r.data.cands : []), ...more]); candNext.value = r.ok ? r.data.next ?? null : null
}
async function moreCands() {
  if (candBusy || candNext.value == null || !pickOpen.value) return
  candBusy = true
  try { const r = await actorApi(`/api/actors/${props.id}/photos?offset=${candNext.value}`); if (r.ok) { addCands(r.data.cands); candNext.value = r.data.next ?? null } else candNext.value = null }
  finally { candBusy = false; if (candEl && candIo) { candIo.unobserve(candEl); candIo.observe(candEl) } } // 아직 보이면 또 불러옴
}
const candEnd = (el: any) => {
  candIo?.disconnect(); candIo = null; candEl = el instanceof Element ? el : null
  if (candEl) { candIo = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) void moreCands() }, { rootMargin: '300px' }); candIo.observe(candEl) }
}
async function pick(c: Cand) {
  const r = await run('pick', `/api/actors/${props.id}/photo/pick`, 'POST', { url: c.url, key: c.key })
  if (!r.ok) return
  putActor(r.data.actor); pickOpen.value = false; toast.add({ title: '사진을 바꿨습니다(잠금)' })
}
async function upload(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''
  if (!f) return
  busy.value = 'pick'
  const r = await fetch(`/api/actors/${props.id}/photo/upload`, { method: 'POST', headers: { 'Content-Type': f.type || 'image/jpeg' }, body: f }).catch(() => null)
  busy.value = ''
  const d = await r?.json().catch(() => null)
  if (!r?.ok) { toast.add({ title: d?.message || '올리지 못했습니다', color: 'error' }); return }
  putActor(d.actor); toast.add({ title: '사진을 올렸습니다(잠금)' })
}
async function noPhoto() { const r = await run('pick', `/api/actors/${props.id}/photo/none`, 'POST'); if (r.ok) { putActor(r.data.actor); pickOpen.value = false; toast.add({ title: '사진 없음으로 두었습니다.' }) } }
async function unlockPhoto() { const r = await run('pick', `/api/actors/${props.id}/photo/unlock`, 'POST'); if (r.ok) { putActor(r.data.actor); toast.add({ title: '사진 잠금을 풀었습니다. 다음 가져오기 때 바뀔 수 있습니다.' }) } }
// 이름 나누기: 붙은 이름을 각각의 배우로(보관함 출연자 칸 바꾸고 잠금)
const splitOpen = ref(false)
const parts = ref<string[]>([])
function guessParts(n: string) {
  const bySep = n.split(/[,、，・/／&＆+＋\s]+/).map(x => x.trim()).filter(Boolean)
  if (bySep.length > 1) return bySep
  const found = [...new Set(actors.value.filter(x => x.id !== a.value?.id && !x.ignored).flatMap(x => x.names))].filter(x => x.length >= 2 && x !== n && n.includes(x)).sort((p, q) => q.length - p.length)
  const out: string[] = []; let rest = n
  for (const x of found) if (rest.includes(x)) { out.push(x); rest = rest.replace(x, '\u0000') }
  out.push(...rest.split('\u0000').map(t => t.trim()).filter(Boolean))
  return out.sort((p, q) => n.indexOf(p) - n.indexOf(q))
}
function sugg(p: string) {
  const k = actorKey(p); if (!k || actorOf(p)) return []
  return actors.value.filter(x => x.id !== a.value?.id && !x.ignored && x.names.some(m => { const mk = actorKey(m); return mk.includes(k) || (mk.length >= 2 && k.includes(mk)) })).slice(0, 5)
}
function openSplit() { if (a.value) { parts.value = [...guessParts(a.value.name), ...(guessParts(a.value.name).length < 2 ? [''] : [])]; splitOpen.value = true } }
async function saveSplit() {
  const names = parts.value.map(x => x.trim()).filter(Boolean)
  if (names.length < 2) { toast.add({ title: '이름을 2개 이상 넣으세요', color: 'error' }); return }
  const r = await run('split', `/api/actors/${props.id}/split-into`, 'POST', { names })
  if (!r.ok) return
  splitOpen.value = false; await loadActors(true)
  toast.add({ title: `${names.join(', ')}(으)로 나눴습니다`, description: `작품 ${r.data.items}개 출연자 칸을 바꾸고 잠갔습니다.`, color: 'success' })
  emit('close')
}
// 이름 출처 색(작품 상세와 같은 규칙) + 누르면 복사
const NSRC: Record<string, { color: string; label: string; dot: string }> = { ...SRC_COLOR, metatube: { color: 'ehCosplay', label: 'MetaTube', dot: 'var(--color-purple-500)' } }
const NORDER = ['fc2db', 'paipancon', 'fc2', 'metatube', 'javten']
function nameBtn(n: string): Record<string, unknown> {
  const raw: string[] = (a.value as any)?.nameSrc?.[n] || []
  if (raw.length === 1 && raw[0] === 'manual') return { color: 'neutral', variant: 'outline', title: '직접 넣은 이름', dots: [] }
  const s = [...new Set(raw)].filter(x => NSRC[x]).sort((p, q) => NORDER.indexOf(p) - NORDER.indexOf(q))
  if (!s.length) return { color: 'neutral', variant: 'soft', title: '출처 기록 없음', dots: [] }
  return { color: NSRC[s[0]].color, variant: 'soft', title: `출처: ${s.map(x => NSRC[x].label).join(', ')}${raw.includes('manual') ? ', 직접' : ''}`, dots: s.length > 1 ? s.map(x => NSRC[x].dot) : [] }
}
function copyName(text: string) {
  setTimeout(async () => {
    let ok = false
    try { await navigator.clipboard.writeText(text); ok = true } catch {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
      ;(document.activeElement?.closest('[role=dialog]') || [...document.querySelectorAll('[role=dialog]')].pop() || document.body).append(t); t.focus(); t.select(); t.setSelectionRange(0, text.length)
      try { ok = document.execCommand('copy') } catch { ok = false }
      t.remove()
    }
    toast.add(ok ? { title: '이름 복사함', description: text, duration: 1500 } : { title: '복사하지 못했습니다', description: text, color: 'error' })
  }, 50)
}
async function fromFc2db() {
  const r = await run('fc2db', `/api/actors/${props.id}/fc2db`, 'POST')
  if (!r.ok) return
  putActor(r.data.actor)
  const sk = (r.data.skipped || []).map((s: any) => `${s.name}(${s.owner})`)
  toast.add({ title: 'FC2DB 정보를 넣었습니다.', description: [r.data.photo ? '' : r.data.thumb ? '사진이 없어 최근 작품 썸네일로 넣음' : '사진 없음', sk.length ? `다른 배우 이름이라 건너뜀: ${sk.join(', ')}` : ''].filter(Boolean).join(' · ') || undefined, color: 'success' })
}
async function saveGroup() { if ((await patch({ members: members.value.length ? members.value : null, ignored: false })).ok) grouping.value = false }

// 넘기기(설정 › DB 배우 목록 차례, docs/actor-detail-nav-plan.md): ←→·좌우 스와이프·아래 ‹ ›. 편집·작은 창·가져오기 중엔 안 넘김
const navOff = () => !props.nav || !a.value || editing.value || big.value || splitOpen.value || pickOpen.value || !!busy.value
const dBody = ref<HTMLElement>()
function go(d: number) {
  if (navOff() || !props.nav) return
  const i = props.nav.index + d; if (i < 0 || i >= props.nav.total) return
  emit('step', d)
  const box = dBody.value?.closest('[data-slot="body"]') as HTMLElement | null | undefined; if (box) box.scrollTop = 0
}
function onKey(e: KeyboardEvent) { if (navOff()) return; const d = keyStep(e); if (d) { e.preventDefault(); go(d) } }
useSwipeFollow(dBody, d => !navOff() && !!props.nav && props.nav.index + d >= 0 && props.nav.index + d < props.nav.total, d => go(d))
onMounted(() => window.addEventListener('keydown', onKey)); onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <UModal :open="!!a" :title="a?.name || ''" :fullscreen="mobile" :ui="{ content: 'sm:max-w-3xl', title: 'pe-10', footer: 'justify-center gap-3 py-2' }" @update:open="v => { if (!v) emit('close') }">
    <template v-if="a && nav" #footer><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-chevron-left" aria-label="이전 배우" :disabled="nav.index <= 0" @click="go(-1)" /><span class="text-sm text-muted">{{ nav.index + 1 }} / {{ nav.total.toLocaleString() }}</span><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-chevron-right" aria-label="다음 배우" :disabled="nav.index >= nav.total - 1" @click="go(1)" /></template>
    <template #body>
      <div v-if="a" ref="dBody" class="actor">
        <div class="head">
          <div class="pcol">
            <img v-if="a.photo" class="photo zoom" title="크게 보기" @click="big = true" :src="`/api/actors/${a.id}/photo?v=${a.photo}`" alt="" />
            <small v-if="a.info?.photoLocked" class="text-muted">{{ a.info?.photoNone ? '🔒 사진 없음으로 둠' : '🔒 직접 고른 사진' }}</small>
            <template v-if="editing">
              <UButton size="xs" variant="soft" color="neutral" icon="i-lucide-images" :loading="busy === 'pick'" @click="openPick">사진 고르기</UButton>
              <UButton size="xs" variant="soft" color="neutral" icon="i-lucide-upload" @click="fileIn?.click()">사진 올리기</UButton>
              <UButton v-if="!a.info?.photoNone" size="xs" variant="soft" color="neutral" icon="i-lucide-image-off" :loading="busy === 'pick'" @click="noPhoto">사진 없음</UButton>
              <UButton v-if="a.info?.photoLocked" size="xs" variant="ghost" color="neutral" icon="i-lucide-lock-open" @click="unlockPhoto">잠금 풀기</UButton>
              <input ref="fileIn" type="file" accept="image/*" hidden @change="upload" />
            </template>
          </div>
          <div class="grid gap-2 min-w-0">
            <div class="flex flex-wrap gap-2">
              <UButton size="sm" :variant="a.fav ? 'solid' : 'outline'" color="error" icon="i-lucide-heart" :class="{ favon: a.fav }" :loading="busy === 'patch'" @click="toggleFav">즐겨찾기</UButton>
              <UButton v-if="filterable" size="sm" variant="soft" icon="i-lucide-filter" @click="emit('filter', a.name)">이 배우로 필터</UButton>
              <UDropdownMenu :items="menu"><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-ellipsis-vertical" aria-label="더 보기" :loading="busy === 'fc2db' || busy === 'mt'" /></UDropdownMenu>
              <UButton v-if="editing" size="sm" color="primary" icon="i-lucide-check" @click="editing = false">편집 끝</UButton>
            </div>
            <StarRating :model-value="a.rating" label="배우 별점" @update:model-value="v => patch({ rating: v })" />
            <div v-if="a.links.some(l => linkOf(l))" class="text-sm flex flex-wrap gap-3"><template v-for="l in a.links" :key="l.source + l.id"><a v-if="linkOf(l)" :href="linkOf(l)" target="_blank" rel="noreferrer noopener" class="text-primary">{{ l.source === 'fc2db' ? 'FC2DB' : 'paipancon' }} ↗</a></template></div>
          </div>
        </div>

        <div v-if="results" class="results">
          <p v-if="!results.length && !chosen" class="text-sm text-muted">MetaTube에서 찾지 못했습니다(대표 이름·예명 3개로 검색).</p>
          <p v-if="chosen" class="text-sm">저장함: <b>{{ chosen.name }}</b> <small class="text-muted">{{ chosen.provider }}</small>
            <UButton v-if="results.length" size="xs" variant="link" color="neutral" :icon="showOthers ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" @click="showOthers = !showOthers">다른 후보 {{ results.length }}개</UButton></p>
          <button v-for="x in (chosen && !showOthers ? [] : results)" :key="x.provider + x.id" type="button" class="result" @click="apply(x)">
            <img v-if="x.images?.[0]" :src="x.images[0]" alt="" referrerpolicy="no-referrer" loading="lazy" />
            <span><b>{{ x.name }}</b> <small class="text-muted">{{ x.provider }}</small><br /><small v-if="x.aliases?.length" class="text-muted">{{ x.aliases.join(', ') }}</small></span><span class="ms-auto text-primary text-sm whitespace-nowrap">이 후보로 바꾸기</span>
          </button>
        </div>

        <div v-if="a.ignored" class="warnbox">이 이름은 숨김 처리됨(목록·필터에서 빠짐, 작품 정보는 그대로) <UButton size="xs" variant="soft" @click="patch({ ignored: false })">되돌리기</UButton></div>
        <div v-else-if="a.members?.length" class="warnbox">묶음 이름: {{ a.members.map(i => actorById.get(i)?.name || i).join(', ') }}(으)로 펼쳐 보임 <UButton size="xs" variant="soft" @click="grouping = true">바꾸기</UButton> <UButton size="xs" variant="soft" color="neutral" @click="patch({ members: null })">해제</UButton></div>
        <div v-else-if="a.warn && !a.ok" class="warnbox">⚠ 확인 필요: 이름이 길거나 여러 사람이 묶인 이름일 수 있습니다.
          <div class="flex flex-wrap gap-2 mt-2">
            <UButton size="xs" color="error" variant="soft" @click="patch({ ignored: true })">삭제(숨김)</UButton>
            <UButton size="xs" variant="soft" @click="grouping = true">묶음 이름으로</UButton>
            <UButton size="xs" variant="soft" color="warning" @click="openSplit">이름 나누기</UButton>
            <UButton size="xs" variant="soft" color="neutral" @click="patch({ ok: true })">괜찮음</UButton>
          </div>
        </div>
        <div v-if="grouping" class="flex flex-wrap gap-2 items-center">
          <USelectMenu v-model="members" :items="options" value-key="value" multiple placeholder="이 이름에 들어 있는 배우들" class="min-w-64" />
          <UButton size="sm" @click="saveGroup">저장</UButton><UButton size="sm" variant="ghost" color="neutral" @click="grouping = false">취소</UButton>
        </div>

        <dl>
          <template v-for="row in [{ t: '대표 이름', list: [a!.name] }, { t: '다른 예명', list: a!.names.filter(n => n !== a!.name) }]" :key="row.t">
            <template v-if="row.list.length">
              <dt>{{ row.t }}</dt>
              <dd class="flex flex-wrap gap-1">
                <span v-for="n in row.list" :key="n" class="inline-flex items-center gap-0.5">
                  <UButton size="sm" :color="(nameBtn(n).color as any)" :variant="(nameBtn(n).variant as any)" :title="`${nameBtn(n).title} · 누르면 복사`" @click="copyName(n)"><span v-for="(d, i) in (nameBtn(n).dots as string[])" :key="i" class="ndot" :style="{ background: d }" />{{ n }}</UButton>
                  <button v-if="editing && n !== a.name" type="button" class="nb" title="대표 이름으로" @click="patch({ name: n })">★</button>
                  <button v-if="editing && a.names.length > 1" type="button" class="nb" title="새 배우로 떼기" @click="split(n)">✂</button>
                </span>
              </dd>
            </template>
          </template>
          <dt>태그</dt>
          <dd class="tagbox">
            <div class="flex flex-wrap gap-1 items-center">
              <span v-for="t in a.tags || []" :key="t" class="tagchip">
                <button type="button" :title="`${t} 태그로 배우 목록 거르기`" @click="emit('tag', t)">{{ t }}</button>
                <button v-if="tagOpen" type="button" class="nb" :title="isPreset(t) ? '자주 쓰는 태그에서 빼기' : '자주 쓰는 태그로 등록'" @click="togglePreset(t)">{{ isPreset(t) ? '★' : '☆' }}</button>
                <button type="button" class="nb" title="태그 빼기" @click="toggleTag(t)">×</button>
              </span>
              <UButton size="xs" variant="soft" color="neutral" :icon="tagOpen ? 'i-lucide-x' : 'i-lucide-plus'" :loading="busy === 'patch'" @click="tagOpen = !tagOpen">{{ tagOpen ? '닫기' : '태그' }}</UButton>
            </div>
            <template v-if="tagOpen">
              <div class="flex gap-2 mt-2"><SuggestInput v-model="tagText" :items="tagSuggest" multi size="sm" placeholder="태그(쉼표로 여러 개)" class="flex-1" @keydown.enter="tagEnter" /><UButton size="sm" @click="addTags">추가</UButton></div>
              <div v-if="tagPresets.length" class="flex flex-wrap gap-1 mt-2 items-center"><span class="text-xs text-muted">자주 쓰는 태그</span>
                <UButton v-for="t in tagPresets" :key="t" size="xs" :variant="hasTag(t) ? 'solid' : 'outline'" :color="hasTag(t) ? 'primary' : 'neutral'" @click="toggleTag(t)">{{ t }}</UButton>
              </div>
              <p v-else class="text-xs text-muted mt-2">태그 옆 ☆를 누르면 자주 쓰는 태그로 등록돼 여기서 바로 넣을 수 있습니다.</p>
            </template>
          </dd>
          <template v-if="editing"><dt>예명 추가</dt>
          <dd class="flex gap-2"><UInput v-model="alias" size="sm" placeholder="다른 이름" class="flex-1" @keydown.enter="addAlias" /><UButton size="sm" @click="addAlias">추가</UButton></dd></template>
          <template v-for="r in info" :key="r[0]"><dt>{{ r[0] }}</dt><dd class="pre">{{ r[1] }}</dd></template>
          <dt>메모</dt>
          <dd v-if="editing"><UTextarea v-model="note" :rows="2" autoresize class="w-full" @blur="note !== a.note && patch({ note })" /></dd><dd v-else class="pre">{{ a.note || '-' }}</dd>
        </dl>

        <template v-if="works">
          <h3 class="font-bold">작품 · 라이브러리 {{ works.filter(w => !w.db).length }}<template v-if="works.some(w => w.db)"> · DB {{ works.filter(w => w.db).length }}</template><template v-if="a.info?.fc2dbWorks"> · 라이브러리에 없음(FC2DB) {{ missing.length }}</template></h3>
          <div class="works">
            <button v-for="w in works" :key="w.key" type="button" class="work" @click="emit('open', w.key, w.db)">
              <img v-if="w.thumb" :src="w.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" @load="(e: Event) => ((e.target as HTMLImageElement).style.visibility = '')" @error="(e: Event) => ((e.target as HTMLImageElement).style.visibility = 'hidden')" /><span v-else class="nothumb" />
              <span class="t"><small v-if="w.db" class="dbb">DB</small>{{ w.title }}</span>
            </button>
            <a v-for="w in missing" :key="'m' + w.code" :href="`https://fc2db.net/work/${w.code}/`" target="_blank" rel="noreferrer noopener" class="work missing" :title="`라이브러리에 없음 · FC2-PPV-${w.code}`">
              <img v-if="w.thumb" :src="w.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" /><span v-else class="nothumb" />
              <span class="t">FC2-PPV-{{ w.code }} {{ w.title }}</span>
            </a>
          </div>
        </template>
      </div>
    </template>
  </UModal>
  <UModal :open="splitOpen" title="이름 나누기" :fullscreen="mobile" @update:open="v => { if (!v) splitOpen = false }">
    <template #body>
      <div class="grid gap-3">
        <p class="text-sm text-muted">'{{ a?.name }}'을(를) 아래 배우들로 나눕니다. 이 이름이 들어간 작품의 출연자 칸이 바뀌고 잠깁니다. 같은 이름이 새로 들어와도 자동으로 나눕니다.</p>
        <div v-for="(p, i) in parts" :key="i" class="grid gap-1">
          <div class="flex gap-2"><UInput v-model="parts[i]" size="sm" class="flex-1" placeholder="배우 이름" /><UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-x" aria-label="빼기" @click="parts.splice(i, 1)" /></div>
          <small v-if="p.trim() && actorOf(p)" class="text-success">배우 DB에 있음: {{ actorOf(p)!.name }}</small>
          <small v-else-if="p.trim()" class="text-muted">새 배우로 만듦</small>
          <div v-if="sugg(p).length" class="flex flex-wrap gap-1"><span class="text-xs text-muted">비슷한 배우:</span><UButton v-for="x in sugg(p)" :key="x.id" size="xs" variant="soft" @click="parts[i] = x.name">{{ x.name }}</UButton></div>
        </div>
        <div class="flex gap-2"><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-plus" @click="parts.push('')">이름 더하기</UButton><span class="flex-1" /><UButton size="sm" :loading="busy === 'split'" @click="saveSplit">나누기</UButton></div>
      </div>
    </template>
  </UModal>
  <UModal :open="pickOpen" title="사진 고르기" :fullscreen="mobile" :ui="{ content: 'sm:max-w-3xl' }" @update:open="v => { if (!v) pickOpen = false }">
    <template #body>
      <p v-if="!cands.length" class="text-sm text-muted mb-2">후보 사진이 없습니다. FC2DB·MetaTube에서 가져오기를 한 번 더 하면 후보가 생깁니다.</p>
      <div class="cands">
        <button type="button" class="cand nophoto" :disabled="busy === 'pick'" @click="noPhoto"><span><UIcon name="i-lucide-image-off" class="size-8" /></span><small class="text-muted">사진 안 씀</small></button>
        <button v-for="c in cands" :key="(c.url || '') + (c.key || '')" type="button" class="cand" :disabled="busy === 'pick'" @click="pick(c)">
          <img :src="candImg(c)" alt="" loading="lazy" referrerpolicy="no-referrer" @error="(e: Event) => ((e.target as HTMLElement).closest('.cand') as HTMLElement).style.display = 'none'" />
          <small class="text-muted">{{ c.src }}</small>
        </button>
      </div>
      <div v-if="candNext != null" :ref="candEnd" class="py-3 text-center text-sm text-muted">더 불러오는 중…</div>
    </template>
  </UModal>
  <UModal :open="big && !!a?.photo" :title="a?.name || ''" :ui="{ content: 'sm:max-w-3xl' }" @update:open="v => { if (!v) big = false }">
    <template #body><img v-if="a?.photo" class="bigphoto" :src="`/api/actors/${a.id}/photo?v=${a.photo}`" alt="" @click="big = false" /></template>
  </UModal>
  <DeleteConfirm :open="delOpen" title="배우를 삭제할까요?" :text="`${a?.name || ''} 배우의 예명·별점·태그·메모·사진을 지웁니다.`" :note="delWorks ? `작품 ${delWorks}개에 이 이름이 있어 다음에 정보 없는 배우로 다시 생깁니다. 다시 안 생기게 하려면 숨김을 쓰세요.` : undefined" :busy="busy === 'del'" @cancel="delOpen = false" @ok="delActor" />
  <BackConfirm :open="backAsk" @stay="backStay" @leave="backLeave" />
</template>

<style scoped>
.ndot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:3px}.nb{padding:0 4px;opacity:.7;cursor:pointer}.nb:hover{opacity:1}
.favon :deep(svg){fill:currentColor}
.pcol{display:grid;gap:6px;justify-items:start}.cands{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}.cand{display:grid;gap:4px;text-align:left;cursor:pointer}.cand img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:6px;background:var(--ui-bg-accented)}.cand:hover img{outline:2px solid var(--ui-primary)}.nophoto span{display:grid;place-items:center;aspect-ratio:3/4;border-radius:6px;background:var(--ui-bg-accented);color:var(--ui-text-muted)}.nophoto:hover span{outline:2px solid var(--ui-primary)}
.dbb{font-size:.7rem;font-weight:700;padding:0 4px;margin-right:4px;border-radius:4px;background:var(--ui-bg-accented)}
.zoom{cursor:zoom-in}.bigphoto{display:block;max-width:100%;max-height:80vh;margin:auto;border-radius:8px;cursor:zoom-out}
.actor{display:grid;gap:14px}.head{display:flex;gap:14px;align-items:flex-start}.photo{width:120px;border-radius:8px;object-fit:cover}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;font-size:.9rem}dt{color:var(--ui-text-muted)}.pre{white-space:pre-wrap}
.name{display:inline-flex;gap:4px;align-items:center;padding:2px 8px;border-radius:999px;background:var(--ui-bg-elevated)}.name.rep{background:var(--ui-primary);color:var(--ui-bg)}
.name button{opacity:.6;cursor:pointer}.name button:hover{opacity:1}
.warnbox{padding:8px 10px;border-radius:8px;background:color-mix(in oklab,var(--ui-warning) 15%,transparent);font-size:.9rem}
.results{display:grid;gap:6px;max-height:300px;overflow:auto}.result{display:flex;gap:10px;align-items:center;text-align:left;padding:6px;border-radius:8px;background:var(--ui-bg-elevated);cursor:pointer}.result img{width:48px;height:64px;object-fit:cover;border-radius:4px}
.works{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}.work{display:grid;gap:4px;text-align:left;cursor:pointer}.work img,.nothumb{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:6px;background:var(--ui-bg-elevated)}.work.missing img,.work.missing .nothumb{outline:2px solid var(--ui-error);outline-offset:-2px}.work .t{font-size:.8rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tagchip{display:inline-flex;align-items:center;gap:2px;border-radius:6px;padding:1px 4px 1px 8px;background:color-mix(in oklab,var(--ui-primary) 15%,transparent);color:var(--ui-primary);font-size:.85rem}.tagchip>button:first-child:hover{text-decoration:underline}
</style>
