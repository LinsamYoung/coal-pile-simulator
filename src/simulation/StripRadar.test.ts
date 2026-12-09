import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { floorReachPoints } from '../scene/RadarVisuals'
import { copyRadarAt, createRadar, firstCoalHit, validateRadar } from './RadarSimulation'
import { runScanBatch } from './ScanBatch'
import { createStripYard } from './StripYard'
import { STRIP_FOOTPRINT, containsPoint, snapToEdge } from './YardFootprint'

describe('条形料场雷达', () => {
  it('顶部站位可放在两端，边缘站位吸附到最近的边或角', () => {
    const radar = createRadar(1, -140, 12)
    expect(() => validateRadar(radar, STRIP_FOOTPRINT)).not.toThrow()
    expect(() => validateRadar({ ...radar, y: 26 }, STRIP_FOOTPRINT)).toThrow()
    expect(copyRadarAt(radar, 2, 140, -12, STRIP_FOOTPRINT)).toMatchObject({ x: 140, y: -12, height: 45 })
    expect(snapToEdge(STRIP_FOOTPRINT, { x: 146, y: 23 }, 5)).toEqual({ x: 146, y: 25 })
    expect(snapToEdge(STRIP_FOOTPRINT, { x: 152, y: 27 }, 5)).toEqual({ x: 150, y: 25 })
    expect(snapToEdge(STRIP_FOOTPRINT, { x: 0, y: 0 }, 5)).toBeNull()
  })

  it('两端顶部雷达可生成覆盖预览和煤面扫描点', async () => {
    const field = createStripYard()
    field.coal.fill(2)
    const radars = [-140, 140].map((x, index) => createRadar(index + 1, x, 0))
    for (const radar of radars) {
      const coverage = floorReachPoints(radar, STRIP_FOOTPRINT)
      expect(coverage.length).toBeGreaterThan(0)
      expect(coverage.every(point => containsPoint(STRIP_FOOTPRINT, point.x, point.y))).toBe(true)
    }
    const downwardRadars = radars.map(radar => ({
      ...radar, beamMin: 0, beamMax: 0, beamCount: 1, spinStart: 270, spinSweep: 0, gimbalStart: 0, gimbalSweep: 0,
    }))
    const batch = await runScanBatch(field, downwardRadars, 0, { footprint: STRIP_FOOTPRINT })
    expect(batch.results.map(result => result.points)).toEqual([[{ x: -140, y: 0, z: 2 }], [{ x: 140, y: 0, z: 2 }]])
  })

  it('沿矩形最大边界的射线可命中煤面，射出场地时停止', () => {
    const field = createStripYard()
    field.coal.fill(2)
    const start = new Vector3(149, 25, 5)
    const alongEdge = new Ray(start, new Vector3(-1, 0, -1).normalize())
    const outOfBounds = new Ray(start, new Vector3(1, 0, -1).normalize())
    expect(firstCoalHit(field, alongEdge, 0, 58, STRIP_FOOTPRINT)).toEqual({ x: 146, y: 25, z: 2 })
    expect(firstCoalHit(field, outOfBounds, 0, 58, STRIP_FOOTPRINT)).toBeNull()
  })
})
