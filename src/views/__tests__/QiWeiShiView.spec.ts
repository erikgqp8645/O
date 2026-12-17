/**
 * 气味时三盘 · 页面交互自检
 *
 * 在 jsdom 里真实挂载页面，用点击 / 键盘 / 表单提交驱动三枚盘，
 * 断言选中态、环内高亮、编号针与列表。
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { HERB_VIEWS } from '@/data/bencao'
import { TERM_INDEX } from '@/data/bencao/guaqi'
import { buildTimeRing, ringYearOf, termSpan } from '@/utils/bencao/qiweiShi'
import QiWeiShiView from '@/views/QiWeiShiView.vue'

type W = VueWrapper

const qi = (w: W, key: string) => w.get(`[data-qi="${key}"]`)
const wei = (w: W, key: string) => w.get(`[data-wei="${key}"]`)
const term = (w: W, name: string) => w.get(`[data-term="${TERM_INDEX[name]}"]`)
const month = (w: W, index: number) => w.get(`[data-month="${index}"]`)
const pressed = (el: { attributes: (n: string) => string | undefined }) =>
  el.attributes('aria-pressed') === 'true'
const lit = (el: { classes: () => string[] }) =>
  el.classes().includes('is-on') || el.classes().includes('is-focus')
const selectedQi = (w: W) =>
  w.findAll('[data-qi]').filter(pressed).map((el) => el.attributes('data-qi'))
const selectedWei = (w: W) =>
  w.findAll('[data-wei]').filter(pressed).map((el) => el.attributes('data-wei'))
const matched = (w: W) => Number(w.get('.count b').text())

describe('气味时三盘 · 渲染', () => {
  it('三枚盘齐备：气 4 + 盘心平，味 5，时 24 节气 + 12 月建 + 全年日刻度', () => {
    const w = mount(QiWeiShiView)
    expect(w.findAll('[data-qi]')).toHaveLength(5)
    expect(w.findAll('[data-wei]')).toHaveLength(5)
    expect(w.findAll('[data-term]')).toHaveLength(24)
    expect(w.findAll('[data-month]')).toHaveLength(12)
    const ticks = w.findAll('.tick').length
    expect(ticks === 365 || ticks === 366).toBe(true)
    expect(w.findAll('.pin')).toHaveLength(0)
    expect(matched(w)).toBe(HERB_VIEWS.length)
  })

  it('时盘不渲染标题 / 说明行：直接从盘面开始，仍保留 aria-label 与盘面内容', () => {
    const w = mount(QiWeiShiView)
    const time = w.get('.card--time')
    expect(time.find('.card-head').exists()).toBe(false)
    expect(time.find('h2').exists()).toBe(false)
    expect(w.find('#shi-title').exists()).toBe(false)
    expect(time.text()).not.toContain('二十四节气与月建')
    expect(time.text()).not.toContain('相邻两条按编号顺时针高亮区间')
    expect(time.text()).not.toContain('可带标签')
    expect(time.attributes('aria-label')).toContain('二十四节气与月建')
    // 盘面与添加时间 / 已选仍完整
    expect(time.findAll('[data-term]')).toHaveLength(24)
    expect(time.findAll('[data-month]')).toHaveLength(12)
    expect(time.find('form.add-row').exists()).toBe(true)
    expect(time.find('.picked-row').exists()).toBe(true)
  })

  it('节气格的提示带真实节气日期（按默认环年由历算得出，不写死年份）', () => {
    const w = mount(QiWeiShiView)
    // 默认环年 = 今日所在环年（冬至之前属上一环年），冬至格从该年冬至走到次年小寒
    const ringYear = ringYearOf(new Date())
    const ring = buildTimeRing(ringYear)
    const k = ring.terms.findIndex((t) => t.name === '冬至')
    const [s, e] = termSpan(ring, k)
    const md = (dn: number) => {
      const d = new Date(dn * 86_400_000)
      const p = (n: number) => String(n).padStart(2, '0')
      return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
    }
    const title = term(w, '冬至').attributes('aria-label') ?? ''
    expect(title).toContain(`${md(s)} → ${md(e)}`)
    expect(ring.terms[0]!.name).toBe('冬至')
    expect(month(w, 2).attributes('aria-label')).toContain('正月建寅（立春起）')
  })
})

describe('气味时三盘 · 气盘', () => {
  it('四气与「平」均可多选；再点取消', async () => {
    const w = mount(QiWeiShiView)
    await qi(w, '温').trigger('click')
    await qi(w, '热').trigger('click')
    // 选中项按 DOM 位序（气盘扇区按四时四方排）返回，与点击先后无关
    expect(selectedQi(w)).toEqual(['热', '温'])

    await qi(w, '平').trigger('click')
    // 盘心平排在扇区之后
    expect(selectedQi(w)).toEqual(['热', '温', '平'])

    await qi(w, '寒').trigger('click')
    expect(selectedQi(w)).toEqual(['热', '寒', '温', '平'])

    await qi(w, '平').trigger('click')
    expect(selectedQi(w)).toEqual(['热', '寒', '温'])

    await qi(w, '温').trigger('click')
    await qi(w, '热').trigger('click')
    await qi(w, '寒').trigger('click')
    expect(selectedQi(w)).toEqual([])
  })

  it('选「平」后四气格保持点亮；气盘 / 味盘不再带右侧文字栏', async () => {
    const w = mount(QiWeiShiView)
    await qi(w, '寒').trigger('click')
    await qi(w, '凉').trigger('click')
    expect(lit(qi(w, '寒'))).toBe(true)
    expect(lit(qi(w, '凉'))).toBe(true)

    await qi(w, '平').trigger('click')
    for (const k of ['寒', '凉', '平']) expect(lit(qi(w, k))).toBe(true)
    expect(lit(qi(w, '温'))).toBe(false)
    expect(lit(qi(w, '热'))).toBe(false)

    // 右侧文字栏（标题 / 说明 / 已选 chips / 清空）整体移除，选中态只由盘面表达
    const qiSection = w.get('section[aria-label="气 · 四气"]')
    const weiSection = w.get('section[aria-label="味 · 五味"]')
    expect(qiSection.find('.side').exists()).toBe(false)
    expect(weiSection.find('.side').exists()).toBe(false)
    expect(w.find('.side').exists()).toBe(false)
    expect(w.findAll('.side .chip')).toHaveLength(0)
    expect(qiSection.text()).not.toContain('点选四气')
    expect(qiSection.text()).not.toContain('未选')
    expect(qiSection.text()).not.toContain('清空')
    expect(weiSection.text()).not.toContain('点选五味')
    expect(weiSection.text()).not.toContain('未选')
    expect(w.find('.picked').exists()).toBe(false)

    // 再点已选项仍可取消，功能不因去文字栏而缺失
    await qi(w, '平').trigger('click')
    expect(lit(qi(w, '平'))).toBe(false)
  })

  it('键盘 Enter / 空格同样点选', async () => {
    const w = mount(QiWeiShiView)
    await qi(w, '温').trigger('keydown.enter')
    expect(selectedQi(w)).toEqual(['温'])
    await qi(w, '温').trigger('keydown.space')
    expect(selectedQi(w)).toEqual([])
  })
})

describe('气味时三盘 · 味盘', () => {
  it('五味多选、不设上限，再点取消', async () => {
    const w = mount(QiWeiShiView)
    await wei(w, '酸').trigger('click')
    await wei(w, '辛').trigger('click')
    await wei(w, '咸').trigger('click')
    expect(selectedWei(w)).toEqual(['酸', '辛', '咸'])
    await wei(w, '辛').trigger('click')
    expect(selectedWei(w)).toEqual(['酸', '咸'])
  })

  it('筛选计数随选择变化；全选与全不选等效', async () => {
    const w = mount(QiWeiShiView)
    const total = HERB_VIEWS.length
    expect(matched(w)).toBe(total)

    await wei(w, '苦').trigger('click')
    const ku = matched(w)
    expect(ku).toBe(HERB_VIEWS.filter((h) => h.qiwei.wei.includes('苦')).length)
    expect(ku).toBeLessThan(total)

    for (const k of ['酸', '甘', '辛', '咸']) await wei(w, k).trigger('click')
    expect(selectedWei(w)).toHaveLength(5)
    expect(matched(w)).toBe(total)
  })

  it('气与味同时筛：计数不多于单独筛', async () => {
    const w = mount(QiWeiShiView)
    await qi(w, '温').trigger('click')
    const qiOnly = matched(w)
    await wei(w, '辛').trigger('click')
    const both = matched(w)
    expect(both).toBeLessThanOrEqual(qiOnly)
    expect(both).toBeGreaterThan(0)
  })
})

describe('气味时三盘 · 时盘', () => {
  it('点节气格：环内高亮（节气格 + 月建格）、出针、进列表；再点取消', async () => {
    const w = mount(QiWeiShiView)
    await term(w, '冬至').trigger('click')

    expect(lit(term(w, '冬至'))).toBe(true)
    expect(term(w, '冬至').classes()).toContain('is-focus')
    expect(lit(month(w, 0))).toBe(true) // 冬至在十一月（子月）
    expect(w.findAll('.pin')).toHaveLength(1)
    expect(w.get('.pin').attributes('data-pin')).toBe('1')
    expect(w.findAll('.time-chip')).toHaveLength(1)
    expect(w.get('.time-chip .chip').text()).toContain('冬至')

    await term(w, '冬至').trigger('click')
    expect(lit(term(w, '冬至'))).toBe(false)
    expect(w.findAll('.pin')).toHaveLength(0)
    expect(w.findAll('.time-chip')).toHaveLength(0)
  })

  it('点月建格：只点亮该月建', async () => {
    const w = mount(QiWeiShiView)
    await month(w, 2).trigger('click') // 正月
    expect(lit(month(w, 2))).toBe(true)
    expect(lit(month(w, 0))).toBe(false)
    expect(w.findAll('.pin')).toHaveLength(1)
    expect(w.get('.time-chip .chip').text()).toContain('正月')
  })

  it('添加任意时间：针与高亮落在真实节气上；同一时刻不重复', async () => {
    const w = mount(QiWeiShiView)
    await w.get('input[type="date"]').setValue('2026-12-16')
    await w.get('input[type="time"]').setValue('14:30')
    await w.get('form').trigger('submit')

    expect(w.findAll('.pin')).toHaveLength(1)
    expect(lit(term(w, '大雪'))).toBe(true)
    expect(lit(month(w, 0))).toBe(true)
    expect(w.get('.time-chip .chip').text()).toContain('12-16 14:30')
    expect(w.get('.time-chip .chip').text()).toContain('大雪 · 十一月')
    expect(w.get('.center-big').text()).toBe('大雪')
    expect(w.get('.center-line2').text()).toBe('十一月 · 大雪第 10 日')

    await w.get('form').trigger('submit')
    expect(w.findAll('.pin')).toHaveLength(1)
  })

  it('多个时间同时高亮；点列表切换焦点；删除与清空', async () => {
    const w = mount(QiWeiShiView)
    await term(w, '冬至').trigger('click')
    await w.get('input[type="date"]').setValue('2026-04-12')
    await w.get('input[type="time"]').setValue('09:00')
    await w.get('form').trigger('submit')

    expect(w.findAll('.pin')).toHaveLength(2)
    expect(w.findAll('.pin').map((p) => p.attributes('data-pin'))).toEqual(['1', '2'])
    // 两条同时在环上：冬至 / 大雪（同一月建）与清明 / 三月
    expect(lit(term(w, '冬至'))).toBe(true)
    expect(lit(term(w, '清明'))).toBe(true)
    expect(lit(month(w, 0))).toBe(true)
    expect(lit(month(w, 4))).toBe(true)
    // 焦点 = 最近添加的那条
    expect(w.findAll('.time-chip')[1]!.classes()).toContain('is-focus')
    expect(w.get('.center-big').text()).toBe('清明')

    // 点列表第一条 → 焦点切回冬至
    await w.findAll('.time-chip .chip')[0]!.trigger('click')
    expect(w.findAll('.time-chip')[0]!.classes()).toContain('is-focus')
    expect(w.get('.center-big').text()).toBe('冬至')
    expect(w.findAll('.pin')[0]!.classes()).toContain('is-focus')

    // 删除焦点那条 → 焦点落到剩下的那条
    await w.findAll('.time-chip .x')[0]!.trigger('click')
    expect(w.findAll('.pin')).toHaveLength(1)
    expect(w.get('.center-big').text()).toBe('清明')

    // 清空
    await w.findAll('.picked-row .link')[0]!.trigger('click')
    expect(w.findAll('.pin')).toHaveLength(0)
    expect(w.findAll('.time-chip')).toHaveLength(0)
    expect(lit(term(w, '清明'))).toBe(false)
  })
})

describe('气味时三盘 · 时盘标签与顺时针区间', () => {
  it('常用标签预设：种 / 开花 / 结果 / 采摘', () => {
    const w = mount(QiWeiShiView)
    const opts = w.findAll('#time-tag-presets option').map((o) => o.attributes('value'))
    expect(opts).toEqual(['种', '开花', '结果', '采摘'])
  })

  it('添加时间可带标签：列表、盘心、针提示都显示标签', async () => {
    const w = mount(QiWeiShiView)
    await w.get('input[type="date"]').setValue('2026-12-16')
    await w.get('input[type="time"]').setValue('14:30')
    await w.get('input.tag-input').setValue(' 种 ')
    await w.get('form').trigger('submit')

    expect(w.findAll('.time-chip')).toHaveLength(1)
    expect(w.get('.time-chip .tag-badge').text()).toBe('种')
    expect(w.get('.center-tag').text()).toContain('种')
    expect(w.get('.pin').attributes('aria-label')).toContain('【种】')
    // 盘外标签贴在编号旁、沿半径旋转
    expect(w.findAll('.pin-tag')).toHaveLength(1)
    expect(w.get('.pin-tag').text()).toBe('种')
    expect(w.get('.pin-tag').attributes('transform')).toMatch(/translate\(.+\) rotate\(.+\)/)
    // 添加后标签输入清空
    expect((w.get('input.tag-input').element as HTMLInputElement).value).toBe('')
  })

  it('盘外标签过长时截成前 2 字 + 省略号（完整标签仍留在针提示里）', async () => {
    const w = mount(QiWeiShiView)
    await w.get('input[type="date"]').setValue('2026-12-16')
    await w.get('input[type="time"]').setValue('14:30')
    await w.get('input.tag-input').setValue('一二三四')
    await w.get('form').trigger('submit')
    expect(w.get('.pin-tag').text()).toBe('一二…')
    expect(w.get('.pin').attributes('aria-label')).toContain('【一二三四】')
  })

  it('不加标签也能添加；重复添加同一时刻时新标签覆盖旧标签，不新增条目', async () => {
    const w = mount(QiWeiShiView)
    await w.get('input[type="date"]').setValue('2026-12-16')
    await w.get('input[type="time"]').setValue('14:30')
    await w.get('form').trigger('submit')
    expect(w.findAll('.time-chip')).toHaveLength(1)
    expect(w.findAll('.time-chip .tag-badge')).toHaveLength(0)

    await w.get('input.tag-input').setValue('开花')
    await w.get('form').trigger('submit')
    expect(w.findAll('.time-chip')).toHaveLength(1)
    expect(w.get('.time-chip .tag-badge').text()).toBe('开花')
  })

  it('顺时针高亮区间：相邻两条 ①→② 连弧，三条出两段，清空归零', async () => {
    const w = mount(QiWeiShiView)
    expect(w.findAll('.span-arc')).toHaveLength(0)

    await w.get('input[type="date"]').setValue('2026-06-05')
    await w.get('input[type="time"]').setValue('10:00')
    await w.get('form').trigger('submit')
    // 只有一条：不出区间
    expect(w.findAll('.span-arc')).toHaveLength(0)

    await w.get('input[type="date"]').setValue('2026-12-16')
    await w.get('input[type="time"]').setValue('14:30')
    await w.get('form').trigger('submit')
    expect(w.findAll('.span-arc')).toHaveLength(1)
    expect(w.find('.span-arc title').text()).toBe('1 → 2 顺时针区间')
    expect(w.findAll('.span-arrow')).toHaveLength(1)

    await w.get('input[type="date"]').setValue('2026-03-01')
    await w.get('input[type="time"]').setValue('08:00')
    await w.get('form').trigger('submit')
    expect(w.findAll('.span-arc')).toHaveLength(2)

    await w.findAll('.picked-row .link')[0]!.trigger('click')
    expect(w.findAll('.span-arc')).toHaveLength(0)
  })
})
