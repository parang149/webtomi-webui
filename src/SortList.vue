<script setup lang="ts">
// 순서 목록(RedditSubreddits와 같은 끌기): 손잡이로 끌기·↑↓, [−] 빼기, [+ 추가]로 목록에 없는 것 넣기
import { computed, onMounted, onUnmounted, ref } from 'vue'
const names = defineModel<string[]>({ required: true })
const props = defineProps<{ options: string[]; labelOf: (v: string) => string; addLabel?: string }>()
const dragging = ref('')
let pointerId = -1, lastX = 0, lastY = 0, animation = 0
const list = ref<HTMLOListElement>()
const rest = computed(() => props.options.filter(o => !names.value.some(n => n.toLowerCase() === o.toLowerCase())).map(o => ({ label: props.labelOf(o), onSelect: () => { names.value = [...names.value, o] } })))
function move(from: number, to: number) { if (to < 0 || to >= names.value.length || from === to) return; const next = [...names.value]; next.splice(to, 0, next.splice(from, 1)[0]!); names.value = next }
function start(event: PointerEvent, name: string) { if (!event.isPrimary || event.button !== 0) return; end(); dragging.value = name; pointerId = event.pointerId; lastX = event.clientX; lastY = event.clientY; animation = requestAnimationFrame(scrollDrag) }
function end() { dragging.value = ''; pointerId = -1; cancelAnimationFrame(animation) }
function scrollDrag() {
  if (!dragging.value) return
  const element = list.value, bounds = element?.getBoundingClientRect()
  if (element && bounds && lastX >= bounds.left && lastX <= bounds.right) {
    const before = element.scrollTop
    if (lastY < bounds.top + 30) element.scrollTop -= 6
    else if (lastY > Math.min(bounds.bottom, innerHeight) - 30) element.scrollTop += 6
    if (element.scrollTop !== before) reorder(lastX, lastY)
  }
  animation = requestAnimationFrame(scrollDrag)
}
function drag(event: PointerEvent) {
  if (!dragging.value || event.pointerId !== pointerId) return
  if (event.cancelable) event.preventDefault()
  lastX = event.clientX; lastY = event.clientY; reorder(lastX, lastY)
}
function reorder(x: number, y: number) {
  const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-sort]')
  if (!row || !list.value?.contains(row)) return
  const from = names.value.indexOf(dragging.value), to = names.value.indexOf(row.dataset.sort || '')
  if (from < 0 || to < 0 || from === to) return
  const middle = row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2
  if (from < to ? y < middle : y > middle) return
  move(from, to)
}
onMounted(() => { window.addEventListener('pointermove', drag, { passive: false }); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); window.addEventListener('blur', end) })
onUnmounted(() => { end(); window.removeEventListener('pointermove', drag); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); window.removeEventListener('blur', end) })
</script>

<template>
  <div class="sort-list">
    <ol ref="list">
      <li v-for="(name, index) in names" :key="name" :data-sort="name" :class="{ dragging: dragging === name }">
        <span class="no">{{ index + 1 }}</span>
        <button type="button" class="drag-handle" :aria-label="`${labelOf(name)} 순서 조절`" @pointerdown.prevent="start($event, name)" @keydown.up.prevent="move(index, index - 1)" @keydown.down.prevent="move(index, index + 1)">⠿</button>
        <span class="nm">{{ labelOf(name) }}</span>
        <UButton variant="ghost" color="neutral" size="sm" icon="i-lucide-minus" :aria-label="`${labelOf(name)} 빼기`" @click="names = names.filter((_, i) => i !== index)" />
      </li>
    </ol>
    <p v-if="!names.length" class="text-sm text-warning">비어 있으면 정보를 가져오지 않습니다.</p>
    <UDropdownMenu :items="rest" :disabled="!rest.length"><UButton size="sm" variant="soft" icon="i-lucide-plus" :disabled="!rest.length" class="justify-self-start">{{ addLabel || '출처 추가' }}</UButton></UDropdownMenu>
  </div>
</template>

<style scoped>
.sort-list{display:grid;gap:8px}
ol{list-style:none;padding:0;margin:0;max-height:420px;overflow:auto}
li{display:flex;align-items:center;gap:8px;padding:4px;border-bottom:1px solid var(--ui-border)}
li.dragging{background:var(--ui-bg-elevated)}
.no{width:20px;text-align:right;color:var(--ui-text-muted);font-size:12px}
.nm{flex:1;min-width:0;overflow-wrap:anywhere}
.drag-handle{touch-action:none;cursor:grab;min-width:44px;min-height:40px;color:var(--ui-text-muted)}
</style>
