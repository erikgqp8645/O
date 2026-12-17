<script setup lang="ts">
/**
 * 时盘 · 二十四节气 + 十二月建（可点选）
 *
 * ════════════════════════════════════════════════════════════════════
 *  由外向内：
 *      外缘编号针      每个已选时间一根，编号对应列表
 *      365 日刻度      日 / 五日 / 节气三级，按真实日期落位（与卦气盘同一做法）
 *      十二月建环      节 → 节，正月建寅；格界 = 节气点
 *      二十四节气环    按真实节气日期落位，冬至正下
 *      盘心            焦点时间的读数
 *
 *  方位与锚点：`TERM_ANCHOR`（冬至正下）、正月建寅 —— 与卦气盘同源。
 *  环上的角度一律由 `utils/bencao/qiweiShi` 的 `angleOfDay` 给出，不另起一套角度。
 *
 *  受控组件：已选时间（落位 + 读数）与焦点由父组件传入；
 *  点节气格 / 月建格 / 针只 emit，不自带状态。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed } from 'vue'

import {
  angleOfDay,
  dayNumber,
  ringYearOf,
  spanArcs,
  termSpan,
  type TimeReading,
  type TimeRing,
} from '@/utils/bencao/qiweiShi'
import { getDayOfYear } from '@/utils/chineseCalendar'
import { normalizeAngle, polar, ringSectorPath, textTransform } from '@/utils/yixiang/geometry'

const props = withDefaults(
  defineProps<{
    ring: TimeRing
    /** 已选时间在环上的落位与读数（`describeTime` 的结果，顺序即列表顺序） */
    readings: readonly TimeReading[]
    /** 焦点在 readings 中的下标；-1 = 无 */
    focus?: number
    /** 今日（画「今」刻度）；省略或不在本环年则不画 */
    today?: Date
    compact?: boolean
  }>(),
  { focus: -1, compact: false },
)
const emit = defineEmits<{
  toggleTerm: [termIndex: number]
  toggleMonth: [monthIndex: number]
  pick: [index: number]
}>()

const CX = 400
const CY = 400
const TICK_IN = 356
const TICK_OUT = 372
const M_IN = 306
const M_OUT = 352
const S_IN = 240
const S_OUT = 286
/** 针的编号圆心半径 */
const PIN_R = TICK_OUT + 19
/** 标签文字起点半径：紧贴编号圆外侧，沿半径排 */
const TAG_R = PIN_R + 14
/** 盘外标签最多显示的字数（超长取前 2 字 + 省略号；完整标签在列表与针提示里） */
const TAG_MAX_CHARS = 3
/** 扇区之间留的缝（度） */
const PAD = 0.5
const DAY_MS = 86_400_000
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'

/**
 * 盘外标签的径向排法：文字方向与轴心对齐（沿半径），左侧半盘翻转 180° 保持正立可读。
 *  - 右半盘（0..90 / 270..360）：读向外，锚点 start，字从编号往外排；
 *  - 左半盘（90..270）：读向心，锚点 end，字仍排在编号外侧。
 */
function radialTag(angle: number, tag: string, maxChars: number = TAG_MAX_CHARS) {
  const left = angle > 90 && angle < 270
  const rot = left ? angle + 180 : angle
  const [x, y] = polar(CX, CY, TAG_R, angle)
  const chars = [...tag]
  const shown = chars.length > maxChars ? `${chars.slice(0, maxChars - 1).join('')}…` : tag
  return {
    text: shown,
    tf: `translate(${x.toFixed(3)} ${y.toFixed(3)}) rotate(${rot.toFixed(3)})`,
    anchor: left ? 'end' : 'start',
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 日序 → MM-DD */
function md(dn: number): string {
  const d = new Date(dn * DAY_MS)
  return `${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

/** 日序区间 [start, end) 在环上的起止角与中点；跨 0° 时结束角 +360 */
function sectorAngles(start: number, end: number) {
  const a0 = angleOfDay(props.ring, start)
  let a1 = angleOfDay(props.ring, end)
  if (a1 <= a0) a1 += 360
  return { a0, a1, mid: normalizeAngle((a0 + a1) / 2) }
}

type CellState = '' | 'on' | 'focus'
/** 某格是否被已选时间命中；焦点条目所在的格优先 */
function stateOf(pred: (r: TimeReading) => boolean): CellState {
  const f = props.readings[props.focus]
  if (f && pred(f)) return 'focus'
  return props.readings.some(pred) ? 'on' : ''
}

const termCells = computed(() =>
  props.ring.terms.map((t, k) => {
    const [start, end] = termSpan(props.ring, k)
    const { a0, a1, mid } = sectorAngles(start, end)
    const state = stateOf((r) => r.termIndex === t.index)
    return {
      key: `term-${t.name}`,
      index: t.index,
      name: t.name,
      isJie: t.isJie,
      state,
      path: ringSectorPath(CX, CY, S_IN, S_OUT, a0 + PAD, a1 - PAD),
      label: textTransform(CX, CY, (S_IN + S_OUT) / 2, mid),
      title: `${t.name}（${t.isJie ? '节' : '中气'}）｜${md(start)} → ${md(end)}｜点击${state ? '取消' : '选中'}`,
    }
  }),
)

const monthCells = computed(() =>
  props.ring.months.map((m) => {
    const first = m.spans[0]![0]
    const last = m.spans[m.spans.length - 1]![1]
    const { a0, a1, mid } = sectorAngles(first, last)
    const state = stateOf((r) => r.monthIndex === m.index)
    return {
      key: `month-${m.zhi}`,
      index: m.index,
      name: m.name,
      zhi: m.zhi,
      state,
      path: ringSectorPath(CX, CY, M_IN, M_OUT, a0 + PAD, a1 - PAD),
      label: textTransform(CX, CY, (M_IN + M_OUT) / 2, mid),
      title: `${m.name}建${m.zhi}（${m.startTerm}起）｜${md(first)} → ${md(last)}｜点击${state ? '取消' : '选中'}`,
    }
  }),
)

/** 环界发丝圆 */
const hairlines = [S_IN - 6, S_OUT, M_IN, M_OUT, TICK_OUT + 1]

/** 365 / 366 日刻度：日 / 五日 / 节气三级，按真实日期落位 */
const ticks = computed(() => {
  const ring = props.ring
  const termDays = new Set(ring.terms.map((t) => t.start))
  const out: {
    key: number
    x1: number
    y1: number
    x2: number
    y2: number
    level: 'term' | 'five' | 'day'
  }[] = []
  for (let dn = ring.start; dn < ring.end; dn++) {
    const d = new Date(dn * DAY_MS)
    const isTerm = termDays.has(dn)
    const isFive = getDayOfYear(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) % 5 === 0
    const len = isTerm ? 1 : isFive ? 0.55 : 0.28
    const a = angleOfDay(ring, dn)
    const [x1, y1] = polar(CX, CY, TICK_OUT, a)
    const [x2, y2] = polar(CX, CY, TICK_OUT - (TICK_OUT - TICK_IN) * len, a)
    out.push({ key: dn, x1, y1, x2, y2, level: isTerm ? 'term' : isFive ? 'five' : 'day' })
  }
  return out
})

/** 今日刻度（仅当今日落在本环年；「今」字与编号针太近时只留刻度线，免压字） */
const todayMark = computed(() => {
  const t = props.today
  if (!t || ringYearOf(t) !== props.ring.year) return null
  const frac = (t.getHours() * 60 + t.getMinutes()) / 1440
  const a = angleOfDay(props.ring, dayNumber(t.getFullYear(), t.getMonth() + 1, t.getDate()) + frac)
  const [x1, y1] = polar(CX, CY, TICK_OUT + 2, a)
  const [x2, y2] = polar(CX, CY, TICK_OUT + 8, a)
  const [tx, ty] = polar(CX, CY, PIN_R, a)
  const showText = !props.readings.some((r) => {
    const d = Math.abs((((r.angle - a) % 360) + 540) % 360 - 180)
    return d < 7
  })
  return { x1, y1, x2, y2, tx, ty, showText }
})

/** 外缘编号针：编号 = 列表序号 */
const pins = computed(() =>
  props.readings.map((r, i) => {
    const [x1, y1] = polar(CX, CY, TICK_OUT + 1, r.angle)
    const [x2, y2] = polar(CX, CY, TICK_OUT + 8, r.angle)
    const [bx, by] = polar(CX, CY, PIN_R, r.angle)
    return {
      key: `pin-${i}`,
      n: i + 1,
      on: i === props.focus,
      x1,
      y1,
      x2,
      y2,
      bx,
      by,
      // 窄屏字放大到 20、只留 2 字，免得盘外溢出 viewBox
      tag: r.tag ? radialTag(r.angle, r.tag, props.compact ? 2 : TAG_MAX_CHARS) : null,
      title: `${i + 1} · ${r.tag ? `【${r.tag}】` : ''}${r.title}（${r.sub}）`,
    }
  }),
)

/** 顺时针高亮弧段：相邻两条（①→②、②→③……）之间的区间，带尾箭头 */
const ARCS_R_IN = S_IN + 2
const ARCS_R_OUT = M_OUT - 2
const ARCS_R_MID = (S_OUT + M_IN) / 2

const arcs = computed(() =>
  spanArcs(props.readings.map((r) => r.angle)).map((a, i) => {
    const [tx, ty] = polar(CX, CY, ARCS_R_MID, a.to - 0.4)
    const [b1x, b1y] = polar(CX, CY, ARCS_R_MID - 6, a.to - 3.2)
    const [b2x, b2y] = polar(CX, CY, ARCS_R_MID + 6, a.to - 3.2)
    return {
      key: `arc-${i}`,
      path: ringSectorPath(CX, CY, ARCS_R_IN, ARCS_R_OUT, a.from, a.to),
      arrow: [tx, ty, b1x, b1y, b2x, b2y]
        .map((v) => v.toFixed(2))
        .join(' '),
      title: `${i + 1} → ${i + 2} 顺时针区间`,
    }
  }),
)

/** 盘心读数：焦点条目；无焦点时提示怎么用 */
const center = computed(() => {
  const f = props.readings[props.focus]
  if (!f) return { top: '', big: '时', line2: '点选节气或月建', line3: '或添加任意时间', tag: '' }
  const n = CIRCLED[props.focus] ?? String(props.focus + 1)
  return {
    top: `已选 ${props.readings.length} 个时间 · 焦点 ${n}`,
    big: f.big,
    line2: f.line2,
    line3: f.line3,
    tag: f.tag,
  }
})
</script>

<template>
  <svg
    class="shi-dial"
    :class="{ 'is-compact': compact }"
    viewBox="-50 -50 900 900"
    preserveAspectRatio="xMidYMid meet"
    role="group"
    aria-label="时盘：外圈十二月建，内圈二十四节气；所选时间在环内高亮"
  >
    <!-- 相邻两条之间的顺时针高亮弧段 -->
    <g class="span-arcs">
      <template v-for="a in arcs" :key="a.key">
        <path class="span-arc" :d="a.path">
          <title>{{ a.title }}</title>
        </path>
        <polygon class="span-arrow" :points="a.arrow" />
      </template>
    </g>

    <!-- 十二月建环 -->
    <g
      v-for="m in monthCells"
      :key="m.key"
      class="cell cell--month"
      :class="`is-${m.state || 'off'}`"
      role="button"
      tabindex="0"
      :aria-pressed="!!m.state"
      :aria-label="m.title"
      :data-month="m.index"
      @click="emit('toggleMonth', m.index)"
      @keydown.enter.prevent="emit('toggleMonth', m.index)"
      @keydown.space.prevent="emit('toggleMonth', m.index)"
    >
      <title>{{ m.title }}</title>
      <path class="cell-bg" :d="m.path" />
      <text class="cell-label" :transform="m.label">{{ m.name }}</text>
    </g>

    <!-- 二十四节气环 -->
    <g
      v-for="t in termCells"
      :key="t.key"
      class="cell cell--term"
      :class="`is-${t.state || 'off'}`"
      role="button"
      tabindex="0"
      :aria-pressed="!!t.state"
      :aria-label="t.title"
      :data-term="t.index"
      @click="emit('toggleTerm', t.index)"
      @keydown.enter.prevent="emit('toggleTerm', t.index)"
      @keydown.space.prevent="emit('toggleTerm', t.index)"
    >
      <title>{{ t.title }}</title>
      <path class="cell-bg" :d="t.path" />
      <text class="cell-label" :class="{ 'is-jie': t.isJie }" :transform="t.label">{{ t.name }}</text>
    </g>

    <!-- 环界发丝圆 -->
    <g class="hairlines">
      <circle v-for="r in hairlines" :key="r" :cx="CX" :cy="CY" :r="r" />
    </g>

    <!-- 365 日刻度 -->
    <g class="ticks">
      <line
        v-for="t in ticks"
        :key="t.key"
        :class="`tick tick--${t.level}`"
        :x1="t.x1"
        :y1="t.y1"
        :x2="t.x2"
        :y2="t.y2"
      />
    </g>

    <!-- 今 -->
    <g v-if="todayMark" class="today">
      <title>今日</title>
      <line :x1="todayMark.x1" :y1="todayMark.y1" :x2="todayMark.x2" :y2="todayMark.y2" />
      <text v-if="todayMark.showText" class="halo" :x="todayMark.tx" :y="todayMark.ty">今</text>
    </g>

    <!-- 外缘编号针 -->
    <g
      v-for="p in pins"
      :key="p.key"
      class="pin"
      :class="{ 'is-focus': p.on }"
      role="button"
      tabindex="0"
      :aria-label="p.title"
      :data-pin="p.n"
      @click="emit('pick', p.n - 1)"
      @keydown.enter.prevent="emit('pick', p.n - 1)"
      @keydown.space.prevent="emit('pick', p.n - 1)"
    >
      <title>{{ p.title }}</title>
      <line class="pin-stem" :x1="p.x1" :y1="p.y1" :x2="p.x2" :y2="p.y2" />
      <circle class="pin-badge" :cx="p.bx" :cy="p.by" r="11.5" />
      <text class="pin-num" :x="p.bx" :y="p.by">{{ p.n }}</text>
      <text
        v-if="p.tag"
        class="pin-tag"
        :class="{ 'is-end': p.tag.anchor === 'end' }"
        :transform="p.tag.tf"
      >
        {{ p.tag.text }}
      </text>
    </g>

    <!-- 盘心读数 -->
    <g class="center">
      <text class="center-top" :x="CX" :y="CY - 122">{{ center.top }}</text>
      <text class="center-big" :x="CX" :y="CY - 54">{{ center.big }}</text>
      <text class="center-line2" :x="CX" :y="CY + 18">{{ center.line2 }}</text>
      <text class="center-line3" :x="CX" :y="CY + 54">{{ center.line3 }}</text>
      <text v-if="center.tag" class="center-tag" :x="CX" :y="CY + 88">标签 · {{ center.tag }}</text>
    </g>
  </svg>
</template>

<style scoped>
/* 根 SVG 不拦截空白区的指针（桌面时盘向左收时会盖到左列透明边）；只让可点选格 / 编号针接收点击 */
.shi-dial {
  pointer-events: none;
}

.shi-dial .cell,
.shi-dial .pin {
  pointer-events: auto;
}

.shi-dial text {
  font-family: var(--ysg-font-serif);
  pointer-events: none;
  text-anchor: middle;
  dominant-baseline: central;
}

.halo {
  paint-order: stroke;
  stroke: #07040f;
  stroke-width: 3;
  stroke-linejoin: round;
}

/* ── 相邻两条之间的顺时针高亮弧段 ── */
.span-arc {
  fill: rgba(229, 201, 135, 0.1);
  stroke: rgba(201, 163, 85, 0.55);
  stroke-width: 0.9;
  pointer-events: none;
}

.span-arrow {
  fill: rgba(229, 201, 135, 0.9);
  pointer-events: none;
}

/* ── 可点选的格 ── */
.cell {
  cursor: pointer;
  outline: none;
}

.cell-bg {
  fill: transparent;
  stroke: #2b2540;
  stroke-width: 1;
  transition:
    fill 0.15s,
    stroke 0.15s;
}

.cell:hover .cell-bg,
.cell:focus-visible .cell-bg {
  fill: rgba(200, 162, 232, 0.14);
  stroke: #a48bcf;
}

.cell--month.is-on .cell-bg {
  fill: rgba(201, 163, 85, 0.18);
  stroke: #c9a355;
}

.cell--month.is-focus .cell-bg {
  fill: rgba(201, 163, 85, 0.34);
  stroke: #e5c987;
  stroke-width: 2;
}

.cell--term.is-on .cell-bg {
  fill: rgba(201, 163, 85, 0.42);
  stroke: #e5c987;
}

.cell--term.is-focus .cell-bg {
  fill: #e5c987;
  stroke: #fff3d0;
  stroke-width: 2;
  filter: drop-shadow(0 0 6px rgba(229, 201, 135, 0.6));
}

.cell-label {
  font-size: 21px;
  fill: #a396c2;
}

.cell--term .cell-label {
  font-size: 19px;
  fill: #a59cba;
}

.cell--term .cell-label.is-jie {
  fill: #c9c0dc;
  font-weight: 700;
}

.cell.is-on .cell-label {
  fill: #fff3d0;
  font-weight: 700;
}

.cell--term.is-focus .cell-label {
  fill: #1a1033;
}

/* ── 环界与刻度 ── */
.hairlines circle {
  fill: none;
  stroke: #3a3350;
  stroke-width: 0.9;
}

.tick--day {
  stroke: #3d3558;
  stroke-width: 0.8;
}

.tick--five {
  stroke: #4f4570;
  stroke-width: 0.8;
}

.tick--term {
  stroke: #7d6ca0;
  stroke-width: 1.1;
}

/* ── 今 ── */
.today line {
  stroke: #c8a2e8;
  stroke-width: 2;
}

.today text {
  font-size: 14px;
  fill: #c8a2e8;
}

/* ── 针 ── */
.pin {
  cursor: pointer;
  outline: none;
}

.pin-stem {
  stroke: #c9a355;
  stroke-width: 2;
}

.pin-badge {
  fill: #0f0a1e;
  stroke: #c9a355;
  stroke-width: 1.6;
}

.pin-num {
  font-family: var(--ysg-font-sans);
  font-size: 14px;
  font-weight: 700;
  fill: #efd9a6;
}

.pin:hover .pin-badge,
.pin:focus-visible .pin-badge {
  stroke: #fff3d0;
}

.pin.is-focus .pin-stem {
  stroke: #e5c987;
}

.pin.is-focus .pin-badge {
  fill: #e5c987;
  stroke: #fff3d0;
}

.pin.is-focus .pin-num {
  fill: #1a1033;
}

/* 盘外标签：紧贴编号圆、沿半径排（文字方向与轴心对齐） */
.shi-dial .pin-tag {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
  fill: #efd9a6;
  paint-order: stroke;
  stroke: #07040f;
  stroke-width: 3;
  stroke-linejoin: round;
  text-anchor: start;
}

.shi-dial .pin-tag.is-end {
  text-anchor: end;
}

.pin.is-focus .pin-tag {
  fill: #fff3d0;
}

.is-compact .pin-tag {
  font-size: 20px;
}

/* ── 盘心 ── */
.center-top {
  font-size: 16px;
  fill: #c8a2e8;
}

.center-big {
  font-size: 66px;
  font-weight: 700;
  fill: #e5c987;
}

.center-line2 {
  font-size: 21px;
  fill: #f5efe0;
}

.center-line3 {
  font-family: var(--ysg-font-sans);
  font-size: 18px;
  fill: #c8a2e8;
}

.center-tag {
  font-size: 17px;
  fill: #efd9a6;
}

/* ── 窄屏：盘面小，字相对放大 ── */
.is-compact .cell--month .cell-label {
  font-size: 27px;
}

.is-compact .cell--term .cell-label {
  font-size: 25px;
}

.is-compact .center-top {
  font-size: 20px;
}

.is-compact .center-big {
  font-size: 84px;
}

.is-compact .center-line2 {
  font-size: 27px;
}

.is-compact .center-line3 {
  font-size: 22px;
}
</style>
