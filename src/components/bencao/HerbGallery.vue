<script setup lang="ts">
/**
 * 本草 · 药材图展示框（大图轮播 + 缩略图条）
 *
 * ════════════════════════════════════════════════════════════════════
 *  · 大图舞台：展示当前激活图（深色底 contain 居中），点击打开放大层
 *    （Teleport 到 body；← → 切换、Esc / 遮罩关闭、打开时锁 body 滚动）；
 *    舞台上带上一张 / 下一张与「i / n」计数。
 *  · 自动轮动：同组多图时每 4.5s 循环切下一张；鼠标悬停在舞台 / 焦点在舞台内、
 *    放大层打开、或系统 prefers-reduced-motion: reduce 时暂停；
 *    手动切图（上一张 / 下一张 / 缩略图）后重置计时；单张不轮动。
 *  · 图注：大图下方只保留一份（editable 时为当前图输入框，清空允许并 emit ''；
 *    空图注用文件名 / 占位兜底），缩略图上不再重复图注。
 *  · 缩略图条：点缩略图把该张设为当前大图；editable 时每张带删除按钮
 *    （emit remove(gi, ii)，删除后激活索引收敛到合法范围）。
 *
 *  数据来自 `@/data/bencao/images` 的 `HERB_IMAGE_GROUPS`（按药分组）；
 *  图片路径写站内绝对路径，渲染时拼站点 base。
 *  受控程度：只读展示 + emit，不改数据。自检见 `src/components/bencao/__tests__/HerbGallery.spec.ts`。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { useMediaQuery } from '@/composables/useMediaQuery'
import { HERB_IMAGE_GROUPS, type HerbImage, type HerbImageGroup } from '@/data/bencao/images'

/**
 * 站点 base 前缀（VitePress 的 `base: '/O/'` 会注入 `import.meta.env.BASE_URL`）。
 * 不用 `withBase()`：那会拉进整个 vitepress 运行时，jsdom 单测里无法加载。
 */
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
function assetUrl(src: string): string {
  return `${BASE}${src.startsWith('/') ? src : `/${src}`}`
}

/** 自动轮动间隔（毫秒）：约 4–5 秒 */
const ROTATE_MS = 4500

const props = withDefaults(
  defineProps<{
    /** 要展示的图组；省略 = 全部已登记的药材图 */
    groups?: readonly HerbImageGroup[]
    /** 编辑模式：显示上传入口，缩略图带删除按钮（删除 / 上传只 emit，由父组件落库） */
    editable?: boolean
  }>(),
  { editable: false },
)

const emit = defineEmits<{
  upload: [files: File[]]
  remove: [groupIndex: number, imageIndex: number]
  caption: [groupIndex: number, imageIndex: number, caption: string]
}>()

/**
 * 图注兜底显示：图注被清空时不能出现空白，退回文件名 / alt，再不行给占位语。
 * 输入框绑的是原值（`img.caption`），所以清空后输入框保持空白、不会被回填。
 */
function shownCaption(img: HerbImage): string {
  return img.caption || img.fallbackCaption || img.alt || '（无图注）'
}

/** editable 时图注变输入框：blur / Enter 提交（有变化才 emit）；允许清空 → 发空值 */
function commitCaption(gi: number, ii: number, e: Event) {
  const input = e.target as HTMLInputElement
  const next = input.value.trim().slice(0, 60)
  const prev = props.groups?.[gi]?.images[ii]?.caption ?? ''
  // 不再 `next || prev`：那样清空会被静默回填旧图注，接口永远收不到空值
  input.value = next
  if (next !== prev) emit('caption', gi, ii, next)
}

/** 编辑模式没有图组时也渲染外壳（提示可上传） */
const show = computed(() => (props.groups?.length ?? 0) > 0 || props.editable)

const fileInput = ref<HTMLInputElement | null>(null)

function pickFiles() {
  fileInput.value?.click()
}

function onFilesChosen(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])].filter((f) => f.type.startsWith('image/'))
  if (files.length) emit('upload', files)
  input.value = ''
}

function onRemove(gi: number, ii: number) {
  emit('remove', gi, ii)
}

const groups = computed<readonly HerbImageGroup[]>(() => props.groups ?? HERB_IMAGE_GROUPS)

/* ── 当前激活图（按组 slug 记，换药重置为第一张） ─────────────── */

const activeBySlug = ref<Record<string, number>>({})

function activeIndexOf(gi: number): number {
  const g = groups.value[gi]
  if (!g || g.images.length === 0) return 0
  const raw = activeBySlug.value[g.slug] ?? 0
  return Math.min(Math.max(raw, 0), g.images.length - 1)
}

interface DisplayGroup {
  group: HerbImageGroup
  gi: number
  active: number
  img: HerbImage | null
}

const displayGroups = computed<DisplayGroup[]>(() =>
  groups.value.map((group, gi) => {
    const active = activeIndexOf(gi)
    return { group, gi, active, img: group.images[active] ?? null }
  }),
)

/** 放大层状态：哪一组第几张；null = 关闭 */
const view = ref<{ g: number; i: number } | null>(null)

const current = computed(() => {
  const v = view.value
  if (!v) return null
  const group = groups.value[v.g]
  const img = group?.images[v.i]
  if (!group || !img) return null
  return { group, img, i: v.i, total: group.images.length }
})

function openAt(g: number, i: number) {
  view.value = { g, i }
}

function close() {
  view.value = null
}

/** 放大层内切换（同时同步舞台激活图） */
function step(delta: 1 | -1) {
  const v = view.value
  if (!v) return
  const group = groups.value[v.g]
  const total = group?.images.length ?? 0
  if (!group || total < 2) return
  const next = (v.i + delta + total) % total
  view.value = { g: v.g, i: next }
  activeBySlug.value = { ...activeBySlug.value, [group.slug]: next }
}

function onKey(e: KeyboardEvent) {
  if (!view.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    step(1)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    step(-1)
  }
}

/** 放大层打开时锁页面滚动，关闭后还原 */
let prevOverflow = ''
watch(
  () => view.value !== null,
  (open) => {
    if (typeof document === 'undefined') return
    if (open) {
      prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = prevOverflow
    }
  },
)

/* ── 激活图切换与自动轮动 ─────────────────────────────────────── */

/** 系统「减少动态效果」：开启时不自动轮动 */
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const stageHovered = ref(false)
const stageFocused = ref(false)

const canRotate = computed(
  () =>
    !reducedMotion.value &&
    !stageHovered.value &&
    !stageFocused.value &&
    view.value === null &&
    groups.value.some((g) => g.images.length > 1),
)

let rotateTimer: number | null = null

function stopRotation() {
  if (rotateTimer !== null) {
    window.clearInterval(rotateTimer)
    rotateTimer = null
  }
}

function advanceRotation() {
  const next = { ...activeBySlug.value }
  let any = false
  for (const g of groups.value) {
    if (g.images.length < 2) continue
    const cur = Math.min(Math.max(next[g.slug] ?? 0, 0), g.images.length - 1)
    next[g.slug] = (cur + 1) % g.images.length
    any = true
  }
  if (any) activeBySlug.value = next
}

/** 重建计时器：任何一个可轮动的组都会等一个完整的 ROTATE_MS 再切 */
function startRotation() {
  stopRotation()
  if (!canRotate.value || typeof window === 'undefined') return
  rotateTimer = window.setInterval(advanceRotation, ROTATE_MS)
}

watch(canRotate, () => startRotation(), { flush: 'sync' })

/** 手动把某组切到指定索引；手动操作后重置轮动计时 */
function setActiveIndex(gi: number, idx: number) {
  const g = groups.value[gi]
  if (!g || g.images.length === 0) return
  const total = g.images.length
  const next = ((idx % total) + total) % total
  activeBySlug.value = { ...activeBySlug.value, [g.slug]: next }
  startRotation()
}

function stepActive(gi: number, delta: 1 | -1) {
  const g = groups.value[gi]
  if (!g || g.images.length < 2) return
  setActiveIndex(gi, activeIndexOf(gi) + delta)
}

function onStageFocusOut(e: FocusEvent) {
  const root = e.currentTarget as HTMLElement | null
  const next = e.relatedTarget as Node | null
  if (!root || !next || !root.contains(next)) stageFocused.value = false
}

// 换药（图组 slug 集合变化）→ 激活图回到第一张
watch(
  () => groups.value.map((g) => g.slug).join('|'),
  () => {
    activeBySlug.value = {}
    startRotation()
  },
)

// 图组增删图（如删图 / 上传）：激活索引收敛到合法范围，并重置轮动计时
watch(
  () => groups.value.map((g) => `${g.slug}:${g.images.length}`).join('|'),
  () => {
    const next: Record<string, number> = {}
    let changed = false
    for (const g of groups.value) {
      const n = g.images.length
      const cur = activeBySlug.value[g.slug] ?? 0
      const clamped = n > 0 ? Math.min(Math.max(cur, 0), n - 1) : 0
      next[g.slug] = clamped
      if (clamped !== cur) changed = true
    }
    if (changed || Object.keys(next).length !== Object.keys(activeBySlug.value).length) {
      activeBySlug.value = next
    }
    // 放大层指向的图已不存在：夹到新末张 / 整组删空则关闭
    if (view.value) {
      const vg = groups.value[view.value.g]
      if (!vg || vg.images.length === 0) view.value = null
      else if (view.value.i >= vg.images.length) view.value = { g: view.value.g, i: vg.images.length - 1 }
    }
    startRotation()
  },
)

onMounted(() => {
  window.addEventListener('keydown', onKey)
  startRotation()
})
onBeforeUnmount(() => {
  stopRotation()
  window.removeEventListener('keydown', onKey)
  if (typeof document !== 'undefined' && view.value) document.body.style.overflow = prevOverflow
})
</script>

<template>
  <section v-if="show" class="herb-gallery" aria-labelledby="herb-gallery-title">
    <header class="hg-head">
      <h2 id="herb-gallery-title"><b>图</b><span>药材图</span></h2>
      <p class="hg-hint">点大图放大 · 点缩略图切换 · 自动轮播</p>
      <template v-if="editable">
        <input ref="fileInput" class="hg-file" type="file" accept="image/*" multiple aria-label="选择要上传的图片" @change="onFilesChosen" />
        <button class="hg-upload" type="button" @click="pickFiles">上传图片</button>
      </template>
    </header>

    <div v-for="d in displayGroups" :key="d.group.slug" class="hg-group">
      <h3 class="hg-name">
        {{ d.group.name }}
        <em v-if="d.group.sourceName && d.group.sourceName !== d.group.name">底本作「{{ d.group.sourceName }}」</em>
        <span class="hg-count">{{ d.group.images.length }} 张</span>
      </h3>

      <template v-if="d.img">
        <!-- 大图舞台：点击打开放大层；悬停 / 焦点在内暂停自动轮动 -->
        <div
          class="hg-stage"
          @mouseenter="stageHovered = true"
          @mouseleave="stageHovered = false"
          @focusin="stageFocused = true"
          @focusout="onStageFocusOut"
        >
          <button
            type="button"
            class="hg-main"
            :aria-label="`放大查看：${shownCaption(d.img)}`"
            :data-gallery-active="d.img.src"
            @click="openAt(d.gi, d.active)"
          >
            <img :src="assetUrl(d.img.src)" :alt="d.img.alt" />
          </button>
          <button
            v-if="d.group.images.length > 1"
            type="button"
            class="hg-stage-nav hg-stage-prev"
            aria-label="上一张"
            @click="stepActive(d.gi, -1)"
          >
            ‹
          </button>
          <button
            v-if="d.group.images.length > 1"
            type="button"
            class="hg-stage-nav hg-stage-next"
            aria-label="下一张"
            @click="stepActive(d.gi, 1)"
          >
            ›
          </button>
          <span class="hg-counter">{{ d.active + 1 }} / {{ d.group.images.length }}</span>
        </div>

        <!-- 当前图图注：只保留这一份（editable 时是输入框，清空允许并兜底文件名） -->
        <div class="hg-caption">
          <template v-if="editable">
            <label class="sr-only" :for="`hg-cap-${d.group.slug}`">改图注（当前：{{ shownCaption(d.img) }}）</label>
            <input
              :id="`hg-cap-${d.group.slug}`"
              class="hg-cap-edit"
              :value="d.img.caption"
              :aria-label="`改图注（当前：${d.img.caption || '空'}）`"
              :placeholder="d.img.fallbackCaption || '图注（可留空）'"
              maxlength="60"
              @change="commitCaption(d.gi, d.active, $event)"
              @keyup.enter="($event.target as HTMLInputElement).blur()"
            />
          </template>
          <span v-else class="hg-cap">{{ shownCaption(d.img) }}</span>
        </div>

        <!-- 缩略图条：点选切换当前大图；editable 时右上角可删除 -->
        <ul class="hg-strip">
          <li
            v-for="(img, ii) in d.group.images"
            :key="img.src"
            class="hg-strip-item"
            :class="{ 'is-active': ii === d.active }"
          >
            <button
              type="button"
              class="hg-thumb"
              :class="{ 'is-active': ii === d.active }"
              :aria-label="`设为当前大图：${shownCaption(img)}`"
              :aria-pressed="ii === d.active ? 'true' : 'false'"
              :data-gallery-src="img.src"
              :data-gallery-active-thumb="ii === d.active ? 'true' : undefined"
              @click="setActiveIndex(d.gi, ii)"
            >
              <img :src="assetUrl(img.src)" :alt="img.alt" loading="lazy" decoding="async" />
            </button>
            <button
              v-if="editable"
              type="button"
              class="hg-del"
              :aria-label="`删除图片：${shownCaption(img)}`"
              :data-gallery-del="ii"
              @click.stop="onRemove(d.gi, ii)"
            >
              ×
            </button>
          </li>
        </ul>
      </template>
      <p v-else-if="editable" class="hg-empty">暂无图片 · 点右上「上传图片」添加（单张 ≤ 10MB）</p>
    </div>

    <p v-if="editable && !groups.length" class="hg-empty">暂无图片 · 点右上「上传图片」添加（单张 ≤ 10MB）</p>

    <Teleport to="body">
      <div
        v-if="current"
        class="hg-lightbox"
        role="dialog"
        aria-modal="true"
        :aria-label="`${current.group.name} · ${shownCaption(current.img)}`"
        @click.self="close"
      >
        <button class="hg-close" type="button" aria-label="关闭" @click="close">×</button>
        <button
          v-if="current.total > 1"
          class="hg-nav hg-prev"
          type="button"
          aria-label="上一张"
          @click="step(-1)"
        >
          ‹
        </button>
        <figure class="hg-figure">
          <img :src="assetUrl(current.img.src)" :alt="current.img.alt" />
          <figcaption>
            <span>{{ current.group.name }} · {{ shownCaption(current.img) }}</span>
            <em>{{ current.i + 1 }} / {{ current.total }}</em>
          </figcaption>
        </figure>
        <button
          v-if="current.total > 1"
          class="hg-nav hg-next"
          type="button"
          aria-label="下一张"
          @click="step(1)"
        >
          ›
        </button>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.herb-gallery {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 10px 0 0;
}

.hg-file {
  display: none;
}

.hg-upload {
  margin-left: auto;
  flex: 0 0 auto;
  padding: 5px 14px;
  border: 1px solid rgba(201, 163, 85, 0.5);
  border-radius: 6px;
  background: rgba(201, 163, 85, 0.1);
  color: var(--ysg-gold-200, #efd9a6);
  font: 12px/1.4 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
}

.hg-upload:hover {
  border-color: var(--ysg-gold-300, #e5c987);
}

.hg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 14px;
  min-width: 0;
}

.hg-head h2 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 9px;
  font-family: var(--ysg-font-serif, 'Songti SC', serif);
  font-weight: 600;
  white-space: nowrap;
}

.hg-head h2 b {
  font-size: 26px;
  line-height: 1;
  color: var(--ysg-brand-glow, #c8a2e8);
}

.hg-head h2 span {
  font-size: 15px;
  color: var(--ysg-gold-400, #d7b872);
  letter-spacing: 0.1em;
}

.hg-hint {
  margin: 0;
  min-width: 0;
  font-size: 12.5px;
  color: var(--ysg-purple-200, #a48bcf);
}

.hg-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.hg-name {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  font: 600 15px/1.2 var(--ysg-font-serif, 'Songti SC', serif);
  color: #efd9a6;
  letter-spacing: 0.08em;
}

.hg-name em {
  font-style: normal;
  font-size: 12px;
  font-weight: 400;
  color: #8f7bb8;
}

.hg-count {
  font-size: 12px;
  font-weight: 400;
  color: #7f6fa8;
}

/* ── 大图舞台 ── */
.hg-stage {
  position: relative;
  width: 100%;
  height: clamp(180px, 24vh, 260px);
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid rgba(200, 162, 232, 0.22);
  border-radius: 10px;
  background: #07040f;
}

.hg-main {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: zoom-in;
}

.hg-main img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.hg-main:hover img,
.hg-main:focus-visible img {
  filter: brightness(1.04);
}

.hg-main:focus-visible {
  outline: 2px solid var(--ysg-gold-300, #e5c987);
  outline-offset: -2px;
}

.hg-stage-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid rgba(200, 162, 232, 0.4);
  border-radius: 50%;
  background: rgba(20, 12, 36, 0.78);
  color: #efd9a6;
  font: 22px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
}

.hg-stage-nav:hover,
.hg-stage-nav:focus-visible {
  border-color: var(--ysg-gold-300, #e5c987);
  outline: none;
}

.hg-stage-prev {
  left: 10px;
}

.hg-stage-next {
  right: 10px;
}

.hg-counter {
  position: absolute;
  right: 10px;
  bottom: 8px;
  z-index: 2;
  padding: 2px 8px;
  border-radius: 10px;
  background: rgba(5, 3, 7, 0.72);
  color: #efd9a6;
  font-size: 12px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

/* ── 当前图图注（只保留一份） ── */
.hg-caption {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 28px;
}

.hg-cap {
  font-size: 12.5px;
  line-height: 1.5;
  color: #c8b3e0;
  overflow-wrap: anywhere;
}

.hg-cap-edit {
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 4px 8px;
  border: 1px solid rgba(200, 162, 232, 0.25);
  border-radius: 6px;
  background: rgba(5, 3, 7, 0.6);
  color: var(--ysg-paper-200, #f5efe0);
  font: 12px/1.5 var(--ysg-font-sans, 'PingFang SC', sans-serif);
}

.hg-cap-edit::placeholder {
  color: #7f6fa8;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* ── 缩略图条 ── */
.hg-strip {
  display: flex;
  gap: 8px;
  margin: 0;
  padding: 0 0 4px;
  min-width: 0;
  max-width: 100%;
  list-style: none;
  overflow-x: auto;
  scrollbar-width: thin;
}

.hg-strip-item {
  position: relative;
  flex: 0 0 auto;
}

.hg-del {
  position: absolute;
  top: 3px;
  right: 3px;
  z-index: 2;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 1px solid rgba(229, 160, 160, 0.6);
  border-radius: 50%;
  background: rgba(5, 3, 7, 0.8);
  color: #e5a0a0;
  font: 13px/1 var(--ysg-font-sans, sans-serif);
  cursor: pointer;
}

.hg-del:hover {
  background: rgba(229, 160, 160, 0.25);
}

.hg-thumb {
  display: block;
  width: 104px;
  height: 72px;
  padding: 0;
  border: 1px solid rgba(200, 162, 232, 0.24);
  border-radius: 6px;
  background: #07040f;
  cursor: pointer;
  overflow: hidden;
  opacity: 0.72;
  transition:
    border-color 0.15s,
    opacity 0.15s,
    transform 0.15s;
}

.hg-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.hg-thumb:hover,
.hg-thumb:focus-visible {
  opacity: 1;
  border-color: var(--ysg-gold-300, #e5c987);
  outline: none;
}

.hg-thumb.is-active {
  opacity: 1;
  border-color: var(--ysg-gold-300, #e5c987);
  box-shadow: 0 0 0 1px var(--ysg-gold-300, #e5c987);
}

.hg-empty {
  margin: 0;
  font-size: 12.5px;
  color: #7f6fa8;
}

/* ── 放大层 ── */
.hg-lightbox {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: rgba(4, 2, 10, 0.92);
}

.hg-figure {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: min(92vw, 1200px);
}

.hg-figure img {
  display: block;
  max-width: min(88vw, 1200px);
  max-height: 82vh;
  object-fit: contain;
  border-radius: 6px;
  box-shadow: 0 12px 48px rgba(0, 0, 0, 0.7);
  background: #0d0a13;
}

.hg-figure figcaption {
  display: flex;
  align-items: baseline;
  gap: 14px;
  font-size: 14px;
  color: #f5efe0;
}

.hg-figure figcaption em {
  font-style: normal;
  font-size: 13px;
  color: #a48bcf;
}

.hg-close,
.hg-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid rgba(200, 162, 232, 0.35);
  border-radius: 50%;
  background: rgba(20, 12, 36, 0.85);
  color: #efd9a6;
  font: 24px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
}

.hg-close {
  position: absolute;
  top: 16px;
  right: 20px;
}

.hg-close:hover,
.hg-nav:hover,
.hg-close:focus-visible,
.hg-nav:focus-visible {
  border-color: var(--ysg-gold-300, #e5c987);
  outline: none;
}

@media (max-width: 900px) {
  .hg-stage {
    height: clamp(160px, 32vw, 240px);
  }

  .hg-lightbox {
    padding: 12px;
    gap: 4px;
  }

  .hg-nav {
    position: absolute;
    bottom: 18px;
  }

  .hg-prev {
    left: 16px;
  }

  .hg-next {
    right: 16px;
  }

  .hg-figure img {
    max-width: 96vw;
    max-height: 74vh;
  }
}

@media (max-width: 768px) {
  .hg-stage {
    height: clamp(150px, 46vw, 230px);
  }

  .hg-thumb {
    width: 86px;
    height: 60px;
  }
}
</style>
