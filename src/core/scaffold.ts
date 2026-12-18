import { part, pinsFor, partDomain, wire, type Circuit, type Part, type Lib } from './model'
import { supportsModels } from './variants'
// Start a new design with real, connected boundary ports and the original
// device. Replacing the device inside is an ordinary schematic edit.
export function scaffold(p: Part, l: Lib): Circuit {
  if (!supportsModels(p, l)) throw Error('incompatiblePins')
  const analog = partDomain(p, l) === 'analog',
    pins = pinsFor(p, l)
  const core: Part = {
    ...part(p.type, { x: 0, y: 0 }, p.ref),
    count: p.count,
    params: p.params,
    level: p.level,
    samples: p.samples,
  }
  const out: Circuit = { parts: [core], wires: [] }
  for (const dir of ['in', 'out'] as const) {
    const group = pins.filter((o) => o.dir === dir)
    for (const [i, pin] of group.entries()) {
      const input = dir === 'in'
      const boundary = part(
        analog ? 'analogPort' : input ? 'input' : 'output',
        { x: input ? -250 : 250, y: (i - (group.length - 1) / 2) * 135 },
        pin.name,
        pin.name,
      )
      if (analog) boundary.flip = input
      out.parts.push(boundary)
      const terminal = { id: boundary.id, pin: analog ? 'J' : input ? 'Y' : 'A' },
        onCore = { id: core.id, pin: pin.id }
      out.wires.push(input ? wire(terminal, onCore) : wire(onCore, terminal))
    }
  }
  return out
}
