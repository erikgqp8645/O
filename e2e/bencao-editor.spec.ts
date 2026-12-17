/**
 * 本草编辑器（气味时三盘）端到端回归
 *
 * 覆盖单测验不了的三件事（tester 报告 gyqx8r1x202xugkzrha8hsv6）：
 *   7  320–430px 无横向溢出、顶栏不竖排、保存按钮在视口内
 *   8  桌面端选药后侧栏自动收起，首图 × 不再被侧栏拦截
 *   4  删首图后浏览器缓存不会让缩略图 / 放大层显示被删的旧图（真像素校验）
 *   6  错误在画面上可见（非 sr-only）
 *
 * 远端 API 用 page.route 全量拦截：不连线上库、不写生产数据。
 * 运行：npm run build && CI=1 npx playwright test e2e/bencao-editor.spec.ts --project=chromium
 *       （或直接 npm run test:e2e，会用 dev server）
 */
import { deflateSync } from 'node:zlib'

import { expect, test, type Page } from '@playwright/test'

/** 构建默认 base 是 /O/（见 docs/.vitepress/config.ts）；BENCAO_BASE=/ 构建时去掉前缀 */
const PAGE_PATH = `${process.env.E2E_BASE ?? '/O/'}compass/qiwei-shi`
const PASS = 'right-code'

/* ── 纯色 PNG 生成（可指定宽高）：用来做真实像素与比例校验 ───────── */

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

const pngCache = new Map<string, Buffer>()

function pngSolid(r: number, g: number, b: number, width = 1, height = 1): Buffer {
  const key = `${r},${g},${b},${width},${height}`
  const hit = pngCache.get(key)
  if (hit) return hit
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: truecolor RGB
  const row = Buffer.alloc(1 + width * 3)
  row[0] = 0 // filter type 0
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = r
    row[2 + x * 3] = g
    row[3 + x * 3] = b
  }
  const raw = Buffer.alloc(row.length * height)
  for (let y = 0; y < height; y++) row.copy(raw, y * row.length)
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
  pngCache.set(key, png)
  return png
}

/* ── 假 API（内存态：删图 / 改图注会落到 state，读接口按 state 出） ── */

interface FakeImage {
  filename: string
  caption: string
  rgb: [number, number, number]
  /** 真实像素宽高：供页面 onload 读 naturalWidth/Height 算媒体框比例 */
  w: number
  h: number
}

const CATALOG = [
  { slug: '黄耆', name: '黄耆', bu: '山草部上', juan: 8, trihe: '地', edited: true, image_count: '2', time_count: '0' },
  { slug: '甘草', name: '甘草', bu: '山草部上', juan: 8, trihe: '地', edited: false, image_count: '1', time_count: '0' },
  { slug: '流水', name: '流水', bu: '水部', juan: 20, trihe: null, edited: false, image_count: '2', time_count: '0' },
]

function freshState(): Record<string, FakeImage[]> {
  return {
    // 黄耆：横图 3:2 + 竖图 3:4
    黄耆: [
      { filename: 'a.png', caption: '药材', rgb: [255, 0, 0], w: 600, h: 400 },
      { filename: 'b.png', caption: '原植物', rgb: [0, 255, 0], w: 450, h: 600 },
    ],
    // 甘草：方图 1:1
    甘草: [{ filename: 'g.png', caption: '甘草图', rgb: [0, 0, 255], w: 300, h: 300 }],
    流水: [
      { filename: 'red.png', caption: 'red', rgb: [255, 0, 0], w: 600, h: 400 },
      { filename: 'blue.png', caption: 'blue', rgb: [0, 0, 255], w: 400, h: 300 },
    ],
  }
}

const metaOf = (imgs: FakeImage[]) =>
  imgs.map((im, i) => ({
    idx: i,
    filename: im.filename,
    mime: 'image/png',
    bytes: im.w * im.h * 3,
    caption: im.caption,
  }))

const detailOf = (slug: string, imgs: FakeImage[]) => ({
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
    xingqing_text: `${slug}内容`,
    updated_at: new Date().toISOString(),
  },
  times: [],
  images: metaOf(imgs),
})

async function mockApi(page: Page) {
  const state = freshState()
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const pathname = decodeURIComponent(new URL(req.url()).pathname)
    const at = pathname.indexOf('/api')
    if (at < 0) return route.fulfill({ status: 404, json: { error: 'no api' } })
    const parts = pathname.slice(at + 1).split('/').filter(Boolean) // ['api','herbs',slug,...]
    const method = req.method()
    const authorized = req.headers().authorization === `Bearer ${PASS}`

    if (parts[0] !== 'api') return route.fulfill({ status: 404, json: { error: 'no api' } })

    if (parts[1] === 'herbs' && parts.length === 2) {
      if (method !== 'GET') return route.fulfill({ status: 404, json: { error: 'not found' } })
      return route.fulfill({ json: { herbs: CATALOG } })
    }

    const slug = parts[2]!
    const imgs = state[slug]
    if (!imgs) return route.fulfill({ status: 404, json: { error: 'not found' } })

    // 单条详情
    if (parts.length === 3) {
      if (method === 'GET') return route.fulfill({ json: detailOf(slug, imgs) })
      if (method === 'PUT') {
        if (!authorized) return route.fulfill({ status: 401, json: { error: '口令缺失或不正确' } })
        return route.fulfill({ json: { ok: true, savedAt: new Date().toISOString() } })
      }
      return route.fulfill({ status: 404, json: { error: 'not found' } })
    }

    // 图片集合 / 单图
    if (parts[3] !== 'images') return route.fulfill({ status: 404, json: { error: 'not found' } })

    if (parts.length === 4 && method === 'POST') {
      if (!authorized) return route.fulfill({ status: 401, json: { error: '口令缺失或不正确' } })
      return route.fulfill({ json: { ok: true, images: metaOf(imgs) } })
    }

    const idx = Number(parts[4])
    if (!Number.isInteger(idx) || idx < 0 || idx >= imgs.length) {
      return route.fulfill({ status: 404, json: { error: 'image not found' } })
    }

    if (method === 'GET') {
      // 与线上一致：位置编号 URL + 短缓存，正是「删首图后缩略图还是旧图」的成因
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        headers: { 'Cache-Control': 'public, max-age=300' },
        body: pngSolid(...imgs[idx]!.rgb, imgs[idx]!.w, imgs[idx]!.h),
      })
    }
    if (!authorized) return route.fulfill({ status: 401, json: { error: '口令缺失或不正确' } })
    if (method === 'DELETE') {
      imgs.splice(idx, 1)
      return route.fulfill({ json: { ok: true } })
    }
    if (method === 'PATCH') {
      const { caption } = req.postDataJSON() as { caption: string }
      imgs[idx]!.caption = caption
      return route.fulfill({ json: { ok: true } })
    }
    return route.fulfill({ status: 404, json: { error: 'not found' } })
  })
}

/** 从页面里读某个 <img> 左上角像素（真像素校验缓存是否被打穿） */
function imgPixel(page: Page, selector: string): Promise<number[]> {
  return page.evaluate(async (sel) => {
    const el = document.querySelector(sel)
    if (!(el instanceof HTMLImageElement)) throw new Error(`找不到图片 ${sel}`)
    const img = new Image()
    img.src = el.currentSrc || el.src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas 不可用')
    ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2], d[3]]
  }, selector)
}

/** 侧栏里搜索并点选一味药（侧栏需要处于展开态） */
async function pickFromSidebar(page: Page, name: string) {
  await page.locator('.hcn-input').fill(name)
  await page.locator('.hcn-result').first().click()
}

/** 在顶栏输入编辑口令（写操作都要口令，与线上一致） */
async function enterPasscode(page: Page) {
  await page.locator('.save-area > .save-btn').click()
  await page.locator('.passcode').fill(PASS)
  await page.locator('.passcode + .save-btn').click()
  await expect(page.locator('.passcode')).toHaveCount(0)
}

/* ── 问题 7 · 窄屏布局 ─────────────────────────────────────────── */

for (const width of [320, 360, 390, 414, 430]) {
  test(`问题7 · ${width}px 无横向溢出，顶栏不竖排，保存按钮在视口内`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await mockApi(page)
    await page.goto(PAGE_PATH)
    await expect(page.locator('.count')).toBeVisible()

    // 选一味药：选药后的布局同样不能溢出，保存按钮也要真的可用
    const picker = page.locator('.herb-picker input')
    await picker.fill('黄耆')
    await picker.press('Tab') // 失焦触发 change → 选中
    await expect(page.locator('.hg-thumb')).toHaveCount(2)

    const stage = await page.locator('.stage').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }))
    expect(stage.scrollWidth, `.stage 横向溢出（${stage.scrollWidth} > ${stage.clientWidth}）`).toBeLessThanOrEqual(
      stage.clientWidth,
    )

    const doc = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(doc.scrollWidth, '整页横向溢出').toBeLessThanOrEqual(doc.innerWidth)

    // 标题与匹配计数保持单行（旧版被挤成竖排）
    const h1 = await page.locator('.topbar h1').boundingBox()
    expect(h1!.height, '顶栏标题竖排了').toBeLessThan(34)
    const count = await page.locator('.count').boundingBox()
    expect(count!.height, '匹配计数竖排了').toBeLessThan(34)

    // 保存按钮完整落在视口里、可点
    const save = await page.locator('.save-area > .save-btn').boundingBox()
    expect(save, '保存按钮不可见').not.toBeNull()
    expect(save!.x, '保存按钮左边缘出屏').toBeGreaterThanOrEqual(0)
    expect(save!.x + save!.width, '保存按钮右边缘出屏').toBeLessThanOrEqual(width)
    // 顶部大图舞台也不能横向溢出
    const hero = await page.locator('.hg-stage').boundingBox()
    expect(hero, '大图舞台应可见').not.toBeNull()
    expect(hero!.x).toBeGreaterThanOrEqual(0)
    expect(hero!.x + hero!.width).toBeLessThanOrEqual(width)
    await expect(page.locator('.save-area > .save-btn')).toBeEnabled()
    await page.locator('.save-area > .save-btn').click()
    await expect(page.locator('.passcode')).toBeVisible()
    // 口令框也在视口内（窄屏时保存区自己换行，不许被推出屏幕）
    const pass = await page.locator('.passcode').boundingBox()
    expect(pass!.x, '口令框左边缘出屏').toBeGreaterThanOrEqual(0)
    expect(pass!.x + pass!.width, '口令框右边缘出屏').toBeLessThanOrEqual(width)
  })
}

/* ── 问题 8 · 桌面侧栏遮挡 ─────────────────────────────────────── */

test('问题8 · 选药后侧栏自动收起，首图 × 不被侧栏拦截', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockApi(page)
  await page.addInitScript(() => {
    window.localStorage.setItem('yisiguan:sidebar:expanded', JSON.stringify({ v: 2, expanded: true }))
  })
  await page.goto(PAGE_PATH)

  await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--collapsed/)
  await pickFromSidebar(page, '流水')

  // 选药后侧栏收起（qa 报告：展开时压住气/味盘与图组）
  await expect(page.locator('.sidebar')).toHaveClass(/sidebar--collapsed/)
  await expect(page.locator('.hg-thumb')).toHaveCount(2)
  await enterPasscode(page)

  // 滚到图组，直接点第一张的 ×：若仍被侧栏拦截，Playwright 会报 intercepts pointer events
  await page.locator('.hg-strip').first().scrollIntoViewIfNeeded()
  await page.locator('[data-gallery-del="0"]').click()
  await expect(page.locator('.hg-thumb')).toHaveCount(1)
  // 删后补位成为当前大图，大图下方唯一图注输入框跟着变成 blue
  await expect(page.locator('.hg-cap-edit')).toHaveValue('blue')
})

/* ── 问题 4 · 删首图后的缓存 ───────────────────────────────────── */

test('问题4 · 删首图后缩略图与放大层都是补位后的新图（不命中旧图缓存）', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockApi(page)
  await page.addInitScript(() => {
    window.localStorage.setItem('yisiguan:sidebar:expanded', JSON.stringify({ v: 2, expanded: true }))
  })
  await page.goto(PAGE_PATH)
  await pickFromSidebar(page, '流水')

  await expect(page.locator('.hg-thumb')).toHaveCount(2)
  await page.locator('.hg-strip').first().scrollIntoViewIfNeeded()
  await expect(page.locator('.hg-thumb img').first()).toHaveAttribute('src', /images\/0$/)
  expect(await imgPixel(page, '.hg-thumb img')).toEqual([255, 0, 0, 255])
  await enterPasscode(page)

  await page.locator('[data-gallery-del="0"]').click()
  await expect(page.locator('.hg-thumb')).toHaveCount(1)

  // 位置编号前移：URL 必须带版本号（否则命中 /images/0 的 300s 旧缓存）
  await expect(page.locator('.hg-thumb img').first()).toHaveAttribute('src', /images\/0\?v=\d+$/)
  await expect(page.locator('.hg-main img')).toHaveAttribute('src', /images\/0\?v=\d+$/)
  expect(await imgPixel(page, '.hg-thumb img'), '缩略图仍是被删的红图').toEqual([0, 0, 255, 255])
  expect(await imgPixel(page, '.hg-main img'), '顶部大图仍是被删的红图').toEqual([0, 0, 255, 255])

  // 放大层同样是新图（点大图打开）
  await page.locator('.hg-main').click()
  await expect(page.locator('.hg-lightbox img')).toBeVisible()
  expect(await imgPixel(page, '.hg-lightbox img')).toEqual([0, 0, 255, 255])
})

/* ── 问题 6 · 错误可见 ─────────────────────────────────────────── */
test('问题6 · 输错口令时画面上有可见提示（不只 sr-only）', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockApi(page)
  await page.addInitScript(() => {
    window.localStorage.setItem('yisiguan:sidebar:expanded', JSON.stringify({ v: 2, expanded: true }))
  })
  await page.goto(PAGE_PATH)
  await pickFromSidebar(page, '黄耆')

  await page.locator('.save-area > .save-btn').click()
  await page.locator('.passcode').fill('wrong-code')
  await page.locator('.passcode + .save-btn').click()

  const notice = page.locator('.notice')
  await expect(notice).toBeVisible()
  await expect(notice).toContainText('口令不正确')
  await expect(page.locator('.passcode-error')).toBeVisible()
  // 可见状态条不能是给读屏用的隐藏样式
  const cls = await notice.getAttribute('class')
  expect(cls).not.toContain('sr-only')
})

/* ── 新需求 · 药材图置顶 + 居中限宽两列轮播 + 响应式 ─────────── */

/** 量一个元素在页面坐标系里的矩形（避开视口外的 getBoundingClientRect 歧义） */
function pageRect(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return null
    const b = el.getBoundingClientRect()
    return {
      top: b.top + window.scrollY,
      bottom: b.bottom + window.scrollY,
      left: b.left + window.scrollX,
      right: b.right + window.scrollX,
      width: b.width,
      height: b.height,
    }
  }, selector)
}

/** 量 SVG 内真实绘制元素的联合包围盒（屏幕坐标）：用来比较盘与盘之间的视觉留白 */
function paintedExtent(page: Page, selector: string) {
  return page.evaluate((sel) => {
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    for (const svg of document.querySelectorAll<SVGSVGElement>(sel)) {
      for (const el of svg.querySelectorAll('path, circle, text, line, rect, polygon')) {
        if (el.closest('defs')) continue
        const b = el.getBoundingClientRect()
        if (b.width === 0 && b.height === 0) continue
        left = Math.min(left, b.left)
        right = Math.max(right, b.right)
        top = Math.min(top, b.top)
        bottom = Math.max(bottom, b.bottom)
      }
    }
    return { left, right, top, bottom, width: right - left, height: bottom - top }
  }, selector)
}

test('新需求 · 1440 布局两列 / 1040 容器 / 比例自适应 / 大图 · 缩略图 · 图注 · 删除联动', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' }) // 关掉自动轮播，保证交互断言确定性
  await mockApi(page)
  await page.addInitScript(() => {
    window.localStorage.setItem('yisiguan:sidebar:expanded', JSON.stringify({ v: 2, expanded: true }))
  })
  await page.goto(PAGE_PATH)
  await pickFromSidebar(page, '黄耆')
  await expect(page.locator('.hg-thumb')).toHaveCount(2)
  await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '1.5000')
  await enterPasscode(page)

  // 位置：药材图在顶栏后、三盘前；本草内容在底部单独一块
  const gallery = (await pageRect(page, '.herb-gallery'))!
  const frame = (await pageRect(page, '.hg-frame'))!
  const img = (await pageRect(page, '.hg-main img'))!
  const rail = (await pageRect(page, '.hg-rail'))!
  const main = (await pageRect(page, '.main'))!
  const dims = (await pageRect(page, '.card--dims'))!
  const note = (await pageRect(page, '.note-wrap'))!
  expect(gallery.top, '药材图应在三盘上方').toBeLessThan(main.top)
  expect(note.top, '本草内容应在三盘下方').toBeGreaterThan(main.bottom - 1)
  // 色形质地：三盘之后、本草内容之前，宽度与 1040 容器（药材图）对齐
  expect(dims.top).toBeGreaterThan(main.bottom - 1)
  expect(dims.bottom).toBeLessThanOrEqual(note.top + 1)
  expect(Math.abs(dims.width - gallery.width), '色形质地区块应与 1040 容器对齐').toBeLessThan(2)

  // 1040px 居中容器；3:2 媒体框 = 高 324 × 1.5 = 486，主图可见宽 ≥480，画面铺满框（≥85%）
  expect(gallery.width, '桌面 .herb-gallery 应限宽 1040px').toBeGreaterThan(1038)
  expect(gallery.width).toBeLessThan(1042)
  expect(frame.height, '1440×900 框高 = clamp(260px,36vh,380px) ≈ 324').toBeGreaterThan(321)
  expect(frame.height).toBeLessThan(327)
  expect(frame.width / frame.height).toBeGreaterThan(1.47)
  expect(frame.width / frame.height).toBeLessThan(1.53)
  expect(img.width, '3:2 主图可见宽应 ≥480').toBeGreaterThanOrEqual(480)
  const fillRatio = (img.width * img.height) / (frame.width * frame.height)
  expect(fillRatio, '图片/媒体框面积 ≥85%').toBeGreaterThanOrEqual(0.85)

  // 右信息栏 232px：计数 / 图注 / 2 列缩略图竖列；计数胶囊 11px、箭头 40px、删除 28px
  expect(Math.abs(rail.width - 232)).toBeLessThan(2)
  expect(rail.left).toBeGreaterThan(frame.right)
  const styles = await page.evaluate(() => {
    const cs = (sel: string, prop: string) => {
      const el = document.querySelector(sel) as HTMLElement | null
      return el ? getComputedStyle(el).getPropertyValue(prop) : ''
    }
    const rect = (sel: string) => {
      const el = document.querySelector(sel) as HTMLElement
      const b = el.getBoundingClientRect()
      return { w: b.width, h: b.height, top: b.top, left: b.left }
    }
    return {
      counterFont: cs('.hg-rail .hg-counter', 'font-size'),
      topbarH: rect('.topbar').h,
      pickerH: cs('.herb-picker input', 'height'),
      pickerR: cs('.herb-picker input', 'border-radius'),
      saveH: cs('.save-btn', 'height'),
      saveR: cs('.save-btn', 'border-radius'),
      arrow: rect('.hg-stage-prev'),
      arrowNext: rect('.hg-stage-next'),
      del: rect('[data-gallery-del="0"]'),
      thumb0: rect('.hg-thumb'),
      thumb1: document.querySelectorAll('.hg-thumb').length > 1 ? rect('.hg-thumb:nth-child(1)') : null,
      thumbs: [...document.querySelectorAll('.hg-thumb')].map((el) => {
        const b = el.getBoundingClientRect()
        return { w: b.width, h: b.height, top: b.top, left: b.left }
      }),
      dimsBorderTop: cs('.card--dims', 'border-top-style'),
      dimsBorderWidth: cs('.card--dims', 'border-top-width'),
      dimsRadius: cs('.card--dims', 'border-radius'),
      dimChipH: cs('.dim-chip', 'height'),
      dimGroups: [...document.querySelectorAll('.dim-group')].map((el) => {
        const b = el.getBoundingClientRect()
        return { top: b.top, left: b.left, w: b.width, h: b.height }
      }),
      dimChips: [...document.querySelectorAll('.dim-chip')].map((el) => {
        const b = el.getBoundingClientRect()
        return { top: b.top, left: b.left, h: b.height }
      }),
      dimInput: rect('.dim-input'),
      mainSideCount: document.querySelectorAll('.main .side').length,
      mainSmallCards: document.querySelectorAll('.main .col-left > .card--small').length,
      hintDisplay: cs('.hg-hint', 'display'),
      headingText: document.querySelector('.hg-head')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      counterInRail: !!document.querySelector('.hg-rail .hg-counter'),
    }
  })
  expect(styles.counterFont).toBe('11px')
  expect(styles.counterInRail).toBe(true)
  expect(styles.topbarH).toBeGreaterThan(54)
  expect(styles.topbarH).toBeLessThan(58)
  expect(styles.pickerH).toBe('32px')
  expect(styles.pickerR).toBe('8px')
  expect(styles.saveH).toBe('32px')
  expect(styles.saveR).toBe('8px')
  expect(styles.arrow.w).toBe(40)
  expect(styles.arrow.h).toBe(40)
  expect(styles.arrowNext.w).toBe(40)
  expect(styles.del.w).toBeGreaterThanOrEqual(28)
  expect(styles.del.h).toBeGreaterThanOrEqual(28)
  expect(styles.thumbs).toHaveLength(2)
  expect(styles.thumbs[0]!.w).toBe(96)
  expect(styles.thumbs[0]!.h).toBe(68)
  // 桌面 2 列缩略图竖列：前两张同排、左右并排
  expect(Math.abs(styles.thumbs[0]!.top - styles.thumbs[1]!.top)).toBeLessThan(1)
  expect(styles.thumbs[1]!.left).toBeGreaterThan(styles.thumbs[0]!.left)
  expect(styles.dimsBorderTop).toBe('solid')
  expect(styles.dimsBorderWidth).toBe('1px')
  expect(styles.dimsRadius).toBe('12px')
  expect(styles.dimChipH).toBe('28px')
  // 色形质地：4 组（色 / 形 / 质 / 地）桌面同一行；18 chips + 地输入框
  expect(styles.dimGroups).toHaveLength(4)
  expect(styles.dimChips).toHaveLength(18)
  expect(Math.abs(styles.dimGroups[0]!.top - styles.dimGroups[3]!.top), '桌面四组同一行').toBeLessThan(1)
  expect(styles.dimInput.h).toBeGreaterThanOrEqual(28)
  expect(Math.abs(styles.dimInput.top + styles.dimInput.h / 2 - (styles.dimGroups[0]!.top + styles.dimGroups[0]!.h / 2))).toBeLessThan(3)
  expect(styles.dimChips.every((c) => Math.abs(c.h - 28) < 0.5)).toBe(true)
  // 气 / 味两盘去掉右侧文字栏，盘面独占卡片
  expect(styles.mainSideCount).toBe(0)
  expect(styles.mainSmallCards).toBe(2)
  expect(styles.hintDisplay).not.toBe('none')
  expect(styles.headingText).toContain('药材图')
  expect(styles.headingText).toContain('黄耆')
  expect(styles.headingText).toContain('2 张')

  // 1440×900 首屏：轮播 + 气盘主体同屏可见
  const qiDial = (await pageRect(page, '.card--small .dial svg'))!
  expect(qiDial.top).toBeGreaterThanOrEqual(0)
  expect(qiDial.top + qiDial.height, '1440×900 首屏应能看到气盘主体').toBeLessThanOrEqual(900)

  // 时盘：标题 / 说明行已删，直接从盘面开始（控件仍在）；盘面不缩小不裁切
  await expect(page.locator('.card--time .card-head')).toHaveCount(0)
  await expect(page.locator('#shi-title')).toHaveCount(0)
  await expect(page.locator('.card--time')).toHaveAttribute('aria-label', /二十四节气与月建/)
  const timeText = await page.locator('.card--time').innerText()
  expect(timeText).not.toContain('二十四节气与月建')
  expect(timeText).not.toContain('相邻两条按编号顺时针高亮区间')
  expect(timeText).not.toContain('可带标签')
  await expect(page.locator('.card--time [data-term]')).toHaveCount(24)
  const leftExtent = await paintedExtent(page, '.col-left .dial svg')
  const timeExtent = await paintedExtent(page, '.card--time .dial svg')
  const visualGap = timeExtent.left - leftExtent.right
  expect(visualGap, `1440 左列与时盘视觉留白应在 24–40px（实测 ${visualGap.toFixed(1)}）`).toBeGreaterThanOrEqual(24)
  expect(visualGap, `1440 左列与时盘视觉留白应在 24–40px（实测 ${visualGap.toFixed(1)}）`).toBeLessThanOrEqual(40)
  const timeSvgBox = (await pageRect(page, '.card--time .dial svg'))!
  expect(timeSvgBox.width, '时盘 SVG 不缩小').toBeGreaterThan(650)
  expect(timeSvgBox.height, '时盘 SVG 不缩小').toBeGreaterThan(700)
  expect(timeExtent.width, '时盘主体保持大尺寸').toBeGreaterThan(560)
  expect(timeExtent.left).toBeGreaterThanOrEqual(timeSvgBox.left - 1)
  expect(timeExtent.right).toBeLessThanOrEqual(timeSvgBox.right + 1)
  expect(timeExtent.left).toBeGreaterThanOrEqual(0)
  expect(timeExtent.right).toBeLessThanOrEqual(1440)

  // 气 / 味盘右侧扇区仍可点选（时盘向左收不遮挡左列交互）
  const qiCool = page.locator('[data-qi="凉"]')
  await qiCool.click()
  await expect(qiCool).toHaveAttribute('aria-pressed', 'true')
  await qiCool.click()
  await expect(qiCool).toHaveAttribute('aria-pressed', 'false')
  const weiPungent = page.locator('[data-wei="辛"]')
  await weiPungent.click()
  await expect(weiPungent).toHaveAttribute('aria-pressed', 'true')
  await weiPungent.click()
  await expect(weiPungent).toHaveAttribute('aria-pressed', 'false')

  // 大图默认激活第一张，计数 01/02
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/0$/)
  await expect(page.locator('.hg-counter')).toHaveText('01/02')

  // 切到第二张（竖图 3:4）→ 比例 0.75，框随图变窄不变形
  await page.locator('.hg-thumb').nth(1).click()
  await expect(page.locator('.hg-counter')).toHaveText('02/02')
  await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '0.7500')
  const frame34 = (await pageRect(page, '.hg-frame'))!
  expect(frame34.width / frame34.height).toBeGreaterThan(0.72)
  expect(frame34.width / frame34.height).toBeLessThan(0.78)
  expect(frame34.height).toBeGreaterThan(321)
  expect(frame34.height).toBeLessThan(327)
  await expect(page.locator('.hg-lightbox')).toHaveCount(0)

  // 切回横图并打开放大层（点大图）→ Esc 关闭
  await page.locator('.hg-thumb').nth(0).click()
  await expect(page.locator('.hg-counter')).toHaveText('01/02')
  await page.locator('.hg-main').click()
  await expect(page.locator('.hg-lightbox img')).toBeVisible()
  await expect(page.locator('.hg-lightbox figcaption')).toContainText('1 / 2')
  await page.keyboard.press('Escape')
  await expect(page.locator('.hg-lightbox')).toHaveCount(0)

  // 图注只有一份（信息栏）：清空发 PATCH，placeholder 用文件名兜底
  await expect(page.locator('.hg-cap-edit')).toHaveCount(1)
  await expect(page.locator('.hg-cap-edit')).toHaveValue('药材')
  await page.locator('.hg-cap-edit').fill('')
  await page.locator('.hg-cap-edit').blur()
  await expect(page.locator('.hg-cap-edit')).toHaveValue('')
  await expect(page.locator('.hg-cap-edit')).toHaveAttribute('placeholder', 'a.png')
  await page.locator('.hg-main').click()
  await expect(page.locator('.hg-lightbox figcaption')).toContainText('a.png')
  await page.keyboard.press('Escape')
  await expect(page.locator('.hg-lightbox')).toHaveCount(0)

  // 删掉当前激活的末尾图 → 激活索引收敛到新的最后一张
  await page.locator('.hg-thumb').nth(1).click()
  await expect(page.locator('.hg-counter')).toHaveText('02/02')
  await page.locator('[data-gallery-del="1"]').click()
  await expect(page.locator('.hg-thumb')).toHaveCount(1)
  await expect(page.locator('.hg-counter')).toHaveText('01/01')
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/0\?v=\d+$/)
})

test('新需求 · 多图约 4.5s 自动轮播（换图同步比例），悬停舞台暂停，成功状态 3s 自动隐', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockApi(page)
  await page.addInitScript(() => {
    window.localStorage.setItem('yisiguan:sidebar:expanded', JSON.stringify({ v: 2, expanded: true }))
  })
  await page.goto(PAGE_PATH)
  await pickFromSidebar(page, '黄耆')
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/0$/)
  await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '1.5000')
  await expect(page.locator('.notice')).toContainText('已加载 黄耆')

  // 约 4.5s 自动轮到第二张（竖图 3:4），比例跟着变 0.75
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/1$/, { timeout: 7000 })
  await expect(page.locator('.hg-counter')).toHaveText('02/02')
  await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '0.7500')
  // 成功 / 信息状态 3s 后自动隐
  await expect(page.locator('.notice')).toHaveText('')

  // 悬停舞台暂停轮动；手动上一张后停住不动
  await page.locator('.hg-stage').hover()
  await page.locator('.hg-stage-prev').click()
  await expect(page.locator('.hg-counter')).toHaveText('01/02')
  // eslint-disable-next-line playwright/no-wait-for-timeout -- 验证悬停期间超过一个轮播周期也不会自动换图
  await page.waitForTimeout(4700)
  await expect(page.locator('.hg-counter')).toHaveText('01/02')
})

test('新需求 · 方图 1:1 比例兜底（甘草）', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockApi(page)
  await page.goto(PAGE_PATH)
  const picker = page.locator('.herb-picker input')
  await picker.fill('甘草')
  await picker.press('Tab')
  await expect(page.locator('.hg-thumb')).toHaveCount(1)
  await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '1.0000')
  const frame = (await pageRect(page, '.hg-frame'))!
  expect(frame.width).toBeGreaterThan(321)
  expect(frame.width).toBeLessThan(327)
  expect(frame.height).toBeGreaterThan(321)
  expect(frame.height).toBeLessThan(327)
})

const RESPONSIVE_CASES = [
  {
    name: '1024×768',
    width: 1024,
    height: 768,
    container: 1024 - 48,
    frameH: 768 * 0.36,
    frameW: 768 * 0.36 * 1.5,
    thumbsW: 96,
    thumbsH: 68,
    stacked: false,
    hintDisplay: 'block',
    counterInRail: true,
    counterInStage: false,
  },
  {
    name: '768×1024',
    width: 768,
    height: 1024,
    container: 768 - 48,
    frameH: 280,
    frameW: 420,
    thumbsW: 80,
    thumbsH: 56,
    stacked: true,
    hintDisplay: 'none',
    counterInRail: false,
    counterInStage: true,
  },
  {
    name: '390×844',
    width: 390,
    height: 844,
    container: 390 - 24,
    frameH: Math.min(390 * 0.62, 250),
    frameW: Math.min(390 * 0.62, 250) * 1.5,
    thumbsW: 64,
    thumbsH: 48,
    stacked: true,
    hintDisplay: 'none',
    counterInRail: false,
    counterInStage: true,
  },
] as const

for (const c of RESPONSIVE_CASES) {
  test(`新需求 · ${c.name} 响应式容器 / 媒体框比例 / 布局与无横向溢出`, async ({ page }) => {
    await page.setViewportSize({ width: c.width, height: c.height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page)
    await page.goto(PAGE_PATH)
    const picker = page.locator('.herb-picker input')
    await picker.fill('黄耆')
    await picker.press('Tab')
    await expect(page.locator('.hg-thumb')).toHaveCount(2)
    await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '1.5000')

    const stageMetrics = await page.locator('.stage').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }))
    expect(stageMetrics.scrollWidth).toBe(stageMetrics.clientWidth)
    const doc = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(doc.scrollWidth).toBeLessThanOrEqual(doc.innerWidth)

    const gallery = (await pageRect(page, '.herb-gallery'))!
    expect(gallery.width, `${c.name} 容器宽应约为 ${c.container}`).toBeGreaterThan(c.container - 3)
    expect(gallery.width).toBeLessThan(c.container + 3)

    const frame = (await pageRect(page, '.hg-frame'))!
    expect(frame.height, `${c.name} 框高`).toBeGreaterThan(c.frameH - 3)
    expect(frame.height).toBeLessThan(c.frameH + 3)
    expect(frame.width, `${c.name} 框宽 = 高 × 3:2`).toBeGreaterThan(c.frameW - 5)
    expect(frame.width).toBeLessThan(c.frameW + 5)
    expect(frame.left).toBeGreaterThanOrEqual(0)
    expect(frame.right).toBeLessThanOrEqual(c.width)

    const styles = await page.evaluate(() => {
      const rect = (sel: string) => {
        const el = document.querySelector(sel) as HTMLElement
        const b = el.getBoundingClientRect()
        return { w: b.width, h: b.height, top: b.top, left: b.left, bottom: b.bottom }
      }
      const thumbs = [...document.querySelectorAll('.hg-thumb')].map((el) => {
        const b = el.getBoundingClientRect()
        return { w: b.width, h: b.height, top: b.top, left: b.left }
      })
      const cs = (sel: string, prop: string) => {
        const el = document.querySelector(sel) as HTMLElement | null
        return el ? getComputedStyle(el).getPropertyValue(prop) : ''
      }
      const rail = document.querySelector('.hg-rail') as HTMLElement
      return {
        thumbs,
        headH: rect('.hg-head').h,
        hintDisplay: cs('.hg-hint', 'display'),
        counterInRail: !!document.querySelector('.hg-rail .hg-counter'),
        counterInStage: !!document.querySelector('.hg-stage .hg-counter'),
        railTop: rail.getBoundingClientRect().top,
        frameBottom: (document.querySelector('.hg-frame') as HTMLElement).getBoundingClientRect().bottom,
        sameThumbRow: Math.abs(thumbs[0]!.top - thumbs[1]!.top) < 1,
        secondThumbRightOfFirst: thumbs[1]!.left > thumbs[0]!.left,
        arrowW: rect('.hg-stage-prev').w,
        delW: rect('[data-gallery-del="0"]').w,
        dimsW: (document.querySelector('.card--dims') as HTMLElement).getBoundingClientRect().width,
        dimChipH: cs('.dim-chip', 'height'),
        dimChipCount: document.querySelectorAll('.dim-chip').length,
        mainSideCount: document.querySelectorAll('.main .side').length,
        timeHeaderCount: document.querySelectorAll('.card--time .card-head').length,
        timeTitleCount: document.querySelectorAll('#shi-title').length,
        timeSvg: rect('.card--time .dial svg'),
      }
    })
    expect(styles.thumbs).toHaveLength(2)
    expect(styles.thumbs[0]!.w).toBe(c.thumbsW)
    expect(styles.thumbs[0]!.h).toBe(c.thumbsH)
    expect(styles.headH, '标题合并一行（药名 / 张数 / 上传不换行）').toBeLessThan(42)
    expect(styles.railTop >= styles.frameBottom - 1, '上下布局时信息栏在媒体框下方；桌面与框并排').toBe(c.stacked)
    expect(styles.sameThumbRow).toBe(true)
    expect(styles.secondThumbRightOfFirst).toBe(true)
    expect(styles.counterInRail).toBe(c.counterInRail)
    expect(styles.counterInStage).toBe(c.counterInStage)
    expect(styles.hintDisplay).toBe(c.hintDisplay)
    expect(styles.arrowW).toBe(40)
    expect(styles.delW).toBeGreaterThanOrEqual(28)
    expect(Math.abs(styles.dimsW - c.container), `${c.name} 色形质地区块与容器对齐`).toBeLessThan(3)
    expect(styles.dimChipH).toBe('28px')
    expect(styles.dimChipCount).toBe(18)
    expect(styles.mainSideCount).toBe(0)
    expect(styles.timeHeaderCount).toBe(0)
    expect(styles.timeTitleCount).toBe(0)
    expect(styles.timeSvg.left).toBeGreaterThanOrEqual(0)
    expect(styles.timeSvg.left + styles.timeSvg.w).toBeLessThanOrEqual(c.width)
    expect(styles.timeSvg.w, '时盘 SVG 不被裁切').toBeGreaterThan(100)

    // 保存按钮在视口内可点（768 / 390 重点验收）
    const save = (await page.locator('.save-area > .save-btn').boundingBox())!
    expect(save.x).toBeGreaterThanOrEqual(0)
    expect(save.x + save.width).toBeLessThanOrEqual(c.width)
    await expect(page.locator('.save-area > .save-btn')).toBeEnabled()
  })
}

test('新需求 · 390×844 首屏：图区 / 图注可见，首盘不被底部把手遮挡', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockApi(page)
  await page.goto(PAGE_PATH)
  const picker = page.locator('.herb-picker input')
  await picker.fill('黄耆')
  await picker.press('Tab')
  await expect(page.locator('.hg-thumb')).toHaveCount(2)
  await expect(page.locator('.hg-frame')).toHaveAttribute('data-gallery-ratio', '1.5000')

  const frame = (await page.locator('.hg-frame').boundingBox())!
  expect(frame.y).toBeGreaterThanOrEqual(0)
  expect(frame.y + frame.height).toBeLessThanOrEqual(844)
  const caption = (await page.locator('.hg-cap-edit').boundingBox())!
  expect(caption.y).toBeGreaterThan(0)
  expect(caption.y + caption.height).toBeLessThan(844)

  const handle = (await page.locator('.handle--mobile').boundingBox())!
  const qiCard = (await page.locator('.card--small').first().boundingBox())!
  expect(qiCard.y + qiCard.height, '首盘不应被底部把手遮挡').toBeLessThanOrEqual(handle.y + 1)

  // 色形质地：390 紧凑排布（chips + 地输入框 ≤ 2 行），无横向溢出
  const dimInfo = await page.evaluate(() => {
    const top = (el: Element) => Math.round(el.getBoundingClientRect().top)
    const chips = [...document.querySelectorAll('.dim-chip')]
    const input = document.querySelector('.dim-input') as HTMLElement
    const rows = new Set([...chips.map(top), top(input)])
    const rect = (document.querySelector('.card--dims') as HTMLElement).getBoundingClientRect()
    return { rowCount: rows.size, chipCount: chips.length, left: rect.left, right: rect.right, width: rect.width }
  })
  expect(dimInfo.chipCount).toBe(18)
  expect(dimInfo.rowCount, '390 色形质地应紧凑排布在 ≤2 行内').toBeLessThanOrEqual(2)
  expect(dimInfo.left).toBeGreaterThanOrEqual(0)
  expect(dimInfo.right).toBeLessThanOrEqual(390)
  expect(Math.abs(dimInfo.width - 366)).toBeLessThan(2)
})
