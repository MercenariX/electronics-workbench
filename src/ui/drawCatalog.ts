import { isDrawBlock } from '../core/drawBlocks'
import { groups, paletteType, type Lib } from '../core/model'

/** A presentation grouping, not a model registry. Stored component type IDs do not change. */
export function drawCatalog(l: Lib) {
  const custom = [...l.keys()].filter((id) => !isDrawBlock(id))
  return {
    drawPassive: [
      ...groups.passive,
      'switcher',
      'button',
      'relay',
      'spdt',
      'dpdt',
      'mbb',
      'crossSwitch',
    ],
    drawInputs: [
      'input',
      'output',
      'ground',
      'dcv',
      'acv',
      'aci',
      'voltageRail',
      'acRail',
      'squareRail',
      'battery',
      'clock',
      'high',
      'low',
      'pulse',
      'functionGen',
      'amSource',
      'fmSource',
      'noiseSource',
      'analogPort',
      'logicDrive',
      'logicSense',
    ],
    drawOutputs: [...groups.meters],
    drawIndicators: [
      'segLED',
      'digit10',
      'instruction',
      'ledArray',
      'sevenSegment',
      'led',
      'speaker',
      'buzzer',
      'motor',
      'solenoid',
    ],
    drawActive: groups.semiconductor.filter((k) => k !== 'led'),
    drawBlocks: ['opamp', 'comparator', 'aswitch', 'vcvs', 'vccs', 'regulator', ...custom],
    drawLogic: groups.gates,
    drawDigital: [
      ...groups.blocks,
      ...groups.sequential,
      ...groups.memoryParts.filter((k) => !['segLED', 'digit10', 'instruction', 'ledArray'].includes(k)),
      'draw-half-adder',
      'draw-sr',
      'draw-gated-sr',
      'draw-master',
      'draw-jk',
      'draw-sipo4',
      'draw-piso4',
      'draw-load-count4',
      'draw-74157',
      'draw-74158',
    ],
    drawHybrid: ['timer555', 'currentLimit', 'sampleHold'],
    drawNotes: ['text', 'region'],
  } satisfies Record<string, readonly string[]>
}

/** Canonical, placeable palette entries, without aliases from old projects. */
export const drawPart = (type: string) => type !== 'junction' && paletteType(type) === type
