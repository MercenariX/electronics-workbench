# Electronic Workbench 0.4.11 file and model guide

Both `.ewb` projects and `.ewbs` packages are UTF-8 JSON. Use **Save project** for a complete working copy, including drafts and checkpoints. Use **Export schematic** or **Export selection** to share a circuit and its dependencies.

The source of truth for external tools is `readFile` and `serialize` in `src/core/packages.ts`. They use schemas in `model.ts`, `legacyFields.ts`, `symbol.ts`, `families.ts` and `experimentSchema.ts`. Keep original files when upgrading. Earlier applications may reject the new fields or packed format.

## Versions and encoding

| On-disk version | Reader and writer |
| --- | --- |
| 0 | The reader migrates a tagged development project with the same graph structure to version 1. Missing speed becomes 1. |
| 1 | Direct representation of a project or package. Small designs normally use this representation. |
| 2 | A packed representation of the same logical data. The envelope has exactly `format`, `version`, `payload` and `resources`. Decoding returns the version 1 logical model. |

The writer packs projects containing checkpoints. For other documents it uses plain JSON below 16,000 characters when there are no definition images. Otherwise it compares encoded lengths and uses the smaller form. The file limit for saving is 10,000,000 UTF-8 bytes. A save includes a read-back check.

### Packed records

- `payload` retains the root format and logical version 1. Its file-local references take the form `{"$": 0}`, where the integer is a zero-based resource index. Within the pool, a record can only refer to earlier entries. Resource numbers can change between saves. Persistent ownership, wiring, revision and model references use IDs.
- `src/core/resources.ts` compares serialized values to share eligible records, including symbols, images, rules, bindings, settings, experiments and schematic blocks. It can store small values inline. Matching structure never unifies two distinct component identities.
- A packed circuit holds `$parts` and `$wires`, each containing blocks of up to 64 rows. A part row is `[id, type, x, y, ref, extra?]`. A wire row is `[id, aId, aPin, bId, bPin, extra?]`. The optional final object contains the remaining fields and cannot replace fixed columns.
- Missing compact part fields default to `turn=0`, `flip=false`, `level=0`, `period=2`, `w=300`, `h=180` and an empty label. Wire labels and bend lists default to empty.
- The decoder limits resource count, nesting, block sizes and expansion cost. Shared checkpoint blocks are schema-checked before reuse. The loader validates electrical references, pin membership, physical links, model compatibility, dependency cycles and each checkpoint graph before replacing a project. Malformed records or unsupported versions fail the operation.

## Project and sheet identity

An `ewb` root stores `name`, `active`, `sheets`, `defs` and simulation `speed`. Optional `symbols` controls the project drawing convention. The `defaults` list maps base type IDs to implementation IDs for new placements.

Each sheet has `id`, `name`, `view` and `circuit`. The camera center `x,y` uses drawing units. Zoom `z` ranges from 0.025 to 10 CSS pixels per unit. A placed schematic adds `placement` with its top-level parent sheet ID and offset. Its own component coordinates, wire bends and camera remain local to the region. Moving or renaming it preserves electrical isolation. An annotation of type `region` is a drawn rectangle only.

A sheet's `source` identifies the published definition being edited or viewed. `generatedSize` records a generated instance size where relevant. Edits to a draft remain separate from the published model until a version is saved.

Each named checkpoint stores its own ID, name, creation time in milliseconds and a full logical project state without nested checkpoints. The limit is 24. Restore first records the newer state in an extra slot. At capacity, save a project copy and remove an unwanted checkpoint to make space.

The clipboard, preferences, undo stack, derived geometry, running solver memory, measurement history and test results stay outside the project. Explicit starting values and saved test configurations travel with it. Save CSV results separately.

## Parts, wires and definitions

A circuit contains `parts` and `wires`. IDs are unique across both arrays in that circuit. Built-in and custom type IDs occupy one project namespace. Drawing references and user labels may be changed independently of these IDs.

| Record | Meaning |
| --- | --- |
| Part | `id`, `type`, `ref`, `label`, schematic `x,y`, `turn` in quarter turns (0 inclusive to 4 exclusive, fractions allowed from 0.4.11), `flip`, `level`, `period`, annotation size `w,h` and optional group or color. The clock period field specifies ticks per half cycle. |
| Wire | `id`, endpoints `a,b`, intermediate drawing points `via`, label and optional group or color. Each endpoint has a part ID and a pin ID. A wire with `drawn: true` follows the exact saved points. Otherwise an empty `via` uses automatic routing. Optional `readouts` associates voltage and current flags with individual segment keys. A shared label or visual crossing creates no net. |
| Native settings | `params` contains device-specific numerical settings. `samples` can hold 2–2,048 normalized waveform values in [−1, 1]. Junctions may carry `automatic` and `domain`. |
| Definition | `id`, `name`, `version`, `description`, internal circuit, ordered ports and optional model, graphic or experiment records. `kind: "analog"` denotes an electrical subcircuit. |
| Port | Stable ID, unique name, direction and internal target `{id, pin}`. Digital inputs alias driver terminals and outputs read indicator terminals. Analog boundary terminals are bidirectional electrically. |

### Implementations and parameters

`type` identifies either a native component or a custom base definition. `impl` selects an alternative definition when supplied. A published version receives a distinct ID and a positive version number. `series` groups revisions even when earlier versions are absent. Legacy definitions may rely on matching names. An `association` records a base type, external pin mapping and, when needed, fan-in or generated family size. Load and replacement validate interface shape and direction.

Updating nested instances creates new parent versions along affected paths. Existing definitions and unselected instances retain their prior references. Restore the original model to reactivate retained native parameters. Alternatives with incompatible overrides require review. Confirm digital behavior independently where the implementation is experimental. A compatible analog terminal map alone establishes no electrical equivalence.

Up to 32 `bindings` per definition expose configurable internal device fields. A binding records target ID, field, name, description, limits, default and optional allowed choices or visibility condition on an earlier binding. An instance `overrides` key combines the target ID and field with an underscore. A missing entry inherits the binding default. Runtime memories use occurrence paths, allowing copies of a shared register or capacitor circuit to retain different values.

A `family` identifies a built-in generator and its default size. An optional part `count` selects the local size. The reader verifies the declared default structure against the generator. Supported sizes are 2–8 inputs for NAND, 2, 4, 8, 16 or 32 data lines for a multiplexer, 1–16 bits for adders, 1–32 bits for buses and registers, and 1–5 address bits for decoders. An independent editable topology captures a particular size. A size change can remove pins, so the editor reports affected connections before accepting a disconnection.

### Artwork and dimensions

Parts at 0°, 90°, 180° and 270° retain the previous integer values. Other angles use degrees divided by 90. For example, 45° stores `turn=0.5`. Older readers can reject these fractional values. Directly touching pins are connected by an ordinary wire with a persistent endpoint on each part. Moving a part reveals its wire.

`symbols` selects `classic`, `iec` or `ansi` for supported components. A part can override its `appearance` or use `plain` for a simplified custom drawing. A `graphic` record stores independent horizontal and vertical factors from 0.3 to 8 and an aspect lock. Symbol resizing transforms drawn pin anchors and preserves their IDs. Optional `leadSpan` stores the exact drawn Ground stem or native two-terminal span in schematic drawing units. Optional `pinLeads` stores each terminal's additional lead length in local schematic units, keyed by stable pin ID. It does not change electrical connectivity or the symbol body.

Custom `symbol` data defines body dimensions, pitch, automatic expansion, label visibility, artwork fit and pin lanes on four edges. Per-pin positions use percentages keyed by port ID. The editor accepts PNG or SVG up to 1,000,000 bytes, with decoded dimensions up to 4,096 pixels per side. It converts accepted artwork into an embedded PNG with a maximum edge of 512 pixels. SVG markup stays out of the project.

### Simulation and older records

A sheet uses `digital` or `analog`. Electrical time steps are in seconds. `speed` is the project playback multiplier. Marker speed, color options and keyboard assignments belong to local preferences. Neither changing the panel width nor reopening the file rescales its stored camera.

The reader validates earlier v1 metadata and inactive records to preserve existing projects. The editor chooses an electrical mode from the active devices, ignores obsolete layout state and avoids importing a previous non-electrical time step into an analog circuit. Inactive parts stay outside the selectable graph. They have no electrical terminals. Saving or making a recovery copy can retain those records and compatible links. Only active analyses can be run. Keep the original when editing an older file.

## Test data and simulation

A definition's `rules`, `useTable` and `tableOnly` describe behavioral tables. A gate can also carry local rules. Each `when` and `then` string follows the port order. Both use 0, 1, X and Z. A dash is an input wildcard. Rules must be disjoint and cover every binary input combination. Manual tables allow up to 1,024 rows and 32 inputs and 32 outputs. Automatic enumeration defaults to eight binary inputs and allows up to ten, subject to the model and work budget. Capturing an experiment baseline is limited to eight inputs and twelve outputs. Timed and stateful models require sequence tests.

The digital solver resolves wires within each instance scope and enqueues affected fan-out devices. Undriven signals are Z. Conflicting driven levels produce X and a diagnostic. Unknown feedback can settle at X, which supplies no evidence of physical stability. On simultaneous rising edges the solver samples flip-flop inputs before updating outputs. Derived clocks, hardware races and metastability are outside the timing guarantee. The digital grid is 1 ns per step. Normal 1× playback requests four ticks per real second and can slow under load.

Up to 48 `experiments` can be saved on a sheet or definition. Each has an ID, name, mode, interval `dt`, step count, events, signals, checks and up to two axes. Parameter and signal targets use part or wire IDs, optional pin IDs, or `@` for analysis-wide settings. Reductions can use extrema, mean, RMS, last sample or a threshold crossing. Checks can target summaries, steps or inclusive windows. A deleted target must be corrected before running its test.

A run can use up to 1,024 parameter combinations, 250,000 total sample times including initial states, 1,000,000 recorded channel values and 1,000,000 comparisons. Numerical work budgets and solver limits can stop a smaller case. Treat incomplete or unavailable measurements as unresolved.

## Portable packages

An `ewbs` root contains `circuit` and `defs`. Whole-sheet exports may add a `header` including analysis settings and experiments. Selection exports take internal wiring and create boundary devices at cuts. An empty circuit can carry library definitions alone.

By default, the package follows active types, implementations, source references and their recursive dependencies. **Include all available implementation variants** adds associated alternatives, related versions, relevant placement defaults and applicable older models in use. Merely having the same pin count does not select an unrelated library part. The active choices remain unchanged in both modes.

`locations` stores relative positions, names and published source references for included on-canvas implementations. The importer reconstructs these regions from the published definitions. Save the full project to preserve local unpublished drafts. Import resolves dependencies before parents, remaps conflicting identities and references, and suffixes conflicting names at the same version. It can reuse equivalent definitions, including a previously renamed import. Test targets are remapped when pasted into an existing design.

The separate SPICE reader accepts a limited local `.SUBCKT` syntax with R, L, C and X records. The numeric prefixes follow SPICE conventions, so `M` means milli and `MEG` means mega. See `examples/Cascade.lib`. Unsupported cards or unresolved local references cancel conversion.

## Capacity

A project supports up to 512 sheets including placed regions, 2,048 definitions and 128 ports per definition. Each stored circuit is limited to 50,000 parts and 100,000 wires. Graph validation limits combined pin and wire entries to 500,000 per document or checkpoint state. These are storage ceilings. The numerical solvers impose additional work, matrix, grid and hierarchy limits. See the [release report](RELEASE-0.4.11.md) for methods, measurements and outstanding limits.

A single-bit `input` or `output` without an implementation can store `domain: "analog"`. Its pin keeps the identifier `Y` or `A`. Without that field the part remains digital. Electrical I/O is a local source or probe. Use an analog port for a reusable electrical boundary. Previously saved projects retain their original pin roles. Open files with electrical I/O in 0.4.10 or later.

A persistent detached wire end is a single-contact junction of the matching domain with optional `looseEnd: true`. It is not an automatic splice. It holds the same wire identity until reconnected; reconnecting the exclusive end removes the temporary junction. Routes and remaining terminals keep their ordinary Netlist semantics.
