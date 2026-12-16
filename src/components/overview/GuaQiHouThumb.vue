<script setup lang="ts">
/**
 * 罗盘总览 · 卦气七十二候盘缩略盘
 *
 * 本盘不用 RingStack —— GuaQiDial 自带环层，坐标系为 800×800
 * （盘心 400,400，外缘 R=380；月建名再往外到 R≈393）。
 * 缩略图沿用全屏盘的 `scale(1.12) translate(-400,-400)` 变换，保证与全屏盘同构。
 *
 * 盘面需要完整 TimeSnapshot（节气 / 候 / 干支），故由总览页把
 * 分钟级时间传进来，这里现算快照。
 */
import { computed } from 'vue'

import GuaQiDial from '@/components/bencao/GuaQiDial.vue'
import { buildSnapshot } from '@/utils/yixiang/timeEngine'
import { THUMB_PADDING } from '@/utils/overview/thumbGeometry'

interface Props {
  /** 总览页的分钟级时间（同一分钟内引用不变） */
  time?: Date
  direction?: 'clockwise' | 'counterclockwise'
  /** viewBox 留白（用户单位） */
  padding?: number
}

const props = withDefaults(defineProps<Props>(), {
  time: () => new Date(),
  direction: 'clockwise',
  padding: THUMB_PADDING
})

/** 盘面自身坐标系 800×800 */
const DIAL_SCALE = 1.12
/** 盘面实际外缘：刻度环 380，月建名再外扩到 393 */
const PLATE_R = 394
/** 缩略盘外缘半径 = 394 × 1.12 */
const OUTER_RADIUS = PLATE_R * DIAL_SCALE
/** 盘心在 viewBox 中的位置（留白后居中） */
const CENTER = OUTER_RADIUS + props.padding
const viewBox = `0 0 ${CENTER * 2} ${CENTER * 2}`

const snapshot = computed(() => buildSnapshot(props.time))
</script>

<template>
  <svg
    class="thumb-svg"
    :viewBox="viewBox"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
    focusable="false"
  >
    <g :transform="`translate(${CENTER}, ${CENTER})`">
      <g :transform="`scale(${DIAL_SCALE}) translate(-400, -400)`">
        <GuaQiDial :snapshot="snapshot" :direction="props.direction" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.thumb-svg {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
