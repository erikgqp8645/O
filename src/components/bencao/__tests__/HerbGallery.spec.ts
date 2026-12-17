/**
 * 本草 · 药材图展示框自检（大图轮播 + 缩略图条）
 *
 * 覆盖：默认激活第一张、大图点击开放大层、缩略图 / 舞台按钮切图、自动轮动与暂停
 * （悬停 / 焦点 / 放大层 / 减少动态效果 / 单张）、手动切图重置计时、删除后激活索引收敛、
 * 图注清空与兜底显示；放大层 ← → / Esc / 遮罩 / 锁滚动沿用旧行为。
 */
import { DOMWrapper, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import HerbGallery from '@/components/bencao/HerbGallery.vue'
import type { HerbImageGroup } from '@/data/bencao/images'

const GROUPS: readonly HerbImageGroup[] = [
  {
    slug: '测试药',
    name: '测试药',
    images: [
      { src: '/bencao/images/a.png', caption: '第一张', alt: '图一' },
      { src: '/bencao/images/b.png', caption: '第二张', alt: '图二' },
      { src: '/bencao/images/c.png', caption: '第三张', alt: '图三' },
    ],
  },
]

const ONE_IMAGE: readonly HerbImageGroup[] = [
  {
    slug: '单图药',
    name: '单图药',
    images: [{ src: '/bencao/images/only.png', caption: '只此一张', alt: '单图' }],
  },
]

const ROTATE_MS = 4500

let wrappers: VueWrapper[] = []

function mountGallery(props: Record<string, unknown> = {}): VueWrapper {
  const w = mount(HerbGallery, { props: { groups: GROUPS, ...props } })
  wrappers.push(w)
  return w
}

const lbEl = (): HTMLElement | null => document.body.querySelector('.hg-lightbox')
const lb = (): DOMWrapper<Element> => new DOMWrapper(lbEl()!)
const activeImgSrc = (w: VueWrapper) => w.get('.hg-main img').attributes('src')
const activeRaw = (w: VueWrapper) => w.get('.hg-main').attributes('data-gallery-active')
const counter = (w: VueWrapper) => w.get('.hg-counter').text()
const activeThumbIndexes = (w: VueWrapper) =>
  w
    .findAll('.hg-thumb')
    .map((t, i) => (t.classes().includes('is-active') ? i : -1))
    .filter((i) => i >= 0)

async function advance(ms: number) {
  vi.advanceTimersByTime(ms)
  await nextTick()
}

/** 模拟真实图片加载：给当前大图设 naturalWidth/Height 并触发 load，改写 --hg-ar */
async function loadNaturalSize(w: VueWrapper, width: number, height: number) {
  const img = w.get('.hg-main img').element as HTMLImageElement
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true })
  await w.get('.hg-main img').trigger('load')
}

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

const cloneGroups = (count: number): readonly HerbImageGroup[] => {
  const base = GROUPS[0]!
  return [{ ...base, images: base.images.slice(0, count) }]
}

afterEach(() => {
  for (const w of wrappers) w.unmount()
  wrappers = []
  document.body.innerHTML = ''
  document.body.style.overflow = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('HerbGallery · 大图舞台与缩略图条', () => {
  it('默认激活第一张：大图展示第一张、计数 1 / 3，缩略图条在其下方且只高亮第一张', () => {
    const w = mountGallery()
    expect(activeImgSrc(w)).toContain('/bencao/images/a.png')
    expect(activeRaw(w)).toBe('/bencao/images/a.png')
    expect(counter(w)).toBe('01/03')
    expect(activeThumbIndexes(w)).toEqual([0])

    const thumbs = w.findAll('.hg-thumb')
    expect(thumbs).toHaveLength(3)
    expect(thumbs[0]!.attributes('data-gallery-src')).toBe('/bencao/images/a.png')
    expect(thumbs[0]!.attributes('aria-pressed')).toBe('true')
    expect(thumbs[1]!.attributes('aria-pressed')).toBe('false')
    // 缩略图本身不再重复显示图注文字（图注合并到舞台下方一份）
    expect(thumbs[0]!.text()).toBe('')
    expect(thumbs[1]!.attributes('aria-label')).toContain('第二张')

    // 大图舞台在缩略图条之前
    const stage = w.get('.hg-stage').element
    const strip = w.get('.hg-strip').element
    expect(stage.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // 非编辑模式：大图下方一行图注文字，没有输入框也没有删除按钮
    expect(w.findAll('.hg-cap')).toHaveLength(1)
    expect(w.get('.hg-cap').text()).toBe('第一张')
    expect(w.find('.hg-cap-edit').exists()).toBe(false)
    expect(w.find('.hg-del').exists()).toBe(false)
    expect(lbEl()).toBeNull()
  })

  it('editable：保留上传按钮；图注只保留当前图一个输入框；每张缩略图带删除按钮', () => {
    const w = mountGallery({ editable: true })
    expect(w.find('.hg-upload').exists()).toBe(true)
    expect(w.findAll('.hg-cap-edit')).toHaveLength(1)
    expect((w.get('.hg-cap-edit').element as HTMLInputElement).value).toBe('第一张')
    expect(w.findAll('.hg-del')).toHaveLength(3)
    expect(w.findAll('.hg-del').map((b) => b.attributes('data-gallery-del'))).toEqual(['0', '1', '2'])

    // 上传 emit 文件
    const input = w.get('input.hg-file').element as HTMLInputElement
    const file = new File(['png'], 'x.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    w.get('input.hg-file').trigger('change')
    expect(w.emitted('upload')?.[0]?.[0]).toEqual([file])
  })

  it('单张图：不显示上一张 / 下一张按钮，计数 01/01', () => {
    const w = mountGallery({ groups: ONE_IMAGE })
    expect(counter(w)).toBe('01/01')
    expect(w.find('.hg-stage-prev').exists()).toBe(false)
    expect(w.find('.hg-stage-next').exists()).toBe(false)
  })

  it('标题合并一行「图 药材图 · 测试药 3 张」；桌面结构：左舞台 + 右信息栏（计数 / 图注 / 缩略图竖列）', () => {
    const w = mountGallery()
    const head = w.get('.hg-head')
    expect(head.text()).toContain('图')
    expect(head.text()).toContain('药材图')
    expect(head.text()).toContain('测试药')
    expect(head.text()).toContain('3 张')
    expect(head.find('.hg-name').exists()).toBe(true)
    expect(head.find('.hg-hint').exists()).toBe(true)
    expect(w.findAll('.hg-name'), '单组时药名只在标题行出现一次').toHaveLength(1)

    const body = w.get('.hg-body')
    expect(body.find('.hg-stage').exists()).toBe(true)
    const rail = w.get('.hg-rail')
    expect(rail.find('.hg-counter').text()).toBe('01/03')
    expect(rail.find('.hg-cap').text()).toBe('第一张')
    expect(rail.findAll('.hg-thumb')).toHaveLength(3)
    // 桌面计数在信息栏顶部，不是叠在舞台上
    expect(w.find('.hg-stage .hg-counter').exists()).toBe(false)
  })

  it('窄屏（≤899px）计数胶囊叠在媒体框左上角（不在信息栏）', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('899px'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    )
    const w = mountGallery()
    await nextTick()
    expect(w.find('.hg-stage .hg-counter').exists()).toBe(true)
    expect(w.find('.hg-rail .hg-counter').exists()).toBe(false)
    expect(counter(w)).toBe('01/03')
  })

  it('媒体框按原图比例自适应（3:2 / 3:4 / 1:1），未加载时按 4:3 兜底', async () => {
    const w = mountGallery()
    const ratio = () => w.get('.hg-frame').attributes('data-gallery-ratio')
    expect(ratio()).toBe('1.3333')
    expect(w.get('.hg-frame').attributes('style')).toContain('--hg-ar')

    await loadNaturalSize(w, 600, 400) // 3:2
    expect(ratio()).toBe('1.5000')

    await w.findAll('.hg-thumb')[1]!.trigger('click')
    expect(ratio(), '切换未加载的新图先用 4:3 兜底').toBe('1.3333')
    await loadNaturalSize(w, 450, 600) // 3:4
    expect(ratio()).toBe('0.7500')

    await w.findAll('.hg-thumb')[2]!.trigger('click')
    await loadNaturalSize(w, 300, 300) // 1:1
    expect(ratio()).toBe('1.0000')

    // 回到第一张：缓存过比例的图直接沿用
    await w.findAll('.hg-thumb')[0]!.trigger('click')
    expect(ratio()).toBe('1.5000')
  })

  it('缩略图图片 load 也记录比例：点缩略图切换时无需等新大图再量一次', async () => {
    const w = mountGallery()
    const thumbImg = w.findAll('.hg-thumb img')[1]!.element as HTMLImageElement
    Object.defineProperty(thumbImg, 'naturalWidth', { value: 300, configurable: true })
    Object.defineProperty(thumbImg, 'naturalHeight', { value: 400, configurable: true })
    await w.findAll('.hg-thumb img')[1]!.trigger('load')
    await w.findAll('.hg-thumb')[1]!.trigger('click')
    expect(w.get('.hg-frame').attributes('data-gallery-ratio')).toBe('0.7500')
  })

  it('空图组在 editable 时显示可上传提示', () => {
    const w = mountGallery({ groups: [{ slug: '空', name: '空', images: [] }], editable: true })
    expect(w.find('.hg-stage').exists()).toBe(false)
    expect(w.get('.hg-empty').text()).toContain('上传图片')
    expect(w.find('.hg-upload').exists()).toBe(true)
  })
})

describe('HerbGallery · 切图与放大层', () => {
  it('点缩略图把该张设为当前大图（不打开放大层），激活样式同步', async () => {
    const w = mountGallery()
    await w.findAll('.hg-thumb')[1]!.trigger('click')
    expect(activeImgSrc(w)).toContain('/bencao/images/b.png')
    expect(counter(w)).toBe('02/03')
    expect(activeThumbIndexes(w)).toEqual([1])
    expect(lbEl()).toBeNull()
  })

  it('舞台上一张 / 下一张按钮循环切图并更新计数', async () => {
    const w = mountGallery()
    await w.get('.hg-stage-next').trigger('click')
    expect(counter(w)).toBe('02/03')
    await w.get('.hg-stage-next').trigger('click')
    expect(counter(w)).toBe('03/03')
    await w.get('.hg-stage-next').trigger('click')
    expect(counter(w)).toBe('01/03')
    await w.get('.hg-stage-prev').trigger('click')
    expect(counter(w)).toBe('03/03')
    expect(activeImgSrc(w)).toContain('/bencao/images/c.png')
    expect(lbEl()).toBeNull()
  })

  it('点大图打开放大层：显示当前激活图、图注与 i / n，并锁页面滚动', async () => {
    const w = mountGallery()
    await w.findAll('.hg-thumb')[1]!.trigger('click')
    await w.get('.hg-main').trigger('click')
    expect(lbEl()).not.toBeNull()
    expect(lb().find('figure img').attributes('src')).toContain('/bencao/images/b.png')
    expect(lb().find('figcaption').text()).toContain('第二张')
    expect(lb().find('figcaption').text()).toContain('2 / 3')
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('放大层下一张 / 上一张循环切换，并同步舞台激活图', async () => {
    const w = mountGallery()
    await w.get('.hg-main').trigger('click')
    expect(lb().find('figcaption').text()).toContain('1 / 3')
    await lb().find('.hg-next').trigger('click')
    expect(lb().find('figcaption').text()).toContain('2 / 3')
    await lb().find('.hg-next').trigger('click')
    await lb().find('.hg-next').trigger('click')
    expect(lb().find('figcaption').text()).toContain('1 / 3')
    await lb().find('.hg-prev').trigger('click')
    expect(lb().find('figcaption').text()).toContain('3 / 3')
    expect(counter(w)).toBe('03/03')
    expect(activeImgSrc(w)).toContain('/bencao/images/c.png')
  })

  it('Esc / 关闭按钮 / 点遮罩都能关闭放大层，并还原滚动', async () => {
    const w = mountGallery()
    await w.get('.hg-main').trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(lbEl()).toBeNull()
    expect(document.body.style.overflow).toBe('')

    await w.get('.hg-main').trigger('click')
    await lb().find('.hg-close').trigger('click')
    expect(lbEl()).toBeNull()

    await w.get('.hg-main').trigger('click')
    await lb().trigger('click')
    expect(lbEl()).toBeNull()
  })

  it('放大层方向键切换图片', async () => {
    const w = mountGallery()
    await w.get('.hg-main').trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await nextTick()
    expect(lb().find('figcaption').text()).toContain('2 / 3')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await nextTick()
    expect(lb().find('figcaption').text()).toContain('1 / 3')
  })
})

describe('HerbGallery · 自动轮动', () => {
  it('多张图每 4.5 秒自动切下一张并循环；单张不轮动', async () => {
    vi.useFakeTimers()
    const w = mountGallery()
    expect(counter(w)).toBe('01/03')
    await advance(ROTATE_MS)
    expect(counter(w)).toBe('02/03')
    await advance(ROTATE_MS)
    expect(counter(w)).toBe('03/03')
    await advance(ROTATE_MS)
    expect(counter(w)).toBe('01/03')

    const one = mountGallery({ groups: ONE_IMAGE })
    await advance(ROTATE_MS * 3)
    expect(counter(one)).toBe('01/01')
    expect(activeImgSrc(one)).toContain('/bencao/images/only.png')
  })

  it('鼠标悬停在舞台上暂停轮动，移出后重新计时', async () => {
    vi.useFakeTimers()
    const w = mountGallery()
    await advance(2000)
    await w.get('.hg-stage').trigger('mouseenter')
    await advance(ROTATE_MS * 4)
    expect(counter(w)).toBe('01/03')

    await w.get('.hg-stage').trigger('mouseleave')
    await advance(ROTATE_MS - 1)
    expect(counter(w)).toBe('01/03')
    await advance(1)
    expect(counter(w)).toBe('02/03')
  })

  it('焦点在舞台内暂停轮动，焦点移出后恢复', async () => {
    vi.useFakeTimers()
    const w = mountGallery()
    await w.get('.hg-main').trigger('focusin')
    await advance(ROTATE_MS * 3)
    expect(counter(w)).toBe('01/03')

    await w.get('.hg-main').trigger('focusout')
    await advance(ROTATE_MS)
    expect(counter(w)).toBe('02/03')
  })

  it('放大层打开时暂停轮动，关闭后恢复', async () => {
    vi.useFakeTimers()
    const w = mountGallery()
    await advance(1500)
    await w.get('.hg-main').trigger('click')
    expect(lbEl()).not.toBeNull()
    await advance(ROTATE_MS * 4)
    expect(counter(w)).toBe('01/03')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(lbEl()).toBeNull()
    await advance(ROTATE_MS)
    expect(counter(w)).toBe('02/03')
  })

  it('手动点下一张 / 缩略图后重置计时（不按旧计时点提前切图）', async () => {
    vi.useFakeTimers()
    const w = mountGallery()
    await advance(3000)
    await w.get('.hg-stage-next').trigger('click')
    expect(counter(w)).toBe('02/03')
    await advance(3000) // 距最初已 6s，但手动切图后只过了 3s
    expect(counter(w)).toBe('02/03')
    await advance(1500)
    expect(counter(w)).toBe('03/03')

    // 点缩略图切回第一张，同样重置计时
    await advance(4000)
    await w.findAll('.hg-thumb')[0]!.trigger('click')
    expect(counter(w)).toBe('01/03')
    await advance(4000)
    expect(counter(w)).toBe('01/03')
    await advance(500)
    expect(counter(w)).toBe('02/03')
  })

  it('系统开启 prefers-reduced-motion: reduce 时不自动轮动', async () => {
    vi.useFakeTimers()
    stubMatchMedia(true)
    const w = mountGallery()
    await advance(ROTATE_MS * 5)
    expect(counter(w)).toBe('01/03')

    // 手动切图仍可用
    await w.get('.hg-stage-next').trigger('click')
    expect(counter(w)).toBe('02/03')
  })

  it('组件卸载时清理定时器', async () => {
    vi.useFakeTimers()
    const w = mountGallery()
    await advance(1000)
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    w.unmount()
    wrappers = wrappers.filter((x) => x !== w)
    expect(vi.getTimerCount()).toBe(0)
    await advance(ROTATE_MS * 2)
    // 卸载后没有报错，也没有残留定时器
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('HerbGallery · 删除与图注', () => {
  it('点缩略图上的删除按钮不会切换激活图或打开放大层，只 emit remove(gi, ii)', async () => {
    const w = mountGallery({ editable: true })
    await w.get('[data-gallery-del="2"]').trigger('click')
    expect(w.emitted('remove')?.[0]).toEqual([0, 2])
    expect(counter(w)).toBe('01/03')
    expect(activeImgSrc(w)).toContain('/bencao/images/a.png')
    expect(lbEl()).toBeNull()
  })

  it('删掉当前激活的末尾图 → 激活索引收敛到新的最后一张；删空 → 停止展示并回到 0', async () => {
    const w = mountGallery({ editable: true })
    await w.findAll('.hg-thumb')[2]!.trigger('click')
    expect(counter(w)).toBe('03/03')

    await w.get('[data-gallery-del="2"]').trigger('click')
    expect(w.emitted('remove')?.[0]).toEqual([0, 2])
    await w.setProps({ groups: cloneGroups(2) })
    await nextTick()
    expect(counter(w)).toBe('02/02')
    expect(activeRaw(w)).toBe('/bencao/images/b.png')
    expect(activeThumbIndexes(w)).toEqual([1])

    // 再删当前末尾 → 收敛到第一张
    await w.get('[data-gallery-del="1"]').trigger('click')
    await w.setProps({ groups: cloneGroups(1) })
    await nextTick()
    expect(counter(w)).toBe('01/01')
    expect(activeRaw(w)).toBe('/bencao/images/a.png')

    // 删空：舞台消失，不报错，激活索引回到 0
    await w.get('[data-gallery-del="0"]').trigger('click')
    await w.setProps({ groups: cloneGroups(0) })
    await nextTick()
    expect(w.find('.hg-stage').exists()).toBe(false)
    expect(w.findAll('.hg-thumb')).toHaveLength(0)
    expect(w.get('.hg-empty').text()).toContain('上传图片')

    // 再上传回来：从第一张重新开始
    await w.setProps({ groups: cloneGroups(2) })
    await nextTick()
    expect(counter(w)).toBe('01/02')
    expect(activeRaw(w)).toBe('/bencao/images/a.png')
  })

  it('删掉非末尾的当前图后激活索引仍在合法范围内', async () => {
    const w = mountGallery({ editable: true })
    await w.findAll('.hg-thumb')[1]!.trigger('click')
    expect(counter(w)).toBe('02/03')

    await w.get('[data-gallery-del="1"]').trigger('click')
    const base = GROUPS[0]!
    await w.setProps({
      groups: [{ ...base, images: [base.images[0]!, base.images[2]!] }],
    })
    await nextTick()
    // 原「第二张」位置现在由原第三张补上，计数合法
    expect(counter(w)).toBe('02/02')
    expect(activeRaw(w)).toBe('/bencao/images/c.png')
  })

  it('图注清空：允许 emit 空值，输入框保持空白不被回填旧图注', async () => {
    const w = mountGallery({ editable: true })
    const input = w.get('.hg-cap-edit')
    expect((input.element as HTMLInputElement).value).toBe('第一张')

    await input.setValue('')
    expect(w.emitted('caption')?.[0]).toEqual([0, 0, ''])
    expect((w.get('.hg-cap-edit').element as HTMLInputElement).value).toBe('')
  })

  it('图注改为新值：emit 新值；切换激活图后输入框跟着换成该图图注', async () => {
    const w = mountGallery({ editable: true })
    await w.get('.hg-cap-edit').setValue('改过的第一张')
    expect(w.emitted('caption')?.[0]).toEqual([0, 0, '改过的第一张'])

    await w.findAll('.hg-thumb')[2]!.trigger('click')
    expect(w.findAll('.hg-cap-edit')).toHaveLength(1)
    expect((w.get('.hg-cap-edit').element as HTMLInputElement).value).toBe('第三张')
    await w.get('.hg-cap-edit').setValue('')
    expect(w.emitted('caption')?.[1]).toEqual([0, 2, ''])
  })

  it('空图注用文件名 / 占位兜底（非编辑态文字与大图 aria-label、编辑态 placeholder）', async () => {
    const withFallback: readonly HerbImageGroup[] = [
      {
        slug: '空注药',
        name: '空注药',
        images: [
          { src: '/bencao/images/blank.png', caption: '', alt: '', fallbackCaption: 'blank.png' },
          { src: '/bencao/images/blank2.png', caption: '', alt: '' },
        ],
      },
    ]
    const readOnly = mountGallery({ groups: withFallback })
    expect(readOnly.get('.hg-cap').text()).toBe('blank.png')
    expect(readOnly.get('.hg-main').attributes('aria-label')).toContain('blank.png')
    await readOnly.get('.hg-main').trigger('click')
    expect(lb().find('figcaption').text()).toContain('blank.png')
    await lb().find('.hg-close').trigger('click')
    await readOnly.get('.hg-stage-next').trigger('click')
    expect(readOnly.get('.hg-cap').text()).toBe('（无图注）')

    const editable = mountGallery({ groups: withFallback, editable: true })
    expect(editable.get('.hg-cap-edit').attributes('placeholder')).toBe('blank.png')
    expect(editable.get('.hg-cap-edit').attributes('aria-label')).toContain('空')
    await editable.get('.hg-stage-next').trigger('click')
    expect(editable.get('.hg-cap-edit').attributes('placeholder')).toBe('图注（可留空）')
  })
})
