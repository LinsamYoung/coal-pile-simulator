import { ArrowHelper, Group, Vector3, type Camera, type LineBasicMaterial, type MeshBasicMaterial } from 'three'
import { createRadarFrame } from '../simulation/RadarAnalysis'
import type { RadarConfig } from '../simulation/RadarSimulation'

const AXIS_LENGTH = 8
const AXIS_COLORS = { x: '#ff9a8e', y: '#d0ed98', z: '#9bd5ff' } as const

export class RadarAxes {
  readonly object = new Group()
  private readonly labels = document.createElement('div')
  private readonly viewDirection = new Vector3()
  private readonly screenOrigin = new Vector3()
  private readonly screenTip = new Vector3()
  private readonly axes = (['x', 'y', 'z'] as const).map(key => {
    const direction = new Vector3(0, 0, 1)
    const color = AXIS_COLORS[key]
    const arrow = new ArrowHelper(direction, new Vector3(), AXIS_LENGTH, color, 1.45, 0.85)
    for (const material of [arrow.line.material as LineBasicMaterial, arrow.cone.material as MeshBasicMaterial]) {
      material.depthTest = false
      material.depthWrite = false
      material.transparent = true
      material.fog = false
      material.toneMapped = false
    }
    const label = document.createElement('span')
    label.className = 'radar-axis-label'
    label.textContent = `+${key.toUpperCase()}`
    label.style.color = color
    this.object.add(arrow)
    this.labels.append(label)
    return { key, direction, arrow, label }
  })

  constructor(container: HTMLElement) {
    this.object.renderOrder = 10
    this.object.visible = false
    this.labels.className = 'radar-local-axes'
    this.labels.hidden = true
    this.labels.setAttribute('role', 'img')
    container.append(this.labels)
  }

  setRadar(radar: RadarConfig | null): void {
    this.object.visible = radar !== null
    this.labels.hidden = true
    if (!radar) return

    const { origin, basis } = createRadarFrame(radar)
    this.object.position.copy(origin)
    this.labels.setAttribute('aria-label', `雷达 ${String(radar.id).padStart(3, '0')} 局部坐标轴：X 向前、Y 向左、Z 向上`)
    for (const { key, direction, arrow } of this.axes) {
      direction.copy(basis[key])
      arrow.setDirection(direction)
    }
  }

  updateView(camera: Camera): void {
    if (!this.object.visible) return

    camera.getWorldDirection(this.viewDirection)
    const origin = this.object.position
    this.screenOrigin.copy(origin).project(camera)
    this.labels.hidden = Math.abs(this.screenOrigin.z) > 1
    if (this.labels.hidden) return

    const halfWidth = this.labels.clientWidth / 2
    const halfHeight = this.labels.clientHeight / 2
    const originX = (1 + this.screenOrigin.x) * halfWidth
    const originY = (1 - this.screenOrigin.y) * halfHeight
    for (const { direction, arrow, label } of this.axes) {
      this.screenTip.copy(origin).addScaledVector(direction, AXIS_LENGTH).project(camera)
      const dx = (this.screenTip.x - this.screenOrigin.x) * halfWidth
      const dy = (this.screenOrigin.y - this.screenTip.y) * halfHeight
      const length = Math.hypot(dx, dy)
      // 正对某根轴时用圆点标出轴端，避免俯视时透视造成的径向偏移像横向箭头。
      const endOn = Math.abs(direction.dot(this.viewDirection)) > 0.995 || length < 7
      arrow.visible = !endOn
      label.classList.toggle('is-end-on', endOn)
      const x = originX + (endOn ? 15 : dx + dx / length * 13)
      const y = originY + (endOn ? -15 : dy + dy / length * 13)
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    }
  }
}
