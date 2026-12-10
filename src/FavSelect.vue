<script setup lang="ts">
// 즐겨찾기 드롭다운 줄: 종류마다 하나(즐겨찾기 없는 종류는 숨김), 고르면 toggle, 줄 오른쪽 숫자(있으면)·× = 즐겨찾기에서 뺌
import { computed } from 'vue'
export type Fav = { kind: string; name: string }
const props = defineProps<{ kinds: { key: string; label: string }[]; favs: Fav[]; on: (f: Fav) => boolean; count?: (f: Fav) => number; block?: boolean }>()
const emit = defineEmits<{ toggle: [f: Fav]; remove: [f: Fav] }>()
const groups = computed(() => props.kinds.map(k => {
  const list = props.favs.filter(f => f.kind === k.key).sort((a, b) => a.name.localeCompare(b.name))
  return { ...k, list, items: list.map(f => ({ label: f.name, value: f.name, fav: f, n: props.count?.(f) })), picked: list.filter(f => props.on(f)).map(f => f.name) }
}).filter(g => g.list.length))
function update(g: { list: Fav[]; picked: string[] }, next: string[]) {
  for (const f of g.list) if (next.includes(f.name) !== g.picked.includes(f.name)) emit('toggle', f)
}
</script>

<template>
  <div v-if="groups.length" :class="block ? '' : 'fav-selects'" aria-label="즐겨찾기">
    <USelectMenu v-for="g in groups" :key="g.key" :model-value="g.picked" :items="g.items" value-key="value" multiple :class="block ? 'w-full' : 'w-36'"
      :aria-label="`${g.label} 즐겨찾기`" @update:model-value="(v: any) => update(g, v)">
      <template #default><span class="truncate"><span class="text-error">♥</span> {{ g.picked.length ? `${g.label} ${g.picked.length}개` : g.label }}</span></template>
      <template #item-trailing="{ item }">
        <span v-if="(item as any).n !== undefined" class="text-xs text-muted tabular-nums">{{ (item as any).n.toLocaleString() }}</span>
        <button type="button" class="fav-x" :aria-label="`${(item as any).value} 즐겨찾기에서 빼기`" title="즐겨찾기에서 빼기"
          @pointerdown.stop.prevent @pointerup.stop.prevent @click.stop.prevent="emit('remove', (item as any).fav)">×</button>
      </template>
    </USelectMenu>
  </div>
</template>

<style scoped>
.fav-selects{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fav-x{color:#f43f5e;padding:0 4px;font-size:1rem;line-height:1;cursor:pointer}
</style>
