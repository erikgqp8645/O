<script setup lang="ts">
/**
 * 五行盘 · 单盘（中医五行归类表全表读在盘上）
 *
 * ════════════════════════════════════════════════════════════════════
 *  圆心                      五行 · 相生相克（徽记）
 *  内圈（五节点）            五行 + 五脏
 *  实线（顺时针）            相生：木 → 火 → 土 → 金 → 水 → 木
 *  虚线（五角弦）            相克：木克土 · 土克水 · 水克火 · 火克金 · 金克木
 *  外十二环（由内向外，按类分块，块间留白）
 *    人体  ① 五腑   ② 五官 · 形体 · 其华   ③ 五液 · 情志
 *    自然  ① 五味 · 五色   ② 五方 · 五季   ③ 五音（唱名）· 五化
 *
 *  位序由 `data/wuxing.ts` 的 order 决定（顺时针相生），
 *  环的半径由 `utils/wuxingLayout.ts` 的纯函数算（块内 4 / 块间 9 / 人体↔自然 20）。
 *
 *  ⚠️ 环格文字沿切线方向排（角度归一到 (−90°, 90°]），
 *     否则木 / 土两个扇区的文字会跨环互压。
 *  ⚠️ 五行主配色取 `utils/wuxing.ts` 的 WUXING_COLORS（单一真理源）；
 *     归类的文字取值全在 `data/wuxing.ts`，盘面不写死任何字。
 *  ⚠️ `interactive` 只在罗盘页开启（滚轮缩放 + Alt/中键拖拽）；
 *     文档页保持静态，免得滚轮劫持页面滚动。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, ref, useId } from 'vue'

import { useAltDragPan } from '@/composables/useAltDragPan'
import { useViewport } from '@/composables/useViewport'
import { WUXING_ROWS, type WuxingRow } from '@/data/wuxing'
import { layoutWuxingRings, type RingSpec } from '@/utils/wuxingLayout'
import { WUXING_COLORS } from '@/utils/wuxing'
import { polar, ringSectorPath } from '@/utils/yixiang/geometry'

const props = withDefaults(defineProps<{ interactive?: boolean; legend?: boolean }>(), {
  interactive: false,
  legend: true,
})

const CX = 500
const CY = 500
/** 节点中心半径 */
const NODE_R = 115
/** 节点圆半径 */
const NODE_RADIUS = 37
/** 圆心徽记半径 */
const CENTER_R = 57
/** 木的起始角（SVG 空间：198° = 左上） */
const START_ANGLE = 198
const STEP = 72
/** 每格张角 */
const CELL_SPAN = 36

interface BandDef extends RingSpec {
  name: string
  text: (row: WuxingRow) => string
  /** 附注小字（五音唱名） */
  sub?: (row: WuxingRow) => string
  fontSize: number
}

/** 按类分块（由内向外）：块内贴紧，块间留白，人体与自然之间再放大留白 */
const BANDS: readonly BandDef[] = Object.freeze([
  { key: 'fu', name: '五腑', group: 'human', block: 0, text: (r) => r.fu, fontSize: 17 },
  { key: 'sense', name: '五官', group: 'human', block: 1, text: (r) => r.sense, fontSize: 18 },
  {
    key: 'bodyForm',
    name: '形体',
    group: 'human',
    block: 1,
    text: (r) => r.bodyForm,
    fontSize: 18,
  },
  {
    key: 'manifestation',
    name: '其华',
    group: 'human',
    block: 1,
    text: (r) => r.manifestation,
    fontSize: 18,
  },
  {
    key: 'liquid',
    name: '五液',
    group: 'human',
    block: 2,
    text: (r) => r.liquid,
    fontSize: 18,
  },
  {
    key: 'emotion',
    name: '情志',
    group: 'human',
    block: 2,
    text: (r) => r.emotion,
    fontSize: 18,
  },
  {
    key: 'flavor',
    name: '五味',
    group: 'nature',
    block: 3,
    text: (r) => r.flavor,
    fontSize: 18,
  },
  {
    key: 'color',
    name: '五色',
    group: 'nature',
    block: 3,
    text: (r) => r.color,
    fontSize: 18,
  },
  {
    key: 'direction',
    name: '五方',
    group: 'nature',
    block: 4,
    text: (r) => r.direction,
    fontSize: 18,
  },
  {
    key: 'season',
    name: '五季',
    group: 'nature',
    block: 4,
    text: (r) => r.season,
    fontSize: 17,
  },
  {
    key: 'tone',
    name: '五音',
    group: 'nature',
    block: 5,
    text: (r) => r.tone,
    sub: (r) => r.solfege,
    fontSize: 17,
  },
  {
    key: 'transformation',
    name: '五化',
    group: 'nature',
    block: 5,
    text: (r) => r.transformation,
    fontSize: 18,
  },
])

/** 环的半径：块内 4 / 块间 10 / 人体↔自然 22 */
const ringLayout = layoutWuxingRings(BANDS)
const BAND_RADII = new Map(ringLayout.bands.map((b) => [b.key, b]))
/** 人体 / 自然分界半径（虚线环 + 分组标签都落在这里） */
const groupDividerR = ringLayout.groupBoundary
/** 各环边界发丝圆 */
const HAIRLINES = ringLayout.bands.flatMap((b) => [b.rIn, b.rOut])

/**
 * 环格文字沿切线排：角度归一到 (−90°, 90°]，水 / 木这类偏下、偏左的扇区不会倒过来。
 */
function tangentRotation(angle: number): number {
  let rot = (((angle + 90) % 360) + 360) % 360
  if (rot > 180) rot -= 360
  if (rot > 90) rot -= 180
  if (rot <= -90) rot += 180
  return rot
}

const uid = useId()
const shengMarkerId = `wx-sheng-${uid}`
const keMarkerId = `wx-ke-${uid}`

/* ── 视口：仅罗盘页启用 ───────────────────────────────────── */
const svgEl = ref<SVGSVGElement | null>(null)
const viewport = useViewport()
const { zoom, offsetX, offsetY } = viewport
/** 静态用法（文档页）不挂手势，避免滚轮劫持页面滚动 */
const gestures = props.interactive
  ? useAltDragPan({
      svgRef: svgEl,
      viewport,
      viewBoxSize: CX * 2,
      zoomMin: 0.5,
      resetOffsetOnDblClick: true,
    })
  : { isDragging: ref(false), isAltPressed: ref(false) }

const contentTransform = computed(() =>
  props.interactive
    ? `translate(${CX + offsetX.value}, ${CY + offsetY.value}) scale(${zoom.value}) translate(${-CX}, ${-CY})`
    : undefined,
)

interface NodeGeom {
  row: WuxingRow
  angle: number
  x: number
  y: number
}

const nodes = computed<NodeGeom[]>(() =>
  WUXING_ROWS.map((row) => {
    const angle = (START_ANGLE + row.order * STEP) % 360
    const [x, y] = polar(CX, CY, NODE_R, angle)
    return { row, angle, x, y }
  }),
)

const nodeByElement = computed(
  () => Object.fromEntries(nodes.value.map((n) => [n.row.element, n])) as Record<string, NodeGeom>,
)

/** 每个五行的 72° 扇区 × 每条环 = 一格 */
const cells = computed(() =>
  nodes.value.flatMap((n) =>
    BANDS.map((band) => {
      const radii = BAND_RADII.get(band.key)!
      const [tx, ty] = polar(CX, CY, (radii.rIn + radii.rOut) / 2, n.angle)
      const main = band.text(n.row)
      const sub = band.sub?.(n.row) ?? ''
      return {
        key: `${n.row.element}-${band.key}`,
        d: ringSectorPath(CX, CY, radii.rIn, radii.rOut, n.angle - CELL_SPAN, n.angle + CELL_SPAN),
        tx,
        ty,
        rot: tangentRotation(n.angle),
        fill: WUXING_COLORS[n.row.element],
        main,
        sub,
        fontSize: band.fontSize,
        title: `${band.name}：${main}${sub ? `（${sub}）` : ''} · ${n.row.element}·${n.row.organ}`,
        row: n.row,
      }
    }),
  ),
)

/** 环格之间的径向发丝分隔线 */
const separators = computed(() =>
  nodes.value.map((n) => {
    const a = n.angle + CELL_SPAN
    const [x1, y1] = polar(CX, CY, ringLayout.bands[0]!.rIn, a)
    const [x2, y2] = polar(CX, CY, ringLayout.rOuter, a)
    return { key: `sep-${n.row.element}`, x1, y1, x2, y2 }
  }),
)

/**
 * 环名柱：落在 90°（正下，金/水扇区分界）这一条径向槽里。
 * 该角度上切线是水平的，环名可以正着写，不与两侧扇区的取字打架，于是不用只靠悬停认环。
 */
const ringLabels = computed(() =>
  BANDS.map((band) => {
    const radii = BAND_RADII.get(band.key)!
    const [x, y] = polar(CX, CY, (radii.rIn + radii.rOut) / 2, 90)
    return { key: band.key, name: band.name, x, y }
  }),
)

/** 分组标签：落在人体/自然空档里，沿切线（左右两侧即竖排），不会压到环格 */
const groupLabels = computed(() =>
  [
    { key: 'human', text: '人体', angle: 180 },
    { key: 'nature', text: '自然', angle: 0 },
  ].map((g) => {
    const [x, y] = polar(CX, CY, groupDividerR, g.angle)
    return { ...g, x, y, rot: tangentRotation(g.angle) }
  }),
)

/**
 * 两个节点之间的连线，两端各让出节点半径。
 * bulge > 0 时向圆外鼓出（用于相生的弧线），0 为直线（相克弦）。
 */
function linkPath(from: NodeGeom, to: NodeGeom, padFrom: number, padTo: number, bulge = 0): string {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const sx = from.x + (dx / len) * padFrom
  const sy = from.y + (dy / len) * padFrom
  const ex = to.x - (dx / len) * padTo
  const ey = to.y - (dy / len) * padTo
  if (!bulge) return `M ${sx.toFixed(2)} ${sy.toFixed(2)} L ${ex.toFixed(2)} ${ey.toFixed(2)}`
  const mx = (sx + ex) / 2
  const my = (sy + ey) / 2
  const rx = mx - CX
  const ry = my - CY
  const rl = Math.hypot(rx, ry) || 1
  const qx = mx + (rx / rl) * bulge
  const qy = my + (ry / rl) * bulge
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} Q ${qx.toFixed(2)} ${qy.toFixed(2)} ${ex.toFixed(
    2,
  )} ${ey.toFixed(2)}`
}

/** 相生：相邻节点，顺时针，实线外鼓 */
const shengLinks = computed(() =>
  nodes.value.map((n) => {
    const target = nodeByElement.value[n.row.generates]!
    return {
      key: `${n.row.element}-${n.row.generates}`,
      d: linkPath(n, target, NODE_RADIUS + 4, NODE_RADIUS + 4, 12),
    }
  }),
)

/** 相克：五角弦，虚线 */
const keLinks = computed(() =>
  nodes.value.map((n) => {
    const target = nodeByElement.value[n.row.overcomes]!
    return {
      key: `${n.row.element}-${n.row.overcomes}`,
      d: linkPath(n, target, NODE_RADIUS + 6, NODE_RADIUS + 6),
    }
  }),
)

const elementColor = (row: WuxingRow) => WUXING_COLORS[row.element]
</script>

<template>
  <figure class="wuxing-figure">
    <div class="wx-canvas" :class="{ 'wx-canvas--interactive': interactive }">
      <svg
        ref="svgEl"
        class="wuxing-svg"
        :class="{
          'wx-grab': interactive && gestures.isAltPressed.value && !gestures.isDragging.value,
          'wx-grabbing': gestures.isDragging.value,
        }"
        viewBox="0 0 1000 1000"
        role="img"
        aria-label="五行盘：内圈五行与五脏，外十二环按类分块——人体（五腑 / 五官·形体·其华 / 五液·情志）与自然（五味·五色 / 五方·五季 / 五音·五化）；实线顺时针相生，虚线五角相克"
      >
        <title>五行盘 · 中医五行归类</title>
        <desc>
          盘心为五行徽记；内圈五节点标五行与五脏，实线顺时针相生，虚线五角弦相克。
          外十二环每环五格，由内向外按类分块：人体三块为五腑、五官·形体·其华、五液·情志；
          自然三块为五味·五色、五方·五季、五音（附唱名）·五化。五格与内圈五行同角度对齐，块与块之间留白。
        </desc>

        <defs>
          <marker
            :id="shengMarkerId"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="8"
            markerHeight="8"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#c9a355" />
          </marker>
          <marker
            :id="keMarkerId"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7.5"
            markerHeight="7.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#a48bcf" />
          </marker>
        </defs>

        <g :transform="contentTransform">
          <!-- 外十二环：每格随五行色，五格成扇区；悬停读环名与取值 -->
          <g class="wx-bands">
            <path
              v-for="c in cells"
              :key="`cell-${c.key}`"
              class="wx-cell"
              :d="c.d"
              :fill="c.fill"
              fill-opacity="0.12"
              :stroke="c.fill"
              stroke-opacity="0.28"
              stroke-width="0.9"
            >
              <title>{{ c.title }}</title>
            </path>
          </g>

          <!-- 环界发丝圆 -->
          <g class="wx-hairlines" fill="none" stroke="#3a3350" stroke-width="0.8">
            <circle v-for="r in HAIRLINES" :key="`hair-${r}`" :cx="CX" :cy="CY" :r="r" />
          </g>

          <!-- 人体 / 自然分界：虚线细环 + 左右分组标签（沿切线，即竖排） -->
          <g class="wx-group">
            <circle
              class="wx-group-divider"
              :cx="CX"
              :cy="CY"
              :r="groupDividerR"
              fill="none"
              stroke="#6f5fa0"
              stroke-width="1.1"
              stroke-opacity="0.7"
              stroke-dasharray="3 5"
            />
            <text
              v-for="g in groupLabels"
              :key="g.key"
              class="wx-group-label"
              :x="g.x"
              :y="g.y"
              :transform="`rotate(${g.rot} ${g.x} ${g.y})`"
              text-anchor="middle"
              dominant-baseline="central"
            >
              {{ g.text }}
            </text>
          </g>

          <!-- 环名柱：正下方一列，读环不必再靠悬停 -->
          <g class="wx-ring-names">
            <text
              v-for="r in ringLabels"
              :key="`ring-${r.key}`"
              :x="r.x"
              :y="r.y"
              class="wx-ring-name"
              text-anchor="middle"
              dominant-baseline="central"
            >
              {{ r.name }}
            </text>
          </g>

          <!-- 环格径向分隔线 -->
          <g class="wx-separators" stroke="#3a3350" stroke-width="0.8">
            <line
              v-for="s in separators"
              :key="s.key"
              :x1="s.x1"
              :y1="s.y1"
              :x2="s.x2"
              :y2="s.y2"
            />
          </g>

          <!-- 环格文字：沿切线排，双字与唱名都放得下 -->
          <g class="wx-band-text">
            <text
              v-for="c in cells"
              :key="`txt-${c.key}`"
              :x="c.tx"
              :y="c.ty"
              :font-size="c.fontSize"
              :transform="`rotate(${c.rot} ${c.tx} ${c.ty})`"
              fill="#ece5fb"
              text-anchor="middle"
              dominant-baseline="central"
              class="wx-cell-text"
            >
              {{ c.main }}<tspan v-if="c.sub" class="wx-solfege" dx="4">{{ c.sub }}</tspan>
            </text>
          </g>

          <!-- 相克：五角弦（先画，让相生压在它上面） -->
          <g class="wx-ke-lines">
            <path
              v-for="l in keLinks"
              :key="`ke-${l.key}`"
              class="wx-ke"
              :d="l.d"
              fill="none"
              stroke="#a48bcf"
              stroke-width="1.4"
              stroke-dasharray="5 6"
              stroke-opacity="0.85"
              :marker-end="`url(#${keMarkerId})`"
            />
          </g>

          <!-- 相生：顺时针实线 -->
          <g class="wx-sheng-lines">
            <path
              v-for="l in shengLinks"
              :key="`sheng-${l.key}`"
              class="wx-sheng"
              :d="l.d"
              fill="none"
              stroke="#c9a355"
              stroke-width="2.2"
              stroke-linecap="round"
              :marker-end="`url(#${shengMarkerId})`"
            />
          </g>

          <!-- 五行节点：五行 + 五脏 -->
          <g class="wx-nodes">
            <g v-for="n in nodes" :key="n.row.element">
              <circle
                :cx="n.x"
                :cy="n.y"
                :r="NODE_RADIUS"
                fill="#0f0a1e"
                :stroke="elementColor(n.row)"
                stroke-width="2.4"
              />
              <text
                :x="n.x"
                :y="n.y - 7"
                class="wx-element"
                :fill="elementColor(n.row)"
                text-anchor="middle"
                dominant-baseline="middle"
              >
                {{ n.row.element }}
              </text>
              <text :x="n.x" :y="n.y + 20" class="wx-organ" text-anchor="middle">
                {{ n.row.organ }}
              </text>
            </g>
          </g>

          <!-- 圆心徽记 -->
          <g class="wx-center">
            <circle
              :cx="CX"
              :cy="CY"
              :r="CENTER_R"
              fill="#0f0a1e"
              stroke="rgba(201, 163, 85, 0.4)"
            />
            <text
              :x="CX"
              :y="CY - 9"
              class="wx-center-title"
              text-anchor="middle"
              dominant-baseline="middle"
            >
              五行
            </text>
            <text :x="CX" :y="CY + 16" class="wx-center-sub" text-anchor="middle">
              相生 · 相克
            </text>
          </g>
        </g>
      </svg>
    </div>

    <figcaption v-if="legend" class="wx-legend">
      <span class="wx-legend-item wx-legend-note">
        外环由内向外按类分块 —— 人体：五腑 ｜ 五官 · 形体 · 其华 ｜ 五液 · 情志 ；自然：五味 ·
        五色 ｜ 五方 · 五季 ｜ 五音（唱名）· 五化
      </span>
      <span class="wx-legend-item">
        <i class="wx-line wx-line--sheng" aria-hidden="true"></i>
        实线 · 相生：木生火 → 火生土 → 土生金 → 金生水 → 水生木
      </span>
      <span class="wx-legend-item">
        <i class="wx-line wx-line--ke" aria-hidden="true"></i>
        虚线 · 相克：木克土 · 土克水 · 水克火 · 火克金 · 金克木
      </span>
      <span v-if="interactive" class="wx-legend-item wx-legend-hint">
        滚轮缩放 · Alt / 中键拖拽平移 · 双击放大或复位（含回正居中）
      </span>
    </figcaption>
  </figure>
</template>

<style scoped>
.wuxing-figure {
  margin: 1.5rem auto;
  max-width: 860px;
}

/* 窄屏：标注字号随画布等比缩小会不可读，改为保底宽度 + 横向滚动 */
.wx-canvas {
  overflow-x: auto;
}

.wx-canvas--interactive {
  overflow: hidden;
}

.wuxing-svg {
  display: block;
  width: 100%;
  min-width: 640px;
  height: auto;
}

.wx-canvas--interactive .wuxing-svg {
  min-width: 0;
  touch-action: none;
}

.wx-grab {
  cursor: grab;
}

.wx-grabbing {
  cursor: grabbing;
}

/* 描边同底色，压在环界与色带上仍清楚 */
.wx-cell-text {
  font-weight: 500;
  paint-order: stroke;
  stroke: #0b0716;
  stroke-width: 2.4;
  stroke-linejoin: round;
}

.wx-solfege {
  font-size: 12px;
  fill: #b8add2;
  stroke-width: 2;
}

.wx-ring-name {
  font-size: 14px;
  fill: #9c8dc0;
  letter-spacing: 0.08em;
  paint-order: stroke;
  stroke: #08050f;
  stroke-width: 3;
}

.wx-group-label {
  font-size: 14px;
  fill: #a595cc;
  letter-spacing: 0.18em;
  paint-order: stroke;
  stroke: #08050f;
  stroke-width: 3;
}

.wx-element {
  font-size: 30px;
  font-weight: 700;
}

.wx-organ {
  font-size: 14px;
  fill: #e8e0f5;
  letter-spacing: 0.08em;
}

.wx-center-title {
  font-size: 20px;
  font-weight: 600;
  fill: #c9a355;
  letter-spacing: 0.12em;
}

.wx-center-sub {
  font-size: 10px;
  fill: #a48bcf;
  letter-spacing: 0.08em;
}

.wx-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem 1.4rem;
  margin-top: 0.5rem;
  font-size: 0.78rem;
  line-height: 1.7;
  color: #a48bcf;
  text-align: center;
}

.wx-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.wx-line {
  display: inline-block;
  width: 26px;
  height: 0;
  border-top: 2px solid;
}

.wx-line--sheng {
  border-color: #c9a355;
}

.wx-line--ke {
  border-color: #a48bcf;
  border-top-style: dashed;
}

.wx-legend-note {
  width: 100%;
  justify-content: center;
  color: #8f7bb8;
  max-width: 46rem;
}

.wx-legend-hint {
  width: 100%;
  justify-content: center;
  color: #7f6fa8;
}
</style>
