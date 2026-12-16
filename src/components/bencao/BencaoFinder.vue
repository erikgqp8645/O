<script setup lang="ts">
/**
 * 本草盘 · 寻药
 *
 * 三件事：
 *   1 按气味寻药 —— 气／味两列印，可拖拽调序
 *   2 全库筛选   —— 关键词 / 三才 / 部 / 毒
 *   3 结果列表   —— 点选即换药
 *
 * 【气／味印的拖拽边界】
 *  拖拽只表达**个人呈现顺序偏好**（先看哪个），
 *  不影响任何计算、筛选结果与盘面对位。
 *  键盘用户用左右方向键同样可以调序。
 */
import { computed, ref } from 'vue'
import type { HerbView } from '@/data/bencao'

const props = defineProps<{
  library: readonly HerbView[]
  selected: string | null
  /** 气印顺序 */
  qiOrder: readonly string[]
  /** 味印顺序 */
  weiOrder: readonly string[]
}>()

const emit = defineEmits<{
  (e: 'select', slug: string): void
  (e: 'qi-order', order: string[]): void
  (e: 'wei-order', order: string[]): void
}>()

const keyword = ref('')
const triheFilter = ref<string>('')
const buFilter = ref<string>('')
const duFilter = ref<string>('')

/* 气／味印的顺序由 View 持有（个人呈现顺序偏好） */

/* ── 筛选 ───────────────────────────────────────── */
const buOptions = computed(() => {
  const set = new Set<string>()
  for (const h of props.library) if (h.bu) set.add(h.bu)
  return [...set].sort()
})

const duOptions = computed(() => {
  const set = new Set<string>()
  for (const h of props.library) if (h.qiwei.du) set.add(h.qiwei.du)
  return [...set]
})

const results = computed(() => {
  const kw = keyword.value.trim()
  return props.library.filter((h) => {
    if (kw) {
      const hit =
        h.name.includes(kw) ||
        h.slug.includes(kw) ||
        (h.tocName ?? '').includes(kw) ||
        h.aliases.some((a) => a.includes(kw))
      if (!hit) return false
    }
    if (triheFilter.value && h.trihe !== triheFilter.value) return false
    if (buFilter.value && h.bu !== buFilter.value) return false
    if (duFilter.value && h.qiwei.du !== duFilter.value) return false
    return true
  })
})

/** 空态建议：告诉用户放宽哪个条件最有效 */
const relaxHints = computed(() => {
  const hints: string[] = []
  if (keyword.value.trim()) hints.push('清空关键词')
  if (triheFilter.value) hints.push('取消三才限定')
  if (buFilter.value) hints.push('取消部类限定')
  if (duFilter.value) hints.push('取消毒性限定')
  return hints
})

function resetFilters() {
  keyword.value = ''
  triheFilter.value = ''
  buFilter.value = ''
  duFilter.value = ''
}

/* ── 气／味印拖拽 ───────────────────────────────── */
type Row = 'qi' | 'wei'
const dragRow = ref<Row | null>(null)
const dragIndex = ref<number>(-1)
const overIndex = ref<number>(-1)

function rowLabels(row: Row): readonly string[] {
  return row === 'qi' ? props.qiOrder : props.weiOrder
}

function onDragStart(row: Row, index: number) {
  dragRow.value = row
  dragIndex.value = index
}

function onDragOver(row: Row, index: number) {
  if (dragRow.value !== row) return
  overIndex.value = index
}

function onDrop(row: Row) {
  if (dragRow.value !== row || overIndex.value < 0) {
    resetDrag()
    return
  }
  move(row, dragIndex.value, overIndex.value)
  resetDrag()
}

function resetDrag() {
  dragRow.value = null
  dragIndex.value = -1
  overIndex.value = -1
}

/** 把 from 位置的印移到 to 位置 */
function move(row: Row, from: number, to: number) {
  if (from === to) return
  const list = [...rowLabels(row)]
  const [item] = list.splice(from, 1)
  if (item === undefined) return
  list.splice(to, 0, item)
  if (row === 'qi') emit('qi-order', list)
  else emit('wei-order', list)
}

/** 键盘调序：ArrowLeft / ArrowRight */
function onPillKey(row: Row, index: number, e: KeyboardEvent) {
  if (e.key === 'ArrowLeft' && index > 0) {
    e.preventDefault()
    move(row, index, index - 1)
  } else if (e.key === 'ArrowRight' && index < rowLabels(row).length - 1) {
    e.preventDefault()
    move(row, index, index + 1)
  }
}

function pickQi(label: string) {
  const target = results.value.find((h) => h.qiValue?.key === label)
  if (target) emit('select', target.slug)
}

function pickWei(label: string) {
  const target = results.value.find((h) => h.qiwei.wei.includes(label))
  if (target) emit('select', target.slug)
}
</script>

<template>
  <section class="finder" aria-label="寻药">
    <!-- ── 搜索 ── -->
    <div class="finder-head">
      <label class="search">
        <span class="search-label">寻药</span>
        <input
          v-model="keyword"
          type="search"
          placeholder="按药名、别名或目录药目检索"
          aria-label="按药名、别名或目录药目检索"
        />
      </label>
    </div>

    <!-- ── 气印 ── -->
    <section class="pill-block">
      <h3 class="pill-title">
        四气
        <span class="pill-hint">可拖拽调序 · 只影响呈现顺序</span>
      </h3>
      <ul class="pill-row" aria-label="四气印">
        <li
          v-for="(label, i) in qiOrder"
          :key="label"
          draggable="true"
          class="pill-item"
          :class="{ over: overIndex === i && dragRow === 'qi' }"
          @dragstart="onDragStart('qi', i)"
          @dragover.prevent="onDragOver('qi', i)"
          @drop.prevent="onDrop('qi')"
          @dragend="resetDrag"
        >
          <button
            type="button"
            class="qi-pill zone-天"
            :aria-label="`气 ${label}，按左右方向键可调整呈现顺序`"
            @click="pickQi(label)"
            @keydown="onPillKey('qi', i, $event)"
          >
            {{ label }}
          </button>
        </li>
      </ul>
    </section>

    <!-- ── 味印 ── -->
    <section class="pill-block">
      <h3 class="pill-title">
        五味
        <span class="pill-hint">可拖拽调序 · 只影响呈现顺序</span>
      </h3>
      <ul class="pill-row" aria-label="五味印">
        <li
          v-for="(label, i) in weiOrder"
          :key="label"
          draggable="true"
          class="pill-item"
          :class="{ over: overIndex === i && dragRow === 'wei' }"
          @dragstart="onDragStart('wei', i)"
          @dragover.prevent="onDragOver('wei', i)"
          @drop.prevent="onDrop('wei')"
          @dragend="resetDrag"
        >
          <button
            type="button"
            class="wei-pill zone-地"
            :aria-label="`味 ${label}，按左右方向键可调整呈现顺序`"
            @click="pickWei(label)"
            @keydown="onPillKey('wei', i, $event)"
          >
            {{ label }}
          </button>
        </li>
      </ul>
    </section>

    <!-- ── 筛选 ── -->
    <section class="filters">
      <h3 class="pill-title">全库筛选</h3>
      <div class="filter-grid">
        <label>
          <span>三才</span>
          <select v-model="triheFilter" aria-label="按三才筛选">
            <option value="">不限</option>
            <option value="天">天</option>
            <option value="地">地</option>
            <option value="人">人</option>
          </select>
        </label>
        <label>
          <span>部类</span>
          <select v-model="buFilter" aria-label="按部类筛选">
            <option value="">不限</option>
            <option v-for="b in buOptions" :key="b" :value="b">{{ b }}</option>
          </select>
        </label>
        <label>
          <span>毒性</span>
          <select v-model="duFilter" aria-label="按毒性筛选">
            <option value="">不限</option>
            <option v-for="d in duOptions" :key="d" :value="d">{{ d }}</option>
          </select>
        </label>
      </div>
    </section>

    <!-- ── 结果 ── -->
    <section class="results">
      <h3 class="pill-title">
        共 {{ results.length }} 味
        <button v-if="results.length !== library.length" type="button" class="reset" @click="resetFilters">
          重置筛选
        </button>
      </h3>

      <!-- 空态 -->
      <div v-if="!results.length" class="state state--empty" role="status">
        <p class="state-title">全库无此药</p>
        <p class="state-desc">当前条件下没有匹配的药，可以放宽：</p>
        <ul class="hint-list">
          <li v-for="hint in relaxHints" :key="hint">
            <button type="button" class="hint" @click="resetFilters">{{ hint }}</button>
          </li>
          <li v-if="!relaxHints.length">
            <button type="button" class="hint" @click="resetFilters">查看全部 573 味</button>
          </li>
        </ul>
      </div>

      <ul v-else class="result-list">
        <li v-for="h in results" :key="h.slug">
          <button
            type="button"
            class="result"
            :class="{ current: h.slug === selected }"
            :aria-current="h.slug === selected ? 'true' : undefined"
            @click="emit('select', h.slug)"
          >
            <span class="result-name">{{ h.name }}</span>
            <span class="result-meta">
              {{ h.qiwei.wei.join('·') || '—' }} · {{ h.qiwei.xing || '—' }} ·
              {{ h.bu || '—' }}
            </span>
          </button>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.finder {
  --bc-tian: var(--ysg-brand-glow);
  --bc-di: var(--ysg-gold-500);
  --bc-ren: var(--ysg-gold-300);
  --bc-danger: #d2603f;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px;
  border: 1px solid rgba(201, 163, 85, 0.22);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(26, 16, 51, 0.7), rgba(10, 5, 23, 0.88));
  color: var(--ysg-paper-200);
  font-family: var(--ysg-font-sans);
}

.search {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.search-label {
  font-size: 10px;
  letter-spacing: 2px;
  color: var(--ysg-paper-400);
}

.search input {
  width: 100%;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid rgba(201, 163, 85, 0.3);
  background: rgba(10, 5, 23, 0.7);
  color: var(--ysg-paper-100);
  font-size: 13px;
  font-family: var(--ysg-font-sans);
}

.search input:focus-visible {
  outline: 2px solid var(--bc-tian);
  outline-offset: 1px;
}

.pill-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pill-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font-size: 11px;
  letter-spacing: 2px;
  color: var(--bc-ren);
  font-family: var(--ysg-font-serif);
  font-weight: 400;
}

.pill-hint {
  font-size: 10px;
  letter-spacing: 0;
  color: var(--ysg-paper-400);
}

.pill-row {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  gap: 6px;
}

.pill-item.over {
  outline: 1px dashed var(--bc-tian);
  outline-offset: 2px;
  border-radius: 999px;
}

.qi-pill,
.wei-pill {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid rgba(201, 163, 85, 0.4);
  background: rgba(10, 5, 23, 0.7);
  color: var(--ysg-paper-200);
  font-family: var(--ysg-font-serif);
  font-size: 14px;
  cursor: grab;
}

.qi-pill.zone-天 {
  border-color: rgba(200, 162, 232, 0.55);
  color: var(--bc-tian);
}

.wei-pill.zone-地 {
  border-color: rgba(201, 163, 85, 0.55);
  color: var(--bc-di);
}

.qi-pill:active,
.wei-pill:active {
  cursor: grabbing;
}

.qi-pill:focus-visible,
.wei-pill:focus-visible {
  outline: 2px solid var(--bc-tian);
  outline-offset: 2px;
}

.filters {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.filter-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.filter-grid label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 10px;
  color: var(--ysg-paper-400);
}

.filter-grid select {
  padding: 5px 6px;
  border-radius: 6px;
  border: 1px solid rgba(201, 163, 85, 0.3);
  background: rgba(10, 5, 23, 0.7);
  color: var(--ysg-paper-100);
  font-size: 12px;
  font-family: var(--ysg-font-sans);
}

.results {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 auto;
  min-height: 0;
}

.reset {
  margin-left: auto;
  padding: 1px 8px;
  border-radius: 6px;
  border: 1px solid rgba(201, 163, 85, 0.34);
  background: transparent;
  color: var(--ysg-paper-200);
  font-size: 10px;
  cursor: pointer;
}

.result-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

/**
 * 窄屏：左列没有确定高度，flex 的 1 1 auto 会把 573 条全撑开，
 * 页面会长到几万像素。这里给一个视口上限，结果区自己滚。
 */
@media (max-width: 960px) {
  .result-list {
    max-height: 46vh;
  }
}

.result {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 6px 9px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ysg-paper-200);
  cursor: pointer;
  text-align: left;
}

.result:hover {
  border-color: rgba(201, 163, 85, 0.34);
}

.result.current {
  border-color: var(--bc-di);
  background: rgba(201, 163, 85, 0.12);
}

.result:focus-visible {
  outline: 2px solid var(--bc-tian);
  outline-offset: 1px;
}

.result-name {
  font-family: var(--ysg-font-serif);
  font-size: 14px;
  color: var(--ysg-paper-100);
}

.result-meta {
  font-size: 10px;
  color: var(--ysg-paper-400);
  font-family: var(--ysg-font-mono);
}

/* ── 空态 ── */
.state {
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
}

.state--empty {
  border: 1px dashed rgba(201, 163, 85, 0.3);
}

.state-title {
  margin: 0 0 3px;
  font-family: var(--ysg-font-serif);
  font-size: 13px;
  color: var(--bc-ren);
}

.state-desc {
  margin: 0 0 6px;
  color: var(--ysg-paper-400);
}

.hint-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hint {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid rgba(200, 162, 232, 0.42);
  background: transparent;
  color: var(--bc-tian);
  font-size: 11px;
  cursor: pointer;
}
</style>
