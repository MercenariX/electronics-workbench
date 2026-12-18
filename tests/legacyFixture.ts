import { type Circuit, type Lib, geometry, isNote } from '../src/core/model'
// Fixture builder for testing v1 files containing calibrated trace metadata.
export function initialize(c: Circuit, l: Lib, scale: number, reset = false): Circuit {
  const g = geometry(c, l)
  return {
    parts: c.parts.map((p) =>
      isNote(p) || (p.physical && !reset)
        ? p
        : {
            ...p,
            physical: {
              estimated: true,
              x: p.x * scale,
              y: p.y * scale,
              width: p.housing?.width ?? (p.type === 'junction' ? 0.0002 : 80 * scale),
              height: p.housing?.height ?? (p.type === 'junction' ? 0.0002 : 50 * scale),
              depth: p.housing?.depth ?? 0.001,
            },
          },
    ),
    wires: c.wires.map((w) =>
      w.trace && !reset
        ? w
        : {
            ...w,
            trace: {
              estimated: true,
              width: 0.0005,
              thickness: 35e-6,
              resistivity: 1.68e-8,
              via: (g.routes.get(w.id) ?? [])
                .slice(1, -1)
                .map((v) => ({ x: v.x * scale, y: v.y * scale })),
            },
          },
    ),
  }
}
