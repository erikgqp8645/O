<script setup lang="ts">
/**
 * 罗盘总览 · 气味时三盘缩略盘
 *
 * 三枚盘各用自己的坐标系（气 / 味 600×600，时 800×800），
 * 这里只把它们摆进一张 1000×1000 的画布，版面与全屏页同构：
 * 左栏上气下味，右栏时盘。缩略尺寸下不点选、不显示已选列表。
 */
import { computed } from 'vue'

import QiDial from '@/components/bencao/QiDial.vue'
import ShiDial from '@/components/bencao/ShiDial.vue'
import WeiDial from '@/components/bencao/WeiDial.vue'
import { buildTimeRing, ringYearOf } from '@/utils/bencao/qiweiShi'

const props = withDefaults(defineProps<{ time?: Date }>(), { time: () => new Date() })

const ring = computed(() => buildTimeRing(ringYearOf(props.time)))
</script>

<template>
  <svg
    class="thumb-svg"
    viewBox="0 0 1000 1000"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
    focusable="false"
  >
    <svg x="10" y="60" width="420" height="420" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid meet">
      <QiDial :selected="[]" compact />
    </svg>
    <svg x="10" y="520" width="420" height="420" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid meet">
      <WeiDial :selected="[]" compact />
    </svg>
    <svg x="430" y="215" width="570" height="570" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid meet">
      <ShiDial :ring="ring" :readings="[]" :focus="-1" :today="props.time" />
    </svg>
  </svg>
</template>

<style scoped>
.thumb-svg {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
