<script setup lang="ts">
/**
 * 本草盘 · 八轴展开面板
 *
 * 一维展开 = 一个完整可交互面板，五件事：
 *   1 原文证据   —— 《本草述校注》原句，逐句标注出处
 *   2 讲义佐证   —— 沈谦益《神农本草经》蠡测的相应法度
 *   3 关联图     —— 与当前药同维的其余药，画成一圈关系
 *   4 全库筛选   —— 本维取值下的全部药，可直接切换
 *   5 收藏位     —— 收入药囊（本期只留位，不做持久化）
 *
 * 四态齐备：empty（未择药）/ loading（愚按按需加载）/ error（加载失败）/
 * disabled（收藏位未接通）。
 */
import { computed, ref, watch } from 'vue'
import { DIM_BY_ID, type DimId } from '@/utils/bencao/dims'
import { JIANGYI_BY_DIM, JIANGYI_BY_HERB } from '@/data/bencao/jiangyi'
import { loadYuan, type HerbView } from '@/data/bencao'

const props = defineProps<{
  /** 当前展开的维度 */
  dim: DimId
  /** 当前选中的药 */
  herb: HerbView | null
  /** 全库 */
  library: readonly HerbView[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', slug: string): void
}>()

const meta = computed(() => DIM_BY_ID[props.dim])

/* ── 原文证据 ───────────────────────────────────── */
interface Evidence {
  text: string
  source: string
}

const evidence = computed<Evidence[]>(() => {
  const h = props.herb
  if (!h) return []
  const ap = h.appearance
  const out: Evidence[] = []
  switch (props.dim) {
    case 'qi':
    case 'wei': {
      if (h.note?.qiwei) {
        out.push({ text: h.note.qiwei, source: `《本草述校注》〔气味〕· 卷${h.juan} ${h.bu}` })
      }
      if (h.note?.schools) {
        out.push({ text: h.note.schools, source: '诸家之说' })
      }
      if (!h.note?.qiwei && h.qiweiRef) {
        const ref = props.library.find((x) => x.slug === h.qiweiRef)
        out.push({
          text: `本条无〔气味〕段；同目录药目「${ref?.name ?? h.qiweiRef}」下有。`,
          source: '同目互参'
        })
      }
      break
    }
    case 'shi': {
      if (ap?.evidence?.shi) {
        out.push({ text: ap.evidence.shi, source: '《本草述校注》释名 / 〔修治〕' })
      }
      out.push({
        text: `当令节气：${h.shiText ?? '本条未载采收时令'}。盘面节气环为「${''}」`,
        source: '盘面时维'
      })
      break
    }
    case 'se':
    case 'xing':
    case 'zhi':
    case 'di': {
      const key = props.dim as 'se' | 'xing' | 'zhi' | 'di'
      const ev = ap?.evidence?.[key]
      if (ev) {
        out.push({ text: ev, source: '《本草述校注》释名 / 〔修治〕' })
      }
      break
    }
    case 'xingqing':
      break
  }
  return out
})

/* ── 愚按（按需加载） ───────────────────────────── */
const yuanText = ref<string | null>(null)
const yuanState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

watch(
  () => [props.dim, props.herb?.slug] as const,
  async ([dim, slug]) => {
    if (dim !== 'xingqing' || !slug) {
      yuanText.value = null
      yuanState.value = 'idle'
      return
    }
    yuanText.value = null
    yuanState.value = 'loading'
    try {
      const map = await loadYuan()
      yuanText.value = map[slug] ?? null
      yuanState.value = 'ready'
    } catch {
      yuanState.value = 'error'
    }
  },
  { immediate: true }
)

/* ── 讲义佐证 ───────────────────────────────────── */
const jiangyi = computed(() => {
  const dimNotes = JIANGYI_BY_DIM[props.dim] ?? []
  const herbNotes = props.herb ? (JIANGYI_BY_HERB[props.herb.name] ?? []) : []
  return [...dimNotes, ...herbNotes]
})

/* ── 本维取值 ───────────────────────────────────── */
const valueOf = computed(() => {
  const h = props.herb
  if (!h) return null
  switch (props.dim) {
    case 'qi':
      return h.qiwei.xing
    case 'wei':
      return h.qiwei.wei.join('·') || null
    case 'shi':
      return h.shiText
    case 'se':
      return h.seClass ?? h.appearance?.se ?? null
    case 'xing':
      return h.xingClass ?? h.appearance?.xing ?? null
    case 'zhi':
      return h.zhiClass ?? h.appearance?.zhi ?? null
    case 'di':
      return h.bu
    case 'xingqing':
      return h.trihe ? `${h.trihe}性` : null
    default:
      return null
  }
})

/** 本维上「同类」的判定：与当前药同维同值 */
function sameValue(h: HerbView, dim: DimId): boolean {
  const cur = props.herb
  if (!cur) return false
  switch (dim) {
    case 'qi':
      return !!h.qiwei.xing && h.qiwei.xing === cur.qiwei.xing
    case 'wei':
      return h.qiwei.wei.some((w) => cur.qiwei.wei.includes(w))
    case 'shi':
      return !!h.shiText && h.shiText === cur.shiText
    case 'se':
      return !!h.seClass && h.seClass === cur.seClass
    case 'xing':
      return !!h.xingClass && h.xingClass === cur.xingClass
    case 'zhi':
      return !!h.zhiClass && h.zhiClass === cur.zhiClass
    case 'di':
      return !!h.bu && h.bu === cur.bu
    case 'xingqing':
      return !!h.trihe && h.trihe === cur.trihe
  }
}

/** 本维的取值键（用于全库筛选的分组） */
function valueKey(h: HerbView, dim: DimId): string | null {
  switch (dim) {
    case 'qi':
      return h.qiwei.xing
    case 'wei':
      return h.qiwei.wei[0] ?? null
    case 'shi':
      return h.shiText
    case 'se':
      return h.seClass
    case 'xing':
      return h.xingClass
    case 'zhi':
      return h.zhiClass
    case 'di':
      return h.bu
    case 'xingqing':
      return h.trihe
  }
}

/** 全库中落在本维取值的药 */
const matching = computed(() => {
  const key = valueOf.value
  if (!key) return []
  const dim = props.dim
  return props.library.filter((h) => {
    if (dim === 'wei') return h.qiwei.wei.includes(key.split('·')[0] ?? '')
    const k = valueKey(h, dim)
    if (!k) return false
    if (dim === 'shi' || dim === 'xing') return k === key
    return k === key
  })
})

/** 关联图：与当前药同维的至多 8 味 */
const related = computed(() =>
  props.library.filter((h) => h.slug !== props.herb?.slug && sameValue(h, props.dim)).slice(0, 8)
)

/* ── 关联图几何 ─────────────────────────────────── */
const GRAPH_R = 52
const graphNodes = computed(() => {
  const list = related.value
  return list.map((h, i) => {
    const a = (-90 + (360 / Math.max(list.length, 1)) * i) * (Math.PI / 180)
    return {
      slug: h.slug,
      name: h.name,
      x: Math.cos(a) * GRAPH_R,
      y: Math.sin(a) * GRAPH_R
    }
  })
})
</script>

<template>
  <section class="axis-panel" :aria-label="`${meta.label}维详情`">
    <header class="panel-head">
      <div class="panel-title">
        <span class="panel-mark" :class="`zone-${meta.zone}`" aria-hidden="true">
          {{ meta.label }}
        </span>
        <div>
          <h2 class="panel-name">{{ meta.label }}</h2>
          <p class="panel-sub">
            {{ meta.term }} · {{ meta.zone }} · {{ meta.landing }}
          </p>
        </div>
      </div>
      <button type="button" class="panel-close" aria-label="关闭轴面板" @click="emit('close')">
        ✕
      </button>
    </header>

    <!-- ── 空态：未择药 ── -->
    <div v-if="!herb" class="state state--empty">
      <p class="state-title">尚未择药</p>
      <p class="state-desc">
        先在「寻药」中选一味药，这里才会展开它的原文、佐证与同类。
      </p>
    </div>

    <template v-else>
      <!-- ── 当前取值 ── -->
      <div class="value-block" :class="{ pending: !valueOf }">
        <span class="value-label">本药 · {{ meta.term }}</span>
        <strong v-if="valueOf" class="value-text">{{ valueOf }}</strong>
        <strong v-else class="value-text pending-text">待补</strong>
        <p class="value-hint">
          {{ herb.name }} · 卷{{ herb.juan }} {{ herb.bu }} · 原书{{ herb.page }}页
          <template v-if="herb.parts.length"> · {{ herb.parts.join('、') }}</template>
        </p>
      </div>

      <!-- ── 原文证据 ── -->
      <section class="block">
        <h3 class="block-title">原文证据</h3>
        <div v-if="evidence.length" class="quotes">
          <blockquote v-for="(e, i) in evidence" :key="i" class="quote">
            <p class="quote-text">{{ e.text }}</p>
            <cite class="quote-src">—— {{ e.source }}</cite>
          </blockquote>
        </div>
        <p v-else class="state state--empty state--inline">
          《本草述校注》本条未见可引的形色质地时语句，此维待补。
        </p>
      </section>

      <!-- ── 愚按（按需加载） ── -->
      <section v-if="dim === 'xingqing'" class="block">
        <h3 class="block-title">愚按</h3>
        <div v-if="yuanState === 'loading'" class="state state--loading" role="status">
          <span class="spinner" aria-hidden="true" />
          正在取《本草述校注》愚按原文……
        </div>
        <div v-else-if="yuanState === 'error'" class="state state--error" role="alert">
          愚按原文取不到。可稍后重试，或先看本维的讲义佐证。
          <button type="button" class="retry" @click="((yuanState = 'idle'), $emit('close'))">
            收起
          </button>
        </div>
        <blockquote v-else-if="yuanText" class="quote">
          <p class="quote-text">{{ yuanText }}</p>
          <cite class="quote-src">——《本草述校注》卷{{ herb.juan }} 〔愚按〕</cite>
        </blockquote>
        <p v-else class="state state--empty state--inline">本条无〔愚按〕段。</p>
      </section>

      <!-- ── 讲义佐证 ── -->
      <section class="block">
        <h3 class="block-title">讲义佐证</h3>
        <p class="block-sub">沈谦益《神农本草经》蠡测</p>
        <div v-if="jiangyi.length" class="quotes">
          <blockquote v-for="(j, i) in jiangyi" :key="i" class="quote quote--jiangyi">
            <p class="quote-text">{{ j.quote }}</p>
            <cite class="quote-src">—— {{ j.from }}</cite>
            <p class="quote-reading">{{ j.reading }}</p>
          </blockquote>
        </div>
        <p v-else class="state state--empty state--inline">讲义未及此维。</p>
      </section>

      <!-- ── 关联图 ── -->
      <section class="block">
        <h3 class="block-title">关联图</h3>
        <p class="block-sub">与 {{ herb.name }} 同「{{ meta.term }}」者</p>
        <div v-if="related.length" class="graph">
          <svg viewBox="-80 -80 160 160" role="img" :aria-label="`关联图，共 ${related.length} 味`">
            <line
              v-for="n in graphNodes"
              :key="`l-${n.slug}`"
              x1="0"
              y1="0"
              :x2="n.x"
              :y2="n.y"
              class="graph-edge"
            />
            <circle cx="0" cy="0" r="15" class="graph-center" />
            <text x="0" y="0" class="graph-center-label" text-anchor="middle" dominant-baseline="central">
              {{ herb.name }}
            </text>
            <g
              v-for="n in graphNodes"
              :key="n.slug"
              class="graph-node"
              role="button"
              tabindex="0"
              :aria-label="`切换到 ${n.name}`"
              @click="emit('select', n.slug)"
              @keydown.enter.prevent="emit('select', n.slug)"
              @keydown.space.prevent="emit('select', n.slug)"
            >
              <circle :cx="n.x" :cy="n.y" r="11" />
              <text :x="n.x" :y="n.y" text-anchor="middle" dominant-baseline="central">
                {{ n.name.slice(0, 3) }}
              </text>
            </g>
          </svg>
        </div>
        <p v-else class="state state--empty state--inline">
          全库中暂无与 {{ herb.name }} 同「{{ meta.term }}」者。
        </p>
      </section>

      <!-- ── 全库筛选 ── -->
      <section class="block">
        <h3 class="block-title">全库筛选</h3>
        <p class="block-sub">
          「{{ meta.term }}={{ valueOf ?? '待补' }}」共 {{ matching.length }} 味
        </p>
        <ul v-if="matching.length" class="chips">
          <li v-for="h in matching.slice(0, 40)" :key="h.slug">
            <button
              type="button"
              class="chip"
              :class="{ current: h.slug === herb.slug }"
              @click="emit('select', h.slug)"
            >
              {{ h.name }}
            </button>
          </li>
        </ul>
        <p v-else class="state state--empty state--inline">本维暂无同类。</p>
      </section>

      <!-- ── 收藏位 ── -->
      <section class="block">
        <h3 class="block-title">药囊</h3>
        <button type="button" class="collect" disabled>
          收入药囊
        </button>
        <p class="block-sub">本期只留位，收藏持久化不在本阶段范围。</p>
      </section>
    </template>
  </section>
</template>

<style scoped>
.axis-panel {
  --bc-tian: var(--ysg-brand-glow);
  --bc-di: var(--ysg-gold-500);
  --bc-ren: var(--ysg-gold-300);
  --bc-danger: #d2603f;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  border: 1px solid rgba(201, 163, 85, 0.24);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(26, 16, 51, 0.72), rgba(10, 5, 23, 0.86));
  color: var(--ysg-paper-200);
  font-family: var(--ysg-font-sans);
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--bc-di);
  color: var(--bc-di);
  font-family: var(--ysg-font-serif);
  font-size: 18px;
}

.panel-mark.zone-天 {
  border-color: var(--bc-tian);
  color: var(--bc-tian);
}

.panel-mark.zone-人 {
  border-color: var(--bc-ren);
  color: var(--bc-ren);
}

.panel-name {
  margin: 0;
  font-size: 16px;
  font-family: var(--ysg-font-serif);
  color: var(--ysg-paper-100);
}

.panel-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--ysg-paper-400);
}

.panel-close {
  border: 1px solid rgba(201, 163, 85, 0.3);
  background: transparent;
  color: var(--ysg-paper-400);
  border-radius: 6px;
  width: 26px;
  height: 26px;
  cursor: pointer;
}

.panel-close:hover {
  color: var(--ysg-gold-300);
  border-color: var(--ysg-gold-300);
}

/* ── 取值块 ── */
.value-block {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(201, 163, 85, 0.26);
  background: rgba(10, 5, 23, 0.5);
}

.value-block.pending {
  border-style: dashed;
  border-color: rgba(210, 96, 63, 0.5);
}

.value-label {
  display: block;
  font-size: 10px;
  letter-spacing: 1px;
  color: var(--ysg-paper-400);
}

.value-text {
  display: block;
  margin-top: 2px;
  font-family: var(--ysg-font-serif);
  font-size: 24px;
  color: var(--bc-ren);
  letter-spacing: 2px;
}

.pending-text {
  color: var(--bc-danger);
  font-size: 18px;
}

.value-hint {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--ysg-paper-400);
  font-family: var(--ysg-font-mono);
}

/* ── 区块 ── */
.block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.block-title {
  margin: 0;
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--ysg-gold-300);
  font-family: var(--ysg-font-serif);
}

.block-sub {
  margin: 0;
  font-size: 11px;
  color: var(--ysg-paper-400);
}

/* ── 引文 ── */
.quotes {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.quote {
  margin: 0;
  padding: 9px 11px;
  border-left: 2px solid var(--bc-di);
  border-radius: 0 8px 8px 0;
  background: rgba(36, 23, 72, 0.42);
}

.quote--jiangyi {
  border-left-color: var(--bc-tian);
}

.quote-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.75;
  color: var(--ysg-paper-100);
  font-family: var(--ysg-font-serif);
  /* 校注本版式：横排、略疏 */
  letter-spacing: 0.4px;
}

.quote-src {
  display: block;
  margin-top: 5px;
  font-size: 10px;
  font-style: normal;
  color: var(--ysg-paper-400);
}

.quote-reading {
  margin: 5px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--ysg-gold-300);
}

/* ── 关联图 ── */
.graph svg {
  width: 100%;
  max-width: 260px;
  height: auto;
  display: block;
  margin: 0 auto;
}

.graph-edge {
  stroke: rgba(201, 163, 85, 0.36);
  stroke-width: 1;
}

.graph-center {
  fill: var(--bc-ren);
}

.graph-center-label {
  fill: #12091f;
  font-size: 9px;
  font-family: var(--ysg-font-serif);
}

.graph-node circle {
  fill: rgba(36, 23, 72, 0.95);
  stroke: var(--bc-tian);
  stroke-width: 1;
}

.graph-node text {
  fill: var(--ysg-paper-100);
  font-size: 8px;
  font-family: var(--ysg-font-serif);
}

.graph-node {
  cursor: pointer;
}

.graph-node:focus-visible circle {
  stroke: var(--bc-ren);
  stroke-width: 2;
}

/* ── 筛选 chips ── */
.chips {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(201, 163, 85, 0.34);
  background: transparent;
  color: var(--ysg-paper-200);
  font-size: 12px;
  font-family: var(--ysg-font-serif);
  cursor: pointer;
}

.chip:hover {
  border-color: var(--ysg-gold-300);
  color: var(--ysg-gold-300);
}

.chip.current {
  background: var(--ysg-gold-500);
  border-color: var(--ysg-gold-300);
  color: #12091f;
}

/* ── 状态 ── */
.state {
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.7;
}

.state--inline {
  padding: 6px 0;
  color: var(--ysg-paper-400);
}

.state--empty {
  border: 1px dashed rgba(201, 163, 85, 0.3);
  color: var(--ysg-paper-200);
}

.state--loading {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(200, 162, 232, 0.3);
  color: var(--ysg-paper-200);
}

.state--error {
  border: 1px solid rgba(210, 96, 63, 0.55);
  color: #e79b7f;
}

.state-title {
  margin: 0 0 4px;
  font-family: var(--ysg-font-serif);
  font-size: 14px;
  color: var(--ysg-gold-300);
}

.state-desc {
  margin: 0;
  color: var(--ysg-paper-400);
}

.spinner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgba(200, 162, 232, 0.3);
  border-top-color: var(--bc-tian);
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.retry {
  margin-left: 8px;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 11px;
}

/* ── 收藏位（disabled） ── */
.collect {
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid rgba(201, 163, 85, 0.3);
  background: rgba(10, 5, 23, 0.5);
  color: var(--ysg-paper-400);
  font-size: 12px;
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
    border-top-color: var(--bc-tian);
  }
}
</style>
