<script setup lang="ts">
import { computed } from 'vue'
import WorkScreenshots from './WorkScreenshots.vue'
import { detailRows, LINK_ROWS, linkText } from './code'
import { copyText } from './fc2-groups'
import type { VaultItem } from './vault-client'

const props = defineProps<{ item?: VaultItem; code?: string | null; image?: string; taps?: boolean; copyLabels?: boolean; searchFor?: (name:string)=>void }>()
const toast = useToast()
const code = computed(() => props.code || props.item?.code || props.item?.codeKey)
const names = ['출연자', '판매자', '판매원 품번', '태그']
const summary = computed(() => {
  const i = props.item
  const main: [string,string][] = [], extra: [string,string][] = []
  if (!i) return { main, extra }
  const add = (label:string, value?:string|null) => {
    if (value && !main.some(([k,v]) => k === label && v === value)) main.push([label,value])
  }
  add('업로드 날짜', i.supjav?.date)
  if (i.meta?.maker !== i.meta?.label) add('제작사', i.meta?.maker)
  for (const [k,v] of detailRows(i)) {
    if (['품번','포스트 날짜','태그'].includes(k)) continue
    if (['판매일','수록 시간','모자이크','레이블','시리즈','판매자','출연자','판매원 품번','작품 정보','FC2DB'].includes(k)) add(k,v)
    else if (k === '상태') { if (props.taps) add(k,v) }
    else if (props.taps || LINK_ROWS.includes(k) || k === '정보 출처' || k === '메모') extra.push([k,v])
  }
  const tags = [...new Set([...(i.tags || []), ...(i.fc2?.tags || []), ...(i.meta?.genres || [])])]
  add('태그', tags.join(', ') || (i.fc2 || i.meta ? '수집된 태그 없음' : ''))
  return { main, extra }
})
</script>

<template>
  <div v-if="image || $slots.side" class="side">
    <img v-if="image" :src="image" alt="" referrerpolicy="no-referrer" />
    <slot name="side" />
  </div>
  <dl :class="{ main: image || $slots.side }">
    <template v-if="code"><dt>품번</dt><dd>{{ code }}
      <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-copy" aria-label="품번 복사" @click="copyText(code, '품번', toast)" />
    </dd></template>
    <template v-for="[k,v] in summary.main" :key="k+v">
      <dt>{{ k }}</dt>
      <dd v-if="names.includes(k) && v !== '수집된 태그 없음'" class="flex flex-wrap gap-1" :class="{ actors: k === '출연자' }">
        <template v-for="name in v.split(k === '판매자' ? ' / ' : ', ')" :key="name">
          <UButton v-if="searchFor" size="xs" variant="soft" @click="searchFor(name)">{{ name }}</UButton>
          <UButton v-else-if="copyLabels && (k === '출연자' || k === '태그')" class="copy-label" variant="soft" :title="k + ' 복사'" @click="copyText(name, k, toast)">{{ name }}</UButton>
          <UBadge v-else size="sm" variant="soft">{{ name }}</UBadge>
        </template>
      </dd>
      <dd v-else>{{ v }}</dd>
    </template>
    <slot />
  </dl>
  <dl v-if="summary.extra.length" class="sub">
    <template v-for="[k,v] in summary.extra" :key="k+v">
      <dt>{{ k }}</dt><dd>
        <template v-if="LINK_ROWS.includes(k)">
          <a v-for="(u,index) in v.split('\n')" :key="u" :href="u" target="_blank" rel="noopener noreferrer" class="inline-block mr-3 hover:underline" :title="u">{{ linkText(k,u,index,v.split('\n').length) }}</a>
        </template>
        <template v-else>{{ v }}</template>
      </dd>
    </template>
  </dl>
  <WorkScreenshots v-if="item?.codeKey && (item.fc2?.screenshots ?? item.meta?.screenshots)?.length" :key="item.codeKey" :code-key="item.codeKey" :shots="item.fc2?.screenshots ?? item.meta?.screenshots ?? []" />
</template>

<style scoped>
.actors > * { font-size: inherit; font-weight: 700; color: #f472b6; background: #f472b616; }
.copy-label { font-size: 14px; line-height: 1.3; padding: 2px 6px; }
</style>
