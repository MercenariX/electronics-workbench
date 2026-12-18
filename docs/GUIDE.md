# Electronic Workbench 0.4.11 handbook

## Choose a workspace

Start with the full adder or choose File → New schematic. Click an input to toggle it. When A and B are both high and Cin is low, Sum is low and Cout is high. F6 advances one tick. Use the toolbar to run, pause or stop.

The first launch includes six short steps. Back revisits a step. Skip tour or Finish closes the guide. Replay it from Help or from the F1 handbook. The steps highlight controls and show your assigned shortcuts. You can explore the example after closing the guide. Help stays available offline. Search by command, device name, type ID or a phrase such as “high impedance”.

Use the left library to place parts. Hover over a category, then click a component. Ctrl+Alt+K focuses the library search. Enter chooses the first match. Custom and reusable component instances are in Active Building Blocks. Place by clicking or drawing on the canvas. Escape cancels it.

Use the top Circuits menu for editable Workbench examples. Use arrow keys to browse, Enter to open an example in a new tab, and Escape to dismiss the menu.

## Draw and inspect a circuit

Enter an English component name in the library or command palette in any language. For example, search for **AC voltage source** to see the two-terminal source and the one-terminal rail. The two-terminal model drives the voltage between P and N. The rail uses an implicit ground reference. Choose **AC current source** to drive current between P and N. Connect Ground to the circuit reference and a load across the supply. Set the waveform, amplitude and frequency in Properties.

The second library section, **Inputs, Outputs & Sources**, contains Input, Output, Ground and power sources. Logic 1 (HIGH) and Logic 0 (LOW) supply fixed digital levels. A click on Input toggles the level. Select **Measuring Instruments** for the ammeter, voltmeter, oscilloscope and other meters. Displays and actuators have their own section. Annotations contains text and regions.

To check a connection, put a single-bit Input to the left of a 1 kΩ resistor and Ground to the right. Drag from the Input terminal to the resistor's left terminal. Connect its right terminal to Ground. Click the Input's 0 V label to switch to 5 V. Press F5 to see about 5 mA. An Output attached to the resistor's left terminal shows its voltage. A resistor with an open return carries no steady current.

In the left library, choose Inputs, Outputs & Sources → Power supply. The initial two-terminal source is 5 V DC. Select it and use Source type for voltage or current and DC or AC. Connect P to the load and N to the return. Changing between volts and amperes restores defaults appropriate to the new units. Use Undo to restore a previous setting. For a one-terminal DC voltage rail, choose Voltage rail and connect the circuit return to Ground.

Press W or select Wire in the library, then drag between any two points to draw a real wire. It can start or end on empty space, a pin or another wire. For a multi-segment wire, click its start, Shift-click an elbow if needed, and click its end. The same gestures work from a pin with the selection tool. A plain click finishes the wire, even in empty space. Press Esc or right-click to discard an unfinished wire. W stays active for more strokes until Esc. A white dot marks a true junction. A pair of crossing lines without a dot remains separate. An open end is hollow. Drag it straight to a pin or wire, or click it and click a destination. Drag from the middle of a wire to start a branch. Drag round bend handles to reroute a selected wire. Drag a square endpoint handle to another compatible pin or wire (to create a junction), or leave it on empty space to create a loose end. Escape cancels an endpoint drag. Right-click a component and choose Disconnect attached wires to leave the wire ends where they were before moving the part. Ordinary part moves maintain connections. A wire’s appearance never establishes its electrical direction.

You can draw the wires first. Place a resistor on a straight segment at any angle to split it into two conductors in series with the load. Click a free end to start a component there, or drag between two ends to fit the leads. Green rings mark attachment points. Amber warns of a domain mismatch. Hold Alt to place independently. Undo restores the wire along with the original terminals.

Nearby components magnetically align by their centers, edges or pins, including when they are off-grid. The dashed guide shows the alignment. Wire bends snap near horizontal and vertical. Intentional diagonals are still possible. Hold **Alt** to bypass alignment and grid snapping for that gesture without disabling pin connections.

Click a bare pin to place a component starting at that contact, or drag between compatible pins to fit the leads. A filled contact marks directly joined pins. Moving the parts apart reveals their connecting wire. The green rings in the preview indicate where the editor will make connections.

Hold Ctrl or Shift during placement to rotate through a full circle. On an existing part, drag the circular arrow at the top right of the selection. Click it for a quarter turn. Enter a degree value, including decimals, under Rotation in Properties. 360° returns to 0°. Shift-dragging a lead still extends just that lead.

To place a component directionally, arm it in the library, press at the starting point, and drag horizontally or vertically. Ground starts at its one terminal and ends at the bar stack. Simple two-terminal parts put their terminals at both ends. For other parts, the first input (or the sole available terminal) stays anchored and the rest of the symbol rotates and scales along its primary axis. A click still places the normal symbol. A click on Ground starts its downward stem. Draw wires to connect terminals.

To extend only one lead, select its component and drag the small square beside that terminal along its axis. Shift-drag the terminal itself for the same action. Its wire stays connected and the other leads and symbol body keep their positions. Clicking a terminal still starts or finishes wiring.

Choose Select to move parts. Drag a selection box, Shift-click to change membership or use Select connected to pick a network. Edit provides copy, duplicate, grouping and undo. Dragging a part back to the library deletes it and its attached wires. Undo restores the change.

Use Properties for component values, labels, pin state and model parameters. Values have units. Read a measured current on the selected branch. Open Symbol size for width and height and, where a second drawing exists, its shape. A resistor has Rectangle and Zigzag. The drawing does not change resistance or connections.

On the drawing board, pan with two-finger scrolling and pinch around the pointer to zoom. Ordinary scrolling pans by default, including vertical packets that Windows may report like a mouse wheel. For mouse-wheel zoom instead, turn off Options → Pan with wheel. Ctrl+wheel also zooms only the board. Space with drag also pans. The view controls fit the sheet, fit a selection or zoom to a part. The command palette finds commands and components. Find searches references, names, types and other properties across sheets. Regions group designs on a canvas. Use Back to return from a region or an internal schematic.

In Settings, choose **Interface scale** to shrink or enlarge the panels, tabs, menus and dialogs. Values run from 50% to 100% in 5% steps. Try 80% for more board space on a laptop. Press Ctrl+Alt+0 or use View → Reset interface scale to return to 100%. This local preference leaves the schematic zoom and wiring coordinates unchanged.

**Tab** hides and restores the side panels without changing the center or zoom. **1** fits the current sheet, **2** fits the selection, **3** centers a single selected part and **0** sets the scale to 100%. Use **Alt+L** for the library and **Alt+P** for Properties. Open **Ctrl+K** for commands or **Ctrl+Shift+F** to search for parts.

## Quick placement and keyboard shortcuts

Press a key, then click or drag on the board. Esc cancels the tool. Use the following defaults when the drawing area has focus.

- W draws a wire. V selects. H pans. R rotates the selection and F mirrors it.
- Shift+R places a resistor, C a capacitor, Shift+L an inductor and G a ground.
- Shift+V places a DC supply and Shift+A an AC supply. S adds a switch, D a diode and E an LED.
- I inserts an input, O an output, K a clock and A an AND gate. L selects connected parts.
- Ctrl+T adds a sheet. Ctrl+O opens a file, Ctrl+S saves the project and Ctrl+E exports a portable schematic.

Open Options → Shortcuts or Settings → Keyboard shortcuts. Focus the field for the command, then press the new key combination. A key already assigned to another command is rejected. Reset restores the defaults. Some browser shortcuts can be reserved by the browser.

## Select what runs

Open the supplied Run-Region.ewb example. Click the blue region title and press F5. The left circuit draws 5 mA. Choose Stop in Properties. Click the purple region title and press F5 to see the alternating current reverse direction.

Press B or choose Annotations → Region. Drag a box around the desired circuit. Select the box and choose **Run this region** in Properties or its context menu. F5 and F6 also use a selected region. The editor tests each component center against the box and includes all enclosed circuits in the current mode. If no enclosed components support the active mode, Run explains the mismatch without switching modes. A connection to a part or junction outside the box blocks the run. Expand the region or move it to enclose all endpoints. A line passing across the box with both ends outside stays separate. Stop before changing the scope.

Select a part or wire and press Run to solve its complete connected network. Multiple selected networks run together. With multiple separate circuits and no selection, choose the scope explicitly. Simulate → Run entire sheet includes all the circuits. An isolated circuit can be run without selecting it first.

The active network stays fixed during Run, Pause and Step. Parts outside it dim. A selection change while paused only changes the inspector. Stop before starting a different network. Rewiring and changing sheets release the old scope. Experiments use the complete test schematic.

**Digital logic** models gates, clocks, registers and memory at discrete ticks. Run with F5 or step with F6. A high wire turns green. A low wire stays gray. Yellow markers show a high signal travelling from a single active driver toward receiving inputs, even if you drew the wire backwards. Unused stubs and ambiguous paths have no markers. The timing diagram shows the sequence of levels. A logic signal carries no measured amperage.

**Analog circuits** solves terminal voltages and branch currents. Choose a supply, load and ground. Connect the supply P lead through the load to N, then connect the return to ground. Use resistors, capacitors, inductors, semiconductors, supported functional devices or electrical subcircuits. The solver needs an electrical model for every included device. A standalone single-bit Input attached to an electrical component acts as a ground-referenced source, initially switching between 0 V and 5 V. A single-bit Output attached to such a circuit measures voltage. An existing gate or multi-bit bus stays digital. Use separate terminals for the analog circuit. You can keep two independent circuits on a sheet and run only the selected one.

## Find an input or output problem

A message at the bottom includes a component reference and pin when available. Click the message to center and select the relevant component. An issue inside a custom component can select its outer instance. Open its internal schematic to check the connection.

- **Z means high impedance.** No active source is driving the input. Connect its pin to a logic output, check for a loose wire end or enable the tri-state driver. A crossing needs a junction to make a connection. A deliberately released bus can legitimately read Z.
- **X means unknown.** If outputs disagree, one is driving 1 and another 0. Disconnect one source or ensure only one bus driver is enabled. X can also come from an unknown input or unresolved feedback. Check the earlier stage and any reset input.
- A completely unwired single-bit Output can show its default 0 or L. Verify the wire and source before treating it as a measured low.

## Read current and voltage

**Local 0 V without Ground.** A supported isolated analog circuit with a two-terminal source (for example a battery or AC source) can run without a Ground symbol. The solver chooses an internal 0 V reference per such circuit without adding a wire or a current path. An explicit Ground still defines the reference. Voltage across separate floating circuits is undefined; connect a common reference to make that measurement. Some component models still need an explicit Ground.

**Battery charge.** Set Capacity in mAh and Initial charge as a percentage for an optional discharge model. Capacity zero preserves the original fixed source. In Properties, Measurements shows remaining charge and an estimated time at the current load. Charge changes in simulation time, pauses with the simulation, and resets when you stop. The model uses the configured voltage and internal resistance until it cuts off at empty; it does not simulate chemistry or recharging.

Right-click the specific straight section of a wire and check Show Current, Show Voltage, or both. In Digital Logic, Show Voltage displays the resolved logic-level voltage above the segment while idle and during simulation. The reading follows the configured driver levels. For physical current or analog voltage, switch to Analog Circuits and run or step the circuit. A bent wire can have separate labels on different sections. These annotations do not insert a component or change the calculation. The compact I +/−/0 legend explains the default wire colors. Wire voltage is measured against ground. Current is signed along the stored wire orientation. A dash means that no measurement is available. A measured zero is displayed numerically.

Select an electrical component to see its measured voltage, current and power in Properties. Existing meter components are still available for circuits that include them explicitly.

Try Circuits → Basics → Resistor network. Run with S1, S2 and S5 closed. The 100 Ω and 400 Ω branches in parallel give 80 Ω in series with 200 Ω. A 5 V supply delivers about 17.9 mA with the modeled contact and source resistance. Click S3 to add the 800 Ω branch.

Green means current flows from the stored start of the wire to its end, and red means the opposite. Gray means no resolved current, including open branches even when they are at nonzero voltage. Return wires can have current and color even when their voltage is 0 V. Logic-only wires do not imply physical current. Yellow markers indicate signed branch current. Larger currents move faster on a compressed display scale. The markers do not measure charge carrier velocity. Wire loops with indeterminate current, disconnected networks and currents below the display threshold of 1 nA have no dots.

On the light background the forward wire is dark green. On the dark and black backgrounds it is bright green. Two wires forming a DC loop can have different colors if their drawing directions differ. Follow the yellow dots for the direction through a closed path. A high voltage on a disconnected lead can coexist with zero current.

Use the RC low-pass example to see phase shift. The source is sinusoidal. A capacitor stores charge and can discharge while the source is still positive. Dot reversal and default wire color both follow the sign of current. Switch to Color by Voltage to compare the two phases.

Simulation Speed changes how quickly solved batches are played. Current Speed changes the marker rate only. Zero holds the markers while time advances. Pause freezes both. Step advances the solver while the display stays still. Change the physical time increment in analysis settings. Resolve a period with enough samples before interpreting the scope. The sliders are also in Simulation settings when the toolbar is hidden. Use F5 to pause and resume. Shift+F5 stops the run and releases the selected network.

## Display options

**Show Current** controls the analog yellow markers and, with values enabled, the source current label. In digital mode **Show Signal Motion** controls the logic markers. Hiding the markers leaves the wire colors visible.

**Color by Voltage** uses node potential relative to ground in analog mode. Positive voltage is green to teal, negative voltage is red, and zero is gray. Brightness or shade varies with magnitude. Digital mode uses the model's high and low output levels. The dots continue to follow current or signal direction. To see the difference, try a grounded return wire carrying current or a live open branch.

**Show Power** adds a glow to analog components. Red means absorbed power and green means delivered power. It can be used with voltage coloring. **Conventional Current Motion** follows positive charge. Turn it off to reverse the analog markers for electron motion. The signs and calculations stay the same. Power and electron direction are unavailable for logic signals.

The analysis selector controls numerical readouts. Off hides that layer. Explicit wire labels and current markers have their own controls. **Show Values** toggles nominal values and automatic measurement text. LED activity remains visible. **Show Ω Unit** controls the resistance suffix.

**Small Grid** selects a 5-unit grid. Turning it off restores your previous larger spacing. **Toolbar** toggles the editing strip. **Show Cursor Cross Hairs** follows the pointer. **White Background** switches to light paper and back to the last dark theme. Under **Other Options** choose Light, Dark or Black.

European Resistors sets the default rectangular form. IEC Gates chooses rectangular gate symbols. Individual appearance choices take precedence.

**Disable Editing** locks the workspace for viewing. Reopen Options to unlock it. **Edit Values With Mouse Wheel** gives a discrete wheel step over an editable part priority over panning. Hold Shift for fine changes. Ctrl+wheel and pinch still zoom. **Pan with wheel** controls ordinary scrolling. Trackpads and high-resolution mice can send similar events. Turn off value editing if navigation over parts changes them unexpectedly.

## Use built-in examples

The Circuits menu has 42 editable examples. Hover over a category or use the right arrow to open a submenu. The left arrow returns to its parent. Each example opens in a new tab. Choose Blank Circuit for a new sheet.

- Basics includes the divider and the switched resistor network. Passive Filters has low-pass and high-pass RC examples. At cutoff, their gains are both about 0.707 and their output phases are −45° and +45° respectively.
- MOSFETs has three examples. Change the gate voltage and compare the two channel polarities.
- Combinational Logic includes the half and full adders, a multiplexer, majority logic, encoding, decoding, XOR and a seven-segment display.
- Sequential Logic includes five flip-flop examples, eight counters, three shift registers, divide-by-2 and divide-by-3, LED flasher, traffic light, static RAM, a dynamic RAM cell and five TD4 programs.

Try Sequential Logic → Shift Registers. With LOAD high the parallel-in example loads 1101 on a rising edge. Set LOAD low to shift the word out of Q3. In Static RAM, enable WE and set the data and address before a rising clock. Turn WE off, keep OE high and return to the same address to read the stored word. In the dynamic cell the voltage decays through a leakage resistance between word-line pulses.

In Sequential Logic → TD4 CPU, step through instructions with F6. The ROM feeds the instruction display and the CPU. PC selects the next word. A and B show the registers, OUT shows the last output and CY is carry. A clock edge may take several ticks.

The examples folder in the complete download includes Analog-Validation.ewb, Electromechanical-Demo.ewb, Displays-and-Sound.ewb, Engineering-Tests.ewb, Gate-Variants.ewbs and Orbita-8.ewb. Open a project with Ctrl+O. Import a portable package into the current project to reuse its parts.

## Build a component with your own PNG

1. Open the Full adder example. Select everything on that sheet with Ctrl+A, then use Ctrl+Shift+K. Give the component a name. Check the three input ports and two output ports. To make a different part, place inputs and outputs at its boundary first.
2. In the component editor, choose your PNG from disk. Try Png-Component-Icon.png in the examples folder. The preview crops transparent margins and shows the terminal positions. A tintable image uses grayscale and transparency. A PNG supplies the artwork while the internal schematic supplies the behavior.
3. Check pin names, edge, pitch and order. Confirm, make a new sheet with Ctrl+T, choose the saved component from Active Building Blocks and click to place it. Connect its inputs and outputs. Double-click to inspect its internal circuit.
4. Save with Ctrl+S, then reopen the .ewb. The embedded image travels with the project. For a complete wired example open Png-Component-Demo.ewb. To share a reusable selection use Ctrl+E and save an .ewbs.

## Implementations, truth tables and revisions

Only eligible parts offer an internal implementation. A basic resistor has electrical parameters and two drawing styles. For a configurable block, check port order and direction before attaching an implementation. Use a truth table to define or verify combinational behavior. Cover every input combination once. Test clocks and memory with input sequences. Publishing a revised definition creates a version. Inspect compatibility and mappings before upgrading placed instances. Use a checkpoint before a project-wide change.

## Record a waveform or run a testbench

In Digital logic, use the timing diagram for states over ticks. In Analog circuits, inspect the oscilloscope for a time trace or Frequency response for gain and phase around a DC operating point. Choose the drive and measured output. Decrease the time step and repeat if a fast signal looks flat. Export CSV to compare samples outside Workbench.

Open Engineering-Tests.ewb. Use Ctrl+K to find Testbenches & sweeps. Choose a saved test, check the target parts, time interval, stimuli, measured channels and acceptance limits. Run and inspect each failing combination. A sweep varies one or two parameters. A passing test applies to its configured cases. Changing the live selection has no effect on testbench scope.

## Compatibility with older projects

Only Digital logic and Analog circuits appear, including after opening an older project. Inactive records from earlier versions can be preserved on save. A sheet containing only obsolete objects may therefore appear empty. Keep the original and save the upgraded copy under a new name. Older versions may not recognize new fields.

## Diagnose a circuit

If a run cannot start, check the selected network, domain and reference node. Complete every intended current path. A missing ground, a floating circuit, impossible source constraints or invalid component values may prevent a solution. Reduce the time step if a fast waveform is undersampled. Recheck observed values with the oscilloscope.

If a shortcut appears inactive, click the canvas to leave the text field and check Settings → Keyboard shortcuts. A desktop browser can reserve some combinations. In a locked workspace, clear Disable Editing. If the interface looks empty, restore the toolbar and library using Options and View.

Save a project file before clearing site data. Recovery is local to this browser or desktop installation. Use a named checkpoint before trying a different topology. To report an issue, include the edition, the schematic, the selected network, the input sequence and the observed and expected readings.
