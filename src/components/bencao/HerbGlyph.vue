<script setup lang="ts">
/**
 * 本草徽记 · 程序化 SVG 药图
 *
 * ════════════════════════════════════════════════════════════════════
 *  全站不用 AI 生成图像 —— 药图一律由程序按数据生成：
 *
 *    形制  由药名笔画（slug 字符码之和）定 —— 同一味药永远同一个图
 *    瓣数  三至六瓣，由种子定
 *    外环  依三才着色（天冷紫 / 地老金 / 人亮金）
 *    内纹  依四气：寒双环、凉虚环、平素环、温点环、热实环
 *    心字  取药名首字
 *
 *  同一味药在任何页面看到的徽记都一致，可作识别锚点。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed } from 'vue'

const props = defineProps<{
  /** 药名（用于取字与定种） */
  name: string
  /** 三才 */
  trihe?: string | null
  /** 四气（寒凉平温热等原字） */
  xing?: string | null
  /** 尺寸（px） */
  size?: number
}>()

const S = computed(() => props.size ?? 48)

/** 种子：药名每字码之和，同名同图 */
const seed = computed(() => {
  let s = 0
  for (const ch of props.name) s += ch.codePointAt(0) ?? 0
  return s
})

const petals = computed(() => 3 + (seed.value % 4))
const rotation = computed(() => (seed.value * 37) % 360)
const firstChar = computed(() => props.name.slice(0, 1) || '药')

/** 外环色 */
const ringColor = computed(() => {
  if (props.trihe === '天') return 'var(--ysg-brand-glow)'
  if (props.trihe === '人') return 'var(--ysg-gold-300)'
  return 'var(--ysg-gold-500)'
})

/** 内纹：依四气 */
const inner = computed(() => {
  const x = props.xing ?? ''
  if (x.includes('寒')) return { rings: 2, dash: '', dots: 0 }
  if (x.includes('凉')) return { rings: 2, dash: '3 3', dots: 0 }
  if (x.includes('热')) return { rings: 1, dash: '', dots: 6 }
  if (x.includes('温')) return { rings: 1, dash: '', dots: 3 }
  return { rings: 1, dash: '', dots: 0 }
})
</script>

<template>
  <svg
    class="glyph"
    :width="S"
    :height="S"
    :viewBox="`0 0 48 48`"
    role="img"
    :aria-label="`${name} 的徽记`"
  >
    <!-- 外环 -->
    <circle cx="24" cy="24" r="21" fill="none" :stroke="ringColor" stroke-width="1.6" />
    <circle
      cx="24"
      cy="24"
      r="18.5"
      fill="none"
      :stroke="ringColor"
      stroke-width="0.7"
      stroke-opacity="0.5"
    />

    <!-- 瓣：由种子定数与角度 -->
    <g :transform="`rotate(${rotation} 24 24)`">
      <ellipse
        v-for="i in petals"
        :key="i"
        cx="24"
        cy="11.5"
        rx="3.4"
        ry="7.2"
        fill="none"
        :stroke="ringColor"
        stroke-width="0.8"
        stroke-opacity="0.55"
        :transform="`rotate(${(360 / petals) * (i - 1)} 24 24)`"
      />
    </g>

    <!-- 内纹 -->
    <circle
      v-for="i in inner.rings"
      :key="`r${i}`"
      cx="24"
      cy="24"
      :r="i === 1 ? 8 : 10.5"
      fill="none"
      :stroke="ringColor"
      :stroke-dasharray="i === 1 ? inner.dash : ''"
      stroke-width="0.8"
      stroke-opacity="0.7"
    />
    <circle
      v-for="i in inner.dots"
      :key="`d${i}`"
      :cx="24 + 12 * Math.cos(((360 / inner.dots) * (i - 1) * Math.PI) / 180)"
      :cy="24 + 12 * Math.sin(((360 / inner.dots) * (i - 1) * Math.PI) / 180)"
      r="1.1"
      :fill="ringColor"
      fill-opacity="0.8"
    />

    <!-- 心字 -->
    <text
      x="24"
      y="24"
      class="glyph-char"
      text-anchor="middle"
      dominant-baseline="central"
    >
      {{ firstChar }}
    </text>
  </svg>
</template>

<style scoped>
.glyph {
  display: block;
  overflow: visible;
}

.glyph-char {
  fill: var(--ysg-paper-100);
  font-family: var(--ysg-font-serif);
  font-size: 15px;
}
</style>
