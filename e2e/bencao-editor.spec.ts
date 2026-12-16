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

/* ── 1×1 PNG（红 / 蓝…）生成：用来做真实像素校验 ─────────────── */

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

function png1x1(r: number, g: number, b: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(1, 0) // width
  ihdr.writeUInt32BE(1, 4) // height
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: truecolor RGB
  const idat = deflateSync(Buffer.from([0, r, g, b])) // filter 0 + 1 pixel
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/* ── 假 API（内存态：删图 / 改图注会落到 state，读接口按 state 出） ── */

interface FakeImage {
  filename: string
  caption: string
  rgb: [number, number, number]
}

const CATALOG = [
  { slug: '黄耆', name: '黄耆', bu: '山草部上', juan: 8, trihe: '地', edited: true, image_count: '2', time_count: '0' },
  { slug: '甘草', name: '甘草', bu: '山草部上', juan: 8, trihe: '地', edited: false, image_count: '1', time_count: '0' },
  { slug: '流水', name: '流水', bu: '水部', juan: 20, trihe: null, edited: false, image_count: '2', time_count: '0' },
]

function freshState(): Record<string, FakeImage[]> {
  return {
    黄耆: [
      { filename: 'a.png', caption: '药材', rgb: [255, 0, 0] },
      { filename: 'b.png', caption: '原植物', rgb: [0, 255, 0] },
    ],
    甘草: [{ filename: 'g.png', caption: '甘草图', rgb: [0, 0, 255] }],
    流水: [
      { filename: 'red.png', caption: 'red', rgb: [255, 0, 0] },
      { filename: 'blue.png', caption: 'blue', rgb: [0, 0, 255] },
    ],
  }
}

const metaOf = (imgs: FakeImage[]) =>
  imgs.map((im, i) => ({
    idx: i,
    filename: im.filename,
    mime: 'image/png',
    bytes: png1x1(...im.rgb).length,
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
        body: png1x1(...imgs[idx]!.rgb),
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

/* ── 新需求 · 药材图置顶 + 大图轮播 ───────────────────────────── */

test('新需求 · 药材图在页面顶部全宽轮播，大图 / 缩略图 / 图注 / 删除联动', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockApi(page)
  await page.addInitScript(() => {
    window.localStorage.setItem('yisiguan:sidebar:expanded', JSON.stringify({ v: 2, expanded: true }))
  })
  await page.goto(PAGE_PATH)
  await pickFromSidebar(page, '黄耆')
  await expect(page.locator('.hg-thumb')).toHaveCount(2)
  await enterPasscode(page)

  // 位置：顶栏 / 状态条之后 → 药材图（全宽）→ 三盘 → 本草内容底部单独一块
  const box = await page.evaluate(() => {
    const r = (sel: string) => {
      const el = document.querySelector(sel) as HTMLElement
      const b = el.getBoundingClientRect()
      return { top: b.top + window.scrollY, bottom: b.bottom + window.scrollY, width: b.width }
    }
    return { gallery: r('.gallery-wrap'), stage: r('.hg-stage'), main: r('.main'), note: r('.note-wrap') }
  })
  expect(box.gallery.top, '药材图应在三盘上方').toBeLessThan(box.main.top)
  expect(box.note.top, '本草内容应在三盘下方').toBeGreaterThan(box.main.bottom - 1)
  expect(box.gallery.width, '药材图区应占满内容宽度').toBeGreaterThan(1200)
  expect(box.stage.width, '大图舞台应占满内容宽度').toBeGreaterThan(1200)

  // 大图默认激活第一张，计数 1 / 2
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/0$/)
  await expect(page.locator('.hg-counter')).toHaveText('1 / 2')

  // 约 4.5s 自动轮到下一张
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/1$/, { timeout: 7000 })
  await expect(page.locator('.hg-counter')).toHaveText('2 / 2')

  // 鼠标悬停在舞台上：暂停轮动；手动上一张回到第一张也不走
  await page.locator('.hg-stage').hover()
  await page.locator('.hg-stage-prev').click()
  await expect(page.locator('.hg-counter')).toHaveText('1 / 2')
  // eslint-disable-next-line playwright/no-wait-for-timeout -- 验证悬停期间超过一个轮播周期也不会自动换图
  await page.waitForTimeout(4700)
  await expect(page.locator('.hg-counter')).toHaveText('1 / 2')

  // 点大图打开原放大层；Esc 关闭
  await page.locator('.hg-main').click()
  await expect(page.locator('.hg-lightbox img')).toBeVisible()
  await expect(page.locator('.hg-lightbox figcaption')).toContainText('1 / 2')
  await page.keyboard.press('Escape')
  await expect(page.locator('.hg-lightbox')).toHaveCount(0)

  // 点缩略图切换当前大图（不打开放大层）
  await page.locator('.hg-thumb').nth(1).click()
  await expect(page.locator('.hg-counter')).toHaveText('2 / 2')
  await expect(page.locator('.hg-lightbox')).toHaveCount(0)
  await page.locator('.hg-thumb').nth(0).click()
  await expect(page.locator('.hg-counter')).toHaveText('1 / 2')

  // 图注只有大图下方一份；清空发 PATCH，placeholder 用文件名兜底
  await expect(page.locator('.hg-cap-edit')).toHaveCount(1)
  await expect(page.locator('.hg-cap-edit')).toHaveValue('药材')
  await page.locator('.hg-cap-edit').fill('')
  await page.locator('.hg-cap-edit').blur()
  await expect(page.locator('.hg-cap-edit')).toHaveValue('')
  await expect(page.locator('.hg-cap-edit')).toHaveAttribute('placeholder', 'a.png')
  await page.locator('.hg-main').hover()
  await page.locator('.hg-main').click()
  await expect(page.locator('.hg-lightbox figcaption')).toContainText('a.png')
  await page.keyboard.press('Escape')
  await expect(page.locator('.hg-lightbox')).toHaveCount(0)

  // 删掉当前激活的末尾图 → 激活索引收敛到新的最后一张
  await page.locator('.hg-thumb').nth(1).click()
  await expect(page.locator('.hg-counter')).toHaveText('2 / 2')
  await page.locator('[data-gallery-del="1"]').click()
  await expect(page.locator('.hg-thumb')).toHaveCount(1)
  await expect(page.locator('.hg-counter')).toHaveText('1 / 1')
  await expect(page.locator('.hg-main')).toHaveAttribute('data-gallery-active', /images\/0\?v=\d+$/)
})
