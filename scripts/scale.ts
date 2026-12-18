import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { cpus } from 'node:os'
import {
  area,
  geometry,
  library,
  part,
  project,
  sheet,
  wire,
  type Circuit,
  type Definition,
  type Part,
} from '../src/core/model'
import { bundle, merge, portList, readFile, serialize } from '../src/core/packages'
import { compile, solve } from '../src/simulation/digital'
const device = (type: string, id: string, x: number, y = 0): Part => ({
  ...part(type, { x, y }, id),
  id,
})
const link = (id: string, a: string, b: string, pin = 'A', out = 'Y') => ({
  ...wire({ id: a, pin: out }, { id: b, pin }),
  id,
})
function nand(index: number): Definition {
  const core = device(['nand', 'and', 'or'][index], 'G', 0)
  if (index === 2) core.params = { inverted: 3 }
  const circuit: Circuit = {
    parts: [
      device('input', 'A', -200, -60),
      device('input', 'B', -200, 60),
      core,
      device('output', 'Y', 360),
    ],
    wires: [link('a', 'A', 'G'), link('b', 'B', 'G', 'B'), link('y', index === 1 ? 'N' : 'G', 'Y')],
  }
  if (index === 1) {
    circuit.parts.push(device('not', 'N', 180))
    circuit.wires.push(link('n', 'G', 'N'))
  }
  return {
    id: 'model' + index,
    name: ['NAND', 'AND + inverter', 'De Morgan'][index],
    version: 1,
    description: '',
    circuit,
    ports: portList(circuit).map((q) => ({ ...q, id: q.name })),
  }
}
function repeated(n: number) {
  const c: Circuit = { parts: [], wires: [] }
  for (let i = 0; i < n; i++) {
    const v = 'V' + Math.floor(i / 25),
      u = 'U' + i
    if (i % 25 === 0) c.parts.push(device('high', v, i * 220 - 180, 160))
    c.parts.push({ ...device('nand', u, i * 220), impl: 'model' + (i % 3) })
    c.wires.push(link('a' + i, i ? 'U' + (i - 1) : v, u), link('b' + i, v, u, 'B'))
  }
  return { ...project('Scale ' + n, { ...sheet('Chain', c), id: 'chain' }), defs: [0, 1, 2].map(nand) }
}
function deep(n: number) {
  const defs: Definition[] = []
  for (let i = 0; i < n; i++) {
    const circuit = {
      parts: [
        device('input', 'A', -180),
        device(i ? 'layer' + (i - 1) : 'buf', 'G', 0),
        device('output', 'Y', 180),
      ],
      wires: [link('a', 'A', 'G'), link('y', 'G', 'Y')],
    }
    defs.push({
      id: 'layer' + i,
      name: 'Buffer ' + i,
      version: 1,
      description: '',
      circuit,
      ports: portList(circuit).map((q) => ({ ...q, id: q.name })),
    })
  }
  const c = {
    parts: [device('high', 'V', -180), device('layer' + (n - 1), 'U0', 0)],
    wires: [link('va', 'V', 'U0')],
  }
  return { ...project('Depth ' + n, { ...sheet('Deep', c), id: 'deep' }), defs }
}
const median = (a: number[]) => +a.sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(3)
const sample = (fn: () => unknown, n = 5) => {
  fn()
  const times = Array.from({ length: n }, () => {
    const start = performance.now()
    fn()
    return performance.now() - start
  })
  return median(times)
}
function measure(n: number, levels = 0) {
  globalThis.gc?.()
  const before = process.memoryUsage().heapUsed
  const d = levels ? deep(levels) : repeated(n),
    c = d.sheets[0].circuit,
    l = library(d.defs)
  const file = serialize(d),
    pkg = bundle(c, l),
    g = geometry(c, l),
    graph = compile(c, l)
  const end = solve(graph).result
  assert.deepEqual(end.issues, [])
  assert.equal(end.values.get('U' + (n - 1) + '.Y'), n % 2 === 0 || levels ? '1' : '0')
  const portable = serialize(pkg)
  if (n === 10000) {
    mkdirSync('.cache', { recursive: true })
    writeFileSync('.cache/chain.ewb', file)
  }
  const box = { x: -460, y: -400, w: 920, h: 800 }
  area(g, box) // Include any lazy picking index in retained heap.
  globalThis.gc?.()
  const retained = (process.memoryUsage().heapUsed - before) / 1048576
  const metrics = {
    name: d.name,
    parts: c.parts.length,
    wires: c.wires.length,
    definitions: d.defs.length,
    bytes: Buffer.byteLength(file),
    exportBytes: Buffer.byteLength(portable),
    naiveBytes: levels
      ? undefined
      : Buffer.byteLength(
          JSON.stringify({
            ...d,
            defs: [],
            sheets: [
              {
                ...d.sheets[0],
                circuit: {
                  ...c,
                  parts: c.parts.map((p) => (p.impl ? { ...p, impl: l.get(p.impl) } : p)),
                },
              },
            ],
          }),
        ),
    retainedMiB: globalThis.gc ? +retained.toFixed(2) : undefined,
    save: sample(() => serialize(d)),
    load: sample(() => readFile(file)),
    export: sample(() => serialize(bundle(c, l))),
    import: sample(() => {
      const x = readFile(portable)
      if (x.format === 'ewbs') merge([], x)
    }),
    geometry: sample(() => geometry(c, l)),
    select: sample(() => area(g, box), 21),
    compile: sample(() => compile(c, l)),
    settle: sample(() => solve(graph)),
    visibleElements: area(g, box).length,
  }
  console.log(JSON.stringify(metrics))
}
if (process.argv[2]) measure(Number(process.argv[2]), Number(process.argv[3] || 0))
else {
  console.log(
    process.version,
    process.platform,
    process.arch,
    cpus()[0]?.model,
    'ms, median of five after warmup (21 for select), retained heap after GC incl. model, serialized strings, geometry and picking index, compiled graph and solution',
  )
  for (const args of [['10'], ['500'], ['1', '64'], ['10000']])
    execFileSync(process.execPath, ['--expose-gc', '--import', 'tsx', process.argv[1], ...args], {
      stdio: 'inherit',
    })
}
