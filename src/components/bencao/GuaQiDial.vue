<script setup lang="ts">
/**
 * 卦气七十二候盘 · 盘面
 *
 * ════════════════════════════════════════════════════════════════════
 *  底本：卦氣七十二候圖（传世图谱；候应文字见《逸周书·时训解》《礼记·月令》）
 *  外盘面取自回归年盘：365 日发丝刻度 + 细环 + 小字，全部靠分隔线分层。
 *
 *  径向层次由外向内：
 *
 *    0  365 日刻度    日/五日/节气三级发丝刻度，按真实节气日期对齐
 *    1  六十甲子      60 格（京房六十卦：一卦五日，6° 一格）
 *    2  十二消息卦    12 格（一卦主一月建，节→节，30° 一格；格内画六爻）
 *    3  七十二候      72 格（每节气三候，5° 一格；候应沿半径竖排）
 *    4  二十四节气    24 格（15° 一格）
 *    ─  中心：当令（节气 · 候 · 消息卦 · 干支）
 *
 *  四圈严格对位：月建分界 = 节气点（立春起寅月）；一月建 = 五个甲子；一节气 = 三候。
 *
 *  方位：罗盘古式「上南下北、左东右西」，与站内易象罗盘、本草三才盘同源 ——
 *    正上 = 南（午）· 正下 = 北（子）· 正左 = 东（卯）· 正右 = 西（酉）
 *  锚点：正下 = 子中 = 冬至（节气环、候环、消息卦环、干支环同轴）。
 *        复卦居冬至、甲子位冬至，月建分界落在节气点上（立春起寅月）。
 *
 *  盘面自身坐标系 800×800，由 View 侧 <g transform> 缩放居中。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed } from 'vue'

import { getDayOfYear, getSolarTermPositions, isGregorianLeapYear } from '@/utils/chineseCalendar'
import { SOLAR_TERM_BY_LONGITUDE, isJieTerm } from '@/data/yixiang/solarTerms'
import {
  GUAQI_HOU_72,
  HOU_ORDER_NAME,
  JIAZI_60,
  MESSAGE_GUA_12,
  TERM_INDEX,
  houIndexOf,
  messageGuaOf,
  monthNameOf,
} from '@/data/bencao/guaqi'
import { cellAngles, polar, ringSectorPath, textTransform } from '@/utils/yixiang/geometry'
import {
  GUAQI_RING_LAYOUTS,
  resolveStartAngle,
  splitTermBands,
  termDividerSpan,
} from '@/utils/bencao/rings'
import type { TimeSnapshot } from '@/utils/yixiang/timeEngine'

const props = defineProps<{
  /** 当前时刻快照 */
  snapshot: TimeSnapshot
  /** 排布方向 */
  direction?: 'clockwise' | 'counterclockwise'
  /** 窄屏：字放大、装饰让位 */
  compact?: boolean
}>()

const dir = computed<1 | -1>(() => (props.direction === 'counterclockwise' ? -1 : 1))

const CX = 400
const CY = 400
const R = 380

/** 365 日刻度环的内外径（占比） */
const TICK_OUT = 0.985
const TICK_IN = 0.945

/* ── 环布局（由 utils/bencao/rings.ts 声明锚点，此处只解算起始角） ── */
const layouts = computed(() =>
  GUAQI_RING_LAYOUTS.map((l) => ({ ...l, startAngle: resolveStartAngle(l, dir.value) })),
)
const layoutOf = (key: string) => layouts.value.find((l) => l.key === key)

/** 环的内外半径（内部单位） */
function radiiOf(key: string): [number, number] {
  const l = layoutOf(key)
  if (!l) return [0, 0]
  return [l.rInner * R, l.rOuter * R]
}

/** 盘心区半径（二十四节气环的内缘） */
const CENTER_R = computed(() => radiiOf('terms')[0])

/** 窄屏字号系数 */
const k = computed(() => (props.compact ? 1.15 : 1))

/* ── 当令 ───────────────────────────────────────────────── */
const currentTerm = computed(() => SOLAR_TERM_BY_LONGITUDE[TERM_INDEX[props.snapshot.jieQi] ?? 18])
const currentHouIndex = computed(() => houIndexOf(props.snapshot.jieQi, props.snapshot.houIndex))
const currentGua = computed(() => messageGuaOf(props.snapshot.jieQi))

/* ── 365 日刻度（按真实节气日期对齐，冬至落在正下） ──────── */
const tickYear = computed(() => props.snapshot.date.getFullYear())

/**
 * 只依赖年份的刻度底图 —— 每秒推进时间时不重建 365 条刻度。
 * 冬至日作为 0° 基准，往下（正下）顺排。
 */
const yearTickBase = computed(() => {
  const year = tickYear.value
  const days = isGregorianLeapYear(year) ? 366 : 365
  const terms = getSolarTermPositions(year)
  const winterSolstice = terms.find((t) => t.name === '冬至')
  const origin = winterSolstice?.dayOfYear ?? 355
  const termDays = new Set(terms.map((t) => t.dayOfYear))
  return { days, origin, termDays }
})

const dayTicks = computed(() => {
  const { days, origin, termDays } = yearTickBase.value
  const step = 360 / days
  const d = dir.value
  const out: {
    key: string
    x1: number
    y1: number
    x2: number
    y2: number
    stroke: string
    width: number
  }[] = []
  for (let doy = 1; doy <= days; doy++) {
    const offset = (doy - origin + days) % days
    const angle = 90 + d * offset * step
    const isTerm = termDays.has(doy)
    const isFive = doy % 5 === 0
    // 日刻度最短、五日略长、节气最长
    const len = isTerm ? 1 : isFive ? 0.55 : 0.28
    const rInner = R * (TICK_OUT - (TICK_OUT - TICK_IN) * len)
    const [x1, y1] = polar(CX, CY, R * TICK_OUT, angle)
    const [x2, y2] = polar(CX, CY, rInner, angle)
    out.push({
      key: `tick-${doy}`,
      x1,
      y1,
      x2,
      y2,
      stroke: isTerm ? '#7d6ca0' : isFive ? '#4f4570' : '#3d3558',
      width: isTerm ? 1 : isFive ? 0.75 : 0.55,
    })
  }
  return out
})

/** 当日刻度（金色，压在底图上） */
const todayTick = computed(() => {
  const { days, origin } = yearTickBase.value
  const offset = (getDayOfYear(props.snapshot.date) - origin + days) % days
  const angle = 90 + dir.value * offset * (360 / days)
  const [x1, y1] = polar(CX, CY, R * TICK_OUT, angle)
  const [x2, y2] = polar(CX, CY, R * TICK_IN, angle)
  return { x1, y1, x2, y2 }
})

/* ── 径向竖排小字 ───────────────────────────────────────── */
interface RadialChar {
  key: string
  ch: string
  x: number
  y: number
  rot: number
}

/**
 * 把一段文字沿半径竖排：上半盘字头朝外、由外向内读；
 * 下半盘字头朝内、由内向外读 —— 两侧都保持正立可读（与罗盘文字的翻转律一致）。
 */
function radialChars(
  text: string,
  mid: number,
  rInner: number,
  rOuter: number,
  size: number,
  pad: number,
): RadialChar[] {
  const upper = mid > 180 && mid < 360
  const rot = upper ? mid + 90 : mid - 90
  const start = upper ? rOuter - pad : rInner + pad
  const stepR = size * 1.06
  return [...text].map((ch, i) => {
    const r = start + (upper ? -1 : 1) * i * stepR
    const [x, y] = polar(CX, CY, r, mid)
    return { key: `${i}-${ch}`, ch, x, y, rot }
  })
}

/* ── 二十四节气环 ───────────────────────────────────────── */
/**
 * 二十四节气环：节与中气分内外两圈交替。
 *
 *  外圈 = 十二「节」（立春、惊蛰……），每格 30°，字落格心；
 *  内圈 = 十二「中气」（雨水、春分……），每格 30°，格界恰是月建线。
 *  两圈之间留空档，且分格线朝另一圈的一端内收（TERM_LINE_INSET）——
 *  横排两字在盘左右两侧会沿半径外扩，线必须让开，否则会从字上划过。
 */
const termBands = computed(() => {
  const [ri, ro] = radiiOf('terms')
  return splitTermBands(ri, ro)
})

/**
 * 节气字号不随 compact 放量：两圈各约 16 单位宽，横排两字在盘左右两侧
 * 会沿半径外扩 ~8 单位，字号再放大就会压到邻圈（几何上限，不是排版偏好）。
 */
const TERM_LABEL_SIZE = 11.5

const termCells = computed(() => {
  const l = layoutOf('terms')
  if (!l) return []
  const step = 360 / l.count
  const size = TERM_LABEL_SIZE
  const { zhongqi, jie } = termBands.value
  return SOLAR_TERM_BY_LONGITUDE.map((t, i) => {
    const { mid } = cellAngles(l.startAngle, step, i, dir.value)
    const isJie = isJieTerm(t.name)
    const [ri, ro] = isJie ? jie : zhongqi
    const [x, y] = polar(CX, CY, (ri + ro) / 2, mid)
    return {
      key: `term-${t.name}`,
      name: t.name,
      isJie,
      path: ringSectorPath(CX, CY, ri, ro, mid - 15, mid + 15),
      x,
      y,
      size,
      active: t.name === props.snapshot.jieQi,
      title: `${t.name}（${isJie ? '节' : '中气'}）｜${t.season}｜${t.element}｜三候：${t.hou.join('、')}`,
    }
  })
})

const termDividers = computed(() => {
  const l = layoutOf('terms')
  if (!l) return []
  const step = 360 / l.count
  return SOLAR_TERM_BY_LONGITUDE.map((t, i) => {
    const { mid } = cellAngles(l.startAngle, step, i, dir.value)
    const isJie = isJieTerm(t.name)
    const [ri, ro] = termDividerSpan(termBands.value, isJie)
    const [x1, y1] = polar(CX, CY, ri, mid)
    const [x2, y2] = polar(CX, CY, ro, mid)
    return { key: `div-${t.name}`, x1, y1, x2, y2, month: isJie }
  })
})

/* ── 七十二候环（候应沿半径竖排） ───────────────────────── */
const houRing = computed(() => {
  const l = layoutOf('hou')
  if (!l) return []
  const [ri, ro] = radiiOf('hou')
  const step = 360 / l.count
  return GUAQI_HOU_72.map((h) => {
    const { a0, a1, mid } = cellAngles(l.startAngle, step, h.index, dir.value)
    const active = h.index === currentHouIndex.value
    const inTerm = h.term === props.snapshot.jieQi
    // 4 字候应略缩，保证 51 单位环内排得下
    const size = (h.name.length >= 4 ? 9.4 : h.name.length === 3 ? 10.2 : 11) * k.value
    return {
      key: `hou-${h.term}-${h.name}`,
      path: ringSectorPath(CX, CY, ri, ro, a0, a1),
      active,
      inTerm,
      chars: radialChars(h.name, mid, ri, ro, size, 4),
      size,
      title: `${h.term} · ${HOU_ORDER_NAME[h.order]} · ${h.name}`,
    }
  })
})

/* ── 十二消息卦环（格内六爻） ───────────────────────────── */
interface HexBar {
  key: string
  y: number
  yang: boolean
}

/** 六爻几何：局部 +y 指向圆心（初爻在里、上爻在外） */
function hexOf(lines: readonly number[], mid: number, rMid: number) {
  const [gx, gy] = polar(CX, CY, rMid, mid)
  const span = 11
  const dy = (span * 2) / 5
  const bars: HexBar[] = lines.map((v, i) => ({
    key: `bar-${i}`,
    y: span - i * dy,
    yang: v === 1,
  }))
  return { transform: `translate(${gx} ${gy}) rotate(${mid + 90})`, bars }
}

const guaRing = computed(() => {
  const l = layoutOf('gua')
  if (!l) return []
  const [ri, ro] = radiiOf('gua')
  const step = 360 / l.count
  return MESSAGE_GUA_12.map((g, i) => {
    const { a0, a1, mid } = cellAngles(l.startAngle, step, i, dir.value)
    const active = currentGua.value?.name === g.name
    return {
      key: `gua-${g.name}`,
      path: ringSectorPath(CX, CY, ri, ro, a0, a1),
      active,
      label: g.name,
      labelTf: textTransform(CX, CY, ro - 12, mid),
      hex: hexOf(g.lines, mid, ri + 14),
      title: `${g.name}｜${g.trigram}｜${g.virtue}｜${g.zhi}月（${g.term}起）`,
    }
  })
})

/* ── 六十甲子环 ─────────────────────────────────────────── */
const jiaziRing = computed(() => {
  const l = layoutOf('jiazi')
  if (!l) return []
  const [ri, ro] = radiiOf('jiazi')
  const step = 360 / l.count
  const size = 10.5 * k.value
  return JIAZI_60.map((label, i) => {
    const { a0, a1, mid } = cellAngles(l.startAngle, step, i, dir.value)
    return {
      key: `jiazi-${label}`,
      path: ringSectorPath(CX, CY, ri, ro, a0, a1),
      active: label === props.snapshot.dayGanzhi,
      chars: radialChars(label, mid, ri, ro, size, 2.5),
      size,
      title: `${label}日`,
    }
  })
})

/* ── 月建环（正月建寅） ───────────────────────────────────
 *  十二格与消息卦同格（节→节），月建名写在外圈刻度之外，
 *  免得再往环里塞一层把 365 刻度挤没。 */
const MONTH_LABEL_R = R * 1.035

const monthRing = computed(() => {
  const l = layoutOf('gua')
  if (!l) return []
  const step = 360 / l.count
  const size = 11.5 * k.value
  return MESSAGE_GUA_12.map((g, i) => {
    const { mid } = cellAngles(l.startAngle, step, i, dir.value)
    const [x, y] = polar(CX, CY, MONTH_LABEL_R, mid)
    const month = monthNameOf(g.zhi)
    return {
      key: `month-${g.zhi}`,
      text: month,
      x,
      y,
      size,
      active: currentGua.value?.zhi === g.zhi,
      title: `${month}建${g.zhi}（${g.term}起）· ${g.name}卦`,
    }
  })
})

/** 细环分隔线（含节气环内外两圈之间的空档边界） */
const hairlines = computed(() => {
  const { zhongqi: zq, jie } = termBands.value
  return [0.945, 0.938, 0.872, 0.866, 0.742, 0.736, 0.602, 0.596, 0.5]
    .map((f) => R * f)
    .concat([zq[1], jie[0]])
})

/* ── 中心当令 ───────────────────────────────────────────── */
/**
 * 中心的行序（自上而下）：
 *   节气大字 → 季节五行 → 候应大字 → 候序 → 消息卦 → 当日干支 → 本节气三候
 */
const centerLines = computed(() => {
  const t = currentTerm.value
  const hou = GUAQI_HOU_72[currentHouIndex.value]
  const gua = currentGua.value
  const lines: { key: string; text: string; size: number; color: string }[] = []
  lines.push({
    key: 'term',
    text: props.snapshot.jieQi,
    size: props.compact ? 36 : 32,
    color: '#e5c987',
  })
  lines.push({
    key: 'term-meta',
    text: t ? `${t.season}·${t.element}` : '',
    size: 13,
    color: '#9c93ad',
  })
  if (hou) {
    lines.push({
      key: 'hou',
      text: hou.name,
      size: props.compact ? 26 : 24,
      color: '#c8a2e8',
    })
    lines.push({
      key: 'hou-meta',
      text: `${HOU_ORDER_NAME[hou.order]} · ${t?.name ?? ''}`,
      size: 13,
      color: '#9c93ad',
    })
  }
  if (gua) {
    lines.push({
      key: 'gua',
      text: `${gua.name} · ${monthNameOf(gua.zhi)}　${gua.virtue}`,
      size: 15,
      color: '#cfc4b8',
    })
  }
  lines.push({
    key: 'day',
    text: `${props.snapshot.dayGanzhi}日 · ${props.snapshot.hourGanzhi}时`,
    size: 12,
    color: '#7d7590',
  })
  return lines
})

/** 中心三候一览（短名，落在中心圆内） */
const termHouList = computed(() => currentTerm.value?.hou ?? [])

/** 中心各行的 y 坐标（自上而下，行距 22） */
const CENTER_TOP = -86
const CENTER_STEP = 22
</script>

<template>
  <g class="guaqi-dial">
    <!-- 外缘发丝线 -->
    <circle :cx="CX" :cy="CY" :r="R * 0.995" fill="none" stroke="#3a3350" stroke-width="0.7" />

    <!-- 月建（正月建寅）：写在刻度之外，与消息卦同格 -->
    <g class="ring-months">
      <g v-for="m in monthRing" :key="m.key">
        <title>{{ m.title }}</title>
        <text
          :x="m.x"
          :y="m.y"
          :font-size="m.size"
          :fill="m.active ? '#e5c987' : '#a396c2'"
          :font-weight="m.active ? 600 : 400"
          text-anchor="middle"
          dominant-baseline="central"
          class="month-label"
        >
          {{ m.text }}
        </text>
      </g>
    </g>

    <!-- 365 日刻痕 -->
    <g class="ring-ticks">
      <line
        v-for="t in dayTicks"
        :key="t.key"
        :x1="t.x1"
        :y1="t.y1"
        :x2="t.x2"
        :y2="t.y2"
        :stroke="t.stroke"
        :stroke-width="t.width"
      />
      <line
        :x1="todayTick.x1"
        :y1="todayTick.y1"
        :x2="todayTick.x2"
        :y2="todayTick.y2"
        stroke="#e5c987"
        stroke-width="1.7"
      />
    </g>

    <!-- 细环分隔线 -->
    <g class="ring-hairlines">
      <circle
        v-for="(r, i) in hairlines"
        :key="`hl-${i}`"
        :cx="CX"
        :cy="CY"
        :r="r"
        fill="none"
        stroke="rgba(190, 170, 225, 0.16)"
        stroke-width="0.5"
      />
    </g>

    <!-- 六十甲子 -->
    <g class="ring-jiazi">
      <path
        v-for="c in jiaziRing"
        :key="c.key"
        :d="c.path"
        :fill="c.active ? 'rgba(229, 201, 135, 0.10)' : 'none'"
        :stroke="c.active ? '#c9a355' : '#282236'"
        :stroke-width="c.active ? 0.8 : 0.3"
      />
      <template v-for="c in jiaziRing" :key="`t-${c.key}`">
        <text
          v-for="ch in c.chars"
          :key="ch.key"
          :x="ch.x"
          :y="ch.y"
          :transform="`rotate(${ch.rot} ${ch.x} ${ch.y})`"
          :font-size="c.size"
          :fill="c.active ? '#e5c987' : '#857b9c'"
          text-anchor="middle"
          dominant-baseline="central"
        >
          {{ ch.ch }}
        </text>
      </template>
    </g>

    <!-- 十二消息卦 -->
    <g class="ring-gua">
      <path
        v-for="c in guaRing"
        :key="c.key"
        :d="c.path"
        :fill="c.active ? 'rgba(200, 162, 232, 0.10)' : 'none'"
        :stroke="c.active ? '#c8a2e8' : '#2b2540'"
        :stroke-width="c.active ? 1 : 0.4"
      />
      <g v-for="c in guaRing" :key="`hex-${c.key}`" class="wx-hex" :transform="c.hex.transform">
        <template v-for="b in c.hex.bars" :key="b.key">
          <rect
            v-if="b.yang"
            x="-12"
            :y="b.y - 1.0"
            width="24"
            height="2.0"
            rx="0.6"
            :fill="c.active ? '#c8a2e8' : '#8a7fa6'"
          />
          <template v-else>
            <rect
              x="-12"
              :y="b.y - 1.0"
              width="9"
              height="2.0"
              rx="0.6"
              :fill="c.active ? '#c8a2e8' : '#8a7fa6'"
            />
            <rect
              x="3"
              :y="b.y - 1.0"
              width="9"
              height="2.0"
              rx="0.6"
              :fill="c.active ? '#c8a2e8' : '#8a7fa6'"
            />
          </template>
        </template>
      </g>
      <text
        v-for="c in guaRing"
        :key="`t-${c.key}`"
        :transform="c.labelTf"
        :font-size="14 * k"
        :fill="c.active ? '#e5c987' : '#c3bad8'"
        text-anchor="middle"
        dominant-baseline="central"
      >
        {{ c.label }}
      </text>
    </g>

    <!-- 七十二候 -->
    <g class="ring-hou">
      <path
        v-for="c in houRing"
        :key="c.key"
        :d="c.path"
        :fill="
          c.active ? 'rgba(229, 201, 135, 0.16)' : c.inTerm ? 'rgba(200, 162, 232, 0.05)' : 'none'
        "
        :stroke="c.active ? '#c9a355' : '#241f38'"
        :stroke-width="c.active ? 0.8 : 0.25"
      />
      <template v-for="c in houRing" :key="`t-${c.key}`">
        <text
          v-for="ch in c.chars"
          :key="ch.key"
          :x="ch.x"
          :y="ch.y"
          :transform="`rotate(${ch.rot} ${ch.x} ${ch.y})`"
          :font-size="c.size"
          :fill="c.active ? '#f0dca8' : '#8d85a0'"
          text-anchor="middle"
          dominant-baseline="central"
        >
          {{ ch.ch }}
        </text>
      </template>
    </g>

    <!-- 二十四节气：外圈十二节、内圈十二中气，字落格心 -->
    <g class="ring-term">
      <path
        v-for="c in termCells"
        :key="c.key"
        :d="c.path"
        :fill="c.active ? 'rgba(229, 201, 135, 0.14)' : 'none'"
        stroke="none"
      >
        <title>{{ c.title }}</title>
      </path>
      <line
        v-for="d in termDividers"
        :key="d.key"
        :x1="d.x1"
        :y1="d.y1"
        :x2="d.x2"
        :y2="d.y2"
        :stroke="d.month ? 'rgba(190, 170, 225, 0.26)' : '#2b2540'"
        :stroke-width="d.month ? 0.5 : 0.35"
      />
      <text
        v-for="c in termCells"
        :key="`t-${c.key}`"
        :x="c.x"
        :y="c.y"
        :font-size="c.size"
        :fill="c.active ? '#f0dca8' : c.isJie ? '#a89fbb' : '#8d85a0'"
        text-anchor="middle"
        dominant-baseline="central"
        :class="['term-label', c.isJie ? 'term-label--jie' : 'term-label--zhongqi']"
      >
        {{ c.name }}
      </text>
    </g>

    <!-- 中心当令 -->
    <g class="center-doom">
      <circle
        :cx="CX"
        :cy="CY"
        :r="CENTER_R - 5"
        fill="rgba(8, 4, 18, 0.6)"
        stroke="#3a3350"
        stroke-width="0.7"
      />
      <circle
        :cx="CX"
        :cy="CY"
        :r="CENTER_R - 12"
        fill="none"
        stroke="rgba(190, 170, 225, 0.14)"
        stroke-width="0.5"
      />
      <text
        v-for="(l, i) in centerLines"
        :key="l.key"
        :x="CX"
        :y="CY + CENTER_TOP + i * CENTER_STEP"
        :font-size="l.size"
        :fill="l.color"
        text-anchor="middle"
        dominant-baseline="central"
      >
        {{ l.text }}
      </text>

      <!-- 本节气三候 -->
      <text
        v-for="(h, i) in termHouList"
        :key="`h-${i}`"
        :x="CX"
        :y="CY + CENTER_TOP + centerLines.length * CENTER_STEP + 6 + i * 17"
        :font-size="12"
        fill="#8e86a2"
        text-anchor="middle"
        dominant-baseline="central"
      >
        {{ HOU_ORDER_NAME[i as 0 | 1 | 2] }} {{ h }}
      </text>
    </g>
  </g>
</template>

<style scoped>
/* 环层文字的字号一律由属性下发，CSS 不再写 font-size —— 否则会盖掉属性 */
.ring-jiazi text,
.ring-gua text,
.ring-hou text,
.ring-term text,
.center-doom text {
  font-family: var(--ysg-font-serif);
  pointer-events: none;
}
.month-label {
  letter-spacing: 0.06em;
  paint-order: stroke;
  stroke: #05030a;
  stroke-width: 2.6;
}
.term-label {
  letter-spacing: 0.06em;
}

.term-label--jie {
  font-weight: 600;
}

.term-label--zhongqi {
  letter-spacing: 0.12em;
}
</style>
