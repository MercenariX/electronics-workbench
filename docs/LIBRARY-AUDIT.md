# Component library audit · 0.4.11

Stable IDs from previous versions remain readable. Legacy aliases, auto-created junctions and standalone editor tools need not have their own placement tiles. Native structured digital blocks, custom definitions and parameterized family templates are also available. The source archive includes the separate Falstad reference inventory.

The audit follows stable type IDs through pin generation, editable fields, the digital evaluator, electrical stamps, drawing and file validation. Each row describes a use case, its observable path and the reason to keep, combine or change it. See the release report for the actual test coverage and outcomes. A functional classification applies only to the stated model. No part is a certified device or a measured model of a particular manufacturer's product.

- **F** — Fully functional in the indicated abstract or ideal domain.
- **I** — Functional but incomplete. Use within the indicated physical limits.
- **R** — Reviewed for redesign. The row identifies the implementation now available and its remaining limits.
- **M** — Redundant for placement. Combine in the palette, retain the original type, pins and stored parameters in the reader, inspector and simulation.

Electrical types share the network solver, with terminal voltage, branch current and power in the inspector. Electrical inputs require compatible analog terminals and a reference. Logic types share four-state nets, port labels, digital timing and pin readouts. The terms “input” and “output” on analog symbols indicate drawing sides. Electrical current can flow in either direction.

## Sources and boundaries

| Type ID | Class | Workflow, model and observable response | Decision and limits |
| --- | --- | --- | --- |
| ground | F | Reference node for voltage measurements. All G terminals are at 0 V. | Keep first. A reference is required for electrical analysis. |
| dcv | F | Supply a load through specified finite source resistance. DC level and impedance determine droop. | Keep as a test source. Dissipation uses winding or source resistance. |
| voltageRail | F | Set a DC potential relative to circuit ground with one wireable terminal and finite source resistance. | Use only with an explicit circuit reference; keep two-terminal supplies for floating sources. |
| acRail | F | Single-terminal sinusoidal voltage source referenced to ground. | Frequency, amplitude, offset, phase, delay and output impedance. |
| squareRail | F | Single-terminal square-wave voltage source referenced to ground. | Frequency, amplitude, duty cycle, offset, phase, delay and output impedance. |
| acv | F | Set amplitude, frequency and phase for transients. Select this drive for normalized small-signal gain and phase. | Keep as the sine preset. Shares waveform code with the generator. |
| dci | F | Bias a branch with a DC current and parallel output resistance. Inspect node voltage. | Keep the Norton equivalent. |
| aci | F | Excite an impedance with a time-varying current and finite shunt. Observe AC response. | Keep for current-driven tests. |
| battery | I | A finite-resistance DC cell drives the circuit and produces internal loss. | Keep as a recognizable source preset. No charge or aging state. |
| pulse | F | Duty, rise, fall and delay shape a finite-edge drive measured on the scope. | Keep pulse-specific default and shared generator model. |
| amSource | F | Voltage envelope is multiplied by the sinusoidal carrier. | Configurable modulation depth and both frequencies. |
| fmSource | F | Integrates sinusoidal frequency deviation into the carrier phase. | An ideal behavioral voltage generator with source impedance. |
| noiseSource | I | Seeded uniform discrete noise holds between samples. | Deterministic finite-band stimulation, not ideal continuous white noise. |
| functionGen | I | Drive filters with periodic, sampled or deterministic noise signals. Frequency and offsets change the trace. | Keep for stimulus design. No calibrated noise spectrum. |
| clock | F | Toggle Y each configured half-period in digital ticks. Observe sequential timing. | Keep as an event source. Playback speed is a separate UI control. |
| input | F | Switch or enter a 1–16 bit test word. Drive levels and configured delays feed downstream gates. A single-bit analog connection uses a switchable voltage source. | Keep bits as distinct nets. Reset level is optional. |
| output | F | Read one line or a parallel word in binary, decimal or hex. Thresholds classify digital signals. A single-bit analog connection reads node voltage without a load. | Keep as a numerical monitor. Unknown bits remain visible. |
| high | F | Tie logic inputs to 1 with a configurable HIGH level. | Keep for constants and enables. |
| low | F | Tie logic inputs to 0 at the selected LOW level. | Keep distinct from the electrical reference. |
| analogPort | F | Expose a bidirectional electrical boundary through J. Network expansion joins external and internal terminals. | Keep for reusable analog circuits. |
| logicDrive | I | Drive a CMOS test circuit from a Boolean level through finite impedance. | Keep in DC bridge definitions. No continuous mixed-signal co-simulation. |
| logicSense | I | Classify P–N using low and high thresholds in a bridge model. | The electrical inspector also shows the threshold classification. |
| text | F | A note with text, color and position. | A drawing annotation with no electrical effect. |
| region | F | A labeled resizable rectangle. | Placed schematic regions have their own sheets and electrical networks. |
| junction | F | A branch joins same-domain wires. Deleting its last branch restores routing when possible. | Generated by connection tools. No standalone palette tile. |

## Passive parts

| Type ID | Class | Workflow, model and observable response | Decision and limits |
| --- | --- | --- | --- |
| resistor | F | Set R, tolerance corner and temperature coefficient. Voltage, current, I²R loss and power warnings follow. | Keep for DC, AC, transient and fixed-temperature sweeps. |
| rheostat | F | Wiper fraction scales two-terminal resistance. Current follows position. | Keep as the two-terminal variable resistor. |
| pot | F | Wiper divides two series legs and a third node can be loaded. | Keep separately for three-terminal dividers. |
| ntc | I | Beta law at the specified temperature sets resistance and loss. | Keep within the beta-law approximation. No full calibration curve. |
| ldr | I | Lux and exponent control resistance, visible in current. | Keep as an externally illuminated sensor. No optical propagation. |
| capacitor | F | Capacitance, ESR, leakage and initial voltage determine current and storage. Ratings trigger warnings. | Keep charge state with temperature coefficient. |
| polar | I | The capacitor model also flags reverse polarity. | Keep for polarity checks. No breakdown or damage model. |
| varcap | I | Changing capacitance retunes filters and alters charge-to-voltage conversion. | Live tuning conserves charge. No mechanical actuator. |
| inductor | I | Series resistance and inductance set current rise and winding loss. | Keep linear behavior. No saturation or magnetic field map. |
| varind | I | Vary inductance to shift an RL pole. | Live tuning conserves flux linkage. Core motion is outside the model. |
| coupled | M | Mutual inductance connects two windings through the same equations as transformer. | Combine with transformer in search and placement. Legacy symbols retain their identity. |
| transformer | I | Primary and secondary L, coupling and losses determine two-port currents and losses. | Keep one coupled-winding model for isolation and transformation. Linear unsaturated core. |

## Semiconductors and analog functions

The **555 Timer** is a native eight-terminal bipolar 555 macro model, not a transistor-level or exact vendor model. It includes the loaded control-voltage divider, trigger and threshold latch, reset priority, finite output resistance and discharge switch. Use Analog mode with a grounded and wired supply. For timing circuits, use a timestep small compared with the RC time constant; a threshold change is reflected on the next sampled timestep. It does not reproduce part-specific noise, slew or transient supply spikes. The datasheet reference and timing checks are in `src/simulation/timer555.ts` and `tests/timer555.test.ts`.

| Type ID | Class | Workflow, model and observable response | Decision and limits |
| --- | --- | --- | --- |
| timer555 | I | Eight-pin analog timer with threshold latch, reset, control divider and discharge transistor. | Loaded astable timing verified; no transistor-level switching detail. |
| diode | I | Forward knee and slope resistance control rectifier current and loss. | Keep piecewise linear junction. No reverse recovery. |
| zener | I | Reverse breakdown adds a conducting region for clamping. | Keep the explicit breakdown parameter. No avalanche dynamics. |
| schottky | I | A lower default knee changes rectifier loss and output. | Retain a useful diode preset without claiming charge-storage differences. |
| led | I | Forward current controls the visible indicator and dissipation. | Keep current-dependent indication. No luminous-flux or optical efficiency calibration. |
| photodiode | I | Inject photocurrent into a diode junction and inspect bias response. | Keep as an externally stimulated current sensor. |
| npn | I | Base threshold, gain and saturation limit collector current. Parasitic capacitors affect transients. | Keep switching approximation and temperature slope. No Gummel–Poon fit. |
| pnp | I | Reversed polarity BJT for high-side stages. Base drive changes emitter and collector currents. | Keep complementary polarity. Same limitations as NPN. |
| nmos | I | Gate drive selects drain conductance with capacitive and temperature terms. | Smooth conductance transition around threshold. No calibrated MOSFET transfer or saturation law. |
| pmos | I | Negative gate-to-source drive enables a high-side channel. | Keep for complementary switching. No body-diode or subthreshold curve. |
| jfet | I | A negative threshold controls a normally conducting channel. | Keep as a switching approximation. No analog pinch-off law. |
| scr | I | Gate threshold triggers forward conduction. Holding current gives latching. | Keep for switching tests. No recovery time. |
| triac | I | Bidirectional trigger and holding current enable AC switching. | Keep distinct from SCR. No detailed quadrant behavior. |
| opamp | I | Differential gain and clipping drive a finite output impedance. | Keep for feedback experiments. No compensation, supply pins or internal loss. |
| comparator | I | A large differential gain and limit change saturated output polarity. | Keep comparison preset. No input offset distribution. |
| vcvs | F | Input voltage scales controlled output voltage through gain. | Keep the defined linear block with finite output resistance. Idealized supply. |
| vccs | F | Transconductance converts input voltage into branch current. | Keep dependent current-source stamp. |
| aswitch | I | Control voltage and threshold select contact resistance. | Keep an electrical switch with a separate control port. |
| regulator | R | The series-pass model draws forward load current from the input and dissipates the voltage drop times current. | Replaces a driver that omitted input loading. Includes dropout, ceiling and 0.1 Ω output resistance. Reverse operation is leakage only. |
| currentLimit | I | Current threshold and series resistance set the knee of the limiting branch. | Keep simplified characteristic. No control-loop dynamics. |
| sampleHold | I | Above clock threshold the output tracks input. Otherwise it retains a voltage with specified output impedance. | Keep a sampled state. No droop or aperture model. |

## Logic, state and memory

| Type ID | Class | Workflow, model and observable response | Decision and limits |
| --- | --- | --- | --- |
| and | F | All enabled inputs must be high. Fan-in and inversion masks change Y. | Keep as a Boolean primitive. |
| nand | F | Complement the AND result with configurable fan-in. | Keep for universal logic and implementation comparison. |
| or | F | Any asserted input drives Y high. | Keep for enable aggregation. |
| nor | F | Invert the OR result for active-low decoding. | Keep as the complementary primitive. |
| xor | F | Input parity sets Y for adders. | Keep even with more than two inputs. |
| xnor | F | Complement parity, giving equality for two inputs. | Keep and distinguish parity from full word equality. |
| not | F | Invert one input. Unknown or floating inputs produce X. | Keep for polarity and delay tests. |
| buf | F | Repeat a signal with driver and timing settings. | Keep for loading and threshold experiments. |
| tri | F | Enable selects the input or a high-impedance output. | Keep for shared buses and contention tests. |
| schmitt | I | Retain the last classified level between thresholds. | Keep as a discrete hysteretic input. No analog edge trajectory. |
| mux | F | Select A or B with S. Observe the chosen line. | Keep 2-to-1 base primitive. |
| demux | F | S routes D to one of two outputs. | Keep for routing and demultiplexing. |
| decode2 | F | Two address bits drive four one-hot lines. | Keep a small decoder with fixed pin order. |
| encode4 | F | Highest asserted input sets the two-bit index and valid flag. | Keep priority encoder for arbitration. |
| compare | F | Two bits determine LT, EQ, GT. | Keep as a one-bit comparison cell. |
| adder | F | A, B and carry-in determine sum and carry. | Keep for ripple chains. |
| dff | F | Rising clock edge samples D. Initial Q is user-defined. | Keep stateful behavior outside combinational truth tables. |
| tff | F | Rising clock and T toggle Q. | Keep for counters. |
| latch | F | Enable makes Q transparent to D or holds its value. | Keep level sensitivity distinct from flip-flops. |
| reg4 | F | Four lines captured on a rising edge. Initial word controls Q. | Keep as a parallel state element. |
| count4 | F | Clock, synchronous reset and enable change a four-bit word. | Keep for sequencers. Wrap is modulo 16. |
| rom4 | F | Address bits select one of four editable four-bit words. | Keep as small combinational storage. |

## Electromechanical devices and instruments

| Type ID | Class | Workflow, model and observable response | Decision and limits |
| --- | --- | --- | --- |
| switcher | F | Click or set closed state to change current through a contact with finite resistance. | Keep as a latched switch. |
| spdt | F | One common selects A or B through editable on and off contact resistances. | Two positions; mechanical actuation is ideal. |
| dpdt | F | One control operates two independent changeover poles. | Six exposed terminals; separate circuits remain isolated. |
| mbb | F | A → both → B → both; each throw can conduct independently. | Discrete positions; no modeled contact bounce. |
| crossSwitch | F | Select A–C and B–D, or A–D and B–C. | Four terminals; no contact bounce. |
| button | F | Press and release a temporary contact in the inspector. | Keep as a momentary electrical switch. Contact bounce is excluded. |
| relay | I | Coil resistance dissipates power. Control voltage switches isolated contacts. | Keep threshold relay. No mechanical lag or hysteresis curve. |
| solenoid | F | Coil flux, current, force, travel, spring return, damping and stops are coupled. Plunger motion changes inductance and induces voltage. | Linear magnetic circuit with DC, transient and biased small-signal response. No saturation or hysteresis. |
| motor | I | Motor current creates rotor torque. Speed contributes reciprocal back EMF; inertia, drag and load determine motion. | Lumped rotor; no modeled brushes, commutation, shaft connections or geometry. |
| speaker | R | Series RL voice-coil current drives a user-initiated, DC-filtered audio preview. | The preview is a 0.5 s snapshot at 48 kHz. No diaphragm or room acoustics model. |
| buzzer | R | A passive buzzer follows coil current. The active version draws a resistive load and generates a configured tone above its voltage threshold. | Preview and per-device mute are available. No calibrated sound pressure. |
| ohmmeter | F | A test current injects energy into a passive network. Display the voltage-to-current ratio. | Keep powered-circuit rejection. |
| voltmeter | F | Infinite input impedance measures potential difference. | Keep a common differential measurement. |
| ammeter | F | Shunt resistance inserts a voltage drop and returns series current. | Keep visible loading. |
| scope | F | Two input terminals sample differential voltage. Inspect transient history and export CSV. | Keep as a named sampling point. Resolution follows simulation step. |
| probe | M | A high-impedance probe uses the voltmeter stamp and inspector. | Combine placement with voltmeter. Preserve every existing probe. |
| frequencyMeter | I | Interpolated upward crossings estimate frequency in a sampled window. | Keep. At least two crossings are required. Aliasing and modulation can bias estimates. |
| wattmeter | F | Sense voltage multiplied by shunt current gives signed instantaneous power. | Keep separate measured power and actual shunt loss. |
| sevenSegment | F | Four pins D0 through D3 drive a hexadecimal decoder and seven visible segments. | Retain alongside the numeric bus output. Unknown or floating inputs are explicit. No electrical LED model is implied. |
| analyzer | F | Four digital pins share the timing history. | Keep for logic debugging. Window is bounded. |

## Counters, processor, memory and displays

| ID | Class | Function | Limits and connections |
| --- | --- | --- | --- |
| count9316 | F | Rising edge loads with LDn low or counts with both enables high. CLRn clears asynchronously. | TC requires ENT and all four Q bits high. |
| count74177 | F | Separate falling edges on CKA and CKB drive a single bit and a three-bit divider. LDn and CLRn act asynchronously. | Connect Q0 to CKB for a divide by 16 chain. |
| count74192 | F | BCD up and down on rising edges with active low terminal pulses. | Hold the unused clock high. Valid loads range from 0 to 9. |
| count74193 | F | Binary up and down on rising edges with asynchronous clear and active low load. | Hold the unused clock high. The arithmetic wraps modulo 16. |
| countDir | F | A rising clock counts up, or down if DOWN is high. EN enables counting. | RST clears the word. Four bits. |
| countDec | F | Rising edges count from 0 to 9 and wrap. | RST clears the word. EN must be high. |
| ring4 | F | An enabled edge rotates one bit through Q0 to Q3. | RST seeds 0001. TC enables the next stage. |
| johnson4 | F | Shifts the complement of Q3 into Q0. | Reset to 0000 to reach the usual eight-state cycle. |
| shift4 | F | S1 S0 select hold 00, shift toward Q3 with SI0 01, shift toward Q0 with SI3 10 or parallel load 11. | RST clears. Sample on rising CLK. D0 and Q0 are least significant. |
| sequence16 | F | Enabled edges play the bit pattern from the low bit upward. TC marks the last bit. | Use 1 to 16 bits. RST returns to bit zero. |
| sram16 | F | Address A0 to A3 selects a word. On rising CLK, WE stores D0 to D3. OE enables the read bus. | Separate write and read buses. Volatile and zero initialized. |
| td4 | F | Connect PC0 to PC3 to program ROM address, D0 to D7 to data, then reset and clock. O, A, B and CY expose the result and registers. | One four-bit immediate instruction per rising edge. JNC uses the previous carry. |
| program16 | F | Address A0 to A3 selects one of 16 bytes. Set each ROM field to an integer from 0 to 255. | Combinational read. Bit zero is least significant. |
| hexDecoder | F | Convert a four-bit word to segments a through g. | Active high. Hex digits 0 to F. |
| segLED | F | Drive each individual segment a to g with a high level. | Logic-only indicator. |
| digit10 | F | A four-bit word displays its decimal value. | Shows 0 to 15. |
| instruction | F | Decode the eight-bit instruction bus. | Uses TD4 source and destination selection. |
| ledArray | F | Each lit point has an active row R and an active column C. | Active high row and column selects. Digital indication. |
| transceiver4 | F | With OEn low, DIR high drives YB from A. DIR low drives YA from B. | Use separate input and output pins for each side. Disabled outputs are Z. |
| split8 | F | D0 to D3 go to L0 to L3. D4 to D7 go to H0 to H3. | Eight explicit bit wires. |
