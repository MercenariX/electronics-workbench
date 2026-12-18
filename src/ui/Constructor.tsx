import { SymbolArtwork } from './SymbolArtwork'
import { generateFamily, familyKinds, familySizes, type Family, type FamilyKind } from '../core/families'
import { SymbolEditor } from './SymbolEditor'
import { defaultSymbol, cleanPins, pngSize, symbolGeometry, type SymbolSpec } from '../core/symbol'
import { validInterface } from '../simulation/bridge'
import { generateTable, tableRestriction, verifyRules } from '../simulation/verification'
import { BindingsEditor, RulesEditor } from './Models'
import { type Migration } from '../core/revisions'
import { type Rules, type Bindings, complete, validBindings, sameSeries, pinMap } from '../core/variants'
import { ArrowUp, ArrowDown, X } from 'lucide-react'
import { symbolImage } from './image'
import { Button } from './base'
import { useState, useMemo } from 'react'
import { part, pinsFor, type Part, type Circuit, type Definition, uid, type Lib } from '../core/model'
import { type Translate } from '../locales/catalog'
import { portList } from '../core/packages'
import { Dialog } from './base'
import { Colors } from './Panels'
function template(inputs: number, outputs: number, previous?: Circuit): Circuit {
  const build = (type: 'input' | 'output', n: number) => {
    const existing = previous?.parts.filter((o) => o.type === type)
    return Array.from(
      { length: n },
      (_, i) =>
        existing?.[i] ??
        part(type, { x: type === 'input' ? -160 : 160, y: 80 * i }, (type === 'input' ? 'I' : 'Y') + i),
    )
  }
  return { parts: [...build('input', inputs), ...build('output', outputs)], wires: [] }
}
export type PublishOptions = {
  migration: Migration
  makeDefault: boolean
  pins?: Record<string, string>
}
export function Constructor({
  target,
  selected = 0,
  t,
  close,
  c: source,
  l,
  old,
  save,
}: {
  t: Translate
  close: () => void
  c: Circuit
  l: Lib
  old?: Definition
  target?: Part
  selected?: number
  save: (d: Definition, options: PublishOptions) => void
}) {
  const [migration, adopt] = useState<Migration>(old?.tableOnly && selected ? 'selected' : 'keep')
  const [makeDefault, defaultForNew] = useState(false)
  const [pinOverrides, remap] = useState<Record<string, string>>({})
  const standalone = !!old?.tableOnly || !source.parts.length
  const [family, chooseFamily] = useState<Family | undefined>(old?.family)
  const generated = family && generateFamily(family.kind, family.size)
  const [fixed, setCircuit] = useState(() => (source.parts.length ? source : template(2, 1)))
  const c = generated?.circuit ?? fixed
  const electrical = c.parts.some((p) => p.type === 'analogPort')
  const [fixedPorts, set] = useState(() =>
    portList(c, old).sort((a, b) =>
      a.dir === b.dir
        ? (old?.ports.indexOf(a) ?? 0) - (old?.ports.indexOf(b) ?? 0)
        : a.dir === 'in'
          ? -1
          : 1,
    ),
  )
  const ports = generated?.ports ?? fixedPorts
  const [symbol, setSymbol] = useState<SymbolSpec | undefined>(old ? old.symbol : defaultSymbol())
  const [image, setImage] = useState(old?.image),
    [error, warn] = useState(false),
    [busy, loading] = useState(false)
  function swap(a: number, b: number) {
    const next = ports.slice()
    ;[next[a], next[b]] = [next[b], next[a]]
    if (rules) {
      const column = ports[a].dir === 'in' ? 'when' : 'then'
      const swapText = (s: string) => {
        const pos = (k: number) => ports.slice(0, k).filter((q) => q.dir === ports[a].dir).length
        const x = pos(a),
          y = pos(b),
          v = [...s]
        ;[v[x], v[y]] = [v[y], v[x]]
        return v.join('')
      }
      setRules(rules.map((q) => ({ ...q, [column]: swapText(q[column]) })))
    }
    set(next)
    report('')
  }
  const [name, rename] = useState(old?.name || ''),
    [description, describe] = useState(old?.description || ''),
    [color, paint] = useState(old?.color)
  const version = old
    ? Math.max(...[...l.values()].filter((d) => sameSeries(d, old)).map((d) => d.version)) + 1
    : 1
  const [bindings, bind] = useState<Bindings>(old?.bindings ?? []),
    [rules, setRules] = useState<Rules | undefined>(old?.rules),
    [editing, edit] = useState(false),
    [active, useAsModel] = useState(old?.useTable ?? standalone),
    [verification, report] = useState('')
  const [limit, bound] = useState(8)
  const [compact, compress] = useState(false)
  const [draft, review] = useState<Rules>()
  const reason = useMemo(
    () => (!standalone && !electrical ? tableRestriction(c, l, bindings) : undefined),
    [standalone, electrical, c, l, bindings],
  )
  const input = ports.filter((a) => a.dir === 'in').map((a) => a.name),
    output = ports.filter((a) => a.dir === 'out').map((a) => a.name)
  function resize(inputs: number, outputs: number) {
    const next = template(inputs, outputs, c)
    setCircuit(next)
    set(portList(next).map((p) => ports.find((q) => q.target.id === p.target.id) ?? p))
  }
  function generate() {
    const result = generateTable(c, l, ports, bindings, limit, compact)
    if ('issue' in result) {
      report(t(result.issue) + (result.input ? ' · ' + result.input : ''))
      return
    }
    report(
      t('truthCases') +
        ' ' +
        result.cases +
        ' · ' +
        t('unknownOutputs') +
        ' ' +
        result.unknown +
        ' · ' +
        t('openInputs') +
        ' ' +
        result.floating +
        (result.first ? ' · ' + result.first : '') +
        '. ' +
        t('draftTable'),
    )
    review(result.rows)
    edit(true)
  }
  const config =
    !bindings.some((a) => a.allowed && a.allowed.length > 128) &&
    validBindings({ circuit: c, bindings } as Definition) &&
    (family || !rules || complete(rules, input.length, output.length))
  const exposed = target ? pinsFor(target, l) : []
  const mappedPins = Object.fromEntries(
    ports.map((q, i) => {
      const group = exposed.filter((x) => electrical || x.dir === q.dir)
      const index = ports.slice(0, i).filter((x) => electrical || x.dir === q.dir).length
      const named = group.find((x) => x.name === q.name || x.id === q.name)
      return [q.id, pinOverrides[q.id] ?? named?.id ?? group[index]?.id ?? '']
    }),
  )
  const matched =
    !target ||
    !!pinMap(
      target,
      { id: '', ports, kind: electrical ? 'analog' : undefined } as Definition,
      l,
      mappedPins,
    )
  const valid =
    matched &&
    (!symbol || symbolGeometry(symbol, ports).valid) &&
    validInterface(c, l) &&
    (!standalone || !!rules || !!family) &&
    !editing &&
    config &&
    name.trim() &&
    ports.length &&
    ports.length <= 128 &&
    ports.every((p) => p.name.trim()) &&
    new Set(ports.map((p) => p.name.trim())).size === ports.length &&
    ![...l.values()].some((d) => d.name === name.trim() && d.version === version)
  return (
    <Dialog
      t={t}
      title={t(old ? 'publish' : family ? 'families' : standalone ? 'newTruth' : 'create')}
      close={close}
    >
      {!old && standalone && (
        <div className="editorTabs">
          <button disabled={editing} aria-pressed={!family} onClick={() => chooseFamily(undefined)}>
            {t('newTruth')}
          </button>
          <button
            data-family-create=""
            disabled={editing}
            aria-pressed={!!family}
            onClick={() => chooseFamily(family ?? { kind: 'nandFamily', size: 2 })}
          >
            {t('families')}
          </button>
        </div>
      )}
      <div className="definitionEditor">
        <div className="defInfo">
          <label>
            {t('name')}
            <input
              autoFocus
              aria-label={t('name')}
              maxLength={64}
              readOnly={!!old}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          {family && (
            <>
              <label>
                {t('templateType')}
                <select
                  data-family-kind=""
                  value={family.kind}
                  disabled={!!old}
                  onChange={(e) => {
                    const kind = e.target.value as FamilyKind
                    chooseFamily({
                      kind,
                      size: familySizes[kind].includes(family.size) ? family.size : familySizes[kind][0],
                    })
                  }}
                >
                  {familyKinds.map((k) => (
                    <option value={k} key={k}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('defaultSize')}
                <select
                  data-family-size=""
                  value={family.size}
                  onChange={(e) => chooseFamily({ ...family, size: +e.target.value })}
                >
                  {familySizes[family.kind].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <p>{t('familyHelp')}</p>
            </>
          )}
          <label>
            {t('description')}
            <textarea
              aria-label={t('description')}
              maxLength={800}
              value={description}
              onChange={(e) => describe(e.target.value)}
            />
          </label>
          <label className="imageField">
            {t('icon')}
            <input
              aria-label={t('icon')}
              type="file"
              accept=".png,.svg"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) {
                  warn(false)
                  loading(true)
                  try {
                    const bitmap = await symbolImage(file)
                    setImage(bitmap)
                    setSymbol((s) => ({
                      ...(s ?? defaultSymbol()),
                      artwork: file.type === 'image/png' ? pngSize(bitmap) : undefined,
                    }))
                  } catch {
                    warn(true)
                  } finally {
                    loading(false)
                  }
                }
              }}
            />
          </label>
          {error && <p className="warn">{t('iconError')}</p>}
          {image && (
            <div className="row">
              <svg role="img" aria-label={t('icon')} width="52" height="52" viewBox="0 0 52 52">
                <SymbolArtwork href={image} color={color} width={52} height={52} />
              </svg>
              <Button title={t('delete')} onClick={() => {
                setImage(undefined)
                setSymbol((s) => s && { ...s, artwork: undefined })
              }}>
                <X />
              </Button>
            </div>
          )}
          <Colors t={t} value={color} set={paint} />
          {!standalone && (
            <p>
              {t('modelInfo')} · {c.parts.length} {t('parts')} · {c.wires.length} {t('wires')}
            </p>
          )}
        </div>
        <div className="defPins">
          <strong>
            {t('ports')} · {ports.length}
          </strong>
          {standalone && !old && !family && (
            <>
              <div className="row">
                {(['inputs', 'outputCount'] as const).map((key, j) => (
                  <label key={key}>
                    {t(key)}
                    <select
                      aria-label={t(key)}
                      disabled={editing || !!rules}
                      value={j ? output.length : input.length}
                      onChange={(e) =>
                        j
                          ? resize(input.length, +e.target.value)
                          : resize(+e.target.value, output.length)
                      }
                    >
                      {Array.from({ length: 32 }, (_, i) => (
                        <option key={i}>{i + 1}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p>{t('pureTable')}</p>
            </>
          )}
          {electrical && <p>{t('terminalHelp')}</p>}
          {!validInterface(c, l) && <p className="warn">{t('staticOnly')}</p>}
          {!ports.length && (
            <p>
              {t('noPorts')} {t('portNote')}
            </p>
          )}
          <div className="defPortList">
            {family ? (
              <div className="familyPorts">
                {(['in', 'out'] as const).map((dir) => (
                  <div key={dir}>
                    <strong>{t(dir === 'in' ? 'input' : 'output')}</strong>
                    <p>
                      {ports
                        .filter((p) => p.dir === dir)
                        .map((p) => p.name)
                        .join(' · ')}
                    </p>
                  </div>
                ))}
                <p>
                  {t('parts')} {c.parts.length} · {t('wires')} {c.wires.length}
                </p>
              </div>
            ) : (
              ports.map((p, i) => (
                <div className="port row" key={p.id}>
                  <label>
                    {electrical ? (
                      <select
                        value={p.dir}
                        onChange={(e) => {
                          const dir = e.target.value as 'in' | 'out'
                          set(
                            ports
                              .map((q) => (q.id === p.id ? { ...q, dir } : q))
                              .sort((x, y) => (x.dir === y.dir ? 0 : x.dir === 'in' ? -1 : 1)),
                          )
                        }}
                      >
                        <option value="in">{t('leftSide')}</option>
                        <option value="out">{t('rightSide')}</option>
                      </select>
                    ) : (
                      t(p.dir === 'in' ? 'input' : 'output')
                    )}{' '}
                    · {c.parts.find((o) => o.id === p.target.id)?.ref}
                    <input
                      aria-label={'P' + (i + 1)}
                      maxLength={32}
                      value={p.name}
                      onChange={(e) =>
                        set(ports.map((o) => (o.id === p.id ? { ...o, name: e.target.value } : o)))
                      }
                    />
                  </label>
                  <Button
                    title={t('moveUp')}
                    onClick={() => swap(i, i - 1)}
                    disabled={editing || ports[i - 1]?.dir !== p.dir}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    title={t('moveDown')}
                    onClick={() => swap(i, i + 1)}
                    disabled={editing || ports[i + 1]?.dir !== p.dir}
                  >
                    <ArrowDown />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      <SymbolEditor
        symbol={symbol}
        set={setSymbol}
        ports={ports}
        image={image}
        name={name}
        color={color}
        t={t}
      />
      {!standalone && !family && (
        <BindingsEditor
          bindings={bindings}
          set={(b) => {
            bind(b)
            report('')
          }}
          c={c}
          t={t}
        />
      )}
      {!electrical &&
        !family &&
        input.length > 0 &&
        output.length > 0 &&
        input.length <= 32 &&
        output.length <= 32 && (
          <section className="defLogic">
            <strong>{t('funcTable')}</strong>
            {reason && (
              <p role="status" className="warn">
                {t(reason)}
              </p>
            )}
            {!standalone && !reason && !editing && (
              <div className="truthActions">
                <label>
                  {t('truthLimit')}
                  <select data-truth-limit="" value={limit} onChange={(e) => bound(+e.target.value)}>
                    {Array.from({ length: 10 }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={compact}
                    onChange={(e) => compress(e.target.checked)}
                  />
                  {t('truthCompact')}
                </label>
                <button
                  className="secondary"
                  disabled={!config || input.length > limit}
                  data-truth-generate=""
                  onClick={generate}
                >
                  {t('truthGenerate')} · {2 ** input.length}
                </button>
                {input.length > limit && <p>{t('combOnly')}</p>}
              </div>
            )}
            {verification && (
              <p role="status" data-truth-report="">
                {verification}
              </p>
            )}
            {editing ? (
              <RulesEditor
                t={t}
                inputs={input}
                outputs={output}
                initial={draft ?? rules}
                save={(r) => {
                  review(undefined)
                  setRules(r)
                  edit(false)
                  report('')
                }}
                cancel={() => {
                  edit(false)
                  review(undefined)
                  report('')
                }}
              />
            ) : (
              <button className="secondary" disabled={!!reason && !rules} onClick={() => edit(true)}>
                {t('editRules')}
              </button>
            )}
            {rules && !editing && (
              <>
                {!standalone && (
                  <label>
                    {t('modelChoice')}
                    <select value={+active} onChange={(e) => useAsModel(!!+e.target.value)}>
                      <option value={0}>{t('refTable')}</option>
                      <option value={1} disabled={!!reason}>
                        {t('truth')}
                      </option>
                    </select>
                  </label>
                )}
                <div className="row">
                  {!standalone && (
                    <button
                      className="secondary"
                      disabled={!config || !!reason || input.length > limit}
                      onClick={() => {
                        try {
                          const status = verifyRules(c, l, ports, bindings, rules, limit)
                          report(
                            typeof status === 'string'
                              ? t(status)
                              : status.input +
                                  ' → ' +
                                  t('measuredValue') +
                                  ' ' +
                                  status.actual +
                                  ' · ' +
                                  t('expectedValue') +
                                  ' ' +
                                  status.expected,
                          )
                        } catch {
                          report(t('complex'))
                        }
                      }}
                    >
                      {t('verifyTable')}
                    </button>
                  )}
                  <button
                    className="secondary"
                    onClick={() => {
                      setRules(undefined)
                      useAsModel(standalone)
                      report('')
                    }}
                  >
                    {t('delete')}
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      {old && (
        <div className="versionOptions">
          <label>
            {t('modelVersions')}
            <select
              data-migrate=""
              value={migration}
              onChange={(e) => adopt(e.target.value as Migration)}
            >
              <option value="keep">{t('modelKeep')}</option>
              <option value="selected" disabled={!selected}>
                {t('modelSelected')} · {selected}
              </option>
              <option value="all">{t('modelAll')}</option>
            </select>
          </label>
        </div>
      )}
      {target && (
        <details className="modelFields" open>
          <summary>
            {t('bindingMap')} · {target.ref}
          </summary>
          {ports.map((q) => (
            <label key={q.id}>
              {q.name}
              <select
                data-port-map={q.id}
                value={mappedPins[q.id]}
                onChange={(e) => remap({ ...pinOverrides, [q.id]: e.target.value })}
              >
                <option value="" disabled>
                  —
                </option>
                {exposed
                  .filter((x) => electrical || x.dir === q.dir)
                  .map((x) => (
                    <option value={x.id} key={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          {!matched && <p className="warn">{t('incompatiblePins')}</p>}
        </details>
      )}
      {(old || target) &&
        (!family || (old?.family?.kind === family.kind && old.family.size === family.size)) && (
          <label className="check exportAll">
            <input
              type="checkbox"
              checked={makeDefault}
              onChange={(e) => defaultForNew(e.target.checked)}
            />
            {t('modelDefault')}
          </label>
        )}
      {!config && <p className="warn">{t('badRange')}</p>}
      {name &&
        (!standalone || rules) &&
        validInterface(c, l) &&
        !valid &&
        !editing &&
        config &&
        ports.length > 0 && <p>{t('unique')}</p>}
      <button
        className="primary"
        disabled={!valid || busy}
        onClick={() =>
          save(
            {
              id: uid(),
              housing: old?.housing,
              family,
              tableOnly: (!family && standalone) || undefined,
              kind: electrical ? 'analog' : undefined,
              circuit: c,
              ports,
              name: name.trim(),
              description,
              image,
              symbol: symbol && cleanPins(symbol, ports),
              color,
              version,
              bindings: family ? undefined : bindings,
              rules: family ? undefined : rules,
              useTable: family ? undefined : !!rules && active,
            },
            { migration, makeDefault, pins: target ? mappedPins : undefined },
          )
        }
      >
        {t(target ? 'linkSave' : 'saveComponent')} · v{version}
      </button>
    </Dialog>
  )
}
