import { part, wire, project, sheet, type Wire } from './model'
export function example() {
  const p = (id: string, type: string, x: number, y: number, level: 0 | 1 = 0) => ({
    ...part(type, { x, y }, id),
    id,
    level,
  })
  const parts = [
    p('A', 'input', -370, -220, 1),
    p('B', 'input', -370, -120),
    p('Cin', 'input', -370, 80),
    p('U1', 'xor', -160, -150),
    p('U2', 'xor', 70, -120),
    p('U3', 'and', -160, 170),
    p('U4', 'and', 70, 50),
    p('U5', 'or', 240, 110),
    p('Sum', 'output', 380, -120),
    p('Cout', 'output', 380, 110),
    p('J1', 'junction', -260, -180),
    p('J2', 'junction', -300, -120),
    p('J3', 'junction', -60, -150),
    p('J4', 'junction', -20, 80),
  ]
  const wires: Wire[] = []
  function w(a: string, b: string, ...pts: number[][]) {
    const end = (s: string) => {
      const [id, pin] = s.split('.')
      return { id, pin: pin || (id.startsWith('J') ? 'J' : 'Y') }
    }
    wires.push(
      wire(
        end(a),
        end(b),
        pts.map(([x, y]) => ({ x, y })),
      ),
    )
  }
  w('A', 'J1', [-260, -220])
  w('J1', 'U1.A')
  w('J1', 'U3.A', [-260, 140])
  w('B', 'J2')
  w('J2', 'U1.B')
  w('J2', 'U3.B', [-300, 200])
  w('U1', 'J3')
  w('J3', 'U2.A')
  w('J3', 'U4.A', [-60, 20])
  w('Cin', 'J4')
  w('J4', 'U2.B', [-20, -90])
  w('J4', 'U4.B')
  w('U4', 'U5.A', [160, 50], [160, 80])
  w('U3', 'U5.B', [160, 170], [160, 140])
  w('U2', 'Sum.A')
  w('U5', 'Cout.A')
  return project('Logic Lab', sheet('Full Adder', { parts, wires }))
}
