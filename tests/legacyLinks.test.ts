import assert from 'node:assert/strict'
import test from 'node:test'
import { part, project, sheet, type Part, type Circuit } from '../src/core/model'
import { validLinks, linkKey } from '../src/core/legacyFields'
import { paste, remove, subset } from '../src/core/edit'
import { bundle, serialize, readFile } from '../src/core/packages'
function setLink(
  c: Circuit,
  from: string,
  a: NonNullable<Part['links']>[number],
  remove = false,
): Circuit {
  const key = linkKey(from, a)
  return {
    ...c,
    parts: c.parts.map((p) => {
      let links = p.links?.filter(
        (b) =>
          linkKey(p.id, b) !== key &&
          (remove || a.kind !== 'control' || p.id !== from || b.kind !== 'control'),
      )
      if (!remove && p.id === from) links = [...(links ?? []), a]
      if (!links?.length && !p.links) return p
      return { ...p, links: links?.length ? links : undefined }
    }),
  }
}
function linkedGroup(c: Circuit, selection: string[]) {
  const all = new Set(selection),
    edges = new Map<string, string[]>()
  for (const p of c.parts)
    for (const a of p.links ?? [])
      if (a.kind === 'mount') {
        for (const [u, v] of [
          [p.id, a.target],
          [a.target, p.id],
        ])
          edges.set(u, [...(edges.get(u) ?? []), v])
      }
  for (const id of all) for (const v of edges.get(id) ?? []) all.add(v)
  return [...all]
}
const l = new Map()
function body(type: string, id: string, x = 0, y = 0): Part {
  return {
    ...part(type, { x: 0, y: 0 }, id),
    id,
    physical: { x, y, width: 0.01, height: 0.01, depth: 0.001, estimated: false },
    heat: { boundary: 'isolated', watts: 0, capacity: 2 },
  }
}
const circuit = (...parts: Part[]): Circuit => ({ parts, wires: [] })
test('associations serialize, copy with remapped targets and never introduce electrical nets', () => {
  const a = body('fan', 'A'),
    b = body('sink', 'B')
  const base = circuit(a, b)
  const mounted = setLink(setLink(base, 'A', { kind: 'mount', target: 'B' }), 'A', {
    kind: 'airJet',
    target: 'B',
  })
  assert.deepEqual(mounted.wires, [])
  assert.deepEqual(linkedGroup(mounted, ['B']), ['B', 'A'])
  assert.deepEqual(
    readFile(serialize(bundle(mounted, l))),
    JSON.parse(JSON.stringify(bundle(mounted, l))),
  )
  const copy = paste(base, mounted, { x: 22, y: 22 })
  assert.equal(copy.circuit.parts[2].links![0].target, copy.circuit.parts[3].id)
  assert.equal(remove(mounted, ['B']).parts[0].links?.length, 0)
  assert.ok(validLinks(subset(mounted, ['A']), l))
  assert.throws(
    () => serialize(bundle(setLink(mounted, 'B', { kind: 'airJet', target: 'A' }), l)),
    /invalid/,
  )
  assert.throws(
    () =>
      serialize(
        project('bad', sheet('test', setLink(mounted, 'A', { kind: 'mount', target: 'missing' }))),
      ),
    /invalid/,
  )
})
