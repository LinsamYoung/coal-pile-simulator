import { HeightField } from './HeightField'

export const STRIP_LENGTH = 300
export const STRIP_WIDTH = 50
export const STRIP_CELL_SIZE = 0.5

export function createStripYard(): HeightField {
  return new HeightField({
    cols: STRIP_LENGTH / STRIP_CELL_SIZE + 1,
    rows: STRIP_WIDTH / STRIP_CELL_SIZE + 1,
    cellSize: STRIP_CELL_SIZE,
    originX: -STRIP_LENGTH / 2,
    originY: -STRIP_WIDTH / 2,
  })
}
