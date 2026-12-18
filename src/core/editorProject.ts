import { domain } from './devices'
import {
  isNote,
  library,
  partDomain,
  type Circuit,
  type Definition,
  type Lib,
  type Project,
  type Sheet,
  type Part,
} from './model'
import type { Bundle } from './packages'

// Remain compatible with v1 files without giving retired objects hit targets,
// palette entries, or any influence on selection and the electrical solver.
// A symbol survives the editor's immutable sheet spreads and undo/redo. It is
// unpacked before saving or posting data to a worker. It is never a file field.
const archived = Symbol('inactive objects')
type Archive = {
  hidden: Map<string, Part>
  originalOrder: string[]
  links: Map<string, NonNullable<Part['links']>>
  dielectric?: string
  returnPlane?: string
}
type Editable = { circuit: Circuit; [archived]?: Archive }
const inactive = (p: Part) => domain(p.type) === 'thermal'
export const activeAnalysis = (mode?: string) => mode !== 'thermal' && mode !== 'integrity'

function visible<T extends Editable>(owner: T): T {
  const { parts } = owner.circuit
  if (!parts.some(inactive)) return owner
  // In v1 these objects have no electrical terminals. Any wires connected
  // to them have already been rejected by the file validator.
  const hidden = new Map(parts.filter(inactive).map((p) => [p.id, p]))
  const links: Archive['links'] = new Map()
  const shown = parts
    .filter((p) => !hidden.has(p.id))
    .map((p) => {
      if (!p.links?.some((a) => hidden.has(a.target))) return p
      // Keep the original ordering and metadata for links to both visible
      // and archived parts. Removing a visible endpoint also drops its link.
      links.set(p.id, p.links)
      return { ...p, links: p.links.filter((a) => !hidden.has(a.target)) }
    })
  const { dielectric, returnPlane } = owner as Partial<Sheet>
  const archive = { hidden, links, originalOrder: parts.map((p) => p.id), dielectric, returnPlane }
  const result = { ...owner, circuit: { ...owner.circuit, parts: shown }, [archived]: archive }
  if ('dielectric' in result) delete result.dielectric
  if ('returnPlane' in result) delete result.returnPlane
  return result
}

function workspaceSheet(sheet: Sheet, l: Lib) {
  const s = visible(sheet)
  const old = !activeAnalysis(s.mode)
  if (!old && s.mode && !s.layoutOpen) return s
  const devices = s.circuit.parts.filter((p) => !isNote(p) && p.type !== 'junction')
  const inferred =
    devices.length && devices.every((p) => partDomain(p, l) === 'analog') ? 'analog' : undefined
  const mode = old ? inferred : (s.mode ?? inferred)
  if (!old && mode === s.mode && !s.layoutOpen) return s
  return {
    ...s,
    mode,
    layoutOpen: undefined,
    heatInterval: s.mode === 'thermal' ? (s.timestep ?? s.heatInterval) : s.heatInterval,
    timestep: old ? (mode === 'analog' ? s.analogInterval : undefined) : s.timestep,
  }
}

export function editorProject(doc: Project): Project {
  const defs = doc.defs.map(visible<Definition>)
  const l = library(defs)
  const sheets = doc.sheets.map((s) => workspaceSheet(s, l))
  return { ...doc, sheets, defs }
}

function restore<T extends Editable>(owner: T): T {
  const saved = owner[archived]
  if (!saved) return owner
  const { hidden, links, originalOrder, dielectric, returnPlane } = saved
  const active = new Map(owner.circuit.parts.map((p) => [p.id, p]))
  const parts: Part[] = []
  for (const id of originalOrder) {
    const o = hidden.get(id)
    if (o) {
      const kept = o.links?.filter((a) => hidden.has(a.target) || active.has(a.target))
      parts.push(kept?.length === o.links?.length ? o : { ...o, links: kept })
    } else {
      const p = active.get(id)
      if (p) {
        const retained = links.get(id)?.filter((a) => hidden.has(a.target) || active.has(a.target))
        parts.push(retained ? { ...p, links: retained } : p)
      }
    }
  }
  const originals = new Set(originalOrder)
  for (const p of active.values()) if (!originals.has(p.id)) parts.push(p)
  const result = {
    ...owner,
    circuit: { ...owner.circuit, parts },
    ...(dielectric ? { dielectric } : {}),
    ...(returnPlane ? { returnPlane } : {}),
  }
  delete result[archived]
  return result
}

export function storageProject(doc: Project): Project {
  if (![...doc.sheets, ...doc.defs].some((o) => archived in o)) return doc
  return { ...doc, sheets: doc.sheets.map(restore<Sheet>), defs: doc.defs.map(restore<Definition>) }
}

// A fragment import only places electrical content. Its original file is never
// rewritten. Full projects, including any hidden objects, use storageProject.
export function editorBundle(pkg: Bundle): Bundle {
  const defs = pkg.defs.map(visible<Definition>)
  const base = { ...pkg, defs }
  if (!pkg.header) return { ...base, circuit: visible(pkg).circuit }
  const { circuit, ...header } = workspaceSheet({ ...pkg.header, circuit: pkg.circuit }, library(defs))
  delete (header as { [archived]?: Archive })[archived]
  return { ...base, header, circuit }
}
