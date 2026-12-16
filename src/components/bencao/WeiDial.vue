<script setup lang="ts">
/**
 * 味盘 · 五味（可点选）
 *
 * ════════════════════════════════════════════════════════════════════
 *  五味按五行位序落位（与站内五行盘同角度）：
 *      酸木 198° · 苦火 270° · 甘土 342° · 辛金 54° · 咸水 126°
 *  每格带「味之能」（收 / 泄 / 补 / 散 / 软，取自 `utils/bencao/dims`）与所入之脏。
 *
 *  配色取 `WUXING_COLORS`，不引入新色相。
 *  受控组件：选中态由父组件传入，点选只 emit，不自带状态。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, useId } from 'vue'

import { WEI_VALUES } from '@/utils/bencao/dims'
import type { WeiKey } from '@/utils/bencao/qiweiShi'
import { WUXING_COLORS, type WuxingElement } from '@/utils/wuxing'
import { polar, ringSectorPath, textTransform } from '@/utils/yixiang/geometry'

const props = withDefaults(defineProps<{ selected: readonly WeiKey[]; compact?: boolean }>(), {
  compact: false,
})
const emit = defineEmits<{ toggle: [key: WeiKey] }>()

const CX = 300
const CY = 300
const R_IN = 112
const R_OUT = 252
/** 扇区之间留的缝（度） */
const PAD = 2
/** 「味之能」副题的半径（与大字的径向间距要够，否则压字） */
const ACT_R = 118
/** 外圈注记（入肝）的半径 */
const RIM_R = 276

interface WeiCellDef {
  key: WeiKey
  /** 扇区中心角（SVG 空间） */
  angle: number
  element: WuxingElement
  rim: string
}

const CELLS: readonly WeiCellDef[] = [
  { key: '酸', angle: 198, element: '木', rim: '入肝' },
  { key: '苦', angle: 270, element: '火', rim: '入心' },
  { key: '甘', angle: 342, element: '土', rim: '入脾' },
  { key: '辛', angle: 54, element: '金', rim: '入肺' },
  { key: '咸', angle: 126, element: '水', rim: '入肾' },
]

const glowId = `wei-glow-${useId()}`

/** 外圈注记的落点（水平排） */
const rimPoint = (angle: number) => {
  const [x, y] = polar(CX, CY, RIM_R, angle)
  return { x: x.toFixed(2), y: y.toFixed(2) }
}

const cells = computed(() =>
  CELLS.map((c) => {
    const on = props.selected.includes(c.key)
    const act = WEI_VALUES.find((w) => w.key === c.key)?.action ?? ''
    const [bx, by] = polar(CX, CY, 192, c.angle)
    return {
      ...c,
      on,
      act,
      color: WUXING_COLORS[c.element],
      path: ringSectorPath(CX, CY, R_IN, R_OUT, c.angle - 36 + PAD, c.angle + 36 - PAD),
      bx,
      by,
      // 副题沿弧排（站内 textTransform 口径：上/下半盘都保持正立）
      actLabel: textTransform(CX, CY, ACT_R, c.angle),
      // 外圈注记取水平排：沿弧排会因倾斜而蹭到大字
      rimLabel: `translate(${rimPoint(c.angle).x} ${rimPoint(c.angle).y})`,
      title: `${c.key} · ${act} · ${c.rim} · 点击${on ? '取消' : '选中'}`,
    }
  }),
)
</script>

<template>
  <svg
    class="wei-dial"
    :class="{ 'is-compact': compact }"
    viewBox="0 0 600 600"
    preserveAspectRatio="xMidYMid meet"
    role="group"
    aria-label="味盘：五味（酸、苦、甘、辛、咸）"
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
      :data-wei="c.key"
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
      <text class="cell-act halo" :transform="c.actLabel">{{ c.act }}</text>
      <text class="cell-rim halo" :transform="c.rimLabel">{{ c.rim }}</text>
    </g>

    <g class="hub">
      <circle class="hub-bg" :cx="CX" :cy="CY" r="86" />
      <text class="hub-char" :x="CX" :y="CY - 10">味</text>
      <text class="hub-sub" :x="CX" :y="CY + 36">五味</text>
    </g>
  </svg>
</template>

<style scoped>
.wei-dial text {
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

.cell {
  cursor: pointer;
  outline: none;
}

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
  font-size: 58px;
  font-weight: 700;
  fill: #ece5fb;
}

.cell.is-on .cell-char {
  fill: #fffaf0;
}

.cell-act {
  font-size: 21px;
  fill: #a396c2;
}

.cell-rim {
  font-size: 17px;
  fill: #8f7bb8;
}

.cell.is-on .cell-act {
  fill: #fff3d0;
}

.cell.is-on .cell-rim {
  fill: #efd9a6;
}

.hub-bg {
  fill: #0f0a1e;
  stroke: rgba(201, 163, 85, 0.4);
  stroke-width: 1.2;
}

.hub-char {
  font-size: 50px;
  font-weight: 700;
  fill: #e5c987;
}

.hub-sub {
  font-size: 17px;
  fill: #a396c2;
}

/* ── 窄屏：只留大字 ── */
.is-compact .cell-act,
.is-compact .cell-rim,
.is-compact .hub-sub {
  display: none;
}
</style>
