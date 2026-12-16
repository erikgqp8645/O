<script setup lang="ts">
/**
 * 本草 · 侧栏「搜索药材 + 药目目录」
 *
 * ════════════════════════════════════════════════════════════════
 *  只挂在气味时三盘页的侧栏顶部（Teleport 到 #sidebar-top-slot）：
 *    · 搜索框：573 味药名 / 别名 / 目录药目模糊搜，点结果 → emit select 回填编辑器
 *    · 药目目录：按「卷 · 部」分组可折叠（34 部），点药名 → emit select
 *    · 当前药（current）所在部自动展开并高亮该药
 *  纯展示组件：不自己加载/保存数据，表单值来自父组件。
 *
 *  自检见 `src/components/bencao/__tests__/HerbCatalogNav.spec.ts`。
 * ════════════════════════════════════════════════════════════════
 */
import { computed, ref, watch } from 'vue'
import {
  buildCatalogGroups,
  searchHerbs,
  type HerbCatalogGroup,
  type HerbCatalogSource
} from '@/utils/bencao/herbCatalog'

defineOptions({ name: 'HerbCatalogNav' })

/** 搜索结果一次最多渲染条数（573 味全量时防长列表卡顿） */
const SEARCH_LIMIT = 60

const props = defineProps<{
  /** 当前编辑的药（slug）：高亮并自动展开所在部 */
  current?: string
  /** 药目数据（默认底本全库 573 味；测试可注入子集） */
  herbs?: readonly HerbCatalogSource[]
}>()

const emit = defineEmits<{ select: [slug: string] }>()

const query = ref('')
const searching = computed(() => query.value.trim().length > 0)
const matches = computed(() => (searching.value ? searchHerbs(query.value, props.herbs) : []))
const shown = computed(() => matches.value.slice(0, SEARCH_LIMIT))
const hiddenCount = computed(() => Math.max(0, matches.value.length - shown.value.length))

const groups = computed<HerbCatalogGroup[]>(() => buildCatalogGroups(props.herbs))
const total = computed(() => groups.value.reduce((n, g) => n + g.herbs.length, 0))

const openKeys = ref<string[]>([])
function isOpen(key: string): boolean {
  return openKeys.value.includes(key)
}
function toggle(key: string) {
  openKeys.value = isOpen(key)
    ? openKeys.value.filter((k) => k !== key)
    : [...openKeys.value, key]
}

// 当前药所在部自动展开（换药时随之展开新部，不收起用户已手动展开的部）
const currentGroupKey = computed(
  () => groups.value.find((g) => g.herbs.some((h) => h.slug === props.current))?.key ?? null
)
watch(
  currentGroupKey,
  (key) => {
    if (key && !openKeys.value.includes(key)) openKeys.value = [...openKeys.value, key]
  },
  { immediate: true }
)

function pick(slug: string) {
  emit('select', slug)
  query.value = ''
}
function clearQuery() {
  query.value = ''
}
</script>

<template>
  <div class="hcn">
    <!-- 搜索框（吸顶） -->
    <div class="hcn-search" role="search">
      <div class="hcn-input-wrap">
        <input
          v-model="query"
          class="hcn-input"
          type="search"
          placeholder="搜索药材：药名 / 别名"
          aria-label="搜索药材"
          autocomplete="off"
          spellcheck="false"
        />
        <button
          v-if="searching"
          class="hcn-clear"
          type="button"
          aria-label="清空搜索"
          @click="clearQuery"
        >
          ×
        </button>
      </div>
    </div>

    <!-- 搜索结果 -->
    <div v-if="searching" class="hcn-results" aria-live="polite">
      <p class="hcn-meta">
        <template v-if="matches.length">匹配 {{ matches.length }} 味</template>
        <template v-else>没有匹配的药名</template>
      </p>
      <ul v-if="shown.length" class="hcn-list">
        <li v-for="h in shown" :key="h.slug">
          <button
            class="hcn-result"
            :class="{ 'is-current': h.slug === current }"
            type="button"
            @click="pick(h.slug)"
          >
            <span class="hcn-rname">{{ h.name }}</span>
            <span class="hcn-rsub">{{ h.bu }}</span>
          </button>
        </li>
      </ul>
      <p v-if="hiddenCount" class="hcn-meta hcn-meta--more">
        还有 {{ hiddenCount }} 味，继续输入可缩小范围
      </p>
    </div>

    <!-- 药目目录 -->
    <div v-else class="hcn-tree">
      <div class="hcn-tree-head">
        <span class="hcn-tree-title">药目目录</span>
        <span class="hcn-total">{{ total }} 味</span>
      </div>
      <div v-for="g in groups" :key="g.key" class="hcn-group">
        <button
          class="hcn-group-btn"
          type="button"
          :aria-expanded="isOpen(g.key)"
          @click="toggle(g.key)"
        >
          <span class="hcn-caret" aria-hidden="true">{{ isOpen(g.key) ? '▾' : '▸' }}</span>
          <span class="hcn-gname">{{ g.label }}</span>
          <span class="hcn-gcount">{{ g.herbs.length }}</span>
        </button>
        <ul v-if="isOpen(g.key)" class="hcn-list hcn-list--herbs">
          <li v-for="h in g.herbs" :key="h.slug">
            <button
              class="hcn-herb"
              :class="{ 'is-current': h.slug === current }"
              type="button"
              :aria-current="h.slug === current ? 'true' : undefined"
              @click="pick(h.slug)"
            >
              {{ h.name }}
            </button>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hcn {
  font-family: 'Arial', 'PingFang SC', sans-serif;
  color: #ddd;
  user-select: none;
}

/* ─── 搜索框 ─── */
.hcn-search {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #0a0a0a;
  padding: 10px 12px 8px;
  border-bottom: 1px solid #1c1c1c;
}
.hcn-input-wrap {
  position: relative;
}
.hcn-input {
  width: 100%;
  box-sizing: border-box;
  background: #141414;
  border: 1px solid #2a2a2a;
  border-radius: 6px;
  color: #eee;
  font-size: 12px;
  line-height: 1.4;
  padding: 7px 26px 7px 9px;
  outline: none;
  transition: border-color 0.15s;
}
.hcn-input::placeholder {
  color: #666;
}
.hcn-input:focus {
  border-color: #ffcc00;
}
.hcn-input::-webkit-search-cancel-button {
  display: none;
}
.hcn-clear {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #888;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  padding: 0;
}
.hcn-clear:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.08);
}

/* ─── 结果 / 目录通用列表 ─── */
.hcn-meta {
  margin: 0;
  padding: 8px 12px 4px;
  font-size: 11px;
  color: #888;
}
.hcn-meta--more {
  padding-top: 4px;
  color: #777;
}
.hcn-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.hcn-result,
.hcn-herb {
  display: flex;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: #bbb;
  font-family: inherit;
  transition: background 0.12s, color 0.12s;
}
.hcn-result {
  padding: 6px 12px;
  font-size: 12.5px;
}
.hcn-result:hover,
.hcn-herb:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #fff;
}
.hcn-rname {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hcn-rsub {
  flex: 0 0 auto;
  font-size: 10.5px;
  color: #666;
}
.hcn-result.is-current,
.hcn-herb.is-current {
  color: #ffcc00;
  font-weight: 600;
  background: rgba(255, 204, 0, 0.08);
}

/* ─── 目录树 ─── */
.hcn-tree {
  padding-bottom: 6px;
}
.hcn-tree-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 14px 5px;
}
.hcn-tree-title {
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 1px;
  color: #ffcc00;
}
.hcn-total {
  font-size: 10.5px;
  color: #666;
}
.hcn-group {
  border-top: 1px solid #141414;
}
.hcn-group-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 7px 12px;
  border: none;
  background: transparent;
  color: #ccc;
  font-family: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s;
}
.hcn-group-btn:hover {
  background: rgba(255, 255, 255, 0.04);
}
.hcn-caret {
  flex: 0 0 10px;
  font-size: 10px;
  color: #777;
}
.hcn-gname {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hcn-gcount {
  flex: 0 0 auto;
  min-width: 18px;
  box-sizing: border-box;
  padding: 0 5px;
  border-radius: 8px;
  background: #161616;
  color: #777;
  font-size: 10.5px;
  line-height: 16px;
  text-align: center;
}
.hcn-list--herbs {
  padding: 2px 0 6px;
}
.hcn-herb {
  padding: 4px 12px 4px 34px;
  font-size: 12.5px;
}
</style>
