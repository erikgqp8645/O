<script setup lang="ts">
/**
 * 本草 · 药材图展示框（大图轮播 + 缩略图条）
 *
 * ════════════════════════════════════════════════════════════════════
 *  · 版式：内容居中限宽 1040px；桌面 ≥900px 左媒体框 + 右信息栏 232px
 *    （计数、图注/唯一输入框、2 列缩略图竖列）；≤899px 上下布局，
 *    缩略图改底部横条可滑动。
 *  · 媒体框：高 clamp(260px,36vh,380px)（≤899px clamp(200px,32vh,280px)，
 *    ≤520px min(62vw,250px)），宽 = 高 × 原图比例、上限 720px；
 *    图片 onload 后用 naturalWidth/Height 写 --hg-ar（未加载 / jsdom 按 4:3 兜底），
 *    框随图比例，基本消除两侧死黑；仅媒体框保留 1px 紫边 + 12px 圆角。
 *  · 大图舞台：展示当前激活图，点击打开放大层（Teleport 到 body；← → 切换、
 *    Esc / 遮罩关闭、打开时锁 body 滚动）；舞台上带上一张 / 下一张与「i / n」计数。
 *  · 自动轮动：同组多图时每 4.5s 循环切下一张；鼠标悬停在舞台 / 焦点在舞台内、
 *    放大层打开、或系统 prefers-reduced-motion: reduce 时暂停；
 *    手动切图后重置计时；单张不轮动；卸载清理定时器。
 *  · 图注：只保留一份（editable 时为当前图输入框，单行截断 60 字，聚焦显下划线，
 *    清空允许并 emit ''；空图注用文件名 / 占位兜底），缩略图不再重复图注。
 *  · 缩略图：点缩略图把该张设为当前大图；editable 时每张带删除按钮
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
/** 未加载 / jsdom 无 naturalWidth 时的兜底比例（4:3） */
const FALLBACK_AR = 4 / 3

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

/** 单组时把药名 / 张数合并进顶部标题行 */
const singleGroup = computed(() => displayGroups.value.length === 1)

/** 计数「01/05」 */
const pad2 = (n: number) => String(n).padStart(2, '0')
function counterText(d: DisplayGroup): string {
  return `${pad2(d.active + 1)}/${pad2(d.group.images.length)}`
}

/* ── 图片比例：onload 后读 naturalWidth/Height 写入 --hg-ar ─────── */

const ratios = ref<Record<string, number>>({})

function ratioOf(src: string): number {
  const r = ratios.value[src]
  return r && Number.isFinite(r) && r > 0 ? r : FALLBACK_AR
}

function frameStyle(src: string): Record<string, string> {
  return { '--hg-ar': String(ratioOf(src)) }
}

function onImgLoad(src: string, e: Event) {
  const img = e.target as HTMLImageElement | null
  if (!img) return
  const w = img.naturalWidth
  const h = img.naturalHeight
  if (w > 0 && h > 0 && (!ratios.value[src] || Math.abs(ratios.value[src] - w / h) > 1e-4)) {
    ratios.value = { ...ratios.value, [src]: w / h }
  }
}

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
/** 窄屏（≤899px，上下布局）：计数胶囊叠在媒体框左上角，否则放桌面右信息栏 */
const isStacked = useMediaQuery('(max-width: 899px)')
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
      <div class="hg-title-group">
        <h2 id="herb-gallery-title"><b>图</b><span>药材图</span></h2>
        <template v-if="singleGroup && displayGroups[0]">
          <span class="hg-sep" aria-hidden="true">·</span>
          <h3 class="hg-name">
            {{ displayGroups[0]!.group.name }}
            <em v-if="displayGroups[0]!.group.sourceName && displayGroups[0]!.group.sourceName !== displayGroups[0]!.group.name">
              底本作「{{ displayGroups[0]!.group.sourceName }}」
            </em>
            <span class="hg-count">{{ displayGroups[0]!.group.images.length }} 张</span>
          </h3>
        </template>
      </div>
      <p class="hg-hint">点大图放大 · 点缩略图切换 · 自动轮播</p>
      <template v-if="editable">
        <input ref="fileInput" class="hg-file" type="file" accept="image/*" multiple aria-label="选择要上传的图片" @change="onFilesChosen" />
        <button class="hg-upload" type="button" @click="pickFiles">上传图片</button>
      </template>
    </header>

    <div v-for="d in displayGroups" :key="d.group.slug" class="hg-group">
      <h3 v-if="!singleGroup" class="hg-name">
        {{ d.group.name }}
        <em v-if="d.group.sourceName && d.group.sourceName !== d.group.name">底本作「{{ d.group.sourceName }}」</em>
        <span class="hg-count">{{ d.group.images.length }} 张</span>
      </h3>

      <template v-if="d.img">
        <div class="hg-body">
          <!-- 左：媒体框（宽 = 高 × 原图比例，上限 720px；悬停 / 焦点在内暂停轮动） -->
          <div
            class="hg-stage"
            @mouseenter="stageHovered = true"
            @mouseleave="stageHovered = false"
            @focusin="stageFocused = true"
            @focusout="onStageFocusOut"
          >
            <div
              class="hg-frame"
              :style="frameStyle(d.img.src)"
              :data-gallery-ratio="ratioOf(d.img.src).toFixed(4)"
            >
              <span v-if="isStacked" class="hg-counter hg-counter--overlay">{{ counterText(d) }}</span>
              <button
                type="button"
                class="hg-main"
                :aria-label="`放大查看：${shownCaption(d.img)}`"
                :data-gallery-active="d.img.src"
                @click="openAt(d.gi, d.active)"
              >
                <img :src="assetUrl(d.img.src)" :alt="d.img.alt" @load="onImgLoad(d.img.src, $event)" />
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
            </div>
          </div>

          <!-- 右（窄屏为下方）：信息栏 = 计数 + 当前图图注 / 唯一输入框 + 缩略图竖列 -->
          <aside class="hg-rail">
            <span v-if="!isStacked" class="hg-counter">{{ counterText(d) }}</span>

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
              <span v-else class="hg-cap" :title="shownCaption(d.img)">{{ shownCaption(d.img) }}</span>
            </div>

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
                  <img
                    :src="assetUrl(img.src)"
                    :alt="img.alt"
                    loading="lazy"
                    decoding="async"
                    @load="onImgLoad(img.src, $event)"
                  />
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
          </aside>
        </div>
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
  width: min(1040px, calc(100vw - 48px));
  max-width: 100%;
  margin: 0 auto;
  min-width: 0;
  padding: 0;
  --hg-line: rgba(200, 162, 232, 0.15);
  --hg-radius: 12px;
}

.hg-file {
  display: none;
}

.hg-upload {
  margin-left: auto;
  flex: 0 0 auto;
  height: 30px;
  padding: 0 12px;
  border: 1px solid rgba(201, 163, 85, 0.32);
  border-radius: 8px;
  background: transparent;
  color: var(--ysg-gold-200, #efd9a6);
  font: 12px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.hg-upload:hover,
.hg-upload:focus-visible {
  border-color: var(--ysg-gold-300, #e5c987);
  background: rgba(201, 163, 85, 0.08);
  outline: none;
}

.hg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  min-width: 0;
}

.hg-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  min-width: 0;
}

.hg-head h2 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--ysg-font-serif, 'Songti SC', serif);
  font-weight: 600;
  white-space: nowrap;
}

.hg-head h2 b {
  font-size: 22px;
  line-height: 1;
  color: var(--ysg-brand-glow, #c8a2e8);
}

.hg-head h2 span {
  font-size: 13px;
  color: var(--ysg-gold-400, #d7b872);
  letter-spacing: 0.12em;
}

.hg-sep {
  color: #6f5d93;
  font-size: 13px;
  line-height: 1;
}

.hg-hint {
  margin: 0;
  min-width: 0;
  font-size: 12px;
  color: #9a8ab5;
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
  gap: 0 8px;
  font: 600 15px/1.2 var(--ysg-font-serif, 'Songti SC', serif);
  color: #efd9a6;
  letter-spacing: 0.06em;
}

.hg-name em {
  font-style: normal;
  font-size: 12px;
  font-weight: 400;
  color: #8f7bb8;
  letter-spacing: 0;
}

.hg-count {
  font-size: 12px;
  font-weight: 400;
  color: #9a8ab5;
  letter-spacing: 0;
}

/* ── 桌面：左媒体框 + 右信息栏 232px ── */
.hg-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 232px;
  gap: 16px;
  align-items: center;
  min-width: 0;
}

.hg-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
}

.hg-frame {
  position: relative;
  box-sizing: border-box;
  --hg-h: clamp(260px, 36vh, 380px);
  width: min(100%, 720px, calc(var(--hg-h) * var(--hg-ar, 1.3333)));
  aspect-ratio: var(--hg-ar, 4 / 3);
  height: auto;
  max-width: 100%;
  border: 1px solid var(--hg-line);
  border-radius: var(--hg-radius);
  background: #0d0a13;
}

.hg-main {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: calc(var(--hg-radius) - 1px);
  background: #0d0a13;
  cursor: zoom-in;
  overflow: hidden;
}

.hg-main img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #0d0a13;
}

.hg-main:hover img,
.hg-main:focus-visible img {
  filter: brightness(1.04);
}

.hg-main:focus-visible {
  outline: 2px solid var(--ysg-gold-300, #e5c987);
  outline-offset: -2px;
}

/* 箭头叠框内左右 8px：40px 圆钮，桌面可点 ≥36px，窄屏不出界 */
.hg-stage-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid rgba(200, 162, 232, 0.28);
  border-radius: 50%;
  background: rgba(13, 10, 19, 0.72);
  color: #efd9a6;
  font: 22px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
}

.hg-stage-nav:hover,
.hg-stage-nav:focus-visible {
  border-color: var(--ysg-gold-300, #e5c987);
  outline: none;
}

.hg-stage-prev {
  left: 8px;
}

.hg-stage-next {
  right: 8px;
}

/* 计数胶囊 11px：桌面在信息栏顶部，窄屏叠媒体框左上角 */
.hg-counter {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(5, 3, 7, 0.72);
  border: 1px solid var(--hg-line);
  color: #efd9a6;
  font-size: 11px;
  line-height: 1.4;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
}

.hg-counter--overlay {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
}

/* ── 右信息栏：计数 / 图注 / 2 列缩略图竖列 ── */
.hg-rail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 232px;
  min-width: 0;
}

.hg-caption {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 30px;
}

.hg-cap {
  display: block;
  width: 100%;
  font-size: 13px;
  line-height: 1.5;
  color: #d6c8ea;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 去独立边框：单行截断，聚焦显金色下划线 */
.hg-cap-edit {
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 4px 0;
  border: 0;
  border-bottom: 1px solid transparent;
  border-radius: 0;
  background: transparent;
  color: var(--ysg-paper-200, #f5efe0);
  font: 13px/1.5 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  text-overflow: ellipsis;
}

.hg-cap-edit:hover {
  border-bottom-color: rgba(200, 162, 232, 0.2);
}

.hg-cap-edit:focus {
  outline: none;
  border-bottom-color: var(--ysg-gold-300, #e5c987);
}

.hg-cap-edit::placeholder {
  color: #8f7bb8;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* ── 缩略图：桌面 2 列竖列 96×68，最多 6 张可见，多余栏内滚动 ── */
.hg-strip {
  display: grid;
  grid-template-columns: repeat(2, 96px);
  grid-auto-rows: 68px;
  gap: 8px;
  align-content: start;
  margin: 0;
  padding: 0 2px 2px 0;
  min-width: 0;
  max-width: 100%;
  max-height: 220px;
  list-style: none;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
}

.hg-strip-item {
  position: relative;
  min-width: 0;
}

.hg-del {
  position: absolute;
  top: 2px;
  right: 2px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid rgba(229, 160, 160, 0.55);
  border-radius: 50%;
  background: rgba(5, 3, 7, 0.82);
  color: #e5a0a0;
  font: 14px/1 var(--ysg-font-sans, sans-serif);
  cursor: pointer;
}

.hg-del:hover {
  background: rgba(229, 160, 160, 0.25);
}

.hg-thumb {
  display: block;
  width: 96px;
  height: 68px;
  padding: 0;
  border: 1px solid rgba(200, 162, 232, 0.14);
  border-radius: 8px;
  background: #0d0a13;
  cursor: pointer;
  overflow: hidden;
  opacity: 0.72;
  transition:
    border-color 0.15s,
    opacity 0.15s;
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
  color: #9a8ab5;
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

/* 触屏：给删除 / 箭头按钮等效 44px 热区 */
@media (pointer: coarse) {
  .hg-del::after {
    content: '';
    position: absolute;
    inset: -8px;
    border-radius: 50%;
  }

  .hg-stage-nav::after {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: 50%;
  }
}

/* ── 窄屏 / 平板：上下布局 ── */
@media (max-width: 899px) {
  .herb-gallery {
    gap: 6px;
  }

  .hg-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    align-items: stretch;
  }

  .hg-stage {
    width: 100%;
  }

  .hg-frame {
    --hg-h: clamp(200px, 32vh, 280px);
  }

  .hg-rail {
    width: 100%;
    gap: 6px;
  }

  .hg-caption {
    min-height: 26px;
  }

  .hg-strip {
    display: flex;
    gap: 8px;
    max-height: none;
    padding: 0 0 2px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
  }

  .hg-strip::-webkit-scrollbar {
    display: none;
  }

  .hg-thumb {
    width: 80px;
    height: 56px;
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

/* 手机：390 框高 min(62vw,250px)，缩略图 64×48 横滑；容器宽 = 视口 - 24 */
@media (max-width: 520px) {
  .herb-gallery {
    width: min(1040px, calc(100vw - 24px));
  }

  .hg-frame {
    --hg-h: min(62vw, 250px);
  }

  .hg-strip {
    gap: 6px;
  }

  .hg-thumb {
    width: 64px;
    height: 48px;
  }

  .hg-del {
    top: 0;
    right: 0;
  }
}

/* 提示文字 ≤768 隐藏，标题行保持紧凑 */
@media (max-width: 768px) {
  .hg-hint {
    display: none;
  }

  .hg-upload {
    height: 28px;
    padding: 0 10px;
  }
}
</style>
