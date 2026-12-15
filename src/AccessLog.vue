<script setup lang="ts">
// 설정 › 로그 › 접속: 접속 중(로그인 세션)·기록(로그인·실패·스캐너·차단·방문)·IP별 요약·차단 목록·차단 설정
import { computed, onMounted, ref } from 'vue'
type Item = { at: number; ip: string; method: string; path: string; status: number; kind: string; ua: string }
type IpRow = { ip: string; fail: number; ok: number; blocked: number; last: number; visit: number }
type Sess = { id: string; created: number; expires: number; ip: string | null; ua: string | null; last: number | null; me: boolean }
type Ban = { ip: string; until: number | null; at: number; reason: string }
type Settings = { trustedProxies: string[]; banEnabled: boolean; maxFail: number; windowMin: number; banMin: number }
const toast = useToast()
const items = ref<Item[]>([]), ips = ref<IpRow[]>([]), bans = ref<Ban[]>([]), you = ref({ peer: '', ip: '' })
const settings = ref<Settings | null>(null), proxies = ref('')
const kind = ref(''), ipFilter = ref(''), view = ref<'now' | 'log' | 'ip' | 'ban' | 'set'>('now'), sessions = ref<Sess[]>([]), busy = ref(false)
const KIND: Record<string, [string, string]> = { ok: ['로그인 성공', 'success'], fail: ['실패', 'error'], blocked: ['차단됨', 'warning'], limited: ['시도 제한', 'warning'], scan: ['없는 주소', 'error'], visit: ['방문', 'neutral'] }
async function call(url: string, method = 'GET', body?: unknown) {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text()
  if (!r.ok) throw new Error(t || `요청 실패 (${r.status})`)
  return t ? JSON.parse(t) : null
}
async function load() {
  busy.value = true
  try {
    const q = new URLSearchParams({ kind: kind.value, ip: ipFilter.value })
    const [v, s] = await Promise.all([call(`/api/access?${q}`), call('/api/access/sessions')])
    sessions.value = s.sessions
    items.value = v.items; ips.value = v.ips; bans.value = v.bans; you.value = v.you
    if (!settings.value) { settings.value = v.settings; proxies.value = v.settings.trustedProxies.join(', ') }
  } catch (e) { toast.add({ title: String((e as Error).message), color: 'error' }) } finally { busy.value = false }
}
onMounted(load)
const date = (ms: number) => new Date(ms).toLocaleString()
const banUntil = (b: Ban) => b.until ? `${date(b.until)}까지` : '영구'
function byIp(ip: string) { ipFilter.value = ip; view.value = 'log'; void load() }
async function act(f: () => Promise<unknown>, ok: string) { try { await f(); toast.add({ title: ok, color: 'success' }); await load() } catch (e) { toast.add({ title: String((e as Error).message), color: 'error' }) } }
const banMinutes = ref<number | null>(null)
function ban(ip: string) { void act(() => call('/api/access/ban', 'POST', { ip, minutes: banMinutes.value || null }), `${ip} 차단`) }
function unban(ip: string) { void act(() => call('/api/access/ban', 'DELETE', { ip }), `${ip} 차단 해제`) }
const ACTIVE_MS = 5 * 60_000
const active = (s: Sess) => !!s.last && Date.now() - s.last < ACTIVE_MS
function device(ua: string | null) {
  if (!ua) return '(아직 활동 없음)'
  const os = /iPhone|iPad/.test(ua) ? (ua.includes('iPad') ? 'iPad' : 'iPhone') : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Brave/.test(ua) ? 'Brave' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : ''
  return [br, os].filter(Boolean).join(' · ') || ua.slice(0, 60)
}
function kick(s: Sess) { if (confirm(`${s.ip || '이 기기'} 로그인을 끊을까요?`)) void act(() => call('/api/access/sessions', 'DELETE', { id: s.id }), '로그아웃시켰습니다.') }
const banned = computed(() => new Set(bans.value.map(b => b.ip)))
function save() {
  const s = settings.value!
  void act(async () => { settings.value = await call('/api/access/settings', 'PUT', { ...s, trustedProxies: proxies.value.split(/[,\s]+/).filter(Boolean) }) }, '저장했습니다.')
}
function clearLog() { if (confirm('접속 기록을 모두 지울까요? (차단 목록은 그대로)')) void act(() => call('/api/access', 'DELETE'), '기록을 지웠습니다.') }
</script>

<template>
  <div class="grid gap-3">
    <p class="text-xs text-muted">지금 연결 IP {{ you.peer }}<template v-if="you.ip !== you.peer"> · 실제 IP {{ you.ip }}</template><template v-else-if="settings && !settings.trustedProxies.length"> · 프록시 뒤에서 접속하면 IP가 모두 프록시 IP로 보입니다. 차단 설정에서 믿을 프록시 IP를 넣으세요.</template></p>
    <UTabs v-model="view" :content="false" size="xs" :items="[{ label: `접속 중 ${sessions.filter(active).length}/${sessions.length}`, value: 'now' }, { label: '기록', value: 'log' }, { label: `IP별 ${ips.length}`, value: 'ip' }, { label: `차단 ${bans.length}`, value: 'ban' }, { label: '차단 설정', value: 'set' }]" />
    <template v-if="view === 'now'">
      <div class="flex gap-2 items-center"><span class="text-xs text-muted">로그인되어 있는 기기. 최근 5분 안에 활동하면 '사용 중'.</span><UButton size="sm" variant="soft" color="neutral" icon="i-lucide-refresh-cw" class="ms-auto" :loading="busy" @click="load">새로고침</UButton></div>
      <p v-if="!sessions.length" class="text-muted text-sm">로그인된 기기가 없습니다.</p>
      <ul class="rows">
        <li v-for="s in sessions" :key="s.id">
          <UBadge :color="active(s) ? 'success' : 'neutral'" variant="soft" size="sm">{{ active(s) ? '사용 중' : '대기' }}</UBadge>
          <UBadge v-if="s.me" color="primary" variant="soft" size="sm">이 기기</UBadge>
          <button v-if="s.ip" class="ip" @click="byIp(s.ip)">{{ s.ip }}</button>
          <span>{{ device(s.ua) }}</span>
          <span class="text-muted">마지막 활동 {{ s.last ? date(s.last) : '-' }} · 로그인 {{ date(s.created) }}</span>
          <UButton v-if="!s.me" size="xs" variant="soft" color="error" class="ms-auto" @click="kick(s)">로그아웃시키기</UButton>
          <span v-if="s.ua" class="ua text-muted" :title="s.ua">{{ s.ua }}</span>
        </li>
      </ul>
    </template>
    <template v-else-if="view === 'log'">
      <div class="flex flex-wrap gap-2 items-center">
        <USelect v-model="kind" :items="[{ label: '전체', value: '' }, { label: '로그인 성공', value: 'ok' }, { label: '실패', value: 'fail' }, { label: '차단됨', value: 'blocked' }, { label: '시도 제한', value: 'limited' }, { label: '없는 주소', value: 'scan' }, { label: '방문', value: 'visit' }]" value-key="value" size="sm" class="w-32" @update:model-value="load" />
        <UBadge v-if="ipFilter" color="neutral" variant="soft">IP {{ ipFilter }} <UButton size="xs" variant="link" icon="i-lucide-x" aria-label="IP 필터 해제" @click="ipFilter = ''; load()" /></UBadge>
        <UButton size="sm" variant="soft" color="neutral" icon="i-lucide-refresh-cw" :loading="busy" @click="load">새로고침</UButton>
        <UButton size="sm" variant="ghost" color="error" class="ms-auto" @click="clearLog">기록 지우기</UButton>
      </div>
      <p v-if="!items.length" class="text-muted text-sm">기록이 없습니다.</p>
      <ul class="rows">
        <li v-for="(i, n) in items" :key="n">
          <UBadge :color="(KIND[i.kind]?.[1] as any) || 'neutral'" variant="soft" size="sm">{{ KIND[i.kind]?.[0] || i.kind }}</UBadge>
          <button class="ip" @click="byIp(i.ip)">{{ i.ip }}</button>
          <span class="text-muted">{{ date(i.at) }}</span>
          <span class="path">{{ i.method }} {{ i.path }} · {{ i.status }}</span>
          <span class="ua text-muted" :title="i.ua">{{ i.ua || '(브라우저 정보 없음)' }}</span>
        </li>
      </ul>
    </template>
    <template v-else-if="view === 'ip'">
      <div class="flex flex-wrap gap-2 items-center text-sm">직접 차단 기간 <UInputNumber v-model="banMinutes" :min="1" placeholder="영구" size="sm" class="w-28" />분 (비우면 영구)</div>
      <ul class="rows">
        <li v-for="r in ips" :key="r.ip">
          <button class="ip" @click="byIp(r.ip)">{{ r.ip }}</button>
          <span>실패 <b class="text-error">{{ r.fail }}</b> · 성공 {{ r.ok }} · 차단됨 {{ r.blocked }} · 방문 {{ r.visit }}</span>
          <span class="text-muted">마지막 {{ date(r.last) }}</span>
          <UButton v-if="banned.has(r.ip)" size="xs" variant="soft" color="neutral" @click="unban(r.ip)">차단 해제</UButton>
          <UButton v-else size="xs" variant="soft" color="error" :disabled="r.ip === you.ip" @click="ban(r.ip)">차단</UButton>
        </li>
      </ul>
    </template>
    <template v-else-if="view === 'ban'">
      <p v-if="!bans.length" class="text-muted text-sm">차단된 IP가 없습니다.</p>
      <ul class="rows">
        <li v-for="b in bans" :key="b.ip">
          <button class="ip" @click="byIp(b.ip)">{{ b.ip }}</button>
          <span>{{ banUntil(b) }}</span><span class="text-muted">{{ b.reason }} · {{ date(b.at) }}</span>
          <UButton size="xs" variant="soft" color="neutral" @click="unban(b.ip)">차단 해제</UButton>
        </li>
      </ul>
    </template>
    <form v-else-if="settings" class="grid gap-3 max-w-xl" @submit.prevent="save">
      <label class="grid gap-1 text-sm">믿을 프록시 IP (쉼표로 여러 개)<UInput v-model="proxies" placeholder="예: 172.18.0.5" /><span class="text-xs text-muted">이 IP에서 온 요청만 X-Forwarded-For의 원래 IP를 씁니다. HTTPS 프록시(Nginx Proxy Manager 등)의 IP를 넣으세요. 위 '지금 연결 IP'가 프록시로 접속했을 때의 그 IP입니다.</span></label>
      <USwitch v-model="settings.banEnabled" label="실패가 많으면 자동 차단" />
      <div class="flex flex-wrap gap-2 items-center text-sm"><UInputNumber v-model="settings.windowMin" :min="1" :max="10080" size="sm" class="w-24" />분 안에 실패 <UInputNumber v-model="settings.maxFail" :min="1" :max="1000" size="sm" class="w-24" />번이면 <UInputNumber v-model="settings.banMin" :min="1" :max="525600" size="sm" class="w-28" />분 차단</div>
      <p class="text-xs text-muted">기본값: 10분 안에 10번 → 1440분(하루). 실패 = 틀린 비밀번호, 로그인 안 한 채 API 접근, 앱에 없는 주소 찔러 보기(/wp-login.php 등). 방문은 IP마다 10분에 한 번 기록합니다. 내부망 IP(192.168.x 등)는 자동 차단하지 않습니다. 차단되면 이 서버의 모든 주소가 막힙니다.</p>
      <UButton type="submit" class="justify-self-start">저장</UButton>
    </form>
  </div>
</template>

<style scoped>
.rows{display:grid;gap:6px;list-style:none;padding:0;margin:0}
.rows li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:8px 10px;border-radius:8px;background:var(--ui-bg-elevated);font-size:.85rem;min-width:0}
.ip{font-family:ui-monospace,monospace;font-weight:600;text-decoration:underline dotted;cursor:pointer}
.path{overflow-wrap:anywhere;min-width:0}
.ua{flex-basis:100%;font-size:.75rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
