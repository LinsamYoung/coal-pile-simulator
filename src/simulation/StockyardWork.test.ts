import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { createCircularYard } from './CircularYard'
import { firstCoalHit } from './RadarSimulation'
import { StockyardPass } from './StockyardWork'
import { createStripYard } from './StripYard'
import { calculateCoalStatistics } from './VolumeCalculator'
import { STRIP_FOOTPRINT } from './YardFootprint'

const settings = { mode: 'deposit' as const, radius: 6, rate: 16, cutDepth: 1.2, reposeAngleDeg: 37, maxHeight: 34 }
const volume = (field: ReturnType<typeof createStripYard>) => calculateCoalStatistics(field, 1).volume

describe('料场堆取料', () => {
  it('定点供料按体积增长，塌落保量且坡脚向各方向展开', () => {
    const field = createStripYard()
    const center = { x: 0, y: 0, z: 0 }
    const pass = new StockyardPass(field, center, settings)
    for (let step = 0; step < 60; step++) pass.apply(center, 0.05)
    const before = volume(field)
    pass.settle(80)
    expect(before).toBeCloseTo(48, 4)
    expect(volume(field)).toBeCloseTo(before, 4)
    const thickness = (dx: number, dy: number) => field.coal[field.index(50 + dy, 300 + dx)]
    expect(thickness(5, 0)).toBeGreaterThan(0)
    expect(thickness(5, 0)).toBeCloseTo(thickness(0, 5), 5)
    expect(thickness(5, 0)).toBeCloseTo(thickness(-5, 0), 5)
    expect(thickness(0, 0)).toBeGreaterThan(thickness(5, 0))
  })

  it('沿条道连续落料，遇到禁堆区时保留遮罩', () => {
    const strip = createStripYard()
    const line = new StockyardPass(strip, { x: -20, y: 0, z: 0 }, settings)
    for (let x = -20; x <= 20; x += 0.5) line.apply({ x, y: 0, z: 0 }, 0.05)
    expect(volume(strip)).toBeCloseTo(64.8, 3)
    for (let col = 263; col <= 337; col++) expect(strip.coal[strip.index(50, col)]).toBeGreaterThan(0)
    expect(strip.coal[strip.index(64, 300)]).toBe(0)

    const ring = createCircularYard()
    const edge = { x: 7.5, y: 0, z: 0 }
    const clipped = new StockyardPass(ring, edge, settings)
    for (let step = 0; step < 30; step++) clipped.apply(edge, 0.05)
    expect(volume(ring)).toBeCloseTo(24, 4)
    expect(ring.coal.every((depth, index) => ring.enabled[index] || depth === 0)).toBe(true)
  })

  it('每趟锁定取料层，第二趟可继续下降且雷达命中更新后的煤面', () => {
    const field = createStripYard()
    for (let row = 37; row <= 63; row++) {
      for (let col = 280; col <= 320; col++) field.coal[field.index(row, col)] = 3
    }
    const ray = new Ray(new Vector3(0, 0, 10), new Vector3(0, 0, -1))
    const hit = () => firstCoalHit(field, ray, 0, 58, STRIP_FOOTPRINT)!.z
    const remove = (z: number) => {
      const cut = new StockyardPass(field, { x: -1, y: 0, z }, { ...settings, mode: 'excavate' })
      for (let step = 0; step < 60; step++) cut.apply({ x: step < 4 ? 0 : 1, y: 0, z }, 0.05)
    }
    const before = volume(field)
    expect(hit()).toBeCloseTo(3)
    remove(hit())
    const firstLayer = hit()
    expect(firstLayer).toBeCloseTo(2.4)
    expect(volume(field)).toBeLessThan(before)
    expect(before - volume(field)).toBeLessThanOrEqual(48.0001)
    remove(firstLayer)
    expect(hit()).toBeCloseTo(1.8)
  })
})
