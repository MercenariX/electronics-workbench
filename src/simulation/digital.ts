import { isClockedChip } from '../core/logicChips'
import { initialChip, advanceChip, type LogicState } from './logicChips'
import { familyView } from '../core/families'
import { isBridge, dcLogic } from './bridge'
import { params, widthOf } from '../core/devices'
import { mapped, externalPins } from '../core/variants'
import { combinational, vector, numberOf } from './logic'
import {
  type Circuit,
  type Lib,
  type Part,
  type Definition,
  partDomain,
  pinTemplates,
  pinShape,
  key,
  isNote,
} from '../core/model'
export type Bit = '0' | '1' | 'X' | 'Z'
export type Issue = 'singular' | 'floating' | 'conflict' | 'unstable' | 'complex'
export type Signals = Map<string, Bit>
export type Result = {
  volts?: Map<string, number>
  values: Signals
  issues: Issue[]
  tick: number
  problem?: { id: string; pin?: string }
}
export type Memory = Map<string, LogicState>
const valid = (v: Bit) => v === '0' || v === '1'
const logic = (v: Bit) => (valid(v) ? v : 'X')
const inv = (v: Bit): Bit => (v === '0' ? '1' : v === '1' ? '0' : 'X')
const and = (a: Bit, b: Bit): Bit => (a === '0' || b === '0' ? '0' : a === '1' && b === '1' ? '1' : 'X')
const or = (a: Bit, b: Bit) => inv(and(inv(a), inv(b)))
const xor = (a: Bit, b: Bit): Bit => (valid(a) && valid(b) ? (a === b ? '0' : '1') : 'X')
export function evaluate(type: string, [a, b, c]: Bit[]): Bit[] {
  switch (type) {
    case 'and':
      return [and(a, b)]
    case 'or':
      return [or(a, b)]
    case 'not':
      return [inv(a)]
    case 'buf':
      return [logic(a)]
    case 'nand':
      return [inv(and(a, b))]
    case 'nor':
      return [inv(or(a, b))]
    case 'xor':
      return [xor(a, b)]
    case 'xnor':
      return [inv(xor(a, b))]
    case 'tri':
      return [b === '0' ? 'Z' : b === '1' ? logic(a) : 'X']
    case 'mux':
      return [c === '1' ? logic(b) : c === '0' || a === b ? logic(a) : 'X']
    case 'adder':
      return [xor(xor(a, b), c), or(and(a, b), and(c, xor(a, b)))]
    default:
      return ['X']
  }
}
// Union only explicit terminals. Geometry and label equality have no electrical effect.
class Nets {
  parent = new Map<string, string>()
  root(id: string): string {
    // No self-links. Most solver lookups are already a root or one hop away.
    let r = this.parent.get(id)
    if (r === undefined) return id
    let next = this.parent.get(r)
    if (next === undefined) return r
    do {
      r = next
      next = this.parent.get(r)
    } while (next !== undefined)
    let node = id
    while (node !== r) {
      const ancestor: string = this.parent.get(node)!
      if (ancestor === r) break
      this.parent.set(node, r)
      node = ancestor
    }
    return r
  }
  join(a: string, b: string) {
    const from = this.root(a),
      to = this.root(b)
    if (from !== to) this.parent.set(from, to)
  }
}
type Device = { dc?: (v: Bit[]) => Bit[]; p: Part; id: string; ins: string[]; outs: string[] }
const sequential = (p: Part) =>
  isClockedChip(p.type) || ['dff', 'tff', 'latch', 'reg4', 'count4'].includes(p.type)
export function compile(c: Circuit, l: Lib) {
  const nets = new Nets(),
    visible = new Set<string>(),
    roles = new Map<string, 'in' | 'out'>(),
    devices: Device[] = []
  const layout = pinTemplates(l)
  type Template = { exposed: Definition['ports']; ports: Set<string>; bridge: boolean; inner: Circuit }
  const templates = new Map<string, Template>()
  function instantiate(p: Part, def: Definition) {
    const signature = def.id + '|' + pinShape(p)
    let t = templates.get(signature)
    if (!t) {
      const exposed = externalPins(p, def, l)
      t = {
        exposed,
        ports: new Set(exposed.map((q) => q.target.id)),
        bridge: isBridge(def.circuit),
        inner: mapped(def, { ...p, overrides: undefined }),
      }
      templates.set(signature, t)
    }
    return t
  }
  type Scope = { c: Circuit; path: string; ports: Set<string> }
  const stack: Scope[] = [{ c, path: '', ports: new Set() }]
  let count = 0,
    addressBudget = 24_000_000,
    wireBudget = 500000
  while (stack.length) {
    const { c, path, ports } = stack.pop()!
    wireBudget -= c.wires.length
    addressBudget -= path.length * (c.wires.length * 2 + c.parts.length)
    if (wireBudget < 0 || addressBudget < 0) throw Error('complex')
    for (const w of c.wires) nets.join(path + key(w.a), path + key(w.b))
    for (const p of c.parts) {
      if (++count > 100000) throw Error('complex')
      if (isNote(p) || partDomain(p, l) !== 'digital') continue
      const id = path + p.id,
        pins = layout(p),
        addr = (pin: { id: string }) => id + '.' + pin.id
      if (!path)
        for (const q of pins) {
          const pin = addr(q)
          visible.add(pin)
          if (p.type !== 'junction') roles.set(pin, q.dir)
        }
      const def = familyView(l.get(p.impl ?? p.type), p)
      if (def) {
        const { exposed, bridge, ports: internal, inner } = instantiate(p, def)
        if (def.useTable && def.rules) {
          const addresses = (dir: string) => exposed.filter((q) => q.dir === dir).map(addr)
          devices.push({
            p: { ...p, type: def.id, params: undefined, rules: def.rules },
            id,
            ins: addresses('in'),
            outs: addresses('out'),
          })
          continue
        }
        if (bridge) {
          const addresses = (dir: string) => exposed.filter((q) => q.dir === dir).map(addr)
          devices.push({
            p: { ...p, type: def.id, params: undefined },
            id,
            dc: dcLogic(mapped(def, p), l, def.ports),
            ins: addresses('in'),
            outs: addresses('out'),
          })
          continue
        }
        for (const port of exposed) {
          nets.join(addr(port), id + '/' + key(port.target))
        }
        stack.push({ c: p.overrides ? mapped(def, p) : inner, path: id + '/', ports: internal })
      } else if (p.type !== 'junction' && !(ports.has(p.id) && p.type === 'input')) {
        devices.push({
          p,
          id,
          ins: pins.filter((q) => q.dir === 'in').map(addr),
          outs: pins.filter((q) => q.dir === 'out').map(addr),
        })
      }
    }
  }
  const sinks = new Map<string, Device[]>(),
    sources = new Map<string, string[]>()
  for (const d of devices) {
    d.ins = d.ins.map((i) => nets.root(i))
    for (const i of d.ins) {
      if (!sinks.has(i)) sinks.set(i, [])
      sinks.get(i)!.push(d)
    }
    for (const o of d.outs) {
      const r = nets.root(o)
      if (!sources.has(r)) sources.set(r, [])
      sources.get(r)!.push(o)
    }
  }
  // Immutable per-net driver metadata. A single driver needs no conflict scan.
  const multiple = new Map<string, string[]>()
  for (const [root, outs] of sources) if (outs.length > 1) multiple.set(root, outs)
  const dynamic = devices.some(
    ({ p }) =>
      p.type === 'clock' ||
      sequential(p) ||
      p.type === 'schmitt' ||
      p.params?.hysteresis ||
      p.params?.driverR ||
      p.params?.propDelay ||
      p.params?.riseDelay ||
      p.params?.fallDelay,
  )
  return { nets, visible, roles, devices, sinks, sources, multiple, dynamic }
}
export function solve(graph: ReturnType<typeof compile>, tick = 0, previous: Memory = new Map()) {
  const { nets, visible, devices, sinks, multiple } = graph
  const issues = new Set<Issue>(),
    signals: Signals = new Map(),
    drivers: Signals = new Map()
  const read = (r: string): Bit => signals.get(r) ?? 'Z'
  const levels = new Map<string, [number, number]>()
  for (const d of devices)
    if (d.p.params?.vHigh != null || d.p.params?.vLow != null)
      for (const o of d.outs) levels.set(o, [params(d.p, 'vLow'), params(d.p, 'vHigh')])
  const scales = new Map<string, number>()
  const voltage = (r: string, v: Bit) => (valid(v) ? (scales.get(r) ?? 5 * Number(v)) : NaN)
  const voltageConflicts = new Set<string>()
  const loads = new Map<string, number>()
  for (const d of devices)
    if (d.p.params?.loadC)
      for (const r of d.ins) loads.set(r, (loads.get(r) || 0) + params(d.p, 'loadC'))
  const seq = devices.filter((d) => sequential(d.p))
  const state: Memory = new Map()
  for (const d of seq)
    state.set(
      d.id,
      previous.get(d.id) ??
        (isClockedChip(d.p.type)
          ? initialChip(d.p, d.p.type)
          : { q: String(d.p.level) as Bit, clock: 'X' }),
    )
  for (const d of seq)
    if (d.outs.length === 4 && !state.get(d.id)?.vector)
      state.set(d.id, { ...state.get(d.id)!, vector: vector(params(d.p, 'initialValue'), 4) })
  function input(d: Device, r: string): Bit {
    const v = read(r)
    if (!valid(v) || (!scales.has(r) && d.p.params?.vil == null && d.p.params?.vih == null)) return v
    if (!params(d.p, 'vih') && params(d.p, 'vil') === 0) return v
    const volt = voltage(r, v),
      idx = d.id + ':' + r
    const value =
      volt >= params(d.p, 'vih')
        ? '1'
        : volt <= params(d.p, 'vil')
          ? '0'
          : params(d.p, 'hysteresis')
            ? (previous.get(idx)?.q ?? 'X')
            : 'X'
    state.set(idx, { q: value, clock: 'X' })
    return value
  }
  const queue = new Set(devices)
  let budget = Math.max(2000, devices.length * 50)
  function settle() {
    for (const d of queue) {
      queue.delete(d)
      if (--budget < 0) {
        issues.add('unstable')
        break
      }
      const p = d.p,
        t = p.type
      const compute = () => {
        const data = d.ins.map((r) => input(d, r))
        if (!d.dc) return combinational(p, data, evaluate)
        try {
          return d.dc(data)
        } catch {
          issues.add('singular')
          return d.outs.map(() => 'X' as Bit)
        }
      }
      let out: Bit[] =
        t === 'input'
          ? vector(widthOf(p) > 1 ? params(p, 'value') : p.level, widthOf(p))
          : t === 'high'
            ? ['1']
            : t === 'low'
              ? ['0']
              : t === 'clock'
                ? [Math.floor(tick / p.period) % 2 ? '1' : '0']
                : sequential(p)
                  ? (state.get(d.id)!.vector ?? [state.get(d.id)!.q])
                  : compute()
      if (p.params?.propDelay || p.params?.riseDelay || p.params?.fallDelay || p.params?.driverR) {
        out = out.map((target, i) => {
          const port = d.outs[i],
            owner = i ? d.id + '@' + i : d.id
          const rc = Math.LN2 * params(p, 'driverR') * (loads.get(nets.root(port)) ?? 0)
          const initial = t === 'input' ? vector(params(p, 'initialValue'), widthOf(p))[i] : ('X' as Bit)
          const last = previous.get(owner) ?? { q: initial, clock: 'X' as Bit }
          const delay = Math.ceil(
            (params(p, 'propDelay') + params(p, target === '1' ? 'riseDelay' : 'fallDelay') + rc) /
              1e-9 -
              1e-12,
          )
          const due = last.pending === target ? (last.due ?? tick) : tick + delay
          const q = target === last.q || due <= tick || !valid(target) ? target : last.q
          state.set(owner, { q, clock: 'X', pending: target, due })
          return q
        })
      }
      d.outs.forEach((o, i) => {
        const r = nets.root(o)
        const shared = multiple.get(r)
        let v: Bit = out[i],
          volt: number | undefined
        if (shared) {
          drivers.set(o, out[i])
          v = 'Z'
          voltageConflicts.delete(r)
          for (const source of shared) {
            const b = drivers.get(source) ?? 'Z'
            if (b === 'Z') continue
            if (valid(b)) {
              const active = levels.get(source)?.[Number(b)] ?? 5 * Number(b)
              if (volt !== undefined && active !== volt) voltageConflicts.add(r)
              volt = active
            }
            v = v === 'Z' || v === b ? b : 'X'
          }
          if (voltageConflicts.has(r)) v = 'X'
        } else if (valid(v)) volt = levels.get(o)?.[Number(v)] ?? 5 * Number(v)
        const previousLevel = scales.get(r)
        if (!valid(v) || volt === 5 * Number(v)) scales.delete(r)
        else if (volt !== undefined) scales.set(r, volt)
        if (read(r) === v && previousLevel === scales.get(r)) return
        signals.set(r, v)
        for (const next of sinks.get(r) || []) if (!sequential(next.p)) queue.add(next)
      })
    }
  }
  settle()
  // Sample edge-triggered elements together. Transparent latches settle between edges.
  for (let round = 0; round <= seq.length; round++) {
    for (const d of seq) {
      if (round > 0 && d.p.type !== 'latch') continue
      const [data, clock] = d.ins.map(read),
        last = state.get(d.id)!
      if (isClockedChip(d.p.type)) {
        const value = advanceChip(d.p, d.p.type, d.ins.map(read), last)
        if (value.vector!.some((b, i) => b !== last.vector![i])) queue.add(d)
        state.set(d.id, value)
        continue
      }
      if (last.vector) {
        const clk = read(d.ins.at(-1)!)
        let word = last.vector
        if (last.clock === '0' && clk === '1') {
          if (d.p.type === 'reg4') word = d.ins.slice(0, 4).map((k) => logic(read(k)))
          else if (clock === '1') word = vector(0, 4)
          else if (clock !== '0' || !valid(data) || isNaN(numberOf(word))) word = Array(4).fill('X')
          else if (data === '1') word = vector(numberOf(word) + 1, 4)
        }
        if (word !== last.vector) queue.add(d)
        state.set(d.id, { q: word[0], vector: word, clock: clk })
        continue
      }
      let q = last.q
      if (d.p.type === 'latch') {
        if (clock === '1') q = logic(data)
        else if (clock !== '0' && data !== q) q = 'X'
      } else if (last.clock === '0' && clock === '1') q = d.p.type === 'dff' ? logic(data) : xor(q, data)
      if (q !== last.q) queue.add(d)
      state.set(d.id, { q, clock })
    }
    if (!queue.size || budget < 0) break
    if (round === seq.length) {
      issues.add('unstable')
      break
    }
    settle()
  }
  let floating: string | undefined
  for (const r of sinks.keys())
    if (read(r) === 'Z') {
      floating = r
      break
    }
  let conflict = voltageConflicts.values().next().value
  if (!conflict)
    for (const [net, pins] of multiple) {
      const driven = pins.map((k) => drivers.get(k))
      if (driven.includes('0') && driven.includes('1')) {
        conflict = net
        break
      }
    }
  if (conflict) issues.add('conflict')
  if (floating) issues.add('floating')
  const problemNet = conflict ?? floating
  let problem: Result['problem']
  const values: Signals = new Map()
  const volts = new Map<string, number>()
  for (const addr of visible) {
    const net = nets.root(addr)
    if (!problem && net === problemNet && graph.roles.get(addr) === (conflict ? 'out' : 'in')) {
      const [id, pin] = addr.split('.')
      problem = { id, pin }
    }
    const value = issues.has('unstable') ? 'X' : read(net)
    values.set(addr, value)
    if (valid(value)) volts.set(addr, voltage(net, value))
  }
  for (const d of devices)
    if (!issues.has('unstable') && d.p.type === 'output' && !d.id.includes('/'))
      d.ins.forEach((r, i) => values.set(d.id + '.A' + (i || ''), input(d, r)))
  const result: Result = { volts, values, issues: [...issues], tick }
  if (problemNet && (result.issues[0] === 'floating' || result.issues[0] === 'conflict')) {
    // An internal net may have no external pin. Navigate to its owning instance.
    const owner = (graph.sinks.get(problemNet)?.[0]?.id ?? graph.sources.get(problemNet)?.[0])?.split(
      /[/.]/,
    )[0]
    if (problem || owner) result.problem = problem ?? { id: owner! }
  }
  return { result, state, drivers }
}
export function simulate(c: Circuit, l: Lib, tick = 0, previous?: Memory) {
  try {
    return solve(compile(c, l), tick, previous)
  } catch (e) {
    if (!(e instanceof Error) || e.message !== 'complex') throw e
    return {
      result: { values: new Map(), issues: ['complex'], tick } as Result,
      state: new Map() as Memory,
    }
  }
}
