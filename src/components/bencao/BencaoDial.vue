<script setup lang="ts">
/**
 * 本草三才式盘 · 盘面
 *
 * ════════════════════════════════════════════════════════════════════
 *  盘面（由外向内）：
 *    八卦（先天方位） → 天地带（气印 / 味印 / 三栏气方向） → 太极 → 盘心（药名 · 气味 · 出处）
 *
 *  〔本盘只讲「药」〕
 *  二十四节气与七十二候已移入卦气七十二候盘（盘二）——
 *  一个盘放不下就平铺两个盘，两处重复只会把两盘都画糊。
 *  本盘因此只剩八卦一环，腾出的径向空间全给天地带与盘心。
 *
 *  方位：罗盘古式「上南下北、左东右西」，正上 = 南 = 天位，正下 = 北 = 地位。
 *  锚点声明在 utils/bencao/rings.ts，对位自检在 utils/bencao/__tests__/rings.spec.ts。
 *
 *  三才配色（紫金二元内区分，不引入新色相）：
 *    天 = 冷紫 --ysg-brand-glow　地 = 老金 --ysg-gold-500　人 = 亮金 --ysg-gold-300
 *
 *  盘面自身坐标系 800×800，由 View 侧 <g transform> 缩放居中。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed } from 'vue'

import { BAGUA, BAGUA_XIANTIAN_ANGLE } from '@/data/yixiang/bagua'
import { polar, ringSectorPath, textTransform } from '@/utils/yixiang/geometry'
import { baguaCellAngles } from '@/utils/yixiang/rings'
import {
  CENTER_RADIUS_RATIO,
  RING_LAYOUTS,
  resolveStartAngle,
  type BencaoRingLayout
} from '@/utils/bencao/rings'
import type { HerbView } from '@/data/bencao'

const props = defineProps<{
  /** 当前选中的药（可为 null —— 空态） */
  herb: HerbView | null
  /** 排布方向 */
  direction?: 'clockwise' | 'counterclockwise'
  /** 悬停的轴（用于高亮对应环） */
  activeDim?: string | null
  /** 气印呈现顺序（个人偏好，不影响任何计算） */
  qiOrder?: readonly string[]
  /** 味印呈现顺序 */
  weiOrder?: readonly string[]
  /**
   * 窄屏模式：盘面整体变小，字号相对变大 ——
   * 手机上盘面只有二百来像素，等比缩字就什么都读不出了。
   * 于是环层文字照旧（那是纹理），盘心的药名与气味放大，天地标记与太极让位。
   */
  compact?: boolean
}>()

const emit = defineEmits<{
  (e: 'hover-dim', dim: string | null): void
  (e: 'open-center'): void
}>()

const dir = computed<1 | -1>(() => (props.direction === 'counterclockwise' ? -1 : 1))

const CX = 400
const CY = 400
const R = 380

/* ── 环布局 ─────────────────────────────────────── */
const layouts = computed<BencaoRingLayout[]>(() =>
  RING_LAYOUTS.map((l) => ({ ...l, startAngle: resolveStartAngle(l, dir.value) }))
)
const layoutOf = (key: string) => layouts.value.find((l) => l.key === key)

function radii(l: BencaoRingLayout): [number, number] {
  return [l.rInner * R, l.rOuter * R]
}

/* ── 八卦环（先天方位：乾南坤北 · 离东坎西） ────── */
/**
 * 每格居中于该卦的先天方位，与易象罗盘同一套算法（baguaCellAngles）——
 * 不参与起始角排布，故顺／逆时针都不改其位。
 * 乾居正上（南 = 天位）、坤居正下（北 = 地位），与天地轴同向。
 */
const baguaRing = computed(() => {
  const l = layoutOf('bagua')
  if (!l) return []
  const [ri, ro] = radii(l)
  const step = 360 / l.count
  return BAGUA.map((b) => {
    const bearing = BAGUA_XIANTIAN_ANGLE[b.name] ?? 0
    const { a0, a1, mid } = baguaCellAngles(bearing, step)
    // 乾为天（冷紫）、坤为地（老金），其余六卦淡紫底 —— 天地轴一眼可辨
    const zhi = b.name === '乾' ? 'tian' : b.name === '坤' ? 'di' : 'plain'
    return {
      key: `bagua-${b.name}`,
      path: ringSectorPath(CX, CY, ri, ro, a0, a1),
      label: b.name,
      unicode: b.unicode,
      zhi,
      transform: textTransform(CX, CY, (ri + ro) / 2 + 6, mid),
      nameTransform: textTransform(CX, CY, ri + 8, mid),
      fontSize: Math.min(19, (ro - ri) * 0.44),
      nameFontSize: Math.min(13, (ro - ri) * 0.3),
      title: `${b.unicode} ${b.name}｜${b.element}｜先天${b.xiantianDirection}｜后天${b.houtianDirection}｜${b.nature}`
    }
  })
})

/* ── 天地带 ─────────────────────────────────────── */
/** 天带：上弧（正上 = 南 = 天位）。SVG 角 205° ~ 335° */
const TIAN_BAND = { a0: 205, a1: 335 }
/** 地带：下弧（正下 = 北 = 地位）。SVG 角 25° ~ 155° */
const DI_BAND = { a0: 25, a1: 155 }
/**
 * 天地带的径向分带 —— 内侧归印、外侧归名，互不重叠：
 *
 *   印   印半径 ~ 天地带内缘   气印／味印（寒凉平温热 · 酸苦甘辛咸）
 *   名   名半径 ~ 天地带外缘   三栏气方向（升浮走表 · 冲和守中 · 沉降入里）
 *
 * 早先把印与名放在同一条半径上，同角度就压字；
 * 现在印一律在里、名一律在外，径向差 90 单位，怎么转都不打架。
 *
 * 〔两盘平铺后，本盘的天地带与盘心都放大了〕
 * 二十四节气与七十二候已移入卦气盘（盘二），
 * 本盘只剩八卦一环，腾出的径向空间全部让给天地带与盘心 ——
 * 盘心最值钱的是药名与气味，那就让它们真的大起来。
 */
const BAND_RI = CENTER_RADIUS_RATIO * R
const BAND_RO = 0.78 * R
/** 气印／味印所在的半径（贴天地带内半） */
const PILL_RADIUS = 0.48 * R
/** 三栏气方向名的半径（贴天地带外半） */
const TIER_RADIUS = 0.72 * R
/** 天地标记（天 / 地）落在内盘上下两端 */
const ZONE_MARK_R = 126

function bandPath(a0: number, a1: number): string {
  return ringSectorPath(CX, CY, BAND_RI, BAND_RO, a0, a1)
}

/** 三栏气方向：升浮走表 / 冲和守中 / 沉降入里 */
const qiDirections = ['升浮走表', '冲和守中', '沉降入里'] as const

const qiTiers = computed(() => {
  const span = (TIAN_BAND.a1 - TIAN_BAND.a0) / 3
  const dirOf = props.herb?.qiValue?.direction ?? null
  return qiDirections.map((label, i) => {
    const a0 = TIAN_BAND.a0 + i * span
    const a1 = a0 + span
    const mid = (a0 + a1) / 2
    return {
      key: label,
      label,
      picked: label === dirOf,
      path: bandPath(a0 + 1.5, a1 - 1.5),
      transform: textTransform(CX, CY, TIER_RADIUS, mid),
      fontSize: 12
    }
  })
})

/** 气印：寒凉平温热，沿天带内缘排开（顺序随个人偏好） */
const qiPills = computed(() => {
  const span = (TIAN_BAND.a1 - TIAN_BAND.a0) / 5
  const picked = props.herb?.qiValue?.key ?? null
  const order = props.qiOrder?.length ? props.qiOrder : ['寒', '凉', '平', '温', '热']
  return order.map((label, i) => {
    const mid = TIAN_BAND.a0 + span * (i + 0.5)
    const [x, y] = polar(CX, CY, PILL_RADIUS, mid)
    return { key: label, label, x, y, picked: label === picked }
  })
})

/** 味印：酸苦甘辛咸，沿地带内缘排开（顺序随个人偏好） */
const weiPills = computed(() => {
  const span = (DI_BAND.a1 - DI_BAND.a0) / 5
  const picked = props.herb?.qiwei.wei ?? []
  const order = props.weiOrder?.length ? props.weiOrder : ['酸', '苦', '甘', '辛', '咸']
  return order.map((label, i) => {
    const mid = DI_BAND.a0 + span * (i + 0.5)
    const [x, y] = polar(CX, CY, PILL_RADIUS, mid)
    return { key: label, label, x, y, picked: picked.includes(label) }
  })
})

/* ── 太极 ───────────────────────────────────────── */
/**
 * 太极是三才的记号，不占盘心的位置 ——
 * 盘心最值钱的是药名与气味，太极退到药名上方当徽记。
 * 窄屏更让一步：盘面小，太极整个隐去，只留字。
 */
const TAIJI_R = 46
const TAIJI_CY = CY - 72

/**
 * 太极：两条互为镜像的鱼身相拼 —— 右半大圆 + 左半小圆，与左半大圆 + 右半小圆。
 * 一冷紫一老金，即成双色太极；两鱼各含一点，点用对方之色。
 */
const taijiCircle = computed(() => {
  const r = TAIJI_R
  const x = CX
  const y = TAIJI_CY
  return {
    cx: x,
    cy: y,
    r,
    // 阳鱼（紫）：外圆右半 + 左半小圆
    pathTop: `M ${x} ${y - r} A ${r} ${r} 0 1 1 ${x} ${y + r} A ${r / 2} ${r / 2} 0 0 0 ${x} ${y} A ${r / 2} ${r / 2} 0 0 0 ${x} ${y - r} Z`,
    // 阴鱼（金）：外圆左半 + 右半小圆
    pathBottom: `M ${x} ${y - r} A ${r} ${r} 0 1 0 ${x} ${y + r} A ${r / 2} ${r / 2} 0 0 1 ${x} ${y} A ${r / 2} ${r / 2} 0 0 1 ${x} ${y - r} Z`,
    dotTop: { cx: x, cy: y - r / 2, r: r / 7 },
    dotBottom: { cx: x, cy: y + r / 2, r: r / 7 }
  }
})

/* ── 盘心排布（宽 / 窄两套） ──────────────────────── */
/**
 * 宽屏：药名落在盘心正中，太极在其上作徽记。
 * 窄屏：太极与天地标记让位，药名与气味放大 —— 盘心是唯一要读的东西。
 */
const centerLayout = computed(() =>
  props.compact
    ? {
        name: { y: CY - 10, size: 40 },
        qiwei: { y: CY + 40, size: 30 },
        origin: { y: CY + 80, size: 18 },
        showTaiji: false,
        showZoneMark: true,
        zoneMark: { r: 140, size: 20 },
        pillR: 12
      }
    : {
        name: { y: CY + 8, size: 30 },
        qiwei: { y: CY + 46, size: 20 },
        origin: { y: CY + 74, size: 14 },
        showTaiji: true,
        showZoneMark: true,
        zoneMark: { r: ZONE_MARK_R, size: 14 },
        pillR: 10
      }
)

/* ── 盘心 ───────────────────────────────────────── */
const centerTitle = computed(() => props.herb?.name ?? '未择药')
const centerQiwei = computed(() => {
  const h = props.herb
  if (!h) return ''
  const parts: string[] = []
  if (h.qiwei.wei.length) parts.push(h.qiwei.wei.join('·'))
  if (h.qiwei.xing) parts.push(h.qiwei.xing)
  if (h.qiwei.du) parts.push(h.qiwei.du)
  return parts.join(' · ')
})
const centerOrigin = computed(() => {
  const h = props.herb
  if (!h) return ''
  const bits: string[] = []
  if (h.juan) bits.push(`卷${h.juan}`)
  if (h.bu) bits.push(h.bu)
  if (h.page) bits.push(`原书 ${h.page} 页`)
  return bits.join(' · ')
})
</script>

<template>
  <g class="bencao-dial">
    <!-- ═══ 底盘 ═══ -->
    <circle :cx="CX" :cy="CY" :r="R * 0.995" class="plate" />

    <!-- ═══ 八卦环（先天方位 · 与天地轴同向） ═══ -->
    <g class="ring ring-bagua" data-dim="bagua">
      <g v-for="c in baguaRing" :key="c.key">
        <path :d="c.path" class="cell" :class="`zhi-${c.zhi}`">
          <title>{{ c.title }}</title>
        </path>
        <text
          :transform="c.transform"
          :font-size="c.fontSize"
          class="bagua-unicode"
          :class="{ 'bagua-unicode--dark': c.zhi !== 'plain' }"
          text-anchor="middle"
          dominant-baseline="central"
        >
          {{ c.unicode }}
        </text>
        <text
          :transform="c.nameTransform"
          :font-size="c.nameFontSize"
          class="bagua-name"
          text-anchor="middle"
          dominant-baseline="central"
        >
          {{ c.label }}
        </text>
      </g>
    </g>

    <!-- ═══ 天地带 ═══ -->
    <g class="band band-tian" data-dim="qi">
      <path :d="bandPath(TIAN_BAND.a0, TIAN_BAND.a1)" class="band-arc" />
      <path
        v-for="t in qiTiers"
        :key="t.key"
        :d="t.path"
        class="tier"
        :class="{ picked: t.picked }"
      >
        <title>{{ t.label }}</title>
      </path>
      <text
        v-for="t in qiTiers"
        :key="`t-${t.key}`"
        :transform="t.transform"
        :font-size="t.fontSize"
        class="tier-label"
        :class="{ picked: t.picked }"
        text-anchor="middle"
        dominant-baseline="central"
      >
        {{ t.label }}
      </text>
    </g>

    <g class="band band-di" data-dim="wei">
      <path :d="bandPath(DI_BAND.a0, DI_BAND.a1)" class="band-arc" />
    </g>

    <!-- 气印 / 味印 -->
    <g class="pills">
      <g v-for="p in qiPills" :key="`qi-${p.key}`" class="pill" :class="{ picked: p.picked }">
        <circle :cx="p.x" :cy="p.y" :r="centerLayout.pillR" />
        <text :x="p.x" :y="p.y" text-anchor="middle" dominant-baseline="central">
          {{ p.label }}
        </text>
        <title>{{ p.label }}｜四气之一</title>
      </g>
      <g v-for="p in weiPills" :key="`wei-${p.key}`" class="pill" :class="{ picked: p.picked }">
        <circle :cx="p.x" :cy="p.y" :r="centerLayout.pillR" />
        <text :x="p.x" :y="p.y" text-anchor="middle" dominant-baseline="central">
          {{ p.label }}
        </text>
        <title>{{ p.label }}｜五味之一</title>
      </g>
    </g>

    <!-- 天地标记：落在内盘上下两端 -->
    <template v-if="centerLayout.showZoneMark">
      <text
        :x="CX"
        :y="CY - centerLayout.zoneMark.r + centerLayout.zoneMark.size * 0.4"
        :font-size="centerLayout.zoneMark.size"
        class="zone-mark"
        text-anchor="middle"
      >
        天
      </text>
      <text
        :x="CX"
        :y="CY + centerLayout.zoneMark.r + centerLayout.zoneMark.size * 0.4"
        :font-size="centerLayout.zoneMark.size"
        class="zone-mark"
        text-anchor="middle"
      >
        地
      </text>
    </template>

    <!-- ═══ 太极 + 盘心 ═══ -->
    <g v-if="centerLayout.showTaiji" class="taiji">
      <circle
        :cx="taijiCircle.cx"
        :cy="taijiCircle.cy"
        :r="taijiCircle.r"
        class="taiji-circle"
      />
      <path :d="taijiCircle.pathTop" class="taiji-fish taiji-fish--tian" />
      <path :d="taijiCircle.pathBottom" class="taiji-fish taiji-fish--di" />
      <circle
        :cx="taijiCircle.dotTop.cx"
        :cy="taijiCircle.dotTop.cy"
        :r="taijiCircle.dotTop.r"
        class="taiji-dot"
      />
      <circle
        :cx="taijiCircle.dotBottom.cx"
        :cy="taijiCircle.dotBottom.cy"
        :r="taijiCircle.dotBottom.r"
        class="taiji-dot taiji-dot--alt"
      />
    </g>

    <g
      class="center"
      role="button"
      tabindex="0"
      :aria-label="`性情：${centerTitle}，点开查看性情一维的原文与讲义佐证`"
      @click="emit('open-center')"
      @keydown.enter.prevent="emit('open-center')"
      @keydown.space.prevent="emit('open-center')"
    >
      <text
        :x="CX"
        :y="centerLayout.name.y"
        :font-size="centerLayout.name.size"
        class="center-name"
        text-anchor="middle"
      >
        {{ centerTitle }}
      </text>
      <text
        :x="CX"
        :y="centerLayout.qiwei.y"
        :font-size="centerLayout.qiwei.size"
        class="center-qiwei"
        text-anchor="middle"
      >
        {{ centerQiwei || '气味待补' }}
      </text>
      <text
        :x="CX"
        :y="centerLayout.origin.y"
        :font-size="centerLayout.origin.size"
        class="center-origin"
        text-anchor="middle"
      >
        {{ centerOrigin }}
      </text>
    </g>
  </g>
</template>

<style scoped>
/* ════════════════════════════════════════════════════════════════
   本草盘配色（紫金二元内区分）
   天 = 冷紫 --ysg-brand-glow　地 = 老金 --ysg-gold-500　人 = 亮金 --ysg-gold-300
   ════════════════════════════════════════════════════════════════ */
.bencao-dial {
  --bc-tian: var(--ysg-brand-glow);
  --bc-tian-dim: rgba(200, 162, 232, 0.16);
  --bc-di: var(--ysg-gold-500);
  --bc-di-dim: rgba(201, 163, 85, 0.14);
  --bc-ren: var(--ysg-gold-300);
  --bc-paper: var(--ysg-paper-200);
  --bc-paper-dim: var(--ysg-paper-400);
  --bc-line: rgba(200, 162, 232, 0.22);
}

.plate {
  fill: rgba(16, 8, 34, 0.55);
  stroke: var(--bc-line);
  stroke-width: 1;
}

/* ── 通用格 ── */
.cell {
  stroke: var(--bc-line);
  stroke-width: 0.6;
}

/* ── 八卦环（先天方位 · 乾天坤地与天地轴同向） ── */
/**
 * 细环样式（同站内回归年罗盘）：发丝分隔线 + 克制的底色。
 * 乾实底冷紫、坤实底老金 —— 天地轴一眼可辨；
 * 其余六卦只留极淡的紫底，不与盘心的药名争眼。
 */
.ring-bagua .cell.zhi-plain {
  fill: rgba(200, 162, 232, 0.07);
  stroke: rgba(200, 162, 232, 0.24);
  stroke-width: 0.5;
}

.ring-bagua .cell.zhi-tian {
  fill: var(--bc-tian);
  stroke: var(--bc-tian);
}

.ring-bagua .cell.zhi-di {
  fill: var(--bc-di);
  stroke: var(--bc-di);
}

.bagua-unicode {
  fill: var(--ysg-paper-100);
  font-family: var(--ysg-font-sans);
  pointer-events: none;
}

.bagua-unicode--dark {
  fill: #12091f;
}

.bagua-name {
  fill: var(--bc-paper);
  font-family: var(--ysg-font-serif);
  pointer-events: none;
}

/* ── 天地带 ── */.band-arc {
  fill: none;
  stroke: var(--bc-line);
  stroke-width: 1;
}

.band-tian .tier {
  fill: rgba(200, 162, 232, 0.1);
  stroke: rgba(200, 162, 232, 0.28);
  stroke-width: 0.5;
}

.band-tian .tier.picked {
  fill: var(--bc-tian);
  stroke: var(--bc-tian);
}

.tier-label {
  fill: var(--bc-paper-dim);
  font-family: var(--ysg-font-serif);
  pointer-events: none;
}

.tier-label.picked {
  fill: #12091f;
  font-weight: 700;
}

/* ── 气印 / 味印 ── */
.pill circle {
  fill: rgba(10, 5, 23, 0.85);
  stroke: var(--bc-line);
  stroke-width: 1;
}

.pill text {
  fill: var(--bc-paper-dim);
  font-size: 12.5px;
  font-family: var(--ysg-font-serif);
  pointer-events: none;
}

.pill.picked circle {
  fill: var(--bc-tian);
  stroke: var(--bc-tian);
}

.pill.picked text {
  fill: #12091f;
  font-weight: 700;
}

/* ── 天地标记 ── */
.zone-mark {
  fill: var(--bc-paper-dim);
  font-family: var(--ysg-font-serif);
  letter-spacing: 2px;
}

/* ── 太极 ── */
.taiji-circle {
  fill: none;
  stroke: rgba(200, 162, 232, 0.55);
  stroke-width: 1.2;
}

.taiji-fish {
  stroke: var(--ysg-paper-100);
  stroke-width: 1.2;
}

.taiji-fish--tian {
  fill: rgba(200, 162, 232, 0.82);
}

.taiji-fish--di {
  fill: rgba(201, 163, 85, 0.82);
}

.taiji-dot {
  fill: rgba(201, 163, 85, 0.95);
}

.taiji-dot--alt {
  fill: rgba(200, 162, 232, 0.95);
}

/* ── 盘心 ── */
.center {
  cursor: pointer;
}

.center:focus-visible {
  outline: 2px solid var(--ysg-brand-glow);
  outline-offset: 4px;
}

.center-name {
  fill: var(--bc-paper);
  font-family: var(--ysg-font-serif);
  letter-spacing: 2px;
}

.center-qiwei {
  fill: var(--bc-ren);
  font-family: var(--ysg-font-serif);
  letter-spacing: 1px;
}

.center-origin {
  fill: var(--bc-paper-dim);
  font-family: var(--ysg-font-mono);
}

/* ── 动效降级 ── */
@media (prefers-reduced-motion: reduce) {
  .ring-terms .cell.active,
  .ring-hou .cell.active {
    animation: none;
  }
}
</style>
