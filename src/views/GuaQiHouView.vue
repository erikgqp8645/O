<script setup lang="ts">
/**
 * 卦气七十二候盘 · 全屏罗盘
 *
 * ════════════════════════════════════════════════════════════════════
 *  一枚盘，读「时」：现在是什么节气、什么候、什么消息卦、什么干支。
 *
 *  由外向内：
 *    365 日刻度 → 六十甲子 → 十二消息卦（六爻）→ 七十二候（候应）
 *    → 二十四节气 → 中心当令
 *
 *  底本：卦氣七十二候圖（候应文字见《逸周书·时训解》《礼记·月令》）。
 *  方位：罗盘古式「上南下北」，正下 = 子中 = 冬至。
 *
 *  沿用站内时间 / 视口契约：
 *    · controlledTime 由 useUrlTime 持有（URL ?t= 双向绑定）
 *    · useLiveClock 每秒推进；用户接管即退出 live 模式
 *    · useViewport 提供缩放 / 平移 / 旋转，Alt + 拖拽平移
 *    · provideCompassContext 把 time / viewport 暴露给侧栏
 *
 *  〔沿革〕2026-12-12 本页由「本草三才 + 卦气」双盘改为只留卦气盘；
 *  原右盘（本草三才）与寻药 / 八维面板一并撤除，本草读法保留在 /bencao/ 文档。
 *  同日再并置五行盘（左 · 配属）与卦气盘（右 · 时）：前者读「为什么都是五」，
 *  后者读「当下是什么时候」。五行盘自带独立视口（滚轮缩放 / Alt·中键平移），
 *  两盘缩放互不影响。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, ref } from 'vue'

import GuaQiDial from '@/components/bencao/GuaQiDial.vue'
import WuxingCircle from '@/components/viz/WuxingCircle.vue'
import { useUrlTime } from '@/composables/useUrlTime'
import { useLiveClock } from '@/composables/useLiveClock'
import { useAltDragPan } from '@/composables/useAltDragPan'
import { useViewport } from '@/composables/useViewport'
import { provideCompassContext } from '@/composables/useCompassContext'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { buildSnapshot } from '@/utils/yixiang/timeEngine'

/* ─── 时间：唯一真理源 ──────────────────────────────────────── */
const { controlledTime, hasUrlTime } = useUrlTime()
const { onUserTimeChange } = useLiveClock(controlledTime, { paused: hasUrlTime })

/* ─── 视口 ───────────────────────────────────────────────────── */
const viewport = useViewport()
const { zoom, offsetX, offsetY, rotationDirection, rotationAngle } = viewport
const svgRef = ref<SVGSVGElement | null>(null)
const { isDragging, isAltPressed } = useAltDragPan({ svgRef, viewport })

provideCompassContext({ time: controlledTime, viewport, onUserTimeChange })

const snapshot = computed(() => buildSnapshot(controlledTime.value))

/** 窄屏：盘心文字相对放大 */
const isNarrow = useMediaQuery('(max-width: 960px)')

/**
 * 单盘版面：画布 900×900，盘面 800×800 居中后放大 1.06。
 * 盘面 R=380 → 缩放后 402.8，四周留白约 47。
 */
const CX = 450
const CY = 450
const DIAL_SCALE = 1.06
</script>

<template>
  <div class="stage">
    <section class="pane pane--wuxing" aria-label="五行盘">
      <WuxingCircle interactive :legend="false" />
      <p class="pane-hint">滚轮缩放 · Alt / 中键平移 · 双击回正</p>
    </section>

    <section class="pane pane--guaqi" aria-label="卦气七十二候盘">
      <svg
        ref="svgRef"
        class="compass-svg"
        :class="{ 'alt-hover': isAltPressed && !isDragging, 'alt-dragging': isDragging }"
        viewBox="0 0 900 900"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        :aria-label="`卦气七十二候盘：当令 ${snapshot.jieQi}，${snapshot.dayGanzhi}日`"
      >
        <g :transform="`translate(${CX + offsetX}, ${CY + offsetY}) scale(${zoom})`">
          <g :transform="`rotate(${rotationAngle}) scale(${DIAL_SCALE}) translate(-400, -400)`">
            <GuaQiDial :snapshot="snapshot" :direction="rotationDirection" :compact="isNarrow" />
          </g>
        </g>
      </svg>
    </section>
  </div>
</template>

<style scoped>
.stage {
  display: flex;
  width: 100%;
  height: 100%;
  background-color: #000;
  overflow: hidden;
}

.pane {
  min-width: 0;
  min-height: 0;
}

.pane--wuxing {
  position: relative;
  flex: 1 1 52%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem 0.5rem 2rem 1.25rem;
  overflow: hidden;
}

.pane-hint {
  position: absolute;
  left: 50%;
  bottom: 0.6rem;
  transform: translateX(-50%);
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  color: #6f6191;
  pointer-events: none;
}

/* 五行盘：随面板等比铺满，缩放 / 平移由组件内部视口负责 */
.pane--wuxing :deep(.wuxing-figure) {
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  height: 100%;
  max-width: 100%;
  margin: 0;
}

.pane--wuxing :deep(.wx-canvas) {
  flex: 1 1 auto;
  min-height: 0;
  overflow: visible;
}

.pane--wuxing :deep(.wuxing-svg) {
  width: 100%;
  height: 100%;
  min-width: 0;
}

.pane--wuxing :deep(.wx-legend) {
  flex: 0 0 auto;
  margin-top: 0.35rem;
  font-size: 0.72rem;
}

.pane--guaqi {
  flex: 1 1 48%;
  height: 100%;
  padding-right: 0.75rem;
}

/* 窄屏：两盘上下叠放（平板横屏仍并排，≥860px） */
@media (max-width: 860px) {
  .stage {
    flex-direction: column;
  }

  .pane--wuxing {
    flex: 0 0 42%;
    padding: 0.5rem;
  }

  .pane--wuxing :deep(.wx-legend) {
    display: none;
  }

  .pane--guaqi {
    flex: 1 1 auto;
    width: 100%;
  }
}

.compass-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.compass-svg.alt-hover {
  cursor: grab;
}

.compass-svg.alt-dragging {
  cursor: grabbing;
}
</style>
