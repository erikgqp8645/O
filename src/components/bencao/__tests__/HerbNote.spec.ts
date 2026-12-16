/**
 * 本草 · 本草内容框自检（受控组件）
 *
 * 渲染、输入转发 v-model、外部回填、换药收起确认、二次确认清空、复制。
 * （2026-12-16 起不再写 localStorage —— 持久化交给父组件存 PostgreSQL。）
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import HerbNote from '@/components/bencao/HerbNote.vue'

const props = { slug: '黄耆', name: '黄芪', sourceName: '黄耆', modelValue: '' }

let wrappers: VueWrapper[] = []
function mountNote(modelValue = '', hint?: string): VueWrapper {
  const w = mount(HerbNote, { props: { ...props, modelValue, hint } })
  wrappers.push(w)
  return w
}

afterEach(() => {
  for (const w of wrappers) w.unmount()
  wrappers = []
})

describe('HerbNote', () => {
  it('渲染：标题、药名与底本名、空白编辑框', () => {
    const w = mountNote()
    expect(w.find('.hn-head').text()).toContain('本草内容')
    expect(w.find('.hn-head').text()).toContain('黄芪')
    expect(w.find('.hn-head').text()).toContain('底本作「黄耆」')
    const ta = w.get('textarea')
    expect(ta.attributes('placeholder')).toContain('手动输入本草内容')
    expect((ta.element as HTMLTextAreaElement).value).toBe('')
    expect(w.get('.hn-count').text()).toBe('0 字')
  })

  it('输入转发 update:modelValue，并显示字数', async () => {
    const w = mountNote()
    await w.get('textarea').setValue('黄芪，味甘，微温。\n补气固表。')
    expect(w.emitted('update:modelValue')?.at(-1)?.[0]).toBe('黄芪，味甘，微温。\n补气固表。')
    expect(w.get('.hn-count').text()).toBe('15 字')
  })

  it('外部回填 modelValue 更新文本框；本地继续输入不回跳', async () => {
    const w = mountNote()
    await w.get('textarea').setValue('本地在打字')
    await w.setProps({ modelValue: '服务器回填的权威值' })
    await nextTick()
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('服务器回填的权威值')

    await w.get('textarea').setValue('改')
    expect(w.emitted('update:modelValue')?.at(-1)?.[0]).toBe('改')
  })

  it('hint 来自父组件：有则显示，无则不显示', () => {
    const w1 = mountNote('', '已保存 · 12:00:00')
    expect(w1.get('.hn-hint').text()).toBe('已保存 · 12:00:00')
    const w2 = mountNote()
    expect(w2.find('.hn-hint').exists()).toBe(false)
  })

  it('清空需二次确认：取消保留，确认后清空并转发空值', async () => {
    const w = mountNote('本来写的内容')
    await w.findAll('.hn-btn').find((b) => b.text() === '清空')!.trigger('click')
    expect(w.find('.hn-confirm').text()).toBe('确认清空？')
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('本来写的内容')

    await w.findAll('.hn-btn').find((b) => b.text() === '取消')!.trigger('click')
    expect(w.find('.hn-confirm').exists()).toBe(false)
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('本来写的内容')

    await w.findAll('.hn-btn').find((b) => b.text() === '清空')!.trigger('click')
    await w.findAll('.hn-btn').find((b) => b.text() === '确认清空')!.trigger('click')
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('')
    expect(w.emitted('update:modelValue')?.at(-1)?.[0]).toBe('')
  })

  it('换药收起确认态（不清文本，回填由父组件做）', async () => {
    const w = mountNote('内容')
    await w.findAll('.hn-btn').find((b) => b.text() === '清空')!.trigger('click')
    await w.setProps({ slug: '甘草', name: '甘草', sourceName: undefined })
    expect(w.find('.hn-confirm').exists()).toBe(false)
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('内容')
  })

  it('复制按钮：空文本禁用', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    const w = mountNote('')
    expect((w.findAll('.hn-btn').find((b) => b.text() === '复制')!.element as HTMLButtonElement).disabled).toBe(true)

    await w.setProps({ modelValue: '有点内容' })
    await w.findAll('.hn-btn').find((b) => b.text() === '复制')!.trigger('click')
    expect(writeText).toHaveBeenCalledWith('有点内容')
    expect(w.get('.hn-actions').text()).toContain('已复制')
  })
})
