<script setup lang="ts">
/**
 * 本草 · 本草内容（手动文本编辑框）
 *
 * ════════════════════════════════════════════════════════════════════
 *  放在药材图旁边（桌面左右并排、窄屏叠在下方），按药（slug）各自一份：
 *    · 手动输入本草内容：性味、功效主治、用法、炮制、禁忌、各家论述……
 *    · 【受控组件】文本由父组件持有并持久化到 PostgreSQL（编辑器保存），
 *      本组件只渲染与转发 —— 不再写 localStorage（2026-12-16 起换成服务器源）。
 *    · 「复制」把全文复制到剪贴板；「清空」需二次确认。
 *
 *  自检见 `src/components/bencao/__tests__/HerbNote.spec.ts`。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  /** 药目 slug（底本药名），做 id / 区分用 */
  slug: string
  /** 显示名（今名） */
  name: string
  /** 底本名（与显示名不同时展示） */
  sourceName?: string
  /** 受控文本：父组件持有并负责持久化 */
  modelValue: string
  /** 保存状态提示（来自父组件；空则不显示） */
  hint?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [text: string] }>()

const text = ref(props.modelValue)
const confirmingClear = ref(false)
const copied = ref(false)

// 外部回填（选药 / 保存后的权威值）→ 本地；本地输入 → 转发
watch(
  () => props.modelValue,
  (v) => {
    if (v !== text.value) text.value = v
  },
)
watch(text, (v) => emit('update:modelValue', v))

// 换药时收起确认态
watch(
  () => props.slug,
  () => {
    confirmingClear.value = false
  },
)

const charCount = computed(() => [...text.value].length)
const isEmpty = computed(() => text.value.length === 0)

async function copyText() {
  if (isEmpty.value) return
  try {
    await navigator.clipboard.writeText(text.value)
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    // 剪贴板不可用（非安全上下文等）：不报错，用户可手动选中复制
  }
}

function askClear() {
  confirmingClear.value = true
}

function cancelClear() {
  confirmingClear.value = false
}

function doClear() {
  text.value = ''
  confirmingClear.value = false
}
</script>

<template>
  <section class="herb-note" aria-labelledby="herb-note-title">
    <header class="hn-head">
      <h2 id="herb-note-title"><b>文</b><span>本草内容</span></h2>
      <span class="hn-sub">
        {{ name }}
        <em v-if="sourceName && sourceName !== name">底本作「{{ sourceName }}」</em>
      </span>
    </header>

    <label class="sr-only" :for="`herb-note-${slug}`">{{ name }} 本草内容</label>
    <textarea
      :id="`herb-note-${slug}`"
      v-model="text"
      class="hn-textarea"
      rows="10"
      spellcheck="false"
      placeholder="在此手动输入本草内容：性味、功效主治、用法用量、炮制、禁忌、各家论述、按语……"
    ></textarea>

    <div class="hn-foot">
      <span v-if="hint" class="hn-hint" :class="{ 'is-saved': true }">{{ hint }}</span>
      <span class="hn-count">{{ charCount }} 字</span>
      <span class="hn-actions">
        <template v-if="!confirmingClear">
          <button class="hn-btn" type="button" :disabled="isEmpty" @click="copyText">
            {{ copied ? '已复制' : '复制' }}
          </button>
          <button class="hn-btn hn-btn--danger" type="button" :disabled="isEmpty" @click="askClear">
            清空
          </button>
        </template>
        <template v-else>
          <span class="hn-confirm">确认清空？</span>
          <button class="hn-btn" type="button" @click="cancelClear">取消</button>
          <button class="hn-btn hn-btn--danger" type="button" @click="doClear">确认清空</button>
        </template>
      </span>
    </div>
  </section>
</template>

<style scoped>
.herb-note {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0.9rem 1rem;
  border: 1px solid rgba(200, 162, 232, 0.15);
  border-radius: 12px;
  background: rgba(10, 5, 23, 0.55);
}

.hn-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 0.6rem;
}

.hn-head h2 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--ysg-font-serif, 'Songti SC', serif);
  font-weight: 600;
}

.hn-head h2 b {
  font-size: 24px;
  line-height: 1;
  color: var(--ysg-brand-glow, #c8a2e8);
}

.hn-head h2 span {
  font-size: 14px;
  color: var(--ysg-gold-400, #d7b872);
  letter-spacing: 0.12em;
}

.hn-sub {
  font-size: 13px;
  color: var(--ysg-purple-200, #a48bcf);
}

.hn-sub em {
  font-style: normal;
  color: #8f7bb8;
}

.hn-textarea {
  width: 100%;
  min-height: 180px;
  padding: 0.6rem 0.75rem;
  border: 1px solid rgba(200, 162, 232, 0.15);
  border-radius: 8px;
  background: rgba(5, 3, 7, 0.6);
  color: var(--ysg-paper-200, #f5efe0);
  font: 14px/1.8 var(--ysg-font-serif, 'Songti SC', serif);
  resize: vertical;
  box-sizing: border-box;
}

.hn-textarea:focus-visible {
  outline: none;
  border-color: var(--ysg-brand-glow, #c8a2e8);
}

.hn-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 0.5rem;
  font-size: 12px;
  color: #8f7bb8;
}

.hn-hint.is-saved {
  color: var(--ysg-gold-400, #d7b872);
}

.hn-count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}

.hn-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.hn-confirm {
  color: #e5a0a0;
}

.hn-btn {
  padding: 4px 12px;
  border: 1px solid rgba(201, 163, 85, 0.45);
  border-radius: 6px;
  background: rgba(201, 163, 85, 0.08);
  color: var(--ysg-gold-200, #efd9a6);
  font: 12px/1.4 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
}

.hn-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.hn-btn--danger {
  border-color: rgba(229, 160, 160, 0.5);
  color: #e5a0a0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
