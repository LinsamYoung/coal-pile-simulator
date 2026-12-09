import { YARD_RADIUS } from './CircularYard'
import { STRIP_LENGTH, STRIP_WIDTH } from './StripYard'

type PointXY = { x: number; y: number }

export type YardFootprint =
  | { shape: 'circle'; radius: number }
  | { shape: 'rectangle'; halfLength: number; halfWidth: number }

export const CIRCULAR_FOOTPRINT = { shape: 'circle', radius: YARD_RADIUS } as const
export const STRIP_FOOTPRINT = { shape: 'rectangle', halfLength: STRIP_LENGTH / 2, halfWidth: STRIP_WIDTH / 2 } as const

export function containsPoint(footprint: YardFootprint, x: number, y: number, tolerance = 1e-7): boolean {
  return footprint.shape === 'circle'
    ? Math.hypot(x, y) <= footprint.radius + tolerance
    : Math.abs(x) <= footprint.halfLength + tolerance && Math.abs(y) <= footprint.halfWidth + tolerance
}

export function snapToEdge(footprint: YardFootprint, { x, y }: PointXY, tolerance: number): PointXY | null {
  if (footprint.shape === 'circle') {
    const distance = Math.hypot(x, y)
    if (!distance || Math.abs(distance - footprint.radius) > tolerance) return null
    return { x: x * footprint.radius / distance, y: y * footprint.radius / distance }
  }

  const { halfLength, halfWidth } = footprint
  const boundary = {
    x: Math.max(-halfLength, Math.min(x, halfLength)),
    y: Math.max(-halfWidth, Math.min(y, halfWidth)),
  }
  if (boundary.x === x && boundary.y === y) {
    if (halfLength - Math.abs(x) <= halfWidth - Math.abs(y)) boundary.x = x < 0 ? -halfLength : halfLength
    else boundary.y = y < 0 ? -halfWidth : halfWidth
  }
  return Math.hypot(boundary.x - x, boundary.y - y) <= tolerance ? boundary : null
}

export function rayExitDistance(footprint: YardFootprint, origin: PointXY, direction: PointXY): number {
  const { x, y } = origin
  const { x: dx, y: dy } = direction
  const horizontal = dx * dx + dy * dy
  if (horizontal <= 1e-16) return containsPoint(footprint, x, y) ? Infinity : 0

  if (footprint.shape === 'circle') {
    const projection = x * dx + y * dy
    const discriminant = projection ** 2 - horizontal * (x * x + y * y - footprint.radius ** 2)
    if (discriminant < -1e-8) return 0
    return (-projection + Math.sqrt(Math.max(0, discriminant))) / horizontal
  }

  if (!containsPoint(footprint, x, y, 1e-6)) return 0
  const xExit = dx === 0 ? Infinity : ((dx > 0 ? footprint.halfLength : -footprint.halfLength) - x) / dx
  const yExit = dy === 0 ? Infinity : ((dy > 0 ? footprint.halfWidth : -footprint.halfWidth) - y) / dy
  return Math.min(xExit, yExit)
}
