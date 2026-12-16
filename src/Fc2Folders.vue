<script setup lang="ts">
// FC2 영상 폴더(docs/fc2-files-plan.md 1단계): 서버가 읽기만 하는 폴더 목록·폴더 선택 창·스캔 결과
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { coalesce, onLive } from './live'
import { editTaps } from './vault-client'
import MetaTubeSettings from './MetaTubeSettings.vue'
const toast = useToast()
// db: DB 모드의 DB 제작 폴더(라이브러리에 안 보이고 스캔만, docs/fc2-db-mode-plan.md)
const props = defineProps<{ db?: boolean }>()
const dq = props.db ? '?db=1' : ''

type Root = { id?: number; name: string; path: string; enabled: boolean; scannedAt?: number | null; files?: number; coded?: number; noCode?: number; size?: number; gone?: number; readonly?: boolean | null }
type Scan = { orphans?: { id: string; code: string | null; title: string | null }[]; probed: number; probe_total: number; running: boolean; created?: number; root: string | null; files: number; finished_at: number | null; errors: string[] }
type Dirs = { path: string; parent: string | null; dirs: { name: string; path: string }[]; readonly: boolean | null }

const roots = ref<Root[]>([])
const saved = ref('[]') // 처음엔 '변경 없음'(서버 목록을 그대로 채움)
const scan = ref<Scan>()
const codes = ref(0)
const noCode = ref<{ root: string; path: string }[]>([])
const busy = ref(false)
const message = ref('')
const failed = ref(false)
const dirty = computed(() => JSON.stringify(roots.value.map(plain)) !== saved.value)
let timer = 0

const plain = (r: Root) => ({ id: r.id, name: r.name.trim(), path: r.path.trim(), enabled: r.enabled })
const size = (n = 0) => n >= 1024 ** 4 ? `${(n / 1024 ** 4).toFixed(2)} TB` : `${(n / 1024 ** 3).toFixed(1)} GB`
const when = (ms?: number | null) => ms ? new Date(ms).toLocaleString() : '아직 안 함'

async function errorOf(r: Response) { try { return (await r.json()).error || '실패했습니다.' } catch { return '실패했습니다.' } }
async function load(force = false) {
  const r = await fetch(`/api/fc2/summary${dq}`)
  if (!r.ok) return
  const s = await r.json()
  if (force || !dirty.value) { roots.value = s.roots; saved.value = JSON.stringify(s.roots.map(plain)) }
  else for (const x of s.roots) { const m = roots.value.find(y => y.id === x.id); if (m) Object.assign(m, { ...x, name: m.name, path: m.path, enabled: m.enabled }) }
  scan.value = s.scan; codes.value = s.codes; noCode.value = s.noCode
  clearTimeout(timer)
}
// 스캔 진행: 실시간 알림(jobs, 도는 동안 1초마다)으로 다시 읽음
const liveLoad = coalesce(load)
let off = () => {}
onMounted(() => { void load(); off = onLive('jobs', liveLoad) })
onBeforeUnmount(() => { clearTimeout(timer); off() })

async function save() {
  busy.value = true; message.value = ''
  try {
    const r = await fetch(`/api/fc2/roots${dq}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(roots.value.map(plain)) })
    if (!r.ok) throw new Error(await errorOf(r))
    await load(true)
    failed.value = false; message.value = '저장했습니다.'
  } catch (e) { failed.value = true; message.value = e instanceof Error ? e.message : '저장하지 못했습니다.' }
  finally { busy.value = false }
}
async function startScan() {
  busy.value = true; message.value = ''
  try {
    const r = await fetch(`/api/fc2/scan${dq}`, { method: 'POST' })
    if (!r.ok) throw new Error(await errorOf(r))
    await load()
  } catch (e) { failed.value = true; message.value = e instanceof Error ? e.message : '스캔을 시작하지 못했습니다.' }
  finally { busy.value = false }
}
const add = () => roots.value.push({ name: roots.value.length ? `폴더 ${roots.value.length + 1}` : '미분류', path: '', enabled: true })
const remove = (i: number) => roots.value.splice(i, 1)

// 폴더 선택 창: 서버가 보는 폴더(폴더 이름만, 읽기만)
const picker = ref<{ index: number; dirs?: Dirs; input: string; error: string; loading: boolean }>()
async function browse(path: string) {
  if (!picker.value) return
  picker.value.loading = true; picker.value.error = ''
  try {
    const r = await fetch(`/api/fs/dirs?path=${encodeURIComponent(path)}`)
    if (!r.ok) throw new Error(await errorOf(r))
    picker.value.dirs = await r.json()
    picker.value.input = picker.value.dirs!.path
  } catch (e) { picker.value.error = e instanceof Error ? e.message : '폴더를 열 수 없습니다.' }
  finally { picker.value.loading = false }
}
function openPicker(index: number) {
  picker.value = { index, input: '', error: '', loading: false }
  browse(roots.value[index].path)
}
function choose() {
  if (!picker.value?.dirs?.path) return
  roots.value[picker.value.index].path = picker.value.dirs.path
  picker.value = undefined
}

// 잘못 만든 기록 → 휴지통(되살리기 가능)
const trashing = ref(false)
async function trashOrphans() {
  const list = scan.value?.orphans || []
  if (!list.length || !confirm(`잘못 만든 기록 ${list.length}개를 휴지통으로 옮길까요? 휴지통에서 되살릴 수 있습니다.`)) return
  trashing.value = true
  let failed = 0
  for (const o of list) { try { await editTaps(o.id, { deletedAt: Date.now() }) } catch { failed++ } }
  trashing.value = false
  if (scan.value) scan.value.orphans = []
  toast.add({ title: failed ? `휴지통으로 옮김 (실패 ${failed}개)` : '휴지통으로 옮겼습니다', color: failed ? 'warning' : 'success' })
}
</script>

<template>
  <section class="fc2-folders" aria-labelledby="fc2-folders-title">
    <h3 id="fc2-folders-title">{{ db ? 'DB 제작 폴더' : 'FC2 영상 폴더' }}</h3>
    <p v-if="db" class="auth-help">여기 넣은 폴더는 라이브러리에 안 보이고 스캔해서 DB(품번·코덱·작품 정보)만 미리 만듭니다. 나중에 같은 경로를 설정 › FC2 › 영상 폴더에 넣으면 만들어 둔 DB를 그대로 가져갑니다.</p>
    <p class="auth-help">서버가 이 폴더들을 <b>읽기만</b> 합니다(파일을 만들거나 옮기거나 지우지 않음). Docker에서는 영상 폴더를 읽기 전용(<code>:ro</code>)으로 연결하세요.</p>
    <ol class="root-list">
      <li v-for="(root, i) in roots" :key="root.id ?? `new-${i}`">
        <div class="root-row">
          <USwitch v-model="root.enabled" :aria-label="`${root.name} 사용`" />
          <UInput v-model="root.name" maxlength="40" class="w-28" aria-label="폴더 이름" />
          <UInput v-model="root.path" placeholder="경로" class="flex-1 min-w-0" aria-label="폴더 경로" />
          <UButton type="button" variant="soft" icon="i-lucide-folder-open" :disabled="busy" @click="openPicker(i)">선택</UButton>
          <UButton type="button" variant="ghost" color="neutral" square icon="i-lucide-x" :disabled="busy" :aria-label="`${root.name} 빼기`" @click="remove(i)" />
        </div>
        <p v-if="root.id" class="auth-help">
          파일 {{ (root.files ?? 0).toLocaleString() }}개 · 품번 있음 {{ (root.coded ?? 0).toLocaleString() }} · 품번 없음 {{ (root.noCode ?? 0).toLocaleString() }} · {{ size(root.size) }}<template v-if="root.gone"> · 사라짐 {{ root.gone.toLocaleString() }}</template>
          · 마지막 스캔 {{ when(root.scannedAt) }}
          <UBadge v-if="root.readonly === true" color="success" variant="subtle" size="sm">읽기 전용 연결</UBadge>
          <UBadge v-else-if="root.readonly === false" color="warning" variant="subtle" size="sm">쓰기 가능 연결 — :ro 권장</UBadge>
        </p>
      </li>
    </ol>
    <div class="root-actions">
      <UButton type="button" variant="soft" icon="i-lucide-plus" :disabled="busy || roots.length >= 20" @click="add">폴더 추가</UButton>
      <UButton type="button" :disabled="busy || !dirty" @click="save">저장</UButton>
      <UButton type="button" variant="outline" color="neutral" icon="i-lucide-refresh-cw" :loading="scan?.running" :disabled="busy || dirty || scan?.running || !roots.length" @click="startScan">{{ db ? 'DB 스캔' : '스캔' }}</UButton>
    </div>
    <p v-if="message" :role="failed ? 'alert' : 'status'" class="auth-help">{{ message }}</p>
    <p v-if="scan?.running" role="status" class="auth-help">스캔 중 · {{ scan.root }} · 영상 {{ scan.files.toLocaleString() }}개 읽음<template v-if="scan.probe_total"> · 코덱 {{ scan.probed.toLocaleString() }}/{{ scan.probe_total.toLocaleString() }}</template></p>
    <template v-else-if="scan?.finished_at">
      <p class="auth-help">스캔 끝 {{ when(scan.finished_at) }} · 품번 {{ codes.toLocaleString() }}개<template v-if="scan.created"> · 보관함 새로 등록 {{ scan.created.toLocaleString() }}개(확장 FC2 정보 수집 대상)</template></p>
      <div v-if="scan.orphans?.length" class="orphans">
        <p class="auth-help">잘못 만든 기록 {{ scan.orphans.length.toLocaleString() }}개: 스캔이 만든 기록 전용 항목인데 지금은 파일이 없고 손댄 흔적(nyaa 기록·주소·메모·태그·편집)도 없습니다. 품번 규칙이 바뀌어 다른 품번으로 옮겨 간 경우가 대부분입니다.</p>
        <details><summary>목록</summary><ul><li v-for="o in scan.orphans" :key="o.id">{{ o.code }}<template v-if="o.title && o.title !== o.code"> · {{ o.title }}</template></li></ul></details>
        <UButton size="sm" color="warning" variant="soft" icon="i-lucide-trash-2" :loading="trashing" @click="trashOrphans">휴지통으로 옮기기</UButton>
      </div>
      <ul v-if="scan.errors.length" class="scan-errors"><li v-for="e in scan.errors" :key="e">{{ e }}</li></ul>
    </template>
    <details v-if="noCode.length" class="no-code">
      <summary>품번을 못 찾은 파일 {{ noCode.length >= 500 ? '500개 이상' : noCode.length + '개' }}</summary>
      <ul><li v-for="f in noCode" :key="f.root + f.path"><span class="root-name">{{ f.root }}</span> {{ f.path }}</li></ul>
    </details>
    <MetaTubeSettings v-if="!db" />

    <UModal :open="!!picker" title="서버 폴더 선택" description="서버(컨테이너)가 보는 폴더입니다. 폴더 이름만 읽습니다." @update:open="v => { if (!v) picker = undefined }">
      <template #body>
        <div v-if="picker" class="picker">
          <div class="picker-path">
            <UButton type="button" variant="ghost" color="neutral" square icon="i-lucide-arrow-up" :disabled="picker.loading || picker.dirs?.parent == null" aria-label="위로" @click="browse(picker.dirs!.parent!)" />
            <UInput v-model="picker.input" class="flex-1 min-w-0" placeholder="경로 직접 입력" aria-label="경로" @keydown.enter.prevent="browse(picker.input)" />
            <UButton type="button" variant="soft" :disabled="picker.loading" @click="browse(picker.input)">이동</UButton>
          </div>
          <p v-if="picker.loading" role="status" class="auth-help"><UIcon name="i-lucide-loader-circle" class="animate-spin" /> 불러오는 중…</p>
          <p v-if="picker.error" role="alert" class="auth-help">{{ picker.error }}</p>
          <p v-if="picker.dirs?.readonly === true" class="auth-help">읽기 전용 연결입니다.</p>
          <ul class="picker-list" :aria-busy="picker.loading">
            <li v-for="d in picker.dirs?.dirs || []" :key="d.path">
              <UButton type="button" variant="ghost" color="neutral" icon="i-lucide-folder" class="w-full justify-start" @click="browse(d.path)">{{ d.name }}</UButton>
            </li>
            <li v-if="picker.dirs && !picker.dirs.dirs.length" class="auth-help">하위 폴더 없음</li>
          </ul>
        </div>
      </template>
      <template #footer>
        <UButton type="button" variant="ghost" color="neutral" @click="picker = undefined">취소</UButton>
        <UButton type="button" :disabled="!picker?.dirs?.path || picker.loading" @click="choose">이 폴더 선택</UButton>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.fc2-folders{display:grid;gap:10px;margin-top:16px}
.fc2-folders h3{margin:0}
.root-list{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.root-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.root-actions{display:flex;gap:8px;flex-wrap:wrap}
.scan-errors{margin:0;padding-left:18px;font-size:.85rem;color:var(--ui-error)}
.no-code ul{max-height:260px;overflow:auto;margin:6px 0 0;padding-left:18px;font-size:.85rem;word-break:break-all}
.root-name{color:var(--ui-text-muted)}
.picker{display:grid;gap:8px}
.picker-path{display:flex;gap:6px;align-items:center}
.picker-list{list-style:none;margin:0;padding:0;max-height:50vh;overflow:auto}
</style>
