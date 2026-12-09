import type { ToolMode } from '../types'
import type { HeightField } from './HeightField'

type Position = { x: number; y: number; z: number }
type Settings = { mode: ToolMode; radius: number; rate: number; cutDepth: number; reposeAngleDeg: number; maxHeight: number }

const NEIGHBORS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
].map(([x, y]) => ({ x, y, distance: Math.hypot(x, y) }))

export function workRadius(mode: ToolMode, radius: number, cellSize: number): number {
  return mode === 'deposit' ? Math.max(cellSize * 1.5, radius * 0.34) : radius
}

export class StockyardPass {
  private previous: Position | null
  private directionX = 1
  private directionY = 0
  private readonly layerTop: number
  private readonly layerBottom: number
  private frontier = new Set<number>()

  constructor(private readonly field: HeightField, start: Position, private readonly settings: Readonly<Settings>) {
    this.previous = start
    // 一趟作业锁定切削层标高，避免停在原地时不断向下一层钻挖。
    this.layerTop = start.z + settings.cutDepth / 2
    this.layerBottom = Math.max(0, this.layerTop - settings.cutDepth)
  }

  breakPath(): void {
    this.previous = null
  }

  apply(to: Position, seconds: number): boolean {
    const from = this.previous ?? to
    const dx = to.x - from.x
    const dy = to.y - from.y
    const distance = Math.hypot(dx, dy)
    if (distance > 1e-5) {
      this.directionX = dx / distance
      this.directionY = dy / distance
    }
    this.previous = to
    const steps = Math.max(1, Math.ceil(distance / (this.field.cellSize * 0.75)))
    const volume = this.settings.rate * seconds / steps
    let changed = false
    for (let step = 0; step < steps; step++) {
      const fraction = (step + 0.5) / steps
      changed = this.applyFootprint(from.x + dx * fraction, from.y + dy * fraction, volume) || changed
    }
    return this.settle(10) || changed
  }

  private applyFootprint(x: number, y: number, volume: number): boolean {
    if (volume <= 0) return false
    const field = this.field
    const deposit = this.settings.mode === 'deposit'
    const radius = workRadius(this.settings.mode, this.settings.radius, field.cellSize)
    const cellArea = field.cellSize ** 2
    const minCol = Math.max(0, Math.ceil((x - radius - field.originX) / field.cellSize))
    const maxCol = Math.min(field.cols - 1, Math.floor((x + radius - field.originX) / field.cellSize))
    const minRow = Math.max(0, Math.ceil((y - radius - field.originY) / field.cellSize))
    const maxRow = Math.min(field.rows - 1, Math.floor((y + radius - field.originY) / field.cellSize))
    const cells: { index: number; weight: number; capacity: number }[] = []
    let totalWeight = 0
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const index = field.index(row, col)
        if (!field.enabled[index]) continue
        const dx = field.xAt(col) - x
        const dy = field.yAt(row) - y
        const along = dx * this.directionX + dy * this.directionY
        const across = dy * this.directionX - dx * this.directionY
        const distance = deposit ? Math.hypot(dx, dy) : Math.hypot(along / 0.55, across)
        if (distance >= radius) continue
        const remaining = 1 - (distance / radius) ** 2
        const weight = deposit ? remaining ** 2 : Math.min(1, remaining / 0.35)
        const surface = field.surfaceAt(index)
        if (!deposit && surface > this.layerTop + 1e-6) continue
        const floor = this.layerBottom + (this.layerTop - this.layerBottom) * (1 - weight)
        const capacity = deposit
          ? this.settings.maxHeight - field.coal[index]
          : Math.min(field.coal[index], surface - floor)
        if (capacity <= 0) continue
        cells.push({ index, weight, capacity })
        totalWeight += weight
      }
    }
    const thickness = volume / cellArea
    for (const { index, weight, capacity } of cells) {
      const amount = Math.min(capacity, thickness * weight / totalWeight)
      field.coal[index] += deposit ? amount : -amount
      this.addNeighborhood(this.frontier, index)
    }
    return cells.length > 0
  }

  private addNeighborhood(target: Set<number>, index: number): void {
    target.add(index)
    const field = this.field
    const col = index % field.cols
    const row = Math.floor(index / field.cols)
    for (const direction of NEIGHBORS) {
      const x = col + direction.x
      const y = row + direction.y
      if (x < 0 || x >= field.cols || y < 0 || y >= field.rows) continue
      const neighbor = field.index(y, x)
      if (field.enabled[neighbor]) target.add(neighbor)
    }
  }

  settle(iterations: number): boolean {
    const field = this.field
    const slope = Math.tan(this.settings.reposeAngleDeg * Math.PI / 180) * field.cellSize
    let changed = false
    for (let step = 0; step < iterations && this.frontier.size; step++) {
      const incoming = new Map<number, number>()
      const outgoing = new Map<number, number>()
      for (const index of this.frontier) {
        const coal = field.coal[index]
        if (coal <= 0) continue
        const height = field.surfaceAt(index)
        const col = index % field.cols
        const row = Math.floor(index / field.cols)
        const downhill: { neighbor: number; excess: number }[] = []
        let total = 0
        for (const direction of NEIGHBORS) {
          const x = col + direction.x
          const y = row + direction.y
          if (x < 0 || x >= field.cols || y < 0 || y >= field.rows) continue
          const neighbor = field.index(y, x)
          if (!field.enabled[neighbor]) continue
          const excess = height - field.surfaceAt(neighbor) - slope * direction.distance
          if (excess <= 0.001) continue
          const weightedExcess = excess / direction.distance
          downhill.push({ neighbor, excess: weightedExcess })
          total += weightedExcess
        }
        if (total === 0) continue
        const available = Math.min(coal, total * 0.24)
        let moved = 0
        for (const { neighbor, excess } of downhill) {
          const received = incoming.get(neighbor) ?? 0
          const capacity = Math.max(0, this.settings.maxHeight - field.coal[neighbor] - received)
          const amount = Math.min(capacity, available * excess / total)
          if (amount <= 1e-6) continue
          incoming.set(neighbor, received + amount)
          moved += amount
        }
        if (moved > 0) outgoing.set(index, moved)
      }
      // 同轮使用同一份旧地形求流向，再成对写回，避免沿遍历方向形成棱线。
      const next = new Set<number>()
      for (const [index, removed] of outgoing) {
        field.coal[index] = Math.max(0, field.coal[index] + (incoming.get(index) ?? 0) - removed)
        incoming.delete(index)
        this.addNeighborhood(next, index)
      }
      for (const [index, added] of incoming) {
        field.coal[index] += added
        this.addNeighborhood(next, index)
      }
      this.frontier = next
      changed = changed || next.size > 0
    }
    return changed
  }
}
