<script setup lang="ts">
/**
 * 本草 · 药材图展示框
 *
 * ════════════════════════════════════════════════════════════════════
 *  一张或几张图横排成缩略图条（窄屏横向滑动），点任意一张弹出放大层：
 *  左右键 / 按钮切图，Esc / 点遮罩关闭。
 *
 *  数据来自 `@/data/bencao/images` 的 `HERB_IMAGE_GROUPS`（按药分组）；
 *  图片路径写站内绝对路径，渲染时用 `withBase` 拼站点 base。
 *  受控程度：只读展示，不改数据。自检见 `src/components/bencao/__tests__/HerbGallery.spec.ts`。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { HERB_IMAGE_GROUPS, type HerbImage, type HerbImageGroup } from '@/data/bencao/images'

/**
 * 站点 base 前缀（VitePress 的 `base: '/O/'` 会注入 `import.meta.env.BASE_URL`）。
 * 不用 `withBase()`：那会拉进整个 vitepress 运行时，jsdom 单测里无法加载。
 */
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
function assetUrl(src: string): string {
  return `${BASE}${src.startsWith('/') ? src : `/${src}`}`
}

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
 * 输入框绑的是原值（`img.caption`），所以清空后输入框保持空白、不会被回填（问题 9）。
 */
function shownCaption(img: HerbImage): string {
  return img.caption || img.fallbackCaption || img.alt || '（无图注）'
}

/** editable 时图注变输入框：blur / Enter 提交（有变化才 emit）；允许清空 → 发空值 */
function commitCaption(gi: number, ii: number, e: Event) {
  const input = e.target as HTMLInputElement
  const next = input.value.trim().slice(0, 60)
  const prev = props.groups?.[gi]?.images[ii]?.caption ?? ''
  // 不再 `next || prev`：那样清空会被静默回填旧图注，接口永远收不到空值（问题 9）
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

function step(delta: 1 | -1) {
  const v = view.value
  if (!v) return
  const total = groups.value[v.g]?.images.length ?? 0
  if (total < 2) return
  view.value = { g: v.g, i: (v.i + delta + total) % total }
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

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  if (typeof document !== 'undefined' && view.value) document.body.style.overflow = prevOverflow
})
</script>

<template>
  <section v-if="show" class="herb-gallery" aria-labelledby="herb-gallery-title">
    <header class="hg-head">
      <h2 id="herb-gallery-title"><b>图</b><span>药材图</span></h2>
      <p class="hg-hint">点缩略图放大 · ← → 切换 · Esc 关闭</p>
      <template v-if="editable">
        <input ref="fileInput" class="hg-file" type="file" accept="image/*" multiple aria-label="选择要上传的图片" @change="onFilesChosen" />
        <button class="hg-upload" type="button" @click="pickFiles">上传图片</button>
      </template>
    </header>

    <div v-for="(g, gi) in groups" :key="g.slug" class="hg-group">
      <h3 class="hg-name">
        {{ g.name }}
        <em v-if="g.sourceName && g.sourceName !== g.name">底本作「{{ g.sourceName }}」</em>
        <span class="hg-count">{{ g.images.length }} 张</span>
      </h3>
      <ul class="hg-strip">
        <li v-for="(img, ii) in g.images" :key="img.src">
          <button
            type="button"
            class="hg-thumb"
            :aria-label="`放大查看：${shownCaption(img)}`"
            :data-gallery-src="img.src"
            @click="openAt(gi, ii)"
          >
            <img :src="assetUrl(img.src)" :alt="img.alt" loading="lazy" decoding="async" />
            <span class="hg-cap">{{ shownCaption(img) }}</span>
          </button>
          <input
            v-if="editable"
            class="hg-cap-edit"
            :value="img.caption"
            :aria-label="`改图注（当前：${img.caption || '空'}）`"
            maxlength="60"
            placeholder="图注（可留空）"
            @change="commitCaption(gi, ii, $event)"
            @keyup.enter="($event.target as HTMLInputElement).blur()"
          />
          <button
            v-if="editable"
            type="button"
            class="hg-del"
            :aria-label="`删除图片：${shownCaption(img)}`"
            :data-gallery-del="ii"
            @click.stop="onRemove(gi, ii)"
          >
            ×
          </button>
        </li>
      </ul>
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
  padding: 16px 0 4px;
  border-top: 1px solid rgba(200, 162, 232, 0.14);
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

.hg-del {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 1px solid rgba(229, 160, 160, 0.6);
  border-radius: 50%;
  background: rgba(5, 3, 7, 0.75);
  color: #e5a0a0;
  font: 13px/1 var(--ysg-font-sans, sans-serif);
  cursor: pointer;
}

.hg-del:hover {
  background: rgba(229, 160, 160, 0.25);
}

.hg-cap-edit {
  display: block;
  width: 100%;
  margin-top: 3px;
  padding: 2px 6px;
  border: 1px solid rgba(200, 162, 232, 0.25);
  border-radius: 4px;
  background: rgba(5, 3, 7, 0.6);
  color: var(--ysg-paper-200, #f5efe0);
  font: 11px/1.5 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  box-sizing: border-box;
}

.hg-empty {
  margin: 0.4rem 0 0;
  font-size: 12.5px;
  color: #7f6fa8;
}

.hg-head {
  display: flex;
  align-items: baseline;
  gap: 14px;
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
  font-size: 12.5px;
  color: var(--ysg-purple-200, #a48bcf);
}

.hg-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.hg-name {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 10px;
  font: 600 15px/1 var(--ysg-font-serif, 'Songti SC', serif);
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

.hg-strip li {
  position: relative;
}

.hg-strip {
  display: flex;
  gap: 10px;
  margin: 0;
  padding: 0 0 6px;
  list-style: none;
  overflow-x: auto;
  scrollbar-width: thin;
}

.hg-strip > li {
  flex: 0 0 auto;
}

.hg-thumb {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 150px;
  padding: 0;
  border: 1px solid rgba(200, 162, 232, 0.24);
  border-radius: 8px;
  background: #0d0a13;
  color: #c8b3e0;
  text-align: left;
  cursor: zoom-in;
  overflow: hidden;
  transition:
    border-color 0.15s,
    transform 0.15s;
}

.hg-thumb:hover,
.hg-thumb:focus-visible {
  border-color: var(--ysg-gold-300, #e5c987);
  transform: translateY(-1px);
  outline: none;
}

.hg-thumb img {
  display: block;
  width: 100%;
  height: 100px;
  object-fit: cover;
  background: #07040f;
}

.hg-cap {
  display: block;
  padding: 0 8px 8px;
  font-size: 12px;
  line-height: 1.45;
  color: #a48bcf;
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
  .hg-thumb {
    width: 128px;
  }

  .hg-thumb img {
    height: 86px;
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
</style>
