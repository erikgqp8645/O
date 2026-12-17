<script setup lang="ts">
/**
 * 本草 · 气味时三盘
 *
 * ════════════════════════════════════════════════════════════════════
 *  三枚可选的盘：
 *      气盘（左上）  四气 + 盘心「平」，均可多选
 *      味盘（左下）  五味多选
 *      时盘（右）    二十四节气 + 十二月建；点选或添加任意时间，
 *                    所选时间在环内高亮（节气格 + 月建格 + 外缘编号针）
 *
 *  本页是选择页，不是实况盘：不绑 URL 时间、不起秒级时钟、不抢侧栏挂载点。
 *  View 只持状态与编排；落位、多选、筛选计数全部在 `utils/bencao/qiweiShi`。
 * ════════════════════════════════════════════════════════════════════
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import HerbCatalogNav from '@/components/bencao/HerbCatalogNav.vue'
import HerbGallery from '@/components/bencao/HerbGallery.vue'
import HerbNote from '@/components/bencao/HerbNote.vue'
import QiDial from '@/components/bencao/QiDial.vue'
import ShiDial from '@/components/bencao/ShiDial.vue'
import WeiDial from '@/components/bencao/WeiDial.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useSidebarExpanded } from '@/composables/useSidebarLayout'
import { HERB_VIEWS } from '@/data/bencao'
import type { HerbImageGroup } from '@/data/bencao/images'
import {
  ApiError,
  deleteImage,
  getHerb,
  patchCaption,
  getPasscode,
  imageSrcOf,
  listHerbs,
  putHerb,
  setPasscode,
  timesToEntries,
  uploadImages,
  type HerbCatalogItem,
  type ImageMeta,
} from '@/utils/bencao/editorApi'
import { SE_VALUES, XING_VALUES, ZHI_VALUES } from '@/utils/bencao/dims'
import {
  TIME_TAG_PRESETS,
  buildTimeRing,
  countHerbs,
  describeTime,
  monthEntryOf,
  normalizeTag,
  ringYearOf,
  ringYearOfDate,
  termEntryOf,
  toggleQi,
  toggleWei,
  type QiKey,
  type TimeEntry,
  type WeiKey,
} from '@/utils/bencao/qiweiShi'
import { WUXING_COLORS, type WuxingElement } from '@/utils/wuxing'

/* ─── 气 / 味 ─────────────────────────────────────────────────── */

const qi = ref<QiKey[]>([])
const wei = ref<WeiKey[]>([])

const onToggleQi = (key: QiKey) => {
  qi.value = toggleQi(qi.value, key)
}
const onToggleWei = (key: WeiKey) => {
  wei.value = toggleWei(wei.value, key)
}

/** 筛选计数：同时满足已选气与味的药味数（全选 / 全不选 = 不筛选） */
const total = HERB_VIEWS.length
const matched = computed(() => countHerbs(HERB_VIEWS, { qi: qi.value, wei: wei.value }))

const QI_ELEMENT: Readonly<Record<QiKey, WuxingElement>> = { 寒: '水', 凉: '金', 平: '土', 温: '木', 热: '火' }
const WEI_ELEMENT: Readonly<Record<WeiKey, WuxingElement>> = { 酸: '木', 苦: '火', 甘: '土', 辛: '金', 咸: '水' }

/* ─── 时 ──────────────────────────────────────────────────────── */

/** 页面打开时刻：只用来定默认环年、默认输入与「今」刻度，不随秒推进 */
const today = new Date()

const entries = ref<TimeEntry[]>([])
const focusId = ref<number | null>(null)
let nextId = 1

/**
 * 状态播报：屏幕阅读器 + 顶部可见状态条。
 * 口令错、搜不到药、上传 / 图注 / 删除失败都必须让用户在画面上看得见，
 * 不能只写进 sr-only（qa 报告问题 6）。
 */
const status = ref('')
const statusKind = ref<'info' | 'error'>('info')
let noticeTimer: number | null = null

function clearNoticeTimer() {
  if (noticeTimer !== null) {
    window.clearTimeout(noticeTimer)
    noticeTimer = null
  }
}

function say(msg: string, kind: 'info' | 'error' = 'info') {
  clearNoticeTimer()
  status.value = msg
  statusKind.value = kind
  // 成功 / 信息类 3s 自动隐；错误保留到下一次状态更新
  if (kind === 'info' && msg) {
    noticeTimer = window.setTimeout(() => {
      noticeTimer = null
      if (status.value === msg) status.value = ''
    }, 3000)
  }
}

onBeforeUnmount(clearNoticeTimer)

const focusIndex = computed(() => entries.value.findIndex((e) => e.id === focusId.value))
/** 环年 = 焦点时间的环年；没有焦点时取今日的环年 */
const ringYear = computed(() => {
  const f = entries.value[focusIndex.value]
  return f ? ringYearOfDate(f.year, f.month, f.day) : ringYearOf(today)
})
const ring = computed(() => buildTimeRing(ringYear.value))
const readings = computed(() => entries.value.map((e) => describeTime(ring.value, e)))

function addEntry(entry: TimeEntry | null, msg: string) {
  if (!entry) return
  entries.value = [...entries.value, entry]
  focusId.value = entry.id
  say(msg)
}

function removeEntry(id: number) {
  entries.value = entries.value.filter((e) => e.id !== id)
  if (focusId.value === id) focusId.value = entries.value.at(-1)?.id ?? null
}

/** 点节气格：已选则取消，未选则加入并设为焦点 */
function onToggleTerm(termIndex: number) {
  const hit = readings.value.findIndex(
    (r, i) => entries.value[i]!.kind === 'term' && r.termIndex === termIndex,
  )
  if (hit >= 0) {
    say(`已取消 ${readings.value[hit]!.termName}`)
    removeEntry(entries.value[hit]!.id)
    return
  }
  addEntry(termEntryOf(ring.value, termIndex, nextId++), '已选中节气')
}

/** 点月建格：已选则取消，未选则加入并设为焦点 */
function onToggleMonth(monthIndex: number) {
  const hit = readings.value.findIndex(
    (r, i) => entries.value[i]!.kind === 'month' && r.monthIndex === monthIndex,
  )
  if (hit >= 0) {
    say(`已取消 ${readings.value[hit]!.monthName}`)
    removeEntry(entries.value[hit]!.id)
    return
  }
  addEntry(monthEntryOf(ring.value, monthIndex, nextId++), '已选中月建')
}

function pick(index: number) {
  const e = entries.value[index]
  if (e) focusId.value = e.id
}

function clearTimes() {
  entries.value = []
  focusId.value = null
  say('已清空所选时间')
}

/* ─── 添加时间 ────────────────────────────────────────────────── */

const pad2 = (n: number) => String(n).padStart(2, '0')
const dateStr = ref(`${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`)
const timeStr = ref(`${pad2(today.getHours())}:${pad2(today.getMinutes())}`)
/** 时间标签（可选）：种 / 开花 / 结果 / 采摘，也可自由输入 */
const tagStr = ref('')

function onAdd() {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.value)
  if (!m) return
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const probe = new Date(y, mo - 1, d)
  if (probe.getFullYear() !== y || probe.getMonth() !== mo - 1 || probe.getDate() !== d) {
    say('日期无效', 'error')
    return
  }
  const [hh, mm] = (timeStr.value || '00:00').split(':').map(Number)
  const hour = hh || 0
  const minute = mm || 0
  const tag = normalizeTag(tagStr.value)

  const dup = entries.value.find(
    (e) =>
      e.kind === 'date' &&
      e.year === y &&
      e.month === mo &&
      e.day === d &&
      e.hour === hour &&
      e.minute === minute,
  )
  if (dup) {
    focusId.value = dup.id
    if (tag && dup.tag !== tag) {
      dup.tag = tag
      tagStr.value = ''
      say(`已为该时刻设置标签「${tag}」`)
    } else {
      say('该时刻已在列表中')
    }
    return
  }
  addEntry(
    { id: nextId++, kind: 'date', year: y, month: mo, day: d, hour, minute, ...(tag ? { tag } : {}) },
    tag ? `已添加时间（${tag}）` : '已添加时间',
  )
  tagStr.value = ''
}

/* ─── 编辑器：药目 · 持久化（PostgreSQL） ─────────────────────── */

const catalog = ref<HerbCatalogItem[]>([])
/** 当前编辑的药（slug）；空 = 未选（三盘选择只在内存里） */
const slug = ref('')
const detailName = ref('')
/** 色 / 形 / 质 / 地（八维补全） */
const se = ref<string[]>([])
const xing = ref<string[]>([])
const zhi = ref<string[]>([])
const di = ref('')
/** 本草内容（性情文本，HerbNote 受控绑定） */
const noteText = ref('')
/** 当前药的图片（服务器元数据） */
const images = ref<ImageMeta[]>([])

const saving = ref(false)
const savedAt = ref('')
const askPasscode = ref(false)
const passcodeInput = ref('')
/** 口令框旁的可见错误（输错口令时不能只写给读屏，qa 报告问题 6） */
const passcodeError = ref('')
/** 侧栏顶部插槽（#sidebar-top-slot）是否就位：单测单独挂 View 时不存在，跳过 Teleport */
const sidebarSlotReady = ref(false)

/** 选药后自动收起侧栏：桌面端侧栏是浮层，展开时会压住气/味盘与图组（qa 报告问题 8） */
const { expanded: sidebarExpanded, collapse: collapseSidebar } = useSidebarExpanded()
function collapseSidebarOnPick() {
  if (sidebarExpanded.value) collapseSidebar()
}

onMounted(() => {
  sidebarSlotReady.value = !!document.getElementById('sidebar-top-slot')
  listHerbs()
    .then((d) => {
      catalog.value = d.herbs
    })
    .catch((e) => {
      say(`药目列表加载失败（${e instanceof Error ? e.message : e}），可继续选盘，保存不可用`, 'error')
    })
})

/** 药选择器：slug 或药名都能匹配 */
const slugQuery = ref('')
function onPickHerb() {
  const q = slugQuery.value.trim()
  if (!q) return
  const hit = catalog.value.find((h) => h.slug === q || h.name === q)
  if (!hit) {
    // 顶栏搜索不到药：必须有看得见的提示（qa 报告问题 6）
    say(`药目里没有「${q}」`, 'error')
    return
  }
  void selectHerb(hit.slug)
}

/**
 * 选药请求序号：只认最后一次选择。
 * 快速连选两味时旧响应后到会覆盖新选择（qa 报告问题 2），
 * 过期响应（序号对不上）直接丢弃，不写状态、不写图组。
 */
let selectGen = 0
/** 服务器回填本草内容时置位：回填不算「用户改了」，不排自动保存 */
let hydratingNote = false

async function selectHerb(next: string) {
  // 同一味药不重载：change 事件可能双发（手动 dispatch + 失焦时浏览器补发原生 change），
  // 重跑会把两次触发之间刚点选的盘面状态用服务器值冲掉
  if (next === slug.value && detailName.value) return
  // 换药：作废上一次未完成的选药响应，并清掉待触发的自动保存定时器，
  // 否则定时器会在 slug 已经变成新药时拿旧表单去 PUT（qa 报告问题 1）
  const gen = ++selectGen
  clearSaveTimer()
  slug.value = next
  slugQuery.value = next
  try {
    const d = await getHerb(next)
    if (gen !== selectGen) return // 过期响应：期间又选了别的药，直接丢弃
    hydratingNote = true
    detailName.value = d.record.name
    qi.value = d.record.qi as QiKey[]
    wei.value = d.record.wei as WeiKey[]
    se.value = d.record.se
    xing.value = d.record.xing
    zhi.value = d.record.zhi
    di.value = d.record.di ?? ''
    noteText.value = d.record.xingqing_text ?? ''
    // 时序：按 ord 恢复（id = ord + 1），kind 原样
    entries.value = timesToEntries(d.times).map((t) => ({
      id: t.id,
      kind: t.kind,
      year: t.year,
      month: t.month,
      day: t.day,
      hour: t.hour,
      minute: t.minute,
      ...(t.tag ? { tag: t.tag } : {}),
    }))
    nextId = entries.value.length + 1
    focusId.value = entries.value.at(-1)?.id ?? null
    images.value = d.images
    hydratingNote = false
    dirty.value = false
    say(`已加载 ${d.record.name}（${entries.value.length} 个时间 · ${d.images.length} 张图）`)
    collapseSidebarOnPick()
  } catch (e) {
    hydratingNote = false
    if (gen !== selectGen) return // 已被更新的选择取代（含换药时的中断）
    slug.value = ''
    slugQuery.value = ''
    say(`加载 ${next} 失败：${e instanceof Error ? e.message : e}`, 'error')
  }
}

/* ── 保存 ─────────────────────────────────────────────────────── */

function buildPayload() {
  return {
    name: detailName.value || slug.value,
    qi: qi.value,
    wei: wei.value,
    se: se.value,
    xing: xing.value,
    zhi: zhi.value,
    di: di.value.trim() || null,
    xingqing_text: noteText.value.trim() || null,
    // 时序整体替换：termIndex / monthIndex 用当前环上的落位
    times: entries.value.map((e, i) => ({
      kind: e.kind,
      year: e.year,
      month: e.month,
      day: e.day,
      hour: e.hour,
      minute: e.minute,
      termIndex: readings.value[i]?.termIndex ?? null,
      monthIndex: readings.value[i]?.monthIndex ?? null,
      tag: e.tag ?? null,
    })),
  }
}

/**
 * 本草内容是否还有没落库的修改。
 * 保存进行中继续输入会被记脏，当前保存一结束就按最新内容补存（qa 报告问题 3）。
 */
const dirty = ref(false)

/** 401 时挂起的写操作：只做全量 PUT 补不上图注 / 上传 / 删除，输对口令后按序重放（问题 5） */
type PendingWrite =
  | { kind: 'caption'; slug: string; idx: number; caption: string }
  | { kind: 'upload'; slug: string; files: File[] }
  | { kind: 'delete'; slug: string; idx: number }
const pendingWrites = ref<PendingWrite[]>([])

async function save() {
  if (!slug.value || saving.value) return
  if (!getPasscode()) {
    askPasscode.value = true
    passcodeError.value = '请输入编辑口令'
    say('请先输入编辑口令', 'error')
    return
  }
  const target = slug.value
  const payload = buildPayload()
  const snapshot = JSON.stringify(payload)
  saving.value = true
  dirty.value = false
  try {
    const r = await putHerb(target, payload)
    savedAt.value = new Date(r.savedAt).toLocaleTimeString('zh-CN', { hour12: false })
    passcodeError.value = ''
    say(`已保存 ${target} 到数据库`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      askPasscode.value = true
      passcodeError.value = e.message || '口令不正确，请重输'
      say('口令不正确，请重输', 'error')
    } else {
      say(`保存失败：${e instanceof Error ? e.message : e}`, 'error')
    }
  } finally {
    saving.value = false
    // 保存期间又改过内容：不能假报已保存，按最新内容立刻补存一次
    const changed = slug.value === target && JSON.stringify(buildPayload()) !== snapshot
    dirty.value = changed
    if (changed && !askPasscode.value && getPasscode()) {
      clearSaveTimer()
      void save()
    }
  }
}

async function confirmPasscode() {
  const code = passcodeInput.value.trim()
  if (!code) {
    passcodeError.value = '请输入口令'
    return
  }
  setPasscode(code)
  passcodeInput.value = ''
  passcodeError.value = ''
  askPasscode.value = false
  // 先按序重放 401 时挂起的写操作（图注 PATCH / 上传 POST / 删除 DELETE），
  // 再做全量保存 —— 只 PUT 不会把刚才那步补上（qa 报告问题 5）
  const queued = pendingWrites.value
  pendingWrites.value = []
  for (const op of queued) {
    try {
      await runWrite(op)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        pendingWrites.value = [...pendingWrites.value, op] // 口令还是不对：挂起状态不丢
        passcodeError.value = e.message || '口令不正确，请重输'
      } else {
        say(`重试失败：${e instanceof Error ? e.message : e}`, 'error')
      }
    }
  }
  void save()
}

/** 本草内容防抖自动保存（3s 静止后落库） */
let saveTimer: ReturnType<typeof setTimeout> | null = null

function clearSaveTimer() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

// flush: 'sync' —— 换药回填 noteText 时立即走这里，用 hydratingNote 挡掉「服务器回填当成用户修改」
watch(
  noteText,
  () => {
    if (hydratingNote) return
    if (!slug.value) return
    dirty.value = true
    if (!getPasscode()) return // 没口令：不排保存，等口令确认时统一补存
    if (saving.value) return // 保存中：记脏即可，save() 结束时会按最新内容补存
    clearSaveTimer()
    const at = slug.value // 定时回调绑定发起时的 slug，换药后不拿旧表单去 PUT（问题 1）
    saveTimer = setTimeout(() => {
      saveTimer = null
      if (slug.value !== at) return
      void save()
    }, 3000)
  },
  { flush: 'sync' },
)

/* ── 色 / 形 / 质：chip 切换 ──────────────────────────────────── */

/** 模板里 ref 自动解包成数组，所以按名字给三组各自的切换函数 */
const toggleSe = (key: string) => toggleIn(se, key)
const toggleXing = (key: string) => toggleIn(xing, key)
const toggleZhi = (key: string) => toggleIn(zhi, key)
function toggleIn(list: { value: string[] }, key: string) {
  list.value = list.value.includes(key) ? list.value.filter((k) => k !== key) : [...list.value, key]
}

/* ── 图片：上传 / 删除（只对已选药开放） ─────────────────────── */

/** 服务器把后面的图前移补位，本地同步重排 */
function reflowImages(list: readonly ImageMeta[], removed: number): ImageMeta[] {
  return list
    .filter((im) => im.idx !== removed)
    .map((im) => (im.idx > removed ? { ...im, idx: im.idx - 1 } : im))
}

/**
 * 写操作统一收尾：401 挂起等口令重放，其余错误直接可见报错（问题 5 / 6）。
 */
function reportWriteError(e: unknown, op: PendingWrite, label: string): void {
  if (e instanceof ApiError && e.status === 401) {
    pendingWrites.value = [...pendingWrites.value, op]
    askPasscode.value = true
    passcodeError.value = e.message || '需要编辑口令'
    say(`${label}：需要编辑口令，输入口令后会自动重试`, 'error')
    return
  }
  say(`${label}：${e instanceof Error ? e.message : e}`, 'error')
}

/** 重放一条挂起的写操作（口令确认后按序执行） */
async function runWrite(op: PendingWrite): Promise<void> {
  if (op.kind === 'caption') {
    await patchCaption(op.slug, op.idx, op.caption)
    if (slug.value === op.slug) {
      images.value = images.value.map((im) => (im.idx === op.idx ? { ...im, caption: op.caption } : im))
    }
    say(op.caption ? '图注已更新' : '图注已清空')
    return
  }
  if (op.kind === 'upload') {
    const r = await uploadImages(op.slug, op.files)
    imgVersion.value++
    if (slug.value === op.slug) images.value = r.images
    say(`已上传 ${op.files.length} 张图`)
    return
  }
  await deleteImage(op.slug, op.idx)
  imgVersion.value++
  if (slug.value === op.slug) images.value = reflowImages(images.value, op.idx)
  say('已删除该图')
}

async function onUploadImages(files: File[]) {
  const target = slug.value
  if (!target) {
    say('先在顶栏选择一味药，再上传图片', 'error')
    return
  }
  try {
    const r = await uploadImages(target, files)
    imgVersion.value++
    if (slug.value !== target) {
      say(`已上传 ${files.length} 张图到 ${target}`)
      return
    }
    images.value = r.images
    say(`已上传 ${files.length} 张图`)
  } catch (e) {
    reportWriteError(e, { kind: 'upload', slug: target, files }, '上传失败')
  }
}

async function onRemoveImage(_gi: number, ii: number) {
  const target = slug.value
  if (!target) return
  try {
    await deleteImage(target, ii)
    imgVersion.value++ // 位置编号前移：换版本号打破浏览器缓存，缩略图才会换成补位后的新图（问题 4）
    if (slug.value !== target) {
      say(`已删除 ${target} 的第 ${ii + 1} 张图`)
      return
    }
    images.value = reflowImages(images.value, ii)
    say('已删除该图')
  } catch (e) {
    reportWriteError(e, { kind: 'delete', slug: target, idx: ii }, '删除失败')
  }
}

/** 改图注：PATCH 落库（允许清空 → 空值也发），成功后本地同步 */
async function onCaption(_gi: number, ii: number, caption: string) {
  const target = slug.value
  if (!target) return
  try {
    await patchCaption(target, ii, caption)
    if (slug.value !== target) {
      say(`已更新 ${target} 的图注`)
      return
    }
    images.value = images.value.map((im) => (im.idx === ii ? { ...im, caption } : im))
    say(caption ? '图注已更新' : '图注已清空')
  } catch (e) {
    reportWriteError(e, { kind: 'caption', slug: target, idx: ii, caption }, '图注保存失败')
  }
}

/* ── 图片地址：缓存版本号 ─────────────────────────────────────── */

/**
 * 图片按位置编号 /images/idx 取，服务端带 Cache-Control: public, max-age=300；
 * 删图后编号前移，同一个 URL 会命中旧图缓存（缩略图仍是被删的那张，问题 4）。
 * 客户端在删除 / 上传后给 URL 追加 ?v=N 打破缓存 —— 不动服务端。
 */
const imgVersion = ref(0)
function imgSrc(idx: number): string {
  const base = imageSrcOf(slug.value, idx)
  return imgVersion.value ? `${base}?v=${imgVersion.value}` : base
}

/** 图组：只在选中某味药后展示该药的服务器图片（可编辑）；未选药不展示 */
const galleryGroups = computed<readonly HerbImageGroup[]>(() => {
  if (!slug.value) return []
  return [
    {
      slug: slug.value,
      name: detailName.value || slug.value,
      images: images.value.map((im) => ({
        src: imgSrc(im.idx),
        // 图注原样传（可能为空）：空图注由图组用文件名兜底显示，输入框里也能清空（问题 9）
        caption: im.caption,
        alt: im.caption || im.filename,
        fallbackCaption: im.filename,
      })),
    },
  ]
})

/** 本草内容下方的可见状态：保存中 / 有未保存修改 / 已保存 … */
const noteHint = computed(() => {
  if (!slug.value) return '先在顶栏选择一味药，内容将存入数据库'
  if (saving.value) {
    // 保存期间又改过：明确告诉用户这次没存上、会补存（不能假报已保存，问题 3）
    return dirty.value ? '保存中…（本次未包含最新的修改，稍后自动补存）' : '保存中…'
  }
  if (dirty.value) return getPasscode() ? '有未保存的修改，稍后自动保存' : '有未保存的修改，输入口令后保存'
  if (savedAt.value) return `已保存 · ${savedAt.value}`
  return '输入 3 秒后自动保存'
})

/* ─── 窄屏 ────────────────────────────────────────────────────── */

/** 手机宽度：盘面小，字相对放大（小盘只留大字） */
const isPhone = useMediaQuery('(max-width: 520px)')

/* ─── 顶部药材图 / 底部本草内容 ───────────────────────────────── */

</script>

<template>
  <div class="stage">
    <!-- 侧栏顶部：搜索药材 + 药目目录（仅本页注入；点选即回填编辑器） -->
    <Teleport v-if="sidebarSlotReady" to="#sidebar-top-slot">
      <HerbCatalogNav :current="slug" @select="selectHerb" />
    </Teleport>

    <header class="topbar">
      <h1>本草 · 气味时</h1>
      <div class="herb-picker">
        <input
          v-model="slugQuery"
          list="herb-catalog"
          :placeholder="slug ? slug : '选择一味药…'"
          aria-label="选择药目（可输药名搜索）"
          @change="onPickHerb"
        />
        <datalist id="herb-catalog">
          <option v-for="h in catalog" :key="h.slug" :value="h.slug">{{ h.name }}</option>
        </datalist>
      </div>
      <p class="count" title="同时满足已选气与味的药味数；全选或不选等于不筛选">
        匹配 <b>{{ matched }}</b> / {{ total }} 味
      </p>
      <div class="save-area">
        <template v-if="askPasscode">
          <input
            v-model="passcodeInput"
            class="passcode"
            type="password"
            placeholder="编辑口令"
            aria-label="编辑口令"
            @input="passcodeError = ''"
            @keyup.enter="confirmPasscode"
          />
          <button class="save-btn" type="button" @click="confirmPasscode">口令确定</button>
          <span v-if="passcodeError" class="passcode-error">{{ passcodeError }}</span>
        </template>
        <button
          class="save-btn"
          type="button"
          :disabled="!slug || saving"
          :title="slug ? '把当前药的全部编辑存入数据库' : '先选择一味药'"
          @click="save"
        >
          {{ saving ? '保存中…' : '保存' }}
        </button>
        <span v-if="savedAt" class="saved-at">已存 {{ savedAt }}</span>
      </div>
    </header>

    <!--
      可见状态条：错误与结果都要在画面上看得见（role=status 仍兼读屏播报）。
      以前只写在 sr-only 里，正常用户看不到口令错 / 搜不到药 / 上传失败（问题 6）。
    -->
    <p
      class="notice"
      :class="[`notice--${statusKind}`, { 'is-empty': !status }]"
      role="status"
      aria-live="polite"
    >{{ status }}</p>

    <!-- 药材图：页面内容顶部（全宽横向大图轮播）；选药后展示该药图片，未选药不展示 -->
    <div v-if="slug" class="gallery-wrap">
      <HerbGallery
        :groups="galleryGroups"
        :editable="!!slug"
        @upload="onUploadImages"
        @remove="onRemoveImage"
        @caption="onCaption"
      />
    </div>

    <main class="main">
      <div class="col-left">
        <section class="card card--small" aria-labelledby="qi-title">
          <div class="dial">
            <QiDial :selected="qi" :compact="isPhone" @toggle="onToggleQi" />
          </div>
          <div class="side">
            <h2 id="qi-title"><b>气</b><span>四气</span></h2>
            <p class="desc">点选四气或盘心平，均可多选。</p>
            <div class="picked">
              <span class="picked-label">已选</span>
              <div v-if="qi.length" class="chips">
                <button
                  v-for="k in qi"
                  :key="k"
                  class="chip"
                  type="button"
                  :aria-label="`取消 ${k}`"
                  @click="onToggleQi(k)"
                >
                  <i :style="{ background: WUXING_COLORS[QI_ELEMENT[k]] }"></i>{{ k }}<span aria-hidden="true">×</span>
                </button>
              </div>
              <span v-else class="none">未选 · 点选扇区</span>
            </div>
            <button v-if="qi.length" class="link" type="button" @click="qi = []">清空</button>
          </div>
        </section>

        <section class="card card--small" aria-labelledby="wei-title">
          <div class="dial">
            <WeiDial :selected="wei" :compact="isPhone" @toggle="onToggleWei" />
          </div>
          <div class="side">
            <h2 id="wei-title"><b>味</b><span>五味</span></h2>
            <p class="desc">点选五味，可多选。</p>
            <div class="picked">
              <span class="picked-label">已选</span>
              <div v-if="wei.length" class="chips">
                <button
                  v-for="k in wei"
                  :key="k"
                  class="chip"
                  type="button"
                  :aria-label="`取消 ${k}`"
                  @click="onToggleWei(k)"
                >
                  <i :style="{ background: WUXING_COLORS[WEI_ELEMENT[k]] }"></i>{{ k }}<span aria-hidden="true">×</span>
                </button>
              </div>
              <span v-else class="none">未选 · 点选扇区</span>
            </div>
            <button v-if="wei.length" class="link" type="button" @click="wei = []">清空</button>
          </div>
        </section>
        <section class="card card--dims" aria-labelledby="dims-title">
          <h2 id="dims-title"><b>色 · 形 · 质 · 地</b><span>八维补全</span></h2>
          <div class="dim-row">
            <span class="dim-k">色</span>
            <button
              v-for="v in SE_VALUES"
              :key="`se-${v.key}`"
              type="button"
              class="dim-chip"
              :class="{ 'is-on': se.includes(v.key) }"
              :title="v.note"
              @click="toggleSe(v.key)"
            >
              {{ v.key }}
            </button>
          </div>
          <div class="dim-row">
            <span class="dim-k">形</span>
            <button
              v-for="v in XING_VALUES"
              :key="`xing-${v.key}`"
              type="button"
              class="dim-chip"
              :class="{ 'is-on': xing.includes(v.key) }"
              :title="v.note"
              @click="toggleXing(v.key)"
            >
              {{ v.key }}
            </button>
          </div>
          <div class="dim-row">
            <span class="dim-k">质</span>
            <button
              v-for="v in ZHI_VALUES"
              :key="`zhi-${v.key}`"
              type="button"
              class="dim-chip"
              :class="{ 'is-on': zhi.includes(v.key) }"
              :title="v.note"
              @click="toggleZhi(v.key)"
            >
              {{ v.key }}
            </button>
          </div>
          <div class="dim-row">
            <span class="dim-k">地</span>
            <input
              v-model="di"
              class="dim-input"
              type="text"
              maxlength="40"
              placeholder="道地产地（自由填写，如：山西 · 绵上）"
              aria-label="道地产地"
            />
          </div>
        </section>
      </div>

      <section class="card card--time" aria-labelledby="shi-title">
        <div class="card-head">
          <h2 id="shi-title"><b>时</b><span>二十四节气与月建</span></h2>
          <p class="desc">点选节气或月建，或添加任意时间（可带标签：种、开花、结果、采摘……）；所选时间在环内高亮，相邻两条按编号顺时针高亮区间。</p>
        </div>
        <div class="dial">
          <ShiDial
            :ring="ring"
            :readings="readings"
            :focus="focusIndex"
            :today="today"
            :compact="isPhone"
            @toggle-term="onToggleTerm"
            @toggle-month="onToggleMonth"
            @pick="pick"
          />
        </div>
        <div class="controls">
          <form class="add-row" @submit.prevent="onAdd">
            <span class="label">添加时间</span>
            <input v-model="dateStr" type="date" aria-label="日期" required />
            <input v-model="timeStr" type="time" aria-label="时刻" />
            <input
              v-model="tagStr"
              class="tag-input"
              type="text"
              list="time-tag-presets"
              maxlength="8"
              placeholder="标签（可选）"
              aria-label="标签（可选，如种、开花、结果、采摘）"
            />
            <datalist id="time-tag-presets">
              <option v-for="t in TIME_TAG_PRESETS" :key="t" :value="t" />
            </datalist>
            <button class="btn" type="submit">添加</button>
            <span class="note">可添加任意日期时间，不限个数；标签可自定义</span>
          </form>
          <div class="picked-row">
            <span class="picked-label">已选</span>
            <ul v-if="entries.length" class="chips chips--time">
              <li
                v-for="(r, i) in readings"
                :key="entries[i]!.id"
                class="time-chip"
                :class="{ 'is-focus': i === focusIndex }"
              >
                <button type="button" class="chip" @click="pick(i)">
                  <span class="num">{{ i + 1 }}</span>
                  <span v-if="r.tag" class="tag-badge">{{ r.tag }}</span>{{ r.title }}<em>{{ r.sub }}</em>
                </button>
                <button
                  type="button"
                  class="x"
                  :aria-label="`移除 ${r.title}`"
                  @click="removeEntry(entries[i]!.id)"
                >
                  ×
                </button>
              </li>
            </ul>
            <span v-else class="none">未选 · 点选环上的节气 / 月建，或在上方添加时间</span>
            <button v-if="entries.length" class="link" type="button" @click="clearTimes">清空</button>
          </div>
        </div>
      </section>
    </main>

    <!-- 本草内容：底部单独一块（原与药材图两栏并排，药材图已移到顶部） -->
    <div class="note-wrap">
      <HerbNote
        :slug="slug || 'none'"
        :name="detailName || '未选药'"
        :source-name="slug && detailName !== slug ? slug : undefined"
        v-model="noteText"
        :hint="noteHint"
      />
    </div>
  </div>
</template>

<style scoped>
.stage {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  background: #000;
  color: var(--ysg-paper-200, #f5efe0);
  font-family: var(--ysg-font-sans, 'PingFang SC', sans-serif);
}

/* ── 顶栏（左上角让出「← 罗盘一览」按钮）：一行 56px，控件 32px 高 / 8px 圆角 ── */
.topbar {
  flex: 0 0 56px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 24px 0 132px;
}

.topbar h1 {
  margin: 0;
  font: 600 17px/1 var(--ysg-font-serif, 'Songti SC', serif);
  color: var(--ysg-brand-glow, #c8a2e8);
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.count {
  margin: 0 0 0 auto;
  font-size: 12px;
  color: #a48bcf;
  white-space: nowrap;
}

.count b {
  font-size: 14px;
  font-weight: 600;
  color: var(--ysg-gold-300, #e5c987);
}

/* ── 药选择器与保存 ── */
.herb-picker input {
  width: 192px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid rgba(200, 162, 232, 0.22);
  border-radius: 8px;
  background: #0d0a13;
  color: var(--ysg-paper-200, #f5efe0);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  color-scheme: dark;
}

.save-area {
  display: flex;
  align-items: center;
  gap: 8px;
}

.save-btn {
  height: 32px;
  padding: 0 18px;
  border: 1px solid rgba(201, 163, 85, 0.75);
  border-radius: 8px;
  background: rgba(45, 27, 78, 0.55);
  color: var(--ysg-gold-200, #efd9a6);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.save-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.save-btn:not(:disabled):hover {
  border-color: var(--ysg-gold-300, #e5c987);
  background: rgba(201, 163, 85, 0.12);
}

.passcode {
  width: 140px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid rgba(229, 160, 160, 0.5);
  border-radius: 8px;
  background: #0d0a13;
  color: var(--ysg-paper-200, #f5efe0);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  color-scheme: dark;
}

.saved-at {
  font-size: 12px;
  color: var(--ysg-gold-400, #d7b872);
  white-space: nowrap;
}

/* 口令框旁的可见错误：输错口令必须当场看得见（问题 6） */
.passcode-error {
  font-size: 12px;
  line-height: 1.4;
  color: #e5a0a0;
}

/* ── 顶部细状态条：成功 / 信息 3s 自动隐，错误红字保留（仍为可见 role=status） ── */
.notice {
  flex: 0 0 auto;
  margin: 0;
  padding: 0;
  font-size: 12px;
  line-height: 1.5;
  color: #c8b3e0;
}

.notice:not(.is-empty) {
  margin: 2px 24px 0;
  padding: 3px 10px;
  border-left: 2px solid rgba(200, 162, 232, 0.45);
  border-radius: 0 4px 4px 0;
  background: rgba(200, 162, 232, 0.06);
  color: #d6c8ea;
}

.notice--error:not(.is-empty) {
  border-left-color: rgba(229, 160, 160, 0.8);
  background: rgba(229, 160, 160, 0.08);
  color: #f0b4b4;
}

/* ── 色 / 形 / 质 / 地：去虚线顶边，chip 28px，统一一档边框 / 圆角 ── */
.card--dims {
  gap: 8px;
  padding: 8px 2px 4px;
}

.card--dims h2 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 9px;
  font-family: var(--ysg-font-serif, 'Songti SC', serif);
  font-weight: 600;
}

.card--dims h2 b {
  font-size: 18px;
  line-height: 1;
  color: var(--ysg-brand-glow, #c8a2e8);
}

.card--dims h2 span {
  font-size: 12px;
  color: var(--ysg-gold-400, #d7b872);
  letter-spacing: 0.12em;
}

.dim-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.dim-k {
  flex: 0 0 18px;
  font-family: var(--ysg-font-serif, 'Songti SC', serif);
  font-size: 14px;
  color: #9a8ab5;
}

.dim-chip {
  min-width: 34px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid rgba(200, 162, 232, 0.15);
  border-radius: 14px;
  background: rgba(200, 162, 232, 0.05);
  color: #b9a6d6;
  font: 13px/1 var(--ysg-font-serif, 'Songti SC', serif);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.dim-chip:hover {
  border-color: rgba(200, 162, 232, 0.35);
}

.dim-chip.is-on {
  border-color: var(--ysg-gold-300, #e5c987);
  background: rgba(229, 201, 135, 0.22);
  color: #fff3d0;
}

.dim-input {
  flex: 1 1 180px;
  height: 30px;
  padding: 0 9px;
  border: 1px solid rgba(200, 162, 232, 0.15);
  border-radius: 8px;
  background: #0d0a13;
  color: var(--ysg-paper-200, #f5efe0);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  color-scheme: dark;
}

/* ── 版面：顶部居中限宽药材图（轮播），下方三盘，底部本草内容 ── */
.main {
  flex: 0 0 auto;
  height: calc(100vh - 56px);
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 42fr) minmax(0, 58fr);
  gap: 16px;
  padding: 0 24px 16px;
}

.gallery-wrap {
  flex: 0 0 auto;
  min-width: 0;
  padding: 6px 0 16px;
}

.note-wrap {
  flex: 0 0 auto;
  min-width: 0;
  padding: 0 24px 28px;
}

.note-wrap > * {
  max-width: 1040px;
  margin: 0 auto;
}

.col-left {
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 16px;
}

.card {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.card--small {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 146px;
  gap: 18px;
}

.dial {
  min-width: 0;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.dial > svg {
  display: block;
  width: 100%;
  height: 100%;
}

.side {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 9px;
}

.side h2,
.card-head h2 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 9px;
  font-family: var(--ysg-font-serif, 'Songti SC', serif);
  font-weight: 600;
}

.side h2 b {
  font-size: 30px;
  line-height: 1;
  color: var(--ysg-brand-glow, #c8a2e8);
}

.side h2 span {
  font-size: 14px;
  color: var(--ysg-gold-400, #d7b872);
  letter-spacing: 0.12em;
}

.desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ysg-purple-200, #a48bcf);
}

/* ── 已选 ── */
.picked {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.picked-label {
  flex: 0 0 auto;
  font-size: 12px;
  color: #9a8ab5;
  white-space: nowrap;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.side .chips {
  flex-direction: column;
  align-items: flex-start;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid rgba(201, 163, 85, 0.55);
  border-radius: 13px;
  background: rgba(201, 163, 85, 0.12);
  color: var(--ysg-gold-200, #efd9a6);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  white-space: nowrap;
  cursor: pointer;
}

.chip i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.chip span[aria-hidden] {
  color: #9a8ab5;
}

.chip em {
  font-style: normal;
  font-size: 12px;
  color: var(--ysg-purple-200, #a48bcf);
}

.chip .num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ysg-gold-500, #c9a355);
  color: #0a0517;
  font-size: 12px;
  font-weight: 700;
}

.chip .tag-badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 9px;
  background: rgba(200, 162, 232, 0.2);
  color: var(--ysg-purple-100, #c8b3e0);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}

.none {
  font-size: 12.5px;
  color: #9a8ab5;
}

.link {
  flex: 0 0 auto;
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ysg-purple-200, #a48bcf);
  font: 12px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-color: rgba(164, 139, 207, 0.5);
  cursor: pointer;
}

/* ── 时盘 ── */
.card-head {
  flex: 0 0 auto;
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 2px 0 6px;
}

.card-head h2 {
  white-space: nowrap;
  flex: 0 0 auto;
  margin: 0;
}

.card-head h2 b {
  font-size: 26px;
  line-height: 1;
  color: var(--ysg-brand-glow, #c8a2e8);
}

.card-head h2 span {
  font-size: 15px;
  color: var(--ysg-gold-400, #d7b872);
  letter-spacing: 0.1em;
}

.card--time .dial {
  flex: 1 1 auto;
}

.controls {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-top: 8px;
  border-top: 1px solid rgba(200, 162, 232, 0.14);
}

.add-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
}

.add-row .label {
  margin-right: 2px;
  font-size: 13px;
  color: var(--ysg-purple-100, #c8b3e0);
}

.add-row input {
  height: 30px;
  padding: 0 9px;
  border: 1px solid rgba(200, 162, 232, 0.28);
  border-radius: 6px;
  background: #0d0a13;
  color: var(--ysg-paper-200, #f5efe0);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  color-scheme: dark;
}

.add-row .tag-input {
  width: 112px;
}

.add-row .btn {
  height: 30px;
  padding: 0 18px;
  border: 1px solid var(--ysg-gold-500, #c9a355);
  border-radius: 6px;
  background: var(--ysg-purple-600, #2d1b4e);
  color: var(--ysg-brand-glow, #c8a2e8);
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
}

.add-row .note {
  margin-left: 6px;
  font-size: 12px;
  color: #9a8ab5;
}

.picked-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.picked-row .picked-label,
.picked-row .link {
  padding-top: 6px;
}

.picked-row .chips {
  flex: 1 1 auto;
  max-height: 70px;
  overflow-y: auto;
}

.time-chip {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  max-width: 100%;
  border: 1px solid rgba(201, 163, 85, 0.55);
  border-radius: 13px;
  background: rgba(201, 163, 85, 0.12);
}

.time-chip .chip {
  border: 0;
  background: none;
}

.time-chip .x {
  padding: 0 9px 0 2px;
  border: 0;
  background: none;
  color: #9a8ab5;
  font: 13px/1 var(--ysg-font-sans, 'PingFang SC', sans-serif);
  cursor: pointer;
}

.time-chip.is-focus {
  border-color: var(--ysg-gold-300, #e5c987);
  background: rgba(229, 201, 135, 0.24);
}

.time-chip.is-focus .chip {
  color: #fff3d0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* ── 窄屏：上二下一，页面内滚动 ── */
@media (max-width: 900px) {
  .stage {
    overflow-y: auto;
  }

  .topbar {
    flex: 0 0 56px;
    padding: 0 16px 0 118px;
  }

  .main {
    display: block;
    height: auto;
    padding: 0 16px 16px;
  }

  .gallery-wrap {
    padding: 6px 0 16px;
  }

  .note-wrap {
    padding: 0 24px 28px;
  }

  .col-left {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: none;
    gap: 12px;
    margin-bottom: 12px;
  }

  .card--small {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .card--dims {
    grid-column: 1 / -1;
  }

  .side {
    flex: 0 0 auto;
    gap: 6px;
  }

  .side .picked,
  .side .chips {
    flex-direction: row;
    align-items: center;
  }

  .dial,
  .card--time .dial {
    flex: 0 0 auto;
    width: 100%;
    aspect-ratio: 1 / 1;
  }

  .card-head,
  .add-row {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  .add-row .note {
    margin-left: 0;
  }

  /* 窄屏：已选标签与清空占一行，时间条整行换行，避免标签被挤成竖排、时间条互相压住 */
  .picked-row {
    flex-wrap: wrap;
    align-items: center;
    row-gap: 6px;
  }

  .picked-row .picked-label {
    flex: 0 0 auto;
    padding-top: 0;
  }

  .picked-row .chips {
    order: 3;
    flex: 1 1 100%;
    max-height: none;
    overflow-y: visible;
  }

  .picked-row .link {
    margin-left: auto;
    padding-top: 0;
  }

  .notice:not(.is-empty) {
    margin-right: 16px;
    margin-left: 16px;
  }
}

/* 手机 / 窄屏（≤768px）顶栏：两行紧凑（标题 + 匹配数 + 保存在上，药选择器整行在下），
   不再竖排 / 溢出，保存按钮始终在视口内；顶部 44px 让开左上角「← 罗盘一览」浮标。 */
@media (max-width: 768px) {
  .topbar {
    flex-wrap: wrap;
    gap: 4px 8px;
    padding: 44px 12px 4px;
  }

  .topbar h1 {
    order: 1;
    flex: 0 0 auto;
    white-space: nowrap;
    font-size: 16px;
  }

  .count {
    order: 2;
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .herb-picker {
    order: 4;
    flex: 1 1 100%;
    min-width: 0;
  }

  .herb-picker input {
    width: 100%;
    min-width: 0;
  }

  /* 保存区不被压缩（按钮始终在视口内可点），口令框出现时在自己的行内换行 */
  .save-area {
    order: 3;
    flex: 0 1 auto;
    flex-wrap: wrap;
    min-width: 0;
  }

  .passcode {
    flex: 1 1 120px;
    min-width: 0;
    max-width: 180px;
  }
}

/* 手机 / 小屏：侧边距 12px（390 → 容器 366 = 视口 - 24），区块间距 12px */
@media (max-width: 520px) {
  .gallery-wrap {
    padding: 4px 0 8px;
  }

  .note-wrap {
    padding: 0 12px 24px;
  }

  .main {
    padding: 0 12px 12px;
  }

  .desc {
    font-size: 12px;
    line-height: 1.5;
  }

  .notice:not(.is-empty) {
    margin-right: 12px;
    margin-left: 12px;
    padding: 2px 8px;
  }
}
</style>
