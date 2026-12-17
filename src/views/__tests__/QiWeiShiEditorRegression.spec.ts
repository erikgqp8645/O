/**
 * 气味时三盘 · 编辑器回归自检
 *
 * 覆盖 tester 报告 gyqx8r1x202xugkzrha8hsv6 的 9 个问题：
 *   1 自动保存定时器跨药串数据      6 错误状态只写 sr-only 看不见
 *   2 快选两味响应乱序              7 390px 横向溢出（见 e2e/bencao-editor.spec.ts）
 *   3 保存中继续输入被丢弃          8 桌面侧栏遮挡编辑区（收起逻辑见本文件）
 *   4 删首图后缩略图仍是旧图        9 图注无法清空
 *   5 未输口令的写操作丢失
 *
 * fetch 用 stub 模拟远端 API；问题 1 / 3 需要控制 3 秒防抖与慢网，用假时钟。
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useSidebarExpanded } from '@/composables/useSidebarLayout'
import QiWeiShiView from '@/views/QiWeiShiView.vue'
import type { ImageMeta } from '@/utils/bencao/editorApi'

type W = VueWrapper

const PASS = 'right-code'
const SAVED_AT = '2026-12-16T04:00:00.000Z'

const CATALOG = {
  herbs: [
    { slug: '黄耆', name: '黄耆', bu: '山草部上', juan: 8, trihe: '地', edited: true, image_count: '2', time_count: '0' },
    { slug: '甘草', name: '甘草', bu: '山草部上', juan: 8, trihe: '地', edited: false, image_count: '1', time_count: '0' },
    { slug: '流水', name: '流水', bu: '水部', juan: 20, trihe: null, edited: false, image_count: '2', time_count: '0' },
  ],
}

const TEXT: Record<string, string> = { 黄耆: '黄耆内容', 甘草: '甘草内容', 流水: '流水内容' }

const IMAGES: Record<string, ImageMeta[]> = {
  黄耆: [
    { idx: 0, filename: 'a.png', mime: 'image/png', bytes: 10, caption: '药材' },
    { idx: 1, filename: 'b.png', mime: 'image/png', bytes: 10, caption: '原植物' },
  ],
  甘草: [{ idx: 0, filename: 'g.png', mime: 'image/png', bytes: 10, caption: '甘草图' }],
  流水: [
    { idx: 0, filename: 'red.png', mime: 'image/png', bytes: 10, caption: 'red' },
    { idx: 1, filename: 'blue.png', mime: 'image/png', bytes: 10, caption: 'blue' },
  ],
}

const detailOf = (slug: string) => ({
  record: {
    slug,
    name: slug,
    aliases: [],
    bu: null,
    juan: null,
    trihe: null,
    qi: ['温'],
    wei: ['甘'],
    se: [],
    xing: [],
    zhi: [],
    di: '',
    xingqing_text: TEXT[slug] ?? '',
    updated_at: SAVED_AT,
  },
  times: [],
  images: IMAGES[slug] ?? [],
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

interface StubOpts {
  /** 各药详情 GET 的延迟（毫秒，假时钟下可推进） */
  detailDelay?: (slug: string) => number
  /** 这味药的详情请求失败（404） */
  failDetail?: (slug: string) => boolean
  /** 写操作需要正确口令，否则 401 */
  requirePasscode?: boolean
  /** PUT 挂起点（放行前一直 pending） */
  putGate?: Promise<void>
  onPut?: (slug: string, body: Record<string, unknown>) => void
  onPatch?: (slug: string, idx: number, caption: string) => void
  onPost?: (slug: string, files: number) => void
  onDelete?: (slug: string, idx: number) => void
}

function makeFetch(opts: StubOpts = {}) {
  return vi.fn(async (input: string, init?: RequestInit) => {
    const path = decodeURIComponent(String(input))
    const method = init?.method ?? 'GET'
    const headers = (init?.headers ?? {}) as Record<string, string>

    const deny = () => {
      if (!opts.requirePasscode || headers.Authorization === `Bearer ${PASS}`) return null
      return json({ error: '口令缺失或不正确' }, 401)
    }

    if (path === '/api/herbs') return json(CATALOG)

    const herb = /^\/api\/herbs\/([^/]+)$/.exec(path)
    if (herb) {
      const slug = herb[1]!
      if (method === 'PUT') {
        const denied = deny()
        if (denied) return denied
        const body = JSON.parse(String(init!.body)) as Record<string, unknown>
        opts.onPut?.(slug, body)
        if (opts.putGate) await opts.putGate
        return json({ ok: true, savedAt: SAVED_AT })
      }
      const delay = opts.detailDelay?.(slug) ?? 0
      if (delay > 0) await new Promise((r) => setTimeout(r, delay))
      if (opts.failDetail?.(slug)) return json({ error: 'not found' }, 404)
      return json(detailOf(slug))
    }

    const img = /^\/api\/herbs\/([^/]+)\/images\/(\d+)$/.exec(path)
    if (img) {
      const slug = img[1]!
      const idx = Number(img[2])
      const denied = deny()
      if (denied) return denied
      if (method === 'DELETE') {
        opts.onDelete?.(slug, idx)
        return json({ ok: true })
      }
      if (method === 'PATCH') {
        const caption = (JSON.parse(String(init!.body)) as { caption: string }).caption
        opts.onPatch?.(slug, idx, caption)
        return json({ ok: true })
      }
    }

    if (path.endsWith('/images') && method === 'POST') {
      const denied = deny()
      if (denied) return denied
      opts.onPost?.(path.split('/images')[0]!.split('/').at(-1)!, 1)
      const slug = path.split('/').at(-2)!
      return json({ ok: true, images: IMAGES[slug] ?? [] })
    }

    return json({ error: 'not found' }, 404)
  })
}

/** 假时钟下把微任务队列走干净（fetch / Response.json 都是微任务） */
async function flush() {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}

async function pick(w: W, name: string) {
  const picker = w.get('.herb-picker input')
  await picker.setValue(name)
  await picker.trigger('change')
  await flush()
}

async function mountReady(fetchMock: ReturnType<typeof makeFetch>): Promise<W> {
  vi.stubGlobal('fetch', fetchMock)
  const w = mount(QiWeiShiView)
  mounted.push(w)
  await flush()
  await vi.waitFor(() => {
    if (w.findAll('#herb-catalog option').length === 0) throw new Error('目录未加载')
  })
  return w
}

const mounted: W[] = []

const noteOf = (w: W) => (w.get('.hn-textarea').element as HTMLTextAreaElement).value
const capInputs = (w: W) => w.findAll('.hg-cap-edit')
const activeCaptionInput = (w: W) => w.get('.hg-cap-edit')
const activeMain = (w: W) => w.get('.hg-main')
const thumbSrc = (w: W, i = 0) => w.findAll('.hg-thumb')[i]!.attributes('data-gallery-src')

/** 先点缩略图把该张设为当前大图（现在只有当前图一个图注输入框） */
async function activateImage(w: W, i: number) {
  const th = w.findAll('.hg-thumb')[i]
  expect(th, `第 ${i} 张缩略图应存在`).toBeTruthy()
  await th!.trigger('click')
  await flush()
}

/** 改图注：切换激活图后输入，一次提交 */
async function setCaption(w: W, i: number, value: string) {
  await activateImage(w, i)
  expect(capInputs(w), '只保留当前图一个图注输入框').toHaveLength(1)
  await capInputs(w)[0]!.setValue(value)
  await flush()
}

/** 可见状态条：必须不是 sr-only（问题 6） */
function noticeOf(w: W): string {
  const n = w.find('.notice')
  expect(n.exists(), '应有可见状态条').toBe(true)
  expect(n.classes()).not.toContain('sr-only')
  return n.text()
}

const clickBtn = (w: W, label: string) => {
  const btn = w.findAll('button').find((b) => b.text().trim() === label)
  expect(btn, `未找到按钮「${label}」`).toBeTruthy()
  return btn!.trigger('click')
}

let sidebarWasExpanded = false

afterEach(() => {
  // 放大层 Teleport 到 body：上一个用例不卸载会把断言指到旧弹层
  for (const w of mounted) w.unmount()
  mounted.length = 0
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
  if (sidebarWasExpanded) {
    useSidebarExpanded().collapse()
    sidebarWasExpanded = false
  }
})

/* ── 1 · 自动保存定时器跨药串数据 ─────────────────────────────── */

describe('回归 1 · 自动保存定时器不跨药', () => {
  it('换药清掉待触发的 saveTimer：不会把 A 药内容写进 B 药', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', PASS)
    const puts: { slug: string; body: Record<string, unknown> }[] = []
    const w = await mountReady(makeFetch({ onPut: (slug, body) => puts.push({ slug, body }) }))

    await pick(w, '黄耆')
    await w.get('.hn-textarea').setValue('AUTO-CROSS-1797402292482')
    // 防抖窗口内（2.8s < 3s）换药
    await vi.advanceTimersByTimeAsync(2800)
    await pick(w, '甘草')
    expect(noticeOf(w)).toContain('已加载 甘草')

    await vi.advanceTimersByTimeAsync(5000)
    expect(puts, '换药后旧定时器必须被清掉，不能产生任何 PUT').toHaveLength(0)
    expect(noteOf(w)).toBe('甘草内容')

    // 定时器本身没坏：在甘草上继续输入仍会自动保存，且写的是甘草
    await w.get('.hn-textarea').setValue('甘草新文')
    await vi.advanceTimersByTimeAsync(3000)
    expect(puts).toHaveLength(1)
    expect(puts[0]!.slug).toBe('甘草')
    expect(puts[0]!.body.xingqing_text).toBe('甘草新文')
  })

  it('保存在途时换药：PUT 仍落在发起时的药上，也不会把内容补存到新药', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', PASS)
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const puts: { slug: string; body: Record<string, unknown> }[] = []
    const w = await mountReady(
      makeFetch({ onPut: (slug, body) => puts.push({ slug, body }), putGate: gate }),
    )

    await pick(w, '黄耆')
    await w.get('.hn-textarea').setValue('井泉水的内容')
    await vi.advanceTimersByTimeAsync(3000) // 防抖到时，PUT 已在途（slug=黄耆）
    expect(puts).toHaveLength(1)

    await pick(w, '甘草') // 保存还没回来就换药
    release()
    await flush()

    expect(puts).toHaveLength(1)
    expect(puts[0]!.slug, 'PUT 必须落在发起时的药上').toBe('黄耆')
    expect(puts[0]!.body.xingqing_text).toBe('井泉水的内容')
    expect(noteOf(w)).toBe('甘草内容')
    expect(noticeOf(w)).toContain('已保存 黄耆')

    // 换药后不再有自动保存把旧表单写进甘草
    await vi.advanceTimersByTimeAsync(5000)
    expect(puts).toHaveLength(1)
    // 成功提示 3s 后自动隐（上方已校验过 '已保存 黄耆'）
    expect(noticeOf(w)).toBe('')
  })
})

/* ── 2 · 快选两味响应乱序 ─────────────────────────────────────── */

describe('回归 2 · 选药竞态', () => {
  it('慢的旧响应后到会被丢弃：状态 / 图组属于最后一次选中的药', async () => {
    vi.useFakeTimers()
    const w = await mountReady(
      makeFetch({ detailDelay: (slug) => (slug === '黄耆' ? 500 : 0) }),
    )

    await pick(w, '黄耆') // 详情挂起 500ms
    await pick(w, '甘草') // 立刻改选
    expect(noticeOf(w)).toContain('已加载 甘草')

    // 旧的黄耆响应这时才回来
    await vi.advanceTimersByTimeAsync(1000)
    await flush()

    expect(noticeOf(w)).toContain('已加载 甘草')
    expect(noticeOf(w)).not.toContain('已加载 黄耆')
    expect(noteOf(w)).toBe('甘草内容')
    expect(thumbSrc(w)).toContain(encodeURIComponent('甘草'))
    expect(thumbSrc(w)).not.toContain(encodeURIComponent('黄耆'))
    // 顶栏选择框也停在最后选中的药
    expect((w.get('.herb-picker input').element as HTMLInputElement).value).toBe('甘草')
  })

  it('过期请求失败时不会把当前药清掉', async () => {
    vi.useFakeTimers()
    const w = await mountReady(
      makeFetch({ detailDelay: (slug) => (slug === '甘草' ? 500 : 0), failDetail: (slug) => slug === '甘草' }),
    )

    await pick(w, '甘草') // 挂起，且最终会失败
    await pick(w, '黄耆') // 立即成功，成为当前药
    expect(noticeOf(w)).toContain('已加载 黄耆')

    await vi.advanceTimersByTimeAsync(1000) // 甘草的失败这时才回来
    await flush()

    expect(noticeOf(w)).toContain('已加载 黄耆')
    expect(noteOf(w)).toBe('黄耆内容')
    expect((w.get('.herb-picker input').element as HTMLInputElement).value).toBe('黄耆')
  })
})

/* ── 3 · 保存进行中继续输入 ───────────────────────────────────── */

describe('回归 3 · 保存中继续输入', () => {
  it('saving 期间的修改记脏，当前保存一结束自动补存最新内容', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', PASS)
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const puts: Record<string, unknown>[] = []
    const w = await mountReady(
      makeFetch({
        onPut: (_slug, body) => puts.push(body),
        putGate: gate,
      }),
    )

    await pick(w, '黄耆')
    await w.get('.hn-textarea').setValue('FIRST')
    await vi.advanceTimersByTimeAsync(3000)
    expect(puts, '防抖到时应发起第一次保存').toHaveLength(1)
    expect(w.text()).toContain('保存中')

    // 保存还没回来，继续改
    await w.get('.hn-textarea').setValue('FIRST-SECOND')
    expect(w.get('.hn-hint').text()).toContain('补存')

    release()
    await flush()

    expect(puts, '保存期间的修改必须补存').toHaveLength(2)
    expect(puts[1]!.xingqing_text).toBe('FIRST-SECOND')
    expect(w.text()).toContain('已保存')
    expect(w.get('.hn-hint').text()).toContain('已保存')
  })
})

/* ── 5 · 未输口令的写操作 ─────────────────────────────────────── */

describe('回归 5 · 口令挂起的写操作重放', () => {
  it('先改图注再输口令：输对后重放 PATCH，而不是只 PUT 就报已保存', async () => {
    vi.useFakeTimers()
    const patches: { slug: string; idx: number; caption: string }[] = []
    const w = await mountReady(
      makeFetch({ requirePasscode: true, onPatch: (slug, idx, caption) => patches.push({ slug, idx, caption }) }),
    )
    await pick(w, '流水')
    await setCaption(w, 1, '新图注X')

    expect(patches, '没口令时 PATCH 不该发出').toHaveLength(0)
    expect(noticeOf(w)).toContain('需要编辑口令')
    expect(w.find('.passcode').exists()).toBe(true)

    await w.get('.passcode').setValue(PASS)
    await clickBtn(w, '口令确定')
    await flush()

    expect(patches).toEqual([{ slug: '流水', idx: 1, caption: '新图注X' }])
    expect((activeCaptionInput(w).element as HTMLInputElement).value).toBe('新图注X')
    expect(noticeOf(w)).toContain('已保存')
  })

  it('先上传再输口令：输对后重放上传 POST，图片真的进来', async () => {
    vi.useFakeTimers()
    const posts: string[] = []
    const w = await mountReady(makeFetch({ requirePasscode: true, onPost: (slug) => posts.push(slug) }))
    await pick(w, '流水')
    expect(w.findAll('.hg-thumb')).toHaveLength(2)

    const file = w.get('input.hg-file').element as HTMLInputElement
    Object.defineProperty(file, 'files', {
      value: [new File(['png'], 'c.png', { type: 'image/png' })],
      configurable: true,
    })
    await w.get('input.hg-file').trigger('change')
    await flush()
    expect(posts).toHaveLength(0)
    expect(noticeOf(w)).toContain('需要编辑口令')

    await w.get('.passcode').setValue(PASS)
    await clickBtn(w, '口令确定')
    await flush()

    expect(posts).toEqual(['流水'])
    expect(noticeOf(w)).toContain('已保存')
  })

  it('口令还是不对：挂起的操作不丢，重新要求输入', async () => {
    vi.useFakeTimers()
    const patches: unknown[] = []
    const w = await mountReady(
      makeFetch({ requirePasscode: true, onPatch: (...a: [string, number, string]) => patches.push(a) }),
    )
    await pick(w, '流水')

    await setCaption(w, 0, '再改一次')
    expect(patches).toHaveLength(0)

    await w.get('.passcode').setValue('wrong-code')
    await clickBtn(w, '口令确定')
    await flush()

    expect(patches, '口令错时不能重放').toHaveLength(0)
    expect(w.find('.passcode').exists()).toBe(true)
    expect(noticeOf(w)).toContain('口令')

    await w.get('.passcode').setValue(PASS)
    await clickBtn(w, '口令确定')
    await flush()
    expect(patches).toHaveLength(1)
  })
})

/* ── 6 · 错误状态可见 ─────────────────────────────────────────── */

describe('回归 6 · 错误看得见', () => {
  it('输错口令：画面顶部有可见的「口令不正确」，口令框旁也有提示', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', 'wrong')
    const w = await mountReady(makeFetch({ requirePasscode: true }))
    await pick(w, '黄耆')

    await clickBtn(w, '保存')
    await flush()

    expect(noticeOf(w)).toContain('口令不正确')
    expect(w.find('.passcode-error').text()).toContain('口令')
    expect(w.find('.passcode').exists()).toBe(true)
    // 旧的 sr-only 状态区不再承载这些错误
    expect(w.find('p.sr-only[role="status"]').exists()).toBe(false)
  })

  it('顶栏搜不到药：可见提示「药目里没有」', async () => {
    vi.useFakeTimers()
    const w = await mountReady(makeFetch())
    const picker = w.get('.herb-picker input')
    await picker.setValue('不存在药')
    await picker.trigger('change')
    await flush()
    expect(noticeOf(w)).toContain('药目里没有')
    expect(noticeOf(w).length).toBeGreaterThan(0)
  })

  it('删除 / 图注失败：可见的失败提示', async () => {
    vi.useFakeTimers()
    const w = await mountReady(
      makeFetch({
        onPatch: () => {
          throw new Error('服务器开小差')
        },
      }),
    )
    await pick(w, '流水')
    await setCaption(w, 0, '改不动')
    expect(noticeOf(w)).toContain('图注保存失败')
    expect(noticeOf(w)).toContain('服务器开小差')
  })

  it('成功 / 信息状态 3s 自动隐，错误状态保留可见', async () => {
    vi.useFakeTimers()
    const w = await mountReady(makeFetch())
    await pick(w, '黄耆')
    expect(noticeOf(w)).toContain('已加载 黄耆')
    await vi.advanceTimersByTimeAsync(2999)
    expect(noticeOf(w)).toContain('已加载 黄耆')
    await vi.advanceTimersByTimeAsync(1)
    expect(noticeOf(w), '信息类状态 3s 后应自动隐').toBe('')

    // 错误状态：超过 3s 仍保留
    await clickBtn(w, '保存')
    await flush()
    expect(noticeOf(w)).toContain('请先输入编辑口令')
    await vi.advanceTimersByTimeAsync(5000)
    expect(noticeOf(w), '错误状态不能自动消失').toContain('请先输入编辑口令')
  })
})

/* ── 4 · 删首图后缩略图仍是旧图 ───────────────────────────────── */

describe('回归 4 · 删图后的缓存与复用', () => {
  it('删首图：URL 换版本号，缩略图与放大层都换成补位后的新图', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', PASS)
    const w = await mountReady(makeFetch())
    await pick(w, '流水')

    const before = thumbSrc(w, 0)
    expect(before).toBe('/api/herbs/%E6%B5%81%E6%B0%B4/images/0')
    const firstEl = w.findAll('.hg-thumb')[0]!.element

    await w.get('[data-gallery-del="0"]').trigger('click')
    await flush()

    const after = thumbSrc(w, 0)
    expect(after, '补位后的图必须换 URL，否则命中被删那张的 300s 缓存').toBe(
      '/api/herbs/%E6%B5%81%E6%B0%B4/images/0?v=1',
    )
    expect(after).not.toBe(before)
    // :key 跟着 src 变 → 旧 <img> 节点不复用
    expect(w.findAll('.hg-thumb')[0]!.element).not.toBe(firstEl)
    expect(w.findAll('.hg-thumb img')[0]!.attributes('src')).toContain('?v=1')

    // 放大层也是新图（点大图打开；缩略图只切换激活图）
    const beforeActive = activeMain(w).attributes('data-gallery-active')
    expect(beforeActive).toBe('/api/herbs/%E6%B5%81%E6%B0%B4/images/0?v=1')
    await activeMain(w).trigger('click')
    const lightbox = document.body.querySelector<HTMLImageElement>('.hg-lightbox img')
    expect(lightbox?.getAttribute('src')).toContain('?v=1')
    expect((activeCaptionInput(w).element as HTMLInputElement).value).toBe('blue')
  })
})

/* ── 8 · 桌面侧栏遮挡编辑区 ───────────────────────────────────── */

describe('回归 8 · 选药后收起侧栏', () => {
  it('选中一味药后侧栏自动收起，不再压住气/味盘与图组', async () => {
    vi.useFakeTimers()
    const { expanded, expand } = useSidebarExpanded()
    expand()
    sidebarWasExpanded = true
    expect(expanded.value).toBe(true)

    const w = await mountReady(makeFetch())
    await pick(w, '黄耆')

    expect(expanded.value, '选药后侧栏应收起').toBe(false)
  })

  it('侧栏已收起时选药不会报错', async () => {
    vi.useFakeTimers()
    const { expanded } = useSidebarExpanded()
    expect(expanded.value).toBe(false)
    const w = await mountReady(makeFetch())
    await pick(w, '黄耆')
    expect(expanded.value).toBe(false)
    expect(noticeOf(w)).toContain('已加载 黄耆')
  })
})

/* ── 新需求 · 药材图在顶部 ─────────────────────────────────────── */

describe('布局 · 药材图移到底部上方', () => {
  it('选药后：药材图在顶栏 / 状态条之后、三盘之前；本草内容留在三盘之后的底部', async () => {
    vi.useFakeTimers()
    const w = await mountReady(makeFetch())
    await pick(w, '黄耆')

    const stage = w.get('.stage').element
    const order = [...stage.children].map((el) => el.className)
    const galleryAt = order.findIndex((c) => c.includes('gallery-wrap'))
    const mainAt = order.findIndex((c) => c.includes('main'))
    const noteAt = order.findIndex((c) => c.includes('note-wrap'))
    expect(galleryAt).toBeGreaterThan(-1)
    expect(galleryAt).toBeLessThan(mainAt)
    expect(noteAt).toBeGreaterThan(mainAt)
    // 药材图不再跟本草内容并排在同一容器
    expect(w.find('.bottom-grid').exists()).toBe(false)
    expect(w.get('.gallery-wrap').find('.herb-gallery').exists()).toBe(true)
    expect(w.get('.gallery-wrap').find('.herb-note').exists()).toBe(false)
    expect(w.get('.note-wrap').find('.herb-note').exists()).toBe(true)
    expect(w.get('.note-wrap').find('.herb-gallery').exists()).toBe(false)

    // 大图默认激活第一张：缩略图两张，大图是第一张（a.png）
    expect(w.findAll('.hg-thumb')).toHaveLength(2)
    expect(activeMain(w).attributes('data-gallery-active')).toContain('/images/0')
    expect(w.get('.hg-counter').text()).toBe('01/02')
  })

  it('未选药：不渲染中药材图容器；色形质地横向区块已不在左列中', async () => {
    vi.useFakeTimers()
    const w = await mountReady(makeFetch())
    expect(w.find('.gallery-wrap').exists()).toBe(false)
    expect(w.find('.herb-gallery').exists()).toBe(false)
    expect(w.find('.note-wrap .herb-note').exists()).toBe(true)
    // 色形质地已移出左列，作为三盘之后、本草内容之前的一条横向区块
    expect(w.find('.col-left .card--dims').exists()).toBe(false)
    expect(w.find('.main .card--dims').exists()).toBe(false)
    const wrap = w.get('.dims-wrap')
    expect(wrap.find('.card--dims').exists()).toBe(true)
  })

  it('气 / 味盘去掉右侧文字栏（盘面独占卡片）；色形质地为 4 组横向区块，绑定不丢', async () => {
    vi.useFakeTimers()
    const w = await mountReady(makeFetch())
    await pick(w, '黄耆')

    // 左列只剩气盘 / 味盘两张卡片，不再有 .side / .picked 文字栏
    const left = w.get('.main .col-left')
    expect(left.findAll('section.card--small')).toHaveLength(2)
    expect(left.find('.side').exists()).toBe(false)
    expect(left.findAll('.picked')).toHaveLength(0)
    expect(w.findAll('.side')).toHaveLength(0)
    expect(left.findAll('.dial')).toHaveLength(2)

    // 色形质地：在三盘（main）之后、本草内容（note-wrap）之前
    const stage = w.get('.stage').element
    const order = [...stage.children].map((el) => el.className)
    const mainAt = order.findIndex((c) => c.includes('main'))
    const dimsAt = order.findIndex((c) => c.includes('dims-wrap'))
    const noteAt = order.findIndex((c) => c.includes('note-wrap'))
    expect(dimsAt).toBeGreaterThan(mainAt)
    expect(dimsAt).toBeLessThan(noteAt)
    expect(w.find('.dims-wrap .card--dims').exists()).toBe(true)

    // 4 组（色 / 形 / 质 / 地）；chips 与输入框的既有绑定 / 状态保留
    const dims = w.get('.card--dims')
    const groups = dims.findAll('.dim-group')
    expect(groups).toHaveLength(4)
    expect(groups.slice(0, 3).map((g) => g.findAll('.dim-chip').length)).toEqual([6, 6, 6])
    expect(groups[3]!.find('.dim-input').exists()).toBe(true)
    expect(dims.findAll('.dim-chip.is-on')).toHaveLength(0)
    expect((dims.get('.dim-input').element as HTMLInputElement).value).toBe('')
    // 点击切换仍有效（选中 / 取消）且输入绑定正常
    const firstChip = groups[0]!.findAll('.dim-chip')[0]!
    await firstChip.trigger('click')
    expect(groups[0]!.findAll('.dim-chip')[0]!.classes()).toContain('is-on')
    expect(dims.findAll('.dim-chip.is-on').map((c) => c.text())).toEqual(['青'])
    await groups[0]!.findAll('.dim-chip')[0]!.trigger('click')
    expect(groups[0]!.findAll('.dim-chip')[0]!.classes()).not.toContain('is-on')
    await dims.get('.dim-input').setValue('山西 · 绵上')
    expect((dims.get('.dim-input').element as HTMLInputElement).value).toBe('山西 · 绵上')
  })
})

/* ── 9 · 图注无法清空 ─────────────────────────────────────────── */

describe('回归 9 · 图注清空', () => {
  it('清空图注发 PATCH 空值；缩略图 / 放大层用文件名兜底，输入框保持空白', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', PASS)
    const patches: { idx: number; caption: string }[] = []
    const w = await mountReady(makeFetch({ onPatch: (_s, idx, caption) => patches.push({ idx, caption }) }))
    await pick(w, '流水')

    const cap = capInputs(w)[0]!
    expect((cap.element as HTMLInputElement).value).toBe('red')
    await cap.setValue('')
    await flush()

    expect(patches).toEqual([{ idx: 0, caption: '' }])
    expect((capInputs(w)[0]!.element as HTMLInputElement).value, '清空后不能被回填旧值').toBe('')
    // 空图注：输入框 placeholder 与 aria-label 用文件名兜底
    expect(capInputs(w)[0]!.attributes('placeholder')).toBe('red.png')
    expect(activeMain(w).attributes('aria-label')).toContain('red.png')

    // 点大图打开放大层，图注同样用文件名兜底
    await activeMain(w).trigger('click')
    const lb = document.body.querySelector('.hg-lightbox figcaption')
    expect(lb?.textContent).toContain('red.png')
  })

  it('改图注照常发新值（清空不误伤正常修改）', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('ysg:bencao:passcode', PASS)
    const patches: { idx: number; caption: string }[] = []
    const w = await mountReady(makeFetch({ onPatch: (_s, idx, caption) => patches.push({ idx, caption }) }))
    await pick(w, '流水')
    await setCaption(w, 1, '蓝色标本')
    expect(patches).toEqual([{ idx: 1, caption: '蓝色标本' }])
    expect((capInputs(w)[0]!.element as HTMLInputElement).value).toBe('蓝色标本')
  })
})
