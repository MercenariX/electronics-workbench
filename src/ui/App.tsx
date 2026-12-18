import {title} from './symbols'
import {editorProject, storageProject, editorBundle} from '../core/editorProject'
import { rewire } from '../core/rewire'
import { drawDefinition, isDrawBlock } from '../core/drawBlocks'
import { DisplayOptions, DisplayContext, SpeedControls } from './DisplayOptions'
import { NativeExamplesMenu } from './NativeExamplesMenu'
import { useRunTarget } from './RunTarget'
import { Palette } from './Palette'
import { Find } from './Find'
import { SymbolTheme, useElectricalInput } from './Appearance'
import { WorkspaceContext, type Attach } from './Workspace'
import { Checkpoints } from './Checkpoints'
import { scaffold } from '../core/scaffold'
import {
  host,
  beside,
  canvasBox,
  draft,
  footprint,
  insertPackage,
  portable,
  withoutSheet,
} from '../core/spatial'
import {
  type Target,
  type Plan,
  activeModel,
  preferred,
  revisionOf,
  planChange,
  replacement,
  setDefault,
  migrate,
} from '../core/revisions'
import { contract } from '../simulation/contract'
import { ArrowLeft } from 'lucide-react'
import { familyView } from '../core/families'
import { reconnect } from '../core/reconfigure'
import { Handbook, Tour } from './Handbook'
import { SpiceImport } from './SpiceImport'
import { buildExample, type ExampleId } from '../core/circuits'
import { cmosLab, labSheet } from '../core/labs'
import { validBindings, matches, association, offersModels } from '../core/variants'
import { LabContext, LabBar, useLab, Scope } from './Lab'
import { domain } from '../core/devices'
import { RulesEditor, ExportDialog } from './Models'
import { pinsFor, partDomain, isTerminal } from '../core/model'
import { widthOf, params } from '../core/devices'
import { Dock } from './Dock'
import { PanelLeft, PanelRight } from 'lucide-react'
import { useState, useRef, useEffect, useEffectEvent, useMemo, type MouseEvent, type ReactNode } from 'react'
import {
  Settings as Cog,
  Plus,
  Play,
  Pause,
  Square,
  StepForward,
  ChevronDown,
  Undo2,
  Redo2,
  MousePointer2,
  Hand,
  Waypoints,
  Type,
  SquareDashed,
  RotateCw,
  FlipHorizontal2,
  Copy,
  Trash2,
  Save,
  FolderOpen,
  Maximize,
  Minimize,
  CircuitBoard,
  X,
  Grid3X3,
  Magnet,
  Activity,
  TriangleAlert,
  Cpu,
  Folder,
} from 'lucide-react'
import { Brand, Settings, Button, usePrefs, useSize, Dialog } from './base'
import { type View, type Point, home, midpoint, sub, fit, snapped, zoom, center } from '../core/geometry'
import { attachPlacement, type Placement } from '../core/wirePlacement'
import {
  type Project,
  type Sheet,
  type Circuit,
  type Part,
  type Wire,
  type Definition,
  type Kind,
  sheet,
  project,
  geometry,
  extent,
  part,
  reference,
  library,
  uid,
  empty,
  basic,
} from '../core/model'
import { elements, remove, modify, move, subset, expand, connected } from '../core/edit'
import { type Bundle, fragment, bundle, readFile, compatible, validate } from '../core/packages'
import { useRecovery } from './recovery'
import { signalPaths } from '../simulation/signalPaths'
import { saveFile, restore, backup } from '../core/storage'
import { example } from '../core/example'
import { translate, type Key } from '../locales/catalog'
import { Board, type Tool, type SegmentTarget } from './Board'
import { Inspector, Library } from './Panels'
import { Constructor, type PublishOptions } from './Constructor'
import { Experiments } from './Experiments'
import { Timing, useSimulation } from './Simulation'

type Modal =
  | { kind: 'chooseRunTarget'; step: boolean; reason: 'chooseRunTarget' | 'wrongRunTarget' }
  | { kind: 'rules'; part: Part }
  | { kind: 'export'; pkg: Bundle; full: Bundle; name: string }
  | {
      kind:
        | 'settings'
        | 'shortcuts'
        | 'guide'
        | 'spice'
        | 'labExamplesMenu'
        | 'checkpoints'
        | 'palette'
        | 'findParts'
        | 'experiments'
    }
  | { kind: 'name'; action: Key; value: string }
  | {
      kind: 'component'
      c: Circuit
      old?: Definition
      direct?: string
      attach?: Attach
      selected?: Target[]
      publish?: boolean
    }
  | { kind: 'confirm'; message: Key; detail?: string; run: () => void }
type Menu = { x: number; y: number; items: (Key | null)[]; title?: Key; segment?: SegmentTarget }
type Readout = 'voltage' | 'current'
type Frame = { doc: Project; ids: string[] }
import { defaults, chord, insertKeys } from './keys'
const tools: Tool[] = ['select', 'pan', 'wire', 'text', 'region']
const regular = (x: number) => Math.round(x * 100) / 100
function boot() {
  try {
    const doc = restore()
    if (doc) return { doc:editorProject(doc), ids: [], first: false }
  } catch {
    try {
      const doc = restore(backup)
      if (doc) return { doc:editorProject(doc), ids: [], first: false, warning: true }
    } catch {}
    return { doc: example(), ids: ['U1'], first: true, warning: true }
  }
  return { doc: example(), ids: ['U1'], first: true }
}
export function App() {
  const prefs = usePrefs(),
    { pref } = prefs,
    t = useMemo(() => translate(pref.lang), [pref.lang])
  const shortcut: Partial<Record<Key, string>> = { ...defaults, ...pref.keys }
  const [start] = useState(boot)
  const [locked, lock] = useState(false)
  const [tour, walk] = useState(!pref.tourDone && start.first)
  const finishTour = () => {
    walk(false)
    prefs.update({ tourDone: true })
  }
  const [doc, update] = useState(start.doc),
    [ids, select] = useState<string[]>(start.ids)
  const [tool, choose] = useState<Tool>('select'),
    [placing, arm] = useState<string>(),
    [incoming, stage] = useState<Bundle>()
  const [menu, popup] = useState<Menu>(),
    [modal, show] = useState<Modal>(),
    [wide, full] = useState(false),
    [timing, plot] = useState(false)
  const [msg, notify] = useState<Key | undefined>(start.warning ? 'invalid' : undefined)
  const persisted = useMemo(() => storageProject(doc),[doc])
  const persist = useRecovery(persisted)
  const [trail, navigate] = useState<(Target & { view: View })[]>([])
  const [designs, prepare] = useState<Record<string, Attach>>({})
  const [epoch, bump] = useState(0)
  const { size, ref } = useSize()
  const file = useRef<HTMLInputElement>(null),
    inputName = useRef<HTMLInputElement>(null)
  const past = useRef<Frame[]>([]),
    future = useRef<Frame[]>([]),
    clipboard = useRef<Bundle | undefined>(undefined)
  const tab = doc.sheets.find((s) => s.id === doc.active)!,
    c = tab.circuit,
    v = tab.view
  const l = useMemo(() => library(doc.defs), [doc.defs])
  const scope = useRunTarget(tab, l, ids, epoch)
  const electrical = useElectricalInput(scope.circuit, l)
  const sim = useSimulation(electrical.c, electrical.l, doc.speed, scope.key)
  useEffect(() => {
    if (scope.invalid) {
      scope.clear()
      if (scope.changed) {
        sim.stop()
        bump((n) => n + 1)
        notify('scopeReset')
      }
    }
  }, [scope.invalid, scope.changed])
  const selected = new Set(ids),
    parts = c.parts.filter((o) => selected.has(o.id)),
    isGroup = elements(c).some((o) => selected.has(o.id) && o.group)
  const pending = designs[tab.id]
  const old = tab.source ? l.get(tab.source) : undefined
  const one = parts.length === 1 ? parts[0] : undefined
  const instance = one && l.get(one.impl ?? one.type)
  const setTool = (k: Tool) => {
    arm(undefined)
    choose(k)
    stage(undefined)
  }
  const replaceTab = (p: Partial<Sheet>): Project => ({
    ...doc,
    sheets: doc.sheets.map((s) => (s === tab ? { ...tab, ...p } : s)),
  })
  const view = (view: View) =>
    update((d) => ({ ...d, sheets: d.sheets.map((s) => (s.id === tab.id ? { ...s, view } : s)) }))
  const snap = (pt: Point) => snapped(pt, pref.snap ? pref.step : 0)
  function frame() {
    return { doc, ids }
  }
  function commit(next: Project, sel = ids) {
    if (next === doc || locked) return
    past.current = [...past.current.slice(-79), frame()]
    future.current = []
    update(next)
    select(sel)
  }
  function autoMode(circuit: Circuit) {
    // Switch once when an I/O becomes electrical, even beside a separate
    // logic circuit. Respect subsequent explicit mode changes.
    if (tab.mode === 'analog' || circuit.wires === c.wires) return {}
    const candidates = circuit.parts.filter((p) => p.domain === 'analog' && isTerminal(p.type))
    if (!candidates.length) return {}
    const previous = new Set(c.parts.filter((p) => p.domain === 'analog').map((p) => p.id))
    if (!candidates.some((p) => !previous.has(p.id))) return {}
    return { mode: 'analog' as const, timestep: tab.analogInterval }
  }
  const edit = (circuit: Circuit, sel = ids) => {
    if (circuit !== c) {
      const alive = (id?: string) => (id && circuit.parts.some((p) => p.id === id) ? id : undefined)
      commit(
        replaceTab({
          circuit,
          ...autoMode(circuit),
          returnPlane: alive(tab.returnPlane),
          dielectric: alive(tab.dielectric),
        }),
        sel,
      )
    }
  }
  const change = (patch: Partial<Part & Wire>) => {
    if (one && patch.rules && (one.impl || one.rules)) {
      const plan = planChange(doc, [{ sheet: tab.id, ids: [one.id] }], (p, l) => {
        const r = replacement(p, p.type, l)
        if (r.next) r.next = { ...r.next, rules: patch.rules }
        if (p.rules) r.loss = r.loss.filter((x) => x !== '#')
        return r
      })
      return apply(plan)
    }
    if (one && instance && patch.overrides && !validBindings(instance, { ...one, ...patch }))
      return notify('badRange')
    if (one && (patch.params || Object.hasOwn(patch, 'count'))) {
      try {
        const result = reconnect(c, l, new Map([[one.id, { ...one, ...patch }]]))
        if (result.pins.length) {
          return show({
            kind: 'confirm',
            message: 'disconnectPins',
            detail:
              result.pins.slice(0, 32).join(', ') + ' · ' + result.removed.length + ' ' + t('wires'),
            run: () => edit(result.circuit, [one.id]),
          })
        }
        if (Object.hasOwn(patch, 'count')) return edit(result.circuit)
      } catch {
        return notify('badSymbol')
      }
    }
    edit(
      modify(
        c,
        ids,
        (p) => ({ ...p, ...patch }),
        (w) => ({ ...w, ...patch }),
      ),
    )
  }
  function cmos() {
    const { def, s } = cmosLab()
    while (doc.defs.some((o) => o.name === def.name && o.version === def.version)) def.version++
    s.view = fit(extent(geometry(s.circuit, l)), size, 65, 1.35)
    commit({ ...doc, active: s.id, sheets: [...doc.sheets, s], defs: [...doc.defs, def] }, [])
    setTool('select')
  }
  const problem = sim.result.problem
  const culprit = problem && electrical.c.parts.find(p=>p.id===problem.id)
  const terminal = culprit && problem?.pin && pinsFor(culprit,l).find(pin=>pin.id===problem.pin)
  const targetName = culprit ? (culprit.ref || culprit.label || title(culprit.type,t,l)) + (terminal ? ' · '+(terminal.name||terminal.id) : '') : ''
  const paths = useMemo(() =>
    scope.active && tab.mode !== 'analog' && pref.showCurrent && sim.graph
      ? signalPaths(electrical.c.wires,sim.graph,sim.result.values,sim.drivers)
      : undefined, [scope.active, tab.mode, pref.showCurrent, sim.graph, sim.result.values, sim.drivers, electrical.c.wires])
  const speedControls = (
    <SpeedControls
      prefs={prefs}
      analog={tab.mode === 'analog'}
      speed={doc.speed}
      setSpeed={(speed) => update((d) => ({ ...d, speed }))}
      t={t}
    />
  )
  const lab = useLab({
    speedControls,
    paths,
    levels: sim.result.values,
    electrical,
    runCircuit: scope.circuit,
    target: scope.target,
    locked: !!scope.active,
    tab,
    l,
    t,
    volts: sim.result.volts,
    epoch,
    tick: sim.tick,
    playing: sim.mode === 'running',
    pref,
    ids,
    patch: (p) => commit(replaceTab(p)),
    select,
    scope: () => plot(!timing),
    reset: () => action('reset'),
  })
  useEffect(() => {
    if (scope.active && lab.blocked && sim.mode !== 'ready') {
      sim.stop()
      if (!scope.active.target.members) select([])
      scope.clear()
    }
  }, [scope.active, lab.blocked, sim.mode])
  const history = (back: boolean) => {
    const a = back ? past : future,
      b = back ? future : past
    const entry = a.current.pop()
    if (entry) {
      b.current.push(frame())
      update(entry.doc)
      select(entry.ids)
      setTool('select')
    }
  }
  function switchTab(id: string) {
    select([])
    setTool('select')
    navigate([])
    update({ ...doc, active: id })
  }
  function launchExample(id: ExampleId) {
    const s = buildExample(id, t)
    addTab({ ...s, view: fit(extent(geometry(s.circuit, l)), size, 52, 1.15) })
  }
  function addTab(s: Sheet) {
    if (doc.sheets.length >= 512) return notify('complex')
    navigate([])
    commit({ ...doc, sheets: [...doc.sheets, s], active: s.id }, [])
    setTool('select')
  }
  function go(s: Sheet, sel: string[] = [], center = true) {
    const fresh = !doc.sheets.some((o) => o.id === s.id)
    if (fresh && doc.sheets.length >= 512) return notify('complex')
    if (s.id !== tab.id) navigate((old) => [...old.slice(-127), { sheet: tab.id, view: tab.view, ids }])
    const next = center
      ? {
          ...s,
          view: fit(
            sel.length ? extent(geometry(s.circuit, l), sel) : footprint(s.circuit, l),
            size,
            38,
            sel.length ? 2 : 1.22,
          ),
        }
      : s
    const result = {
      ...doc,
      sheets: fresh ? [...doc.sheets, next] : doc.sheets.map((o) => (o.id === s.id ? next : o)),
      active: s.id,
    }
    if (fresh) commit(result, sel)
    else {
      update(result)
      select(sel)
    }
    setTool('select')
  }
  function back() {
    const steps = [...trail]
    while (steps.length) {
      const last = steps.pop()!,
        s = doc.sheets.find((s) => s.id === last.sheet)
      if (!s) continue
      const alive = new Set(elements(s.circuit).map((o) => o.id))
      update({
        ...doc,
        active: s.id,
        sheets: doc.sheets.map((o) => (o === s ? { ...s, view: last.view } : o)),
      })
      select(last.ids.filter((k) => alive.has(k)))
      navigate(steps)
      setTool('select')
      return
    }
    switchTab(host(tab))
  }
  const ask = (message: Key, run: () => void) => show({ kind: 'confirm', message, run })
  function apply(plan: Plan, notes: string[] = [], then?: () => void) {
    const { doc: result, skipped, loss, changed, created } = plan
    if (!changed && skipped.length && result === doc) return notify('incompatiblePins')
    if (result.defs.length > 2048 || result.sheets.length > 512) return notify('complex')
    try {
      validate(result)
    } catch {
      return notify('cyclicModel')
    }
    const finish = () => {
      commit(result, result.active === tab.id ? ids : [])
      show(undefined)
      then?.()
    }
    const detail = [...notes]
    if (skipped.length)
      detail.push(t('modelSkipped') + ' · ' + skipped.length + '\n' + skipped.slice(0, 12).join(', '))
    if (loss.length)
      detail.push(
        t('modelLoss') +
          ' · ' +
          loss.length +
          '\n' +
          loss.slice(0, 12).join(', ').replaceAll('#', t('truth')).replaceAll('@', t('legacyData')),
      )
    if (created) detail.push(t('modelCopies') + ' · ' + created)
    if (detail.length)
      show({
        kind: 'confirm',
        message: 'modelReview',
        detail: [t('modelChanges') + ' · ' + changed, ...detail].join('\n'),
        run: finish,
      })
    else finish()
  }
  function proof(source: Part[], target: string, project: Project) {
    const lib = library(project.defs),
      notes = new Set<string>(),
      tested = new Set<string>()
    for (const p of source) {
      const key = JSON.stringify([p.type, p.params, p.overrides, p.count])
      if (tested.has(key)) continue
      if (tested.size >= 64) {
        notes.add(t('complex'))
        break
      }
      tested.add(key)
      const r = replacement(p, target, lib)
      if (!r.next?.impl) continue
      const result = contract(r.next, lib)
      if (result && 'actual' in result)
        notes.add(t('trialModel') + ' ' + result.input + ' → ' + result.actual + ' ≠ ' + result.expected)
      else if (result && 'issue' in result && result.issue !== 'terminalOnly') notes.add(t(result.issue))
    }
    return [...notes]
  }
  function models(source: Part[], target: string, setup = doc, scope?: Target[]) {
    const plan = planChange(setup, scope ?? [{ sheet: tab.id, ids: source.map((o) => o.id) }], (p, l) =>
      replacement(p, target, l),
    )
    if (!plan.changed && plan.skipped.length) return notify('incompatiblePins')
    apply(plan, proof(source, target, setup))
  }
  function previousTargets(d: Definition) {
    const last = trail.at(-1)
    const chosen: Target[] = []
    for (const item of [{ sheet: tab.id, ids }, ...(last ? [last] : [])]) {
      const s = doc.sheets.find((o) => o.id === item.sheet)
      const selected = new Set(item.ids)
      const relevant = s?.circuit.parts
        .filter((p) => selected.has(p.id) && activeModel(p) === d.id)
        .map((p) => p.id)
      if (relevant?.length) chosen.push({ sheet: item.sheet, ids: relevant })
    }
    return chosen
  }
  function editDefinition(d: Definition, spatial = false) {
    if (d.tableOnly)
      return show({ kind: 'component', c: d.circuit, old: d, selected: previousTargets(d) })
    const drafts = doc.sheets.filter((s) => s.source === d.id && s.generatedSize === d.family?.size)
    const local = drafts.find((o) => o.placement && host(o) === host(tab))
    const existing = spatial ? local : (local ?? drafts[0])
    if (existing) return go(existing, [], !!existing.placement)
    const s = draft(d, l, size)
    go(spatial ? beside(doc, tab, s, l) : s)
  }
  function link(s: Sheet) {
    show({
      kind: 'component',
      c: s.circuit,
      attach: { source: s.id, target: { sheet: tab.id, ids: parts.map((o) => o.id) } },
    })
  }
  function makeDesign(spatial: boolean) {
    if (!parts[0] || !offersModels(parts[0], l)) return notify('incompatiblePins')
    const p = parts[0]
    const s = sheet(t('customModel') + ' · ' + p.ref.slice(0, 80), scaffold(p, l))
    s.mode = l.get(p.type)?.kind === 'analog' || domain(p.type) === 'analog' ? 'analog' : 'digital'
    prepare({
      ...designs,
      [s.id]: { source: s.id, target: { sheet: tab.id, ids: parts.map((o) => o.id) } },
    })
    go(spatial ? beside(doc, tab, s, l) : s)
  }
  function open(id: string) {
    const p = c.parts.find((o) => o.id === id)
    if (!p) return
    const d = familyView(l.get(activeModel(p)), p)
    if (p.rules) return show({ kind: 'rules', part: p })
    if (!d) {
      if (p.type === 'text' || p.type === 'region')
        show({ kind: 'name', value: p.label, action: 'label' })
      return
    }
    if (d.tableOnly)
      return show({
        kind: 'component',
        c: d.circuit,
        old: d,
        direct: p.id,
        selected: [{ sheet: tab.id, ids: [p.id] }],
      })
    editDefinition(d)
  }
  function setProject(next: Project) {
    navigate([])
    prepare({})
    commit(editorProject(next), [])
    setTool('select')
    plot(false)
    bump((n) => n + 1)
  }
  function confirm(next: Project) {
    show({ kind: 'confirm', message: 'replace', run: () => setProject(next) })
  }
  function exportCircuit(source: Circuit, whole: boolean) {
    try {
      const pkg = portable(doc, tab, source, false, whole)
      const full = portable(doc, tab, source, true, whole)
      if (pkg.defs.length || full.defs.length || source.parts.some((p) => p.rules))
        show({ kind: 'export', pkg, full, name: tab.name })
      else void save(pkg, tab.name)
    } catch {
      notify('invalid')
    }
  }
  async function save(data: Project | Bundle, name: string) {
    try {
      if (await saveFile(data.format==="ewb" ? storageProject(data) : data, name)) notify('saved')
    } catch {
      notify('saveError')
    }
  }
  function loadData(data: string) {
    try {
      const imported = readFile(data)
      if (imported.format === "ewb") return confirm(imported)
      const d = editorBundle(imported)
      if (!d.circuit.parts.length) {
        commit(insertPackage(doc, d, { x: 0, y: 0 }, size).doc)
        notify('libraryAdded')
        return
      }
      setTool('select')
      stage(d)
      arm('package')
    } catch {
      notify('invalid')
    }
  }
  async function load(f: File) {
    try {
      if (f.size > 10000000) throw Error()
      loadData(await f.text())
    } catch {
      notify('invalid')
    }
  }
  function insert(pkg: Bundle, where?: Point) {
    try {
      const delta = where
        ? snap(sub(where, midpoint(extent(geometry(pkg.circuit, library(pkg.defs))))))
        : { x: 40, y: 40 }
      const result = insertPackage(doc, pkg, delta, size)
      if (result.doc.active !== tab.id) navigate([...trail, { sheet: tab.id, ids, view: tab.view }])
      commit(result.doc, result.ids)
    } catch {
      notify('invalid')
    }
  }
  function place(pt: Point, type = placing, placement?: Placement) {
    if (incoming && type === 'package') insert(incoming, pt)
    else if (type && isDrawBlock(type) && !l.has(type)) {
      const definition = drawDefinition(type, t)
      const p = { ...part(type, pt, reference(c, type)), ...placement?.shape }
      const circuit = attachPlacement(
        { ...c, parts: [...c.parts, p] },
        new Map(l).set(type, definition),
        p.id,
        placement,
      )
      commit(
        {
          ...replaceTab({ circuit }),
          defs: [...doc.defs, definition],
        },
        [p.id],
      )
    } else if (type && ((basic.includes(type as Kind) && domain(type)!=='thermal') || l.has(type))) {
      const p = preferred(
        {
          ...part(
            type, pt, reference(c, type), type === 'text' ? t('text') : '',
            l.get(type)?.image ? undefined : l.get(type)?.color,
          ),
          ...placement?.shape,
        },
        doc,
        l,
      )
      p.housing = l.get(activeModel(p))?.housing
      const circuit = attachPlacement({ ...c, parts: [...c.parts, p] }, l, p.id, placement)
      const mode = l.get(type)?.kind ?? domain(type)
      if (!tab.mode && mode === 'analog' && !c.parts.some((o) => o.type !== 'junction' && pinsFor(o, l).length))
        commit(replaceTab({ mode, circuit }), [p.id])
      else edit(circuit, [p.id])
      if (type === 'text') show({ kind: 'name', action: 'label', value: p.label })
    }
    setTool('select')
  }
  function disabled(k: Key) {
    if (
      locked &&
      ![
        'save',
        'saveAs',
        'copy',
        'settings',
        'guide',
        'tour',
        'run',
        'runSheet',
        'runRegion',
        'pause',
        'step',
        'stop',
        'reset',
        'timing',
        'fit',
        'fitSelection',
        'grid',
        'zoomIn',
        'zoomOut',
        'resetZoom',
        'resetInterface',
        'expand',
        'library',
        'properties',
        'pan',
        'select',
      ].includes(k)
    )
      return true
    switch (k) {
      case 'wire':
        return !!scope.active
      case 'modelTab':
      case 'modelRegion':
        return !parts.length || !parts.every((p) => offersModels(p, l))
      case 'regionBack':
        return !trail.length && !tab.placement
      case 'zoomPart':
        return !one
      case 'internals':
        return !instance && !one?.rules
      case 'copy':
      case 'cut':
      case 'duplicate':
      case 'export':
      case 'rotate':
      case 'mirror':
        return !parts.length
      case 'group':
        return ids.length < 2
      case 'ungroup':
        return !isGroup
      case 'disconnectWires':
        return !!scope.active || !parts.some((p) => p.type !== 'junction' && c.wires.some((w) => w.a.id === p.id || w.b.id === p.id))
      case 'delete':
      case 'connected':
      case 'fitSelection':
        return !ids.length
      case 'selectAll':
      case 'exportSheet':
        return !c.parts.length
      case 'paste':
        return !clipboard.current
      case 'undo':
        return !past.current.length
      case 'redo':
        return !future.current.length
      case 'exportLib':
        return !doc.defs.length
      case 'restore':
        try {
          return !localStorage.getItem(backup)
        } catch {
          return true
        }
      case 'removeSheet':
        return doc.sheets.length === 1
      case 'runRegion':
        return !!scope.active || one?.type !== 'region'
      case 'runSheet':
        return (
          !!scope.active ||
          !c.parts.some((p) => p.type !== 'region' && p.type !== 'text' && partDomain(p, l) === lab.mode)
        )
      case 'step':
      case 'run':
        return !scope.target?.region && lab.blocked && sim.mode !== 'running'
      case 'stop':
        return sim.mode === 'ready'
      default:
        return false
    }
  }
  const [pendingRegion, queueRegion] = useState<{ id: string; step: boolean }>()
  useEffect(() => {
    if (!pendingRegion) return
    queueRegion(undefined)
    if (scope.target?.region === pendingRegion.id && !scope.target.switchTo && !scope.active)
      run(pendingRegion.step)
  }, [pendingRegion])
  function run(step: boolean, whole = false) {
    if (!scope.active && sim.mode === 'ready') {
      const target = whole ? {} : scope.resolve()
      if (target.issue) return notify(target.issue)
      if (target.region && target.switchTo) {
        if (locked) return notify('wrongRunTarget')
        const analogInterval = lab.mode === 'analog' ? tab.timestep : tab.analogInterval
        queueRegion({ id: target.region, step })
        commit(
          replaceTab({
            mode: target.switchTo,
            analogInterval,
            timestep: target.switchTo === 'analog' ? analogInterval : undefined,
          }),
        )
        return
      }
      if (target.region && lab.blocked) return notify(lab.warnings ?? 'wrongRunTarget')
      if (target.prompt) return show({ kind: 'chooseRunTarget', reason: target.prompt, step })
      scope.begin(target, sim.result.values)
    }
    if (step) sim.step()
    else sim.run()
  }
  function action(k: Key) {
    popup(undefined)
    if (disabled(k)) return
    if (Object.hasOwn(insertKeys, k)) {
      setTool('select')
      return arm(insertKeys[k as keyof typeof insertKeys][0])
    }
    if (tools.includes(k as Tool)) {
      return setTool(k as Tool)
    }
    switch (k) {
      case 'insertPart':
        full(false)
        prefs.update({ showLeft: true })
        requestAnimationFrame(() => {
          document.querySelector<HTMLInputElement>('[data-component-search]')?.focus()
        })
        return
      case 'palette':
      case 'experiments':
      case 'findParts':
        return show({ kind: k })
      case 'checkpoints':
        return show({ kind: 'checkpoints' })
      case 'modelTab':
      case 'modelRegion':
        return makeDesign(k === 'modelRegion')
      case 'regionBack':
        return back()
      case 'regionFit':
        return view(fit(canvasBox(doc, tab, l), size, 28, 1.25))
      case 'newRegion':
        return go(beside(doc, tab, sheet(t('canvasRegion') + ' ' + (doc.sheets.length + 1)), l))
      case 'zoomPart':
        if (one) view(fit(extent(geometry(c, l), [one.id]), size, 65, 3))
        return
      case 'properties':
        full(false)
        prefs.update({ showRight: true })
        return
      case 'library':
        full(false)
        prefs.update({ showLeft: wide || !pref.showLeft })
        return
      case 'newProject':
        return confirm(project(t('newProject'), sheet(t('sheet') + ' 1')))
      case 'labExamplesMenu':
        return show({ kind: 'labExamplesMenu' })
      case 'example': {
        const p = example()
        p.sheets[0].view = fit(extent(geometry(p.sheets[0].circuit, new Map())), size, 45, 1.1)
        return confirm(p)
      }
      case 'spice':
        return show({ kind: 'spice' })
      case 'open':
        if (window.workbenchFiles)
          window.workbenchFiles
            .open()
            .then((d) => {
              if (d !== undefined) loadData(d)
            })
            .catch(() => notify('invalid'))
        else file.current?.click()
        return
      case 'newSheet':
        return addTab(sheet(t('sheet') + ' ' + (doc.sheets.length + 1)))
      case 'duplicateSheet':
        return addTab({
          ...tab,
          source: undefined,
          generatedSize: undefined,
          id: uid(),
          name: tab.name.slice(0, 100) + ' (2)',
        })
      case 'removeSheet':
        return show({
          kind: 'confirm',
          message: 'closeSheet',
          run: () => {
            commit(withoutSheet(doc, tab.id), [])
            navigate([])
            setTool('select')
          },
        })
      case 'rename':
      case 'saveAs':
      case 'renameSheet':
        return show({ kind: 'name', action: k, value: k === 'renameSheet' ? tab.name : doc.name })
      case 'save':
        return void save(doc, doc.name)
      case 'restore':
        try {
          const p = restore(backup)
          if (!p) throw Error()
          confirm(p)
        } catch {
          notify('invalid')
        }
        return
      case 'export':
        return exportCircuit(fragment(c, ids, l), false)
      case 'exportSheet':
        return exportCircuit(c, true)
      case 'exportLib':
        return void save(
          {
            format: 'ewbs',
            version: 1,
            defs: doc.defs,
            defaults: doc.defaults,
            symbols: doc.symbols,
            circuit: empty(),
          },
          doc.name,
        )
      case 'tour':
        return walk(true)
      case 'settings':
      case 'guide':
        return show({ kind: k })
      case 'undo':
      case 'redo':
        return history(k === 'undo')
      case 'selectAll':
        return select(elements(c).map((e) => e.id))
      case 'connected':
        return select(expand(c, connected(c, ids)))
      case 'copy':
      case 'cut':
        clipboard.current = { ...bundle(subset(c, ids), l), symbols: doc.symbols }
        if (k === 'copy') return
      case 'disconnectWires': {
        const selected = new Set(parts.filter((p) => p.type !== 'junction').map((p) => p.id))
        let next = c
        for (const wire of c.wires) {
          if (selected.has(wire.a.id) && selected.has(wire.b.id)) continue
          for (const side of ['a','b'] as const) {
            const terminal = wire[side]
            if (!selected.has(terminal.id)) continue
            const g = geometry(next, l)
            const point = g.pins.get(terminal.id + '.' + terminal.pin)
            if (point) next = rewire(next, l, g, wire.id, side, { x: point.x, y: point.y })
          }
        }
        if (next !== c) edit(next)
        return
      }
      case 'delete':
        return edit(remove(c, ids), [])
      case 'duplicate':
        return insert({ ...bundle(subset(c, ids), l), symbols: doc.symbols })
      case 'paste':
        if (clipboard.current) insert(clipboard.current!, v)
        return
      case 'rotate':
        return edit(move(c, ids, { x: 0, y: 0 }, 1, l))
      case 'mirror':
        return edit(modify(c, ids, (p) => ({ ...p, flip: !p.flip })))
      case 'group':
      case 'ungroup':
        return change({ group: k === 'group' ? uid() : undefined })
      case 'fit':
      case 'fitSelection':
        return view(
          c.parts.length
            ? fit(extent(geometry(c, l), k === 'fit' ? undefined : ids), size, 72, k === 'fit' ? 1.6 : 3)
            : home,
        )
      case 'resetInterface':
        return prefs.update({uiScale:100})
      case 'resetZoom':
        return view({ ...v, z: 1 })
      case 'zoomIn':
      case 'zoomOut':
        return view(zoom(v, size, center(size), k === 'zoomIn' ? 1.25 : 0.8))
      case 'grid':
        return prefs.update({ grid: !pref.grid })
      case 'snap':
        return prefs.update({ snap: !pref.snap })
      case 'expand':
        return full(!wide)
      case 'runRegion':
        return run(false)
      case 'runSheet':
        return run(false, true)
      case 'run':
      case 'pause':
        return run(false)
      case 'step':
        return run(true)
      case 'stop':
      case 'reset':
        const members = scope.active?.target.members
        scope.clear()
        if (
          c.parts.some(
            (p) =>
              (!members || members.has(p.id)) && p.type === 'input' && p.params?.initialValue != null,
          )
        )
          edit({
            ...c,
            parts: c.parts.map((p) =>
              (!members || members.has(p.id)) && p.type === 'input' && p.params?.initialValue != null
                ? widthOf(p) === 1
                  ? { ...p, level: params(p, 'initialValue') as 0 | 1 }
                  : { ...p, params: { ...p.params, value: params(p, 'initialValue') } }
                : p,
            ),
          })
        sim.stop()
        bump((n) => n + 1)
        return
      case 'timing':
        return plot(!timing)
      case 'newTruth':
        return show({ kind: 'component', c: empty() })
      case 'create':
      case 'publish': {
        const source = k === 'publish' || !parts.length ? c : fragment(c, ids, l, true)
        if (k === 'publish' && !source.parts.length) return notify('noPorts')
        const existing = k === 'publish' ? old : undefined
        return show({
          kind: 'component',
          c: source,
          old: existing,
          attach: k === 'publish' && !existing ? pending : undefined,
          selected: existing ? previousTargets(existing) : undefined,
          publish:
            k === 'publish' || (!parts.length && source === c && source.parts.length > 0 && !tab.source),
        })
      }
      case 'internals':
        if (one) open(one.id)
        return
      case 'upgrade':
        if (instance) {
          const next = doc.defs
            .filter((o) => compatible(instance, o) && (!one?.impl || matches(one, o, l)))
            .sort((a, b) => b.version - a.version)[0]
          if (next && one)
            apply(
              planChange(doc, [{ sheet: tab.id, ids: [one.id] }], (p, l) =>
                replacement(p, next.id, l, true),
              ),
            )
        }
        return
    }
  }
  useEffect(() => {
    // A sheet stores its world center and scale. Panels resize the viewport,
    // so only fit the starter circuit and leave restored or edited views alone.
    if (!start.first || !ref.current) return
    const { clientWidth: w, clientHeight: h } = ref.current
    const a = fit(extent(geometry(c, l)), { w, h }, Math.max(26, Math.min(w, h) * 0.077), 1.2)
    view({ ...a, z: regular(a.z) })
  }, [])
  useEffect(() => {
    if (msg) {
      const timer = setTimeout(() => notify(undefined), 4000)
      return () => clearTimeout(timer)
    }
  }, [msg])
  // Keep one key listener through pointer-up renders and simulation ticks.
  const keyDown = useEffectEvent((e: KeyboardEvent) => {
      if (
        shortcut.resetInterface &&
        chord(e) === shortcut.resetInterface &&
        (e.ctrlKey || e.metaKey || e.altKey) &&
        !(e.target as Element)?.closest?.('[data-key-action]')
      ) {
        e.preventDefault()
        prefs.update({uiScale:100})
        return
      }
      if (
        modal ||
        document.querySelector('dialog[open]') ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      if (e.key === 'Escape') {
        popup(undefined)
        setTool('select')
        select([])
        return
      }
      const key = chord(e)
      const command = (Object.keys(shortcut) as Key[]).find((k) => shortcut[k] === key)
      if (command) {
        e.preventDefault()
        action(command)
      }
      if (!locked && !command && ids.length && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 1 : pref.step
        edit(
          move(c, ids, {
            x: e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
            y: e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0,
          }),
        )
      }
  })
  useEffect(() => {
    const close = () => popup(undefined)
    const down = (e: KeyboardEvent) => keyDown(e)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', down)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', down)
    }
  }, [])
  function nameSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (modal?.kind !== 'name') return
    const name = inputName.current!.value.trim()
    if (!name) return
    switch (modal.action) {
      case 'label':
        change({ label: name })
        break
      case 'renameSheet':
        commit(replaceTab({ name }))
        break
      case 'newSheet':
        addTab(sheet(name))
        break
      default: {
        const next = { ...doc, name }
        commit(next)
        if (modal.action === 'saveAs') save(next, name)
      }
    }
    show(undefined)
  }
  const attaching = modal?.kind === 'component' ? modal.attach : undefined
  const sourceTab = doc.sheets.find((s) => s.id === attaching?.target.sheet)
  const targetParts = sourceTab?.circuit.parts.filter((o) => attaching?.target.ids.includes(o.id)) ?? []
  const bindingTarget = targetParts[0]
  function saveDef(d: Definition, options: PublishOptions) {
    if (modal?.kind !== 'component') return
    const prior = modal.old
    try {
      const next = prior ? revisionOf(prior, d, l) : { ...d, series: d.id }
      if (attaching) {
        if (!bindingTarget) return notify('incompatiblePins')
        next.association = association(bindingTarget, next, l, options.pins)
      }
      let data: Project = { ...doc, defs: [...doc.defs, next] }
      const source = attaching?.source ?? (modal.publish ? tab.id : undefined)
      next.experiments = source
        ? doc.sheets.find((s) => s.id === source)?.experiments
        : prior?.experiments
      if (source) {
        const existing = doc.sheets.find((s) => s.id === source)
        if (attaching && existing?.source) {
          const copy = {
            ...existing,
            id: uid(),
            source: next.id,
            name: next.name,
            generatedSize: next.family?.size,
          }
          data.sheets = [...doc.sheets, existing.placement ? beside(doc, existing, copy, l) : copy]
        } else
          data.sheets = doc.sheets.map((s) =>
            s.id === source
              ? {
                  ...s,
                  source: next.id,
                  generatedSize: next.family?.size,
                  name:
                    prior && s.name.startsWith(prior.name + ' v')
                      ? (next.name + ' v' + next.version).slice(0, 128)
                      : s.name,
                }
              : s,
          )
      }
      if (options.makeDefault) {
        const base = bindingTarget?.type ?? prior?.association?.base ?? prior?.id
        if (base) data = setDefault(data, base, next.id)
      }
      const notes: string[] = []
      let plan: Plan = { doc: data, changed: 0, created: 0, loss: [], skipped: [] }
      if (attaching) {
        plan = planChange(data, [attaching.target], (p, l) => replacement(p, next.id, l))
        if (!plan.changed) return notify('incompatiblePins')
        notes.push(...proof(targetParts, next.id, data))
      } else if (prior) {
        plan = migrate(data, prior, next, options.migration, modal.selected)
        if (next.association) {
          const check = part(next.association.base, { x: 0, y: 0 }, '')
          if (next.association.count) check.count = next.association.count
          if (next.association.inputs) check.params = { inputs: next.association.inputs }
          notes.push(...proof([check], next.id, data))
        }
      }
      apply(plan, notes, () => {
        setTool('select')
        if (attaching) {
          const copy = { ...designs }
          delete copy[attaching.source]
          prepare(copy)
        }
        notify('saved')
        if (!prior && !attaching) arm(next.id)
      })
    } catch {
      notify('incompatiblePins')
    }
  }
  const menus: Partial<Record<Key, (Key | null)[]>> = {
    file: [
      'newProject',
      'newSheet',
      'newRegion',
      'open',
      'spice',
      'example',
      'labExamplesMenu',
      null,
      'save',
      'saveAs',
      'restore',
      'checkpoints',
      null,
      'export',
      'exportSheet',
      'exportLib',
      null,
      'settings',
    ],
    edit: [
      'palette',
      'insertPart',
      'findParts',
      null,
      'undo',
      'redo',
      null,
      'cut',
      'copy',
      'paste',
      'duplicate',
      'delete',
      null,
      'selectAll',
      'connected',
      'group',
      'ungroup',
      'create',
      'newTruth',
    ],
    view: [
      'library',
      'properties',
      'zoomPart',
      'zoomIn',
      'zoomOut',
      'fit',
      'fitSelection',
      'regionFit',
      'regionBack',
      'resetZoom',
      'resetInterface',
      null,
      'grid',
      'snap',
      'timing',
      'expand',
    ],
    simulate: [
      sim.mode === 'running' ? 'pause' : 'run',
      'runSheet',
      'step',
      'stop',
      'reset',
      null,
      'timing',
      'experiments',
    ],
    help: ['guide', 'tour', 'settings'],
    rename: ['rename', 'renameSheet', 'duplicateSheet', 'removeSheet'],
  }
  const shortcutTitle = (k: Key) => t(k) + (shortcut[k] ? '  (' + shortcut[k] + ')' : '')
  function dropdown(e: MouseEvent, k: Key) {
    const r = e.currentTarget.getBoundingClientRect()
    popup(menu?.title === k ? undefined : { x: r.left, y: r.bottom + 4, title: k, items: menus[k]! })
  }
  const context = (e: MouseEvent, sel: string[], segment?: SegmentTarget) => {
    popup({
      x: e.clientX,
      y: e.clientY,
      segment,
      items: sel.length
        ? [
            ...(sel.length === 1 && c.parts.some((p) => p.id === sel[0] && p.type === 'region')
              ? ['runRegion' as Key, null]
              : []),
            ...(segment ? ['wireShowCurrent' as Key, 'wireShowVoltage' as Key, null] : []),
            ...(sel.length === 1 &&
            c.parts.some((p) => p.id === sel[0] && (l.has(p.type) || p.impl || p.rules))
              ? ['internals' as Key]
              : []),
            ...(sel.some((id) => c.parts.some((p) => p.id === id && p.type !== 'junction') && c.wires.some((w) => w.a.id === id || w.b.id === id)) ? ['disconnectWires' as Key] : []),
            'properties',
            'zoomPart',
            'fit',
            null,
            'copy',
            'cut',
            'duplicate',
            'delete',
            null,
            'rotate',
            'mirror',
            'group',
            'ungroup',
            'connected',
            'fitSelection',
            null,
            'create',
            'export',
          ]
        : ['paste', 'selectAll', 'fit', 'newSheet', 'newRegion', 'regionFit', 'open', 'settings'],
    })
  }
  function toggleSegmentReadout(segment: SegmentTarget, channel: Readout) {
    if (locked) return
    const wire = c.wires.find((w) => w.id === segment.wire)
    if (!wire) return
    const readouts = { ...wire.readouts }
    const channelFlags = { ...readouts[segment.key] }
    if (channelFlags[channel]) delete channelFlags[channel]
    else channelFlags[channel] = true
    if (channelFlags.voltage || channelFlags.current) readouts[segment.key] = channelFlags
    else delete readouts[segment.key]
    edit({
      ...c,
      wires: c.wires.map((w) => w.id === wire.id
        ? { ...w, readouts: Object.keys(readouts).length ? readouts : undefined }
        : w),
    })
  }
  function btn(k: Key, icon: ReactNode, active = false, cls = '') {
    return (
      <Button
        key={k}
        title={shortcutTitle(k)}
        disabled={disabled(k)}
        onClick={() => action(k)}
        className={cls + (active ? ' active' : '')}
        aria-pressed={active || undefined}
      >
        {icon}
      </Button>
    )
  }
  const close = () => show(undefined)
  return (
    <WorkspaceContext.Provider
      value={{
        t,
        l,
        doc,
        tab,
        ids,
        size,
        commit,
        apply,
        action,
        go,
        ask,
        models,
        link,
        editDefinition,
        report: notify,
      }}
    >
      <SymbolTheme.Provider value={doc.symbols ?? 'classic'}>
        <DisplayContext.Provider value={pref}>
          <main>
            <input
              hidden
              type="file"
              accept=".ewb,.ewbs,.json"
              ref={file}
              onChange={(e) => {
                if (e.target.files?.[0]) load(e.target.files[0])
                e.target.value = ''
              }}
            />
            <header>
              <Brand />
              <i />
              <nav>
                {(['file', 'edit', 'view', 'simulate', 'help'] as Key[]).map((k) => (
                  <button
                    key={k}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => dropdown(e, k)}
                    className={menu?.title === k ? 'open' : ''}
                  >
                    {t(k)}
                  </button>
                ))}
                <DisplayOptions
                  analog={lab.mode==='analog'}
                  prefs={prefs}
                  t={t}
                  locked={locked}
                  lock={(v) => {
                    lock(v)
                    setTool('select')
                  }}
                  settings={(keys) => show({ kind: keys ? 'shortcuts' : 'settings' })}
                />
                <NativeExamplesMenu t={t} launch={launchExample} blank={() => action('newSheet')} />
              </nav>
              <span className="grow" />
              <button
                className="project"
                title={t('rename')}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => dropdown(e, 'rename')}
              >
                <Folder />
                <span>{doc.name}</span>
                <ChevronDown />
              </button>
              <i />
              {btn('open', <FolderOpen />)}
              {btn('save', <Save />)}
              {btn('settings', <Cog />)}
            </header>
            <div className="toolbar" style={{ display: pref.toolbar ? undefined : 'none' }}>
              {btn('undo', <Undo2 />)}
              {btn('redo', <Redo2 />)}
              <i />
              {tools.map((k, i) =>
                btn(
                  k,
                  [<MousePointer2 />, <Hand />, <Waypoints />, <Type />, <SquareDashed />][i],
                  !placing && tool === k,
                ),
              )}
              <i />
              {btn('rotate', <RotateCw />)}
              {btn('mirror', <FlipHorizontal2 />)}
              {btn('duplicate', <Copy />)}
              {btn('delete', <Trash2 />)}
              <div className="grow" />
              {btn('timing', <Activity />, timing)}
              <i />
              {pref.toolbar && !lab.settings && speedControls}
              {btn('step', <StepForward />)}
              {btn('stop', <Square className="filled" />)}
              {sim.mode === 'running'
                ? btn(
                    'pause',
                    <>
                      <Pause className="filled" />
                      <span>{t('pause')}</span>
                    </>,
                    false,
                    'run pause',
                  )
                : btn(
                    'run',
                    <>
                      <Play className="filled" />
                      <span>{t('run')}</span>
                    </>,
                    false,
                    'run',
                  )}
            </div>
            <LabContext.Provider value={lab}>
              <LabBar />
              <div className="workspace" inert={locked}>
                <Dock {...prefs} wide={wide} t={t}>
                  <Library
                    shortcuts={shortcut}
                    t={t}
                    l={l}
                    placing={placing}
                    wiring={!placing && tool === 'wire'}
                    chooseWire={() => action('wire')}
                    choose={(k) => {
                      if (k === 'region') return setTool('region')
                      setTool('select')
                      if (placing !== k) arm(k)
                    }}
                    make={() => action('create')}
                  />
                </Dock>
                <div className="center">
                  <div className="tabs">
                    <Button title={shortcutTitle('library')} onClick={() => action('library')}>
                      <PanelLeft />
                    </Button>
                    {(!!trail.length || !!tab.placement) && btn('regionBack', <ArrowLeft />)}
                    <div className="tablist">
                      {doc.sheets
                        .filter((s) => !s.placement)
                        .map((s) => (
                          <div
                            key={s.id}
                            className={'tab ' + (s.id === host(tab) ? 'active' : '')}
                            ref={(node) => {
                              if (s.id === host(tab) && node)
                                node.scrollIntoView({ inline: 'nearest', block: 'nearest' })
                            }}
                          >
                            <button
                              onClick={() => {
                                if (s !== tab) switchTab(s.id)
                              }}
                              onDoubleClick={() => action('renameSheet')}
                              title={s.name}
                            >
                              <CircuitBoard />
                              <span>
                                {s.name}
                                {tab.placement?.parent === s.id ? ' › ' + tab.name : ''}
                              </span>
                            </button>
                            {doc.sheets.length > 1 && (
                              <button
                                title={t('removeSheet')}
                                onClick={() =>
                                  show({
                                    kind: 'confirm',
                                    message: 'closeSheet',
                                    run: () => {
                                      commit(withoutSheet(doc, s.id), s === tab ? [] : ids)
                                      navigate([])
                                      setTool('select')
                                    },
                                  })
                                }
                              >
                                <X />
                              </button>
                            )}
                          </div>
                        ))}
                      {btn('newSheet', <Plus />)}
                    </div>
                    {(old || pending) && (
                      <button className="publish" onClick={() => action('publish')}>
                        {t(old?.family ? 'editFamily' : pending && !old ? 'linkSave' : 'publish')}
                      </button>
                    )}
                    <Button
                      title={shortcutTitle('properties')}
                      onClick={() => {
                        full(false)
                        prefs.update({ showRight: wide || !pref.showRight })
                      }}
                    >
                      <PanelRight />
                    </Button>
                    {btn('expand', wide ? <Minimize /> : <Maximize />)}
                  </div>
                  <div className="boardSlot" ref={ref}>
                      <Board
                        locked={locked || !!scope.active}
                        runningIds={scope.target?.members}
                        idleValues={
                          lab.mode === 'digital' && lab.overlay !== 'off'
                            ? scope.active?.idle
                            : undefined
                        }
                        container={ref}
                        size={size}
                        view={v}
                        setView={view}
                        c={c}
                        l={l}
                        ids={ids}
                        select={select}
                        edit={edit}
                        tool={tool}
                        setTool={setTool}
                        placing={placing}
                        place={place}
                        notify={notify}
                        values={
                          lab.mode === 'digital' && lab.overlay !== 'off' ? sim.result.values : new Map()
                        }
                        t={t}
                        pref={pref}
                        open={open}
                        menu={context}
                        load={load}
                        action={action}
                      />
                  </div>
                  {timing && lab.mode !== 'digital' && (
                    <Scope key={tab.id + lab.mode} close={() => plot(false)} />
                  )}
                  {timing && lab.mode === 'digital' && (
                    <Timing
                      c={scope.circuit}
                      l={l}
                      t={t}
                      history={sim.history}
                      close={() => plot(false)}
                    />
                  )}
                </div>
                <Dock {...prefs} right wide={wide} t={t}>
                  <Inspector
                    key={ids.join()}
                    t={t}
                    l={l}
                    c={c}
                    ids={ids}
                    values={sim.result.values}
                    action={action}
                    change={change}
                    clear={() => select([])}
                    rename={() => action('renameSheet')}
                    name={tab.name}
                  />
                </Dock>
              </div>
            </LabContext.Provider>
            <footer>
              <div className="state">
                <span className={'dot ' + sim.mode} />
                {t(sim.mode)}
                {sim.mode !== 'ready' && ' · ' + t('tick') + ' ' + sim.tick}
              </div>
              <i />
              <span>
                <Cpu />
                {c.parts.length} {t('library').toLowerCase()}
              </span>
              <span>
                <Waypoints />
                {c.wires.length} {t('wires').toLowerCase()}
              </span>
              {lab.mode === 'digital' && sim.result.issues.length > 0 && (
                <button className="warn issueJump" data-issue={sim.result.issues[0]}
                  disabled={!culprit}
                  title={[targetName,...sim.result.issues.map(k=>t(k)),culprit && t('locateIssue')].filter(Boolean).join(' · ')}
                  onClick={()=>culprit && go(tab,[culprit.id])}>
                  <TriangleAlert />
                  {targetName && <b>{targetName}</b>}
                  <span>{t(sim.result.issues[0])}</span>
                </button>
              )}
              {tool === 'wire' && <span className="wireHint" role="status">{t('wireGestureHint')}</span>}
              <div className="grow" />
              <span id="coords">
                X 0 Y 0
              </span>
              <i />
              {btn(
                'grid',
                <>
                  <Grid3X3 />
                  {t('grid')}{' '}
                  {pref.step + ' px'}
                </>,
                pref.grid,
              )}
              {btn(
                'snap',
                <>
                  <Magnet />
                  {t('snap')}
                </>,
                pref.snap,
              )}
            </footer>
            {menu && (
              <div
                className="menu"
                role={menu.segment ? 'menu' : undefined}
                aria-label={menu.segment ? t('wireReadouts') : undefined}
                onKeyDown={(e) => {
                  if (!menu.segment || !['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
                  e.stopPropagation()
                  e.preventDefault()
                  if (e.key === 'Escape') return popup(undefined)
                  const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
                  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
                  const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1
                    : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
                  buttons[next]?.focus()
                }}
                style={{
                  left: Math.max(4, Math.min(menu.x * 100 / pref.uiScale, window.innerWidth * 100 / pref.uiScale - 295)),
                  top: Math.max(
                    4,
                    Math.min(
                      menu.y * 100 / pref.uiScale,
                      window.innerHeight * 100 / pref.uiScale -
                        (menu.items.filter(Boolean).length * 33 +
                          menu.items.filter((k) => !k).length * 10 +
                          26),
                    ),
                  ),
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {menu.items.map((k, i) => {
                  if (!k) return <hr key={i} />
                  const segment = menu.segment
                  const channel = ({ wireShowCurrent: 'current', wireShowVoltage: 'voltage' } as const)[k as 'wireShowCurrent' | 'wireShowVoltage']
                  if (segment && channel) {
                    const checked = !!c.wires.find((w) => w.id === segment.wire)?.readouts?.[segment.key]?.[channel]
                    return (
                      <button data-action={k} key={k} role="menuitemcheckbox" aria-checked={checked}
                        autoFocus={i === 0} disabled={locked} onClick={() => toggleSegmentReadout(segment, channel)}>
                        {t(k)}<span aria-hidden="true">{checked ? '✓' : ''}</span>
                      </button>
                    )
                  }
                  return (
                    <button data-action={k} key={k} role={segment ? 'menuitem' : undefined}
                      disabled={disabled(k)} onClick={() => action(k)}>
                      {t(k)}
                      <span>{shortcut[k]}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {(msg || !persist) && <div className="toast">{t(msg ?? 'storageError')}</div>}
            {modal?.kind === 'labExamplesMenu' && (
              <Dialog title={t('labExamplesMenu')} t={t} close={close}>
                <div className="exampleCards">
                  {(['labCMOS', 'analog'] as const)
                    .map((k) => (
                      <button
                        className="secondary"
                        key={k}
                        data-example={k}
                        onClick={() => {
                          close()
                          if (k === 'labCMOS') return cmos()
                          const s = labSheet(k, t)
                          addTab({ ...s, view: fit(extent(geometry(s.circuit, l)), size, 42, 1.1) })
                        }}
                      >
                        {t(k)}
                      </button>
                    ))}
                </div>
              </Dialog>
            )}
            {modal?.kind === 'spice' && (
              <SpiceImport
                t={t}
                doc={doc}
                close={close}
                accept={(defs, id) => {
                  setTool('select')
                  commit({ ...doc, defs }, [])
                  arm(id)
                  close()
                  notify('libraryAdded')
                }}
              />
            )}
            {modal?.kind === 'rules' && (
              <Dialog title={t('editRules')} t={t} close={close}>
                <RulesEditor
                  t={t}
                  inputs={pinsFor(modal.part, l)
                    .filter((q) => q.dir === 'in')
                    .map((q) => q.name)}
                  outputs={['Y']}
                  initial={modal.part.rules}
                  cancel={close}
                  save={(rules) => {
                    edit(modify(c, [modal.part.id], (o) => ({ ...o, rules })))
                    close()
                  }}
                />
              </Dialog>
            )}
            {modal?.kind === 'export' && (
              <ExportDialog
                t={t}
                pkg={modal.pkg}
                full={modal.full}
                close={close}
                save={(pkg) => void save(pkg, modal.name)}
              />
            )}
            {modal?.kind === 'palette' && (
              <Palette
                close={close}
                shortcut={shortcut}
                disabled={disabled}
                keys={[
                  ...Object.values(menus)
                    .flat()
                    .filter((k): k is Key => !!k),
                  ...tools,
                  'internals',
                  'modelTab',
                  'modelRegion',
                  ...(old || pending ? ['publish' as Key] : []),
                ]}
                place={(k) => {
                  if (k === 'region') return setTool('region')
                  setTool('select')
                  arm(k)
                }}
              />
            )}
            {modal?.kind === 'findParts' && (
              <Find
                close={close}
                reading={{
                  logic: sim.result,
                  sample: lab.now,
                  root: (k) => {
                    const n = lab.schedule?.network?.index.get(k)
                    return n != null ? '@' + n : (sim.graph?.nets.root(k) ?? k)
                  },
                }}
              />
            )}
            {modal?.kind === 'experiments' && <Experiments close={close} />}
            {modal?.kind === 'checkpoints' && <Checkpoints close={close} restore={setProject} />}
            {(modal?.kind === 'settings' || modal?.kind === 'shortcuts') && (
              <Settings showKeys={modal.kind === 'shortcuts'} {...prefs} close={close} t={t} />
            )}
            {tour && !modal && <Tour t={t} pref={pref} finish={finishTour} />}
            {modal?.kind === 'guide' && (
              <Handbook
                shortcuts={shortcut}
                t={t}
                close={close}
                tour={() => {
                  close()
                  walk(true)
                }}
              />
            )}
            {modal?.kind === 'chooseRunTarget' && (
              <Dialog close={close} title={t('simulate')} t={t}>
                <p>{t(modal.reason)}</p>
                <div className="row">
                  <button className="secondary" onClick={close}>
                    {t('cancel')}
                  </button>
                  {c.parts.some(
                    (p) => p.type !== 'region' && p.type !== 'text' && partDomain(p, l) === lab.mode,
                  ) && (
                    <button
                      className="primary"
                      onClick={() => {
                        close()
                        run(modal.step, true)
                      }}
                    >
                      {t(modal.step ? 'stepSheet' : 'runSheet')}
                    </button>
                  )}
                </div>
              </Dialog>
            )}
            {modal?.kind === 'confirm' && (
              <Dialog close={close} title={doc.name} t={t}>
                <p>{t(modal.message)}</p>
                {modal.detail && <p className="confirmDetails">{modal.detail}</p>}
                <div className="row">
                  <button className="secondary" onClick={close}>
                    {t('cancel')}
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      close()
                      modal.run()
                    }}
                  >
                    {t('continue')}
                  </button>
                </div>
              </Dialog>
            )}
            {modal?.kind === 'name' && (
              <Dialog close={close} title={t(modal.action)} t={t}>
                <form onSubmit={nameSubmit}>
                  <input
                    autoFocus
                    required
                    ref={inputName}
                    maxLength={80}
                    defaultValue={modal.value}
                    onFocus={(e) => e.target.select()}
                  />
                  <button className="primary">{t('done')}</button>
                </form>
              </Dialog>
            )}
            {modal?.kind === 'component' && (
              <Constructor
                t={t}
                close={close}
                l={l}
                c={modal.c}
                old={modal.old}
                save={saveDef}
                target={bindingTarget}
                selected={modal.selected?.reduce((n, q) => n + q.ids.length, 0) ?? 0}
              />
            )}
          </main>
        </DisplayContext.Provider>
      </SymbolTheme.Provider>
    </WorkspaceContext.Provider>
  )
}
