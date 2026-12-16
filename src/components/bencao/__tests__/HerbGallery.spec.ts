/**
 * 本草 · 药材图展示框自检
 *
 * 缩略图数量与图注、点击放大、左右切换（含回绕）、Esc / 遮罩关闭。
 * 放大层通过 Teleport 挂在 document.body，所以断言直接查 document.body。
 */
import { DOMWrapper, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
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

let wrappers: VueWrapper[] = []

function mountGallery(): VueWrapper {
  const w = mount(HerbGallery, { props: { groups: GROUPS } })
  wrappers.push(w)
  return w
}

const lbEl = (): HTMLElement | null => document.body.querySelector('.hg-lightbox')
const lb = (): DOMWrapper<Element> => new DOMWrapper(lbEl()!)

afterEach(() => {
  for (const w of wrappers) w.unmount()
  wrappers = []
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

describe('HerbGallery', () => {
  it('渲染缩略图条：每张一张按钮，带图注与放大提示', () => {
    const w = mountGallery()
    const thumbs = w.findAll('.hg-thumb')
    expect(thumbs).toHaveLength(3)
    expect(thumbs[0]!.text()).toContain('第一张')
    expect(thumbs[1]!.attributes('aria-label')).toContain('放大查看：第二张')
    expect(thumbs[0]!.find('img').attributes('src')).toContain('/bencao/images/a.png')
    expect(lbEl()).toBeNull()
  })

  it('点击缩略图放大：显示大图、图注与 1 / 3 计数', async () => {
    const w = mountGallery()
    await w.findAll('.hg-thumb')[1]!.trigger('click')
    expect(lbEl()).not.toBeNull()
    expect(lb().find('figure img').attributes('src')).toContain('/bencao/images/b.png')
    expect(lb().find('figcaption').text()).toContain('第二张')
    expect(lb().find('figcaption').text()).toContain('2 / 3')
    // 打开时锁页面滚动
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('下一张 / 上一张循环切换', async () => {
    const w = mountGallery()
    await w.findAll('.hg-thumb')[2]!.trigger('click')
    expect(lb().find('figcaption').text()).toContain('3 / 3')
    await lb().find('.hg-next').trigger('click')
    expect(lb().find('figcaption').text()).toContain('1 / 3')
    await lb().find('.hg-prev').trigger('click')
    expect(lb().find('figcaption').text()).toContain('3 / 3')
  })

  it('Esc / 关闭按钮 / 点遮罩都能关闭放大层，并还原滚动', async () => {
    const w = mountGallery()
    await w.findAll('.hg-thumb')[0]!.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(lbEl()).toBeNull()
    expect(document.body.style.overflow).toBe('')

    await w.findAll('.hg-thumb')[0]!.trigger('click')
    await lb().find('.hg-close').trigger('click')
    expect(lbEl()).toBeNull()

    await w.findAll('.hg-thumb')[0]!.trigger('click')
    await lb().trigger('click')
    expect(lbEl()).toBeNull()
  })

  it('方向键切换图片', async () => {
    const w = mountGallery()
    await w.findAll('.hg-thumb')[0]!.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await nextTick()
    expect(lb().find('figcaption').text()).toContain('2 / 3')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await nextTick()
    expect(lb().find('figcaption').text()).toContain('1 / 3')
  })
})
