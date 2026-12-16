import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import WuxingCircle from '@/components/viz/WuxingCircle.vue'
import { WUXING_ROWS } from '@/data/wuxing'

describe('WuxingCircle · 五行盘', () => {
  it('渲染五行与五脏', () => {
    const wrapper = mount(WuxingCircle)
    const text = wrapper.text()
    for (const row of WUXING_ROWS) {
      expect(text).toContain(row.element)
      expect(text).toContain(row.organ)
    }
  })

  it('五条相生实线、五条相克虚线（与数据一致）', () => {
    const wrapper = mount(WuxingCircle)
    expect(wrapper.findAll('path.wx-sheng')).toHaveLength(5)
    expect(wrapper.findAll('path.wx-ke')).toHaveLength(5)

    const sheng = wrapper.findAll('path.wx-sheng').map((p) => p.attributes('d'))
    const ke = wrapper.findAll('path.wx-ke').map((p) => p.attributes('d'))
    expect(new Set(sheng).size).toBe(5)
    expect(new Set(ke).size).toBe(5)
  })

  it('十二环六十格承载中医五行归类表全表', () => {
    const wrapper = mount(WuxingCircle)
    const text = wrapper.text()
    for (const row of WUXING_ROWS) {
      for (const value of [
        row.fu,
        row.sense,
        row.bodyForm,
        row.manifestation,
        row.liquid,
        row.emotion,
        row.flavor,
        row.color,
        row.direction,
        row.season,
        row.tone,
        row.solfege,
        row.transformation,
      ]) {
        expect(text).toContain(value)
      }
    }
    // 5 行 × 12 环
    expect(wrapper.findAll('path.wx-cell')).toHaveLength(WUXING_ROWS.length * 12)
  })

  it('人体 / 自然分组界与五条径向分隔线', () => {
    const wrapper = mount(WuxingCircle)
    expect(wrapper.findAll('circle.wx-group-divider')).toHaveLength(1)
    expect(wrapper.findAll('.wx-group-label')).toHaveLength(2)
    expect(wrapper.findAll('line')).toHaveLength(WUXING_ROWS.length)
  })

  it('环名直接写在盘上（正下方一列十二条）', () => {
    const wrapper = mount(WuxingCircle)
    const names = wrapper.findAll('.wx-ring-name').map((n) => n.text())
    expect(names).toEqual([
      '五腑',
      '五官',
      '形体',
      '其华',
      '五液',
      '情志',
      '五味',
      '五色',
      '五方',
      '五季',
      '五音',
      '五化',
    ])
  })

  it('静态用法不套视口变换；interactive 才挂缩放平移', () => {
    expect(mount(WuxingCircle).get('svg > g').attributes('transform')).toBeUndefined()
    const live = mount(WuxingCircle, { props: { interactive: true } })
    expect(live.get('svg > g').attributes('transform')).toBeTruthy()
  })

  it('有无障碍标签', () => {
    const wrapper = mount(WuxingCircle)
    const svg = wrapper.get('svg')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toContain('五行盘')
    // 五个节点 + 圆心徽记
    expect(wrapper.findAll('circle[fill="#0f0a1e"]')).toHaveLength(WUXING_ROWS.length + 1)
  })
})
