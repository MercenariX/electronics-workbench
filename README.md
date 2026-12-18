# Electronic Workbench · 0.4.11

**Draw a circuit, follow its current, and step through the logic.** Workbench runs locally on Windows x64 or from a single HTML file. Try 42 editable circuits, build a reusable component from a selection or test a design against known readings.

[Quick start](#quick-start) · [Handbook](docs/GUIDE.md) · [Model limits](docs/PHYSICS.md) · [Release notes](docs/RELEASE-0.4.11.md) · [Build from source](#build-from-source)

## From a single gate to a whole system

**Electronic Workbench is built for understanding how circuits work, not just seeing what they output.** Turn a schematic into a reusable component, or attach an internal schematic to a compatible block. Map its inputs and outputs to the internal circuit. When you select that implementation, the simulator uses it to determine how the block behaves.

Use the same block in a larger design without copying the schematic by hand. Multiple instances can share one implementation, or you can keep several variants and choose which one to use.

Double-click a block that has an implementation to open it. If it contains other reusable blocks, open those too. For example, build an AND gate from NAND gates, use it in a larger circuit, then trace the logic from that circuit back to the individual gates. The simulator runs offline on Windows or from a single HTML file.

## One canvas, many circuits

Keep related circuits, experiments, and component implementations on one large, zoomable canvas. Run a single circuit or region to work on it in isolation, or run the whole sheet to simulate all the circuits on it together.

A component's internal schematic can live in its own region on that same canvas. Open the component's implementation to jump to that region and see how it works without leaving the board. The implementation region has its own electrical network, so putting it next to the parent circuit does not connect the two.

![Resistor network in the black theme. The 5 V supply delivers 17.9 mA through the closed branches. Open branches stay gray.](docs/images/workbench.png)

## Download

| Edition | Download | How to run |
| --- | --- | --- |
| Windows x64 | [Portable ZIP](https://github.com/MercenariX/electronics-workbench/releases/download/v0.4.11/Electronic-Workbench-Complete.zip) | Extract the entire ZIP and run Electronic Workbench.exe from its folder. |
| Offline browser | [Standalone HTML](https://github.com/MercenariX/electronics-workbench/releases/download/v0.4.11/Electronic-Workbench.html) | Save the file, then open it in Chrome or Edge. No installation needed. |

[Release notes and SHA-256 checksums](https://github.com/MercenariX/electronics-workbench/releases/tag/v0.4.11).

## Quick start

1. Extract **Electronic-Workbench-Complete.zip** into one folder. Launch **Electronic Workbench/Electronic Workbench.exe** on Windows x64. Keep the DLLs, locales and resources together. This portable build is unsigned. Native Windows startup still needs verification.
2. For the browser edition, open **index.html** in Chrome or Edge. The single file includes the renderer, workers and fonts. The desktop and browser editions have separate autosaves. Transfer projects using **File → Save project**.
3. Choose **Circuits → Basics → Resistor network**. Press **F5**. The supply should read **17.9 mA**. Close S3 to connect the 800 Ω branch and watch the current change. Press **Shift+F5** to stop.
4. Open **Settings** to select English, Українська, 日本語 or Français. Choose Light, Dark or Black. Try an interface scale of **80%** on a laptop. **Tab** hides and restores the side panels while keeping the circuit zoom and center.
5. Press **F1** to search the offline handbook. **Help → Guided tour** replays the six first-launch steps.

Examples and guides are under `Electronic Workbench/examples/` and `Electronic Workbench/docs/` in the combined download. [Regional availability](docs/ACCESS.md) applies to all editions.

## Choose what to simulate

Try [Run-Region.ewb](examples/Run-Region.ewb) to compare two circuits on the same sheet. Click a region heading and press **F5**. The left circuit draws 5 mA. The right circuit reverses current at 50 Hz.

Press **B** and drag a region around the circuit. Select the region and choose **Run this region** in Properties or the right-click menu. **F5** runs the selected region and **F6** steps it. Stop with **Shift+F5** before changing the target. If a connection leaves the region, enlarge it to include the complete circuit.

## Place and rotate parts

- Drag from an existing pin to place and connect the new part in one gesture. Filled contacts show pins joined directly. Hold **Alt** to place independently.
- Hold **Ctrl** or **Shift** while dragging a new part for any angle. On a selected part, drag the circular arrow, click it for 90°, or enter degrees under **Rotation**.
- Search in English in any interface language. Try **AC voltage source** for the two-terminal supply and the one-terminal rail. **Shift+A** selects the two-terminal version. **AC current source** also has two terminals.

## Connect a resistor in one pass

1. On a new sheet, press **W** and drag a long horizontal wire. Press **Esc** to leave the tool.
2. Pick **Resistor** and click the middle of the wire. The editor inserts the resistor in series. The two contact rings show where the leads will connect.
3. In **Inputs, Outputs & Sources**, choose **Input** and click the left hollow end. Choose **Ground** and click the right end.
4. Click **0 V** to switch to **5 V**. Press **F5**. With the default 1 kΩ load, expect about **5 mA**. Click the input again to return to zero.

You can also place the components first. Click two pins or drag from one to the other. A click in empty space finishes the wire with a hollow end. Drag that end to reconnect it, or click it and then a destination. Hold Shift while clicking to add a bend. Esc or right-click cancels the pending wire.

## Read a live circuit

- **Analog circuits** shows signed wire current. Green follows the wire’s stored start-to-end direction, red runs in reverse and gray has no resolved flow. Yellow dots follow current. Change **Simulation Speed** for playback and **Current Speed** for motion. Use **Color by Voltage** to see node potential instead.
- **Digital logic** shows high and low states. Signal markers follow a high level from a known driver. Click a warning to locate a floating input or conflicting output. In the initial full adder, set A and B high with Cin low. Sum should be 0 and Cout should be 1.
- **Select a component or a wire** before running to restrict the simulation to connected circuitry. Stop to change the target. Testbenches use the entire sheet.
- **Make a component** by selecting a circuit and pressing Ctrl+Shift+K. In the constructor, try the supplied `Png-Component-Icon.png`, position the pins, then place the component on a new sheet.

## Navigate and edit

| Default control | Action |
| --- | --- |
| Ctrl+K | Search for commands or parts |
| Ctrl+Alt+K | Focus component search in the sidebar |
| Ctrl+Shift+F | Filter the selection, active schematic, workspace or project. Live readings and network membership apply to the active schematic. |
| Two-finger scrolling, Space + drag | Pan the board |
| Pinch, Ctrl+wheel | Zoom around the pointer without zooming the page |
| W | Draw wires from a pin, a wire or empty space. Esc exits. |
| Shift+click while drawing | Add a bend |
| Alt while placing | Bypass automatic attachment |
| 1, 2, 3 | Fit schematic, fit selection, zoom to part |
| Alt+L, Alt+P | Show or hide the library and properties |
| Ctrl+Shift+K | Create a component from a selection, or start the constructor without a selection |
| F5, F6, Shift+F5 | Run or pause, step once, stop |
| Ctrl+Z, Ctrl+Y | Undo, redo |

Dragging selected components onto the library deletes those instances and their attached wires. Undo restores them. Resize a selected symbol with its corners or **Symbol size**. Ctrl+Alt+0 resets the interface to 100% without moving the schematic. Configure placement keys in Settings → Shortcuts.

## Reuse a design

- Select a compatible part, expand **Implementations** and choose **Design in a new tab**, **Design on this canvas** or **Link an existing schematic**. Check the external pin mapping before linking. An on-canvas schematic has its own electrical network. Double-click its header to enter, or drag the header to move it.
- Use **Simulation model** to select an implementation. Instance overrides change exposed values. **Create independent variant** gives the selection its own topology. For a generated family this captures the selected width. **Edit shared implementation** opens the shared design. When publishing a version, choose which compatible instances to update and whether to use it for new placements.
- The constructor accepts PNG and SVG artwork, stores a bounded PNG and lets you position pins. The project symbol convention and local appearance controls affect drawing. Check pin identity and electrical behavior separately.
- Use a truth table for combinational logic. A dash is a wildcard. Cover every binary input combination exactly once. Generated tables and captured test baselines describe observed behavior. Compare them against an independent specification before relying on them.
- For registers or counters, define clock, enable, reset and expected outputs at particular steps. One digital tick represents 1 ns. Clock period counts ticks per half cycle. Playback speed controls how quickly the editor advances. Live timing history keeps up to 40 ticks, with shorter histories on large dynamic designs.

## Run experiments

Start from **File → Open example sheet** or choose a project below. When configuring a new test, set the analysis and initial conditions, add inputs, measurements and checks, then optionally sweep one or two parameters. Review the simulation count before running. **Save to sheet** stores the configuration. Save the project to keep it on disk. Export results as CSV to keep the numerical data. A run with no criteria produces measurements only.

| File | What to try |
| --- | --- |
| `Engineering-Tests.ewb` | Six experiments with 768 checks. Double-click U1 on NAND models to inspect its CMOS network. Alt+Left returns to the parent. |
| `Gate-Variants.ewbs` | Import a NAND with its CMOS circuit, an AND-plus-inverter alternative and saved checks. |
| `Orbita-8.ewb` | Explore a hierarchical 8-bit computer with Ukrainian annotations. Double-click custom components to follow the implementation. |
| `Workbench-Labs.ewb` | Compare an RC step response, a two-stage filter and a CMOS NAND gate. |
| `Analog-Validation.ewb` | Verify a positive rail, negative rail, open branch and 1 ms RC charge. See the [Ukrainian walkthrough](docs/ANALOG-VALIDATION-UA.md). |
| `Electromechanical-Demo.ewb` | Inspect motion and electrical readings in the analog solver. |

## Keep and exchange work

- **Save project** writes an `.ewb` with all sheets, internal drafts, definitions and checkpoints. Use **File → Checkpoints** before an experiment. Restoring creates a safety snapshot. At 24 checkpoints, save a separate project copy and free a slot before restoring.
- **Export schematic** or **Export selection** creates an `.ewbs` with active implementations and their dependencies. Enable **Include all available implementation variants** to include associated alternatives. Publish changes to an internal model first if you want the parent package to use those changes.
- Drop a package on the editor or open it and place it as prompted. Library-only packages merge definitions. A separate project save preserves the entire workspace.
- Local autosave keeps the latest project and one previous recovery copy. Even navigation can replace that previous copy. Storage limits depend on the local profile. Make regular manual saves, especially after a storage warning or before moving the browser HTML file.

## Build from source

Use Node.js 24, npm, Python 3 and the supplied lockfile. Source builds need dependency access or a populated cache. Run the commands from the directory containing `package.json`.

```sh
npm ci
export CHROME=/usr/bin/chromium
npm run build
npm run verify
npm run orbita
npm run benchmark
npm run scale
npm run complete
```

- `build` type-checks and creates `dist/index.html`. `check` also runs the model tests. `verify` adds offline Chromium workflows. Set `CHROME` to the Chrome or Chromium executable if it differs from `/usr/bin/chromium`.
- `orbita` runs the computer example checks. `benchmark` measures 5,000 inverters. `scale` covers shared implementations, a deep hierarchy, large sparse and dense drawings, recovery and checkpoints.
- `package` produces the Windows portable ZIP. It requires Python 3 and retrieves the official Electron 45.7.0 Windows x64 ZIP if absent from `.cache/`. The packaging script checks the pinned SHA-256. `complete` assembles the combined distribution. Use a clean Git checkout or the extracted Source directory. To prepare a repository, copy the **contents** of `Source/` to its root, including the dotfiles. Keep any existing repository-specific instructions. The source ZIP omits Git history, internal planning notes, local dependencies and builds.
- Use Electron 45.7.0 with `tests/desktop.cjs` to exercise native file integration and the packaged renderer. On Windows PowerShell set `$env:CHROME` to your Chrome executable before running the browser tests.

See the [file and model guide](docs/FORMAT.md) and [component audit](docs/LIBRARY-AUDIT.md) for compatibility and model limitations.

## Support

[Support Ukraine through UNITED24](https://u24.gov.ua/)

## Support

**Support Ukraine.** [UNITED24](https://u24.gov.ua/) is Ukraine's official fundraising platform.

**Support the developer.** If Electronic Workbench is useful to you, you can support my work by card transfer: `4441 1110 6290 7633`.

**Ideas and feedback.** Send ideas for improvements, feature requests, or reproducible bug reports to [fire.foxer.vav@gmail.com](mailto:fire.foxer.vav@gmail.com).
