import { type Circuit, type Part, type Definition, type Port, type Lib, key } from '../core/model'
import { type Bindings, type Rules, mapped } from '../core/variants'
import { compactRules } from '../core/truth'
import { widthOf, params } from '../core/devices'
import { solve, compile, type Bit } from './digital'
import { table } from './logic'
import { dcLogic, isBridge, validInterface } from './bridge'

type Graph = ReturnType<typeof compile>
type Restriction =
  'combOnly' | 'feedbackModel' | 'statefulModel' | 'timedModel' | 'complex' | 'badRange' | 'staticOnly'
type Problem = Restriction | 'singular' | 'conflict' | 'unstable'
type Generation = { rows: Rules; cases: number; unknown: number; floating: number; first?: string }
export type GeneratorResult = Generation | { issue: Problem; input?: string }

// Topological removal of the flattened pin dependency graph, including
// connections crossing custom component and implementation boundaries.
function feedback(graph: Graph) {
  const children = new Map<string, string[]>(),
    degree = new Map<string, number>()
  let budget = 300000
  for (const device of graph.devices) {
    for (const pin of device.outs) {
      const output = graph.nets.root(pin)
      if (!degree.has(output)) degree.set(output, 0)
      for (const input of device.ins) {
        if (--budget < 0) throw Error('complex')
        if (!degree.has(input)) degree.set(input, 0)
        degree.set(output, degree.get(output)! + 1)
        if (!children.has(input)) children.set(input, [])
        children.get(input)!.push(output)
      }
    }
  }
  const free = Array.from(degree.keys()).filter((k) => !degree.get(k))
  for (let i = 0; i < free.length; i++) {
    for (const child of children.get(free[i]) ?? []) {
      const n = degree.get(child)! - 1
      degree.set(child, n)
      if (!n) free.push(child)
    }
  }
  return free.length !== degree.size
}
import { isClockedChip } from '../core/logicChips'
function restriction(graph: Graph): Restriction | undefined {
  for (const { p } of graph.devices) {
    if (
      isClockedChip(p.type) ||
      ['latch', 'dff', 'tff', 'reg4', 'count4', 'clock', 'schmitt'].includes(p.type) ||
      params(p, 'hysteresis')
    )
      return 'statefulModel'
    if (['propDelay', 'riseDelay', 'fallDelay', 'driverR'].some((k) => params(p, k))) return 'timedModel'
  }
  if (feedback(graph)) return 'feedbackModel'
}
export function tableRestriction(c: Circuit, l: Lib, bindings: Bindings): Restriction | undefined {
  try {
    const inner = mapped({ circuit: c, bindings } as Definition, {} as Part)
    if (!validInterface(inner, l)) return 'staticOnly'
    return restriction(compile(inner, l))
  } catch {
    return 'complex'
  }
}
export function generateTable(
  c: Circuit,
  l: Lib,
  ports: Port[],
  bindings: Bindings,
  limit = 8,
  compact = false,
): GeneratorResult {
  const inputs = ports.filter((a) => a.dir === 'in'),
    outputs = ports.filter((a) => a.dir === 'out')
  if (
    !inputs.length ||
    inputs.length > limit ||
    !Number.isInteger(limit) ||
    limit > 10 ||
    !outputs.length ||
    outputs.length > 32
  )
    return { issue: 'combOnly' }
  const cases = 2 ** inputs.length
  let at: string | undefined
  try {
    const inner = mapped({ circuit: c, bindings } as Definition, {} as Part)
    if (!validInterface(inner, l)) return { issue: 'staticOnly' }
    const graph = compile(inner, l),
      reason = restriction(graph)
    if (reason) return { issue: reason }
    const cost = graph.devices.reduce(
      (sum, d) => sum + 1 + d.ins.length + d.outs.length + (d.dc ? 300 : 0),
      0,
    )
    const bridge = isBridge(inner)
    if ((cost + inner.wires.length + (bridge ? inner.parts.length ** 2 : 0)) * cases > 600000)
      return { issue: 'complex' }
    const dc = bridge ? dcLogic(inner, l, ports) : undefined
    // Mutate detached source descriptors once per binary vector. The graph's
    // net joins are constant and each solve starts with fresh state.
    const drivers = new Map(graph.devices.filter((d) => d.p.type === 'input').map((d) => [d.id, d]))
    const assign = inputs.map((port) => {
      const d = drivers.get(port.target.id)
      if (!d) return
      return { d, bit: Number(port.target.pin.slice(1) || 0) }
    })
    if (!dc && assign.some((a) => !a)) return { issue: 'badRange' }
    const rows: Rules = []
    let unknown = 0,
      floating = 0,
      first: string | undefined
    for (let i = 0; i < cases; i++) {
      const when = i.toString(2).padStart(inputs.length, '0')
      at = when
      const data = [...when] as Bit[]
      let then: string
      let floatingInput = false
      if (dc) then = dc(data).join('')
      else {
        for (const [j, o] of assign.entries()) {
          const { d, bit } = o!,
            p = d.p
          const value = Number(data[j]) as 0 | 1
          if (widthOf(p) > 1) {
            const previous = params(p, 'value')
            d.p = { ...p, params: { ...p.params, value: (previous & ~(1 << bit)) | (value << bit) } }
          } else d.p = { ...p, level: value }
        }
        const { result } = solve(graph)
        const error = result.issues.find((x) => x !== 'floating')
        if (error) return { issue: error, input: when }
        floatingInput = result.issues.includes('floating')
        then = outputs.map((q) => result.values.get(key(q.target)) ?? 'Z').join('')
      }
      if (then.includes('X')) unknown++
      if (floatingInput || then.includes('Z')) floating++
      if (floatingInput || /[XZ]/.test(then)) first ??= when + ' → ' + then
      rows.push({ when, then })
    }
    return { rows: compact ? compactRules(rows) : rows, cases, unknown, floating, first }
  } catch (e) {
    const issue =
      e instanceof Error && e.message === 'singular'
        ? 'singular'
        : e instanceof Error && e.message === 'badRange'
          ? 'badRange'
          : 'complex'
    return { issue, input: at }
  }
}
export function verifyRules(
  c: Circuit,
  l: Lib,
  ports: Port[],
  bindings: Bindings,
  r: Rules,
  limit = 10,
) {
  const generated = generateTable(c, l, ports, bindings, limit, false)
  if ('issue' in generated) return generated.issue
  for (const row of generated.rows) {
    const expected = table(r, [...row.when] as Bit[]).join('')
    if (row.then !== expected) return { input: row.when, expected, actual: row.then }
  }
  return 'checkedTable' as const
}
