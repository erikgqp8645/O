<script setup lang="ts">
/**
 * 气盘 · 四气（可点选）
 *
 * ════════════════════════════════════════════════════════════════════
 *  四气按四时四方落位（与站内罗盘同一方位：上南下北、左东右西）：
 *      春温 · 左（东）   夏热 · 上（南）   秋凉 · 右（西）   冬寒 · 下（北）
 *  盘心为「平」（冲和守中）。
 *  每格带「气之向」（升浮走表 / 沉降入里，取自 `utils/bencao/dims`）。
 *
 *  配色取 `WUXING_COLORS`（温木 · 热火 · 凉金 · 寒水 · 平土），不引入新色相。
 *  受控组件：选中态由父组件传入，点选只 emit，不自带状态。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, useId } from 'vue'

import { QI_VALUES } from '@/utils/bencao/dims'
import type { QiKey } from '@/utils/bencao/qiweiShi'
import { WUXING_COLORS, type WuxingElement } from '@/utils/wuxing'
import { polar, ringSectorPath, textTransform } from '@/utils/yixiang/geometry'

const props = withDefaults(defineProps<{ selected: readonly QiKey[]; compact?: boolean }>(), {
  compact: false,
})
const emit = defineEmits<{ toggle: [key: QiKey] }>()

const CX = 300
const CY = 300
const R_IN = 112
const R_OUT = 252
/** 扇区之间留的缝（度） */
const PAD = 2
/** 「气之向」副题的半径（与大字的径向间距要够，否则压字） */
const DIR_R = 118
/** 外圈注记（夏 · 南）的半径 */
const RIM_R = 276

interface QiCellDef {
  key: QiKey
  /** 扇区中心角（SVG 空间） */
  angle: number
  element: WuxingElement
  rim: string
}

const CELLS: readonly QiCellDef[] = [
  { key: '热', angle: 270, element: '火', rim: '夏 · 南' },
  { key: '凉', angle: 0, element: '金', rim: '秋 · 西' },
  { key: '寒', angle: 90, element: '水', rim: '冬 · 北' },
  { key: '温', angle: 180, element: '木', rim: '春 · 东' },
]

const glowId = `qi-glow-${useId()}`

/** 外圈注记的落点（水平排） */
const rimPoint = (angle: number) => {
  const [x, y] = polar(CX, CY, RIM_R, angle)
  return { x: x.toFixed(2), y: y.toFixed(2) }
}

const cells = computed(() =>
  CELLS.map((c) => {
    const on = props.selected.includes(c.key)
    const dir = QI_VALUES.find((q) => q.key === c.key)?.direction ?? ''
    const [bx, by] = polar(CX, CY, 194, c.angle)
    return {
      ...c,
      on,
      dir,
      color: WUXING_COLORS[c.element],
      path: ringSectorPath(CX, CY, R_IN, R_OUT, c.angle - 45 + PAD, c.angle + 45 - PAD),
      bx,
      by,
      // 副题沿弧排（站内 textTransform 口径：上/下半盘都保持正立）
      dirLabel: textTransform(CX, CY, DIR_R, c.angle),
      // 外圈注记取水平排：沿弧排会因倾斜而蹭到大字
      rimLabel: `translate(${rimPoint(c.angle).x} ${rimPoint(c.angle).y})`,
      title: `${c.key}（${c.rim}）· ${dir} · 点击${on ? '取消' : '选中'}`,
    }
  }),
)

const ping = computed(() => props.selected.includes('平'))
</script>

<template>
  <svg
    class="qi-dial"
    :class="{ 'is-compact': compact }"
    viewBox="0 0 600 600"
    preserveAspectRatio="xMidYMid meet"
    role="group"
    aria-label="气盘：四气（寒、凉、温、热），盘心平"
  >
    <defs>
      <filter :id="glowId" x="-25%" y="-25%" width="150%" height="150%">
        <feGaussianBlur stdDeviation="6" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>

    <circle class="rim" :cx="CX" :cy="CY" r="292" />
    <circle class="hub-ring" :cx="CX" :cy="CY" r="100" />

    <g
      v-for="c in cells"
      :key="c.key"
      class="cell"
      :class="{ 'is-on': c.on }"
      role="button"
      tabindex="0"
      :aria-pressed="c.on"
      :aria-label="c.title"
      :data-qi="c.key"
      @click="emit('toggle', c.key)"
      @keydown.enter.prevent="emit('toggle', c.key)"
      @keydown.space.prevent="emit('toggle', c.key)"
    >
      <title>{{ c.title }}</title>
      <path
        class="cell-bg"
        :d="c.path"
        :fill="c.color"
        :stroke="c.color"
        :filter="c.on ? `url(#${glowId})` : undefined"
      />
      <text class="cell-char halo" :x="c.bx" :y="c.by">{{ c.key }}</text>
      <text class="cell-dir halo" :transform="c.dirLabel">{{ c.dir }}</text>
      <text class="cell-rim halo" :transform="c.rimLabel">{{ c.rim }}</text>
    </g>

    <g
      class="hub"
      :class="{ 'is-on': ping }"
      role="button"
      tabindex="0"
      :aria-pressed="ping"
      aria-label="平 · 冲和守中"
      data-qi="平"
      @click="emit('toggle', '平')"
      @keydown.enter.prevent="emit('toggle', '平')"
      @keydown.space.prevent="emit('toggle', '平')"
    >
      <title>平 · 冲和守中 · 点击{{ ping ? '取消' : '选中' }}</title>
      <circle class="hub-bg" :cx="CX" :cy="CY" r="86" />
      <circle
        class="hub-fill"
        :cx="CX"
        :cy="CY"
        r="70"
        :fill="WUXING_COLORS.土"
        :stroke="WUXING_COLORS.土"
        :filter="ping ? `url(#${glowId})` : undefined"
      />
      <text class="hub-char" :x="CX" :y="CY - 16">平</text>
      <text class="hub-sub" :x="CX" :y="CY + 42">冲和守中</text>
    </g>
  </svg>
</template>

<style scoped>
.qi-dial text {
  font-family: var(--ysg-font-serif);
  pointer-events: none;
  text-anchor: middle;
  dominant-baseline: central;
}

.rim {
  fill: none;
  stroke: rgba(200, 162, 232, 0.18);
  stroke-width: 1;
}

.hub-ring {
  fill: none;
  stroke: #3a3350;
  stroke-width: 1;
}

.halo {
  paint-order: stroke;
  stroke: #07040f;
  stroke-width: 3;
  stroke-linejoin: round;
}

.cell,
.hub {
  cursor: pointer;
  outline: none;
}

/* ── 扇区 ── */
.cell-bg {
  fill-opacity: 0.1;
  stroke-opacity: 0.45;
  stroke-width: 1.1;
  transition:
    fill-opacity 0.15s,
    stroke 0.15s;
}

.cell:hover .cell-bg,
.cell:focus-visible .cell-bg {
  fill-opacity: 0.22;
  stroke-opacity: 0.85;
}

.cell.is-on .cell-bg {
  fill-opacity: 0.42;
  stroke: #e5c987;
  stroke-opacity: 1;
  stroke-width: 3;
}

.cell-char {
  font-size: 60px;
  font-weight: 700;
  fill: #ece5fb;
}

.cell.is-on .cell-char {
  fill: #fffaf0;
}

.cell-dir {
  font-size: 18px;
  fill: #a396c2;
}

.cell-rim {
  font-size: 17px;
  fill: #8f7bb8;
}

.cell.is-on .cell-dir {
  fill: #fff3d0;
}

.cell.is-on .cell-rim {
  fill: #efd9a6;
}

/* ── 盘心「平」 ── */
.hub-bg {
  fill: #0f0a1e;
  stroke: rgba(201, 163, 85, 0.4);
  stroke-width: 1.2;
}

.hub-fill {
  fill-opacity: 0.1;
  stroke-opacity: 0.4;
  stroke-width: 1;
  transition:
    fill-opacity 0.15s,
    stroke 0.15s;
}

.hub:hover .hub-fill,
.hub:focus-visible .hub-fill {
  fill-opacity: 0.22;
  stroke-opacity: 0.85;
}

.hub.is-on .hub-bg {
  stroke: #e5c987;
  stroke-width: 3;
}

.hub.is-on .hub-fill {
  fill-opacity: 0.42;
  stroke: #e5c987;
  stroke-opacity: 1;
}

.hub-char {
  font-size: 52px;
  font-weight: 700;
  fill: #ece5fb;
}

.hub.is-on .hub-char {
  fill: #fffaf0;
}

.hub-sub {
  font-size: 17px;
  fill: #a396c2;
}

.hub.is-on .hub-sub {
  fill: #fff3d0;
}

/* ── 窄屏：只留大字 ── */
.is-compact .cell-dir,
.is-compact .cell-rim,
.is-compact .hub-sub {
  display: none;
}
</style>
