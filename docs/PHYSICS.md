# Simulation reference · Electronic Workbench 0.4.11

## What each mode calculates

Digital logic resolves levels, timing and state. A tick is 1 ns of model time. At a rising edge the sequential elements sample before updating. Driven 0 and 1 can have configured logic voltages. Z indicates a released or disconnected input. X denotes an unresolved value or conflicting outputs. A high wire can show signal direction if a single active output feeds inputs through an unambiguous route. Logic simulation supplies no amperage, switching losses or measured propagation along the drawing. Check timing with a clock and a reset sequence.

Analog circuits solves a grounded network of electrical devices. Drawing lengths, symbol scale and camera zoom have no effect on the device equations. Two pins share a node through a wire or a real junction. A visual crossing alone makes no connection. An open switch breaks a current path, even if one terminal remains at the full supply potential. A reference node fixes the common zero. The solver can require additional reference paths for isolated sections.

A single-bit Input can drive an analog load when connected to an electrical terminal. It uses the configured low and high voltages and a series output resistance of at least 0.01 Ω. For 5 V and a 1 kΩ resistor to Ground, the predicted current is 5 / 1000.01 A, approximately 4.99995 mA. An electrical Output senses node voltage without drawing current. Pure logic connections remain digital. Logic 0 is a digital constant. Use Ground as the reference for an electrical network.

## DC, transient and frequency response

The analog engine expands active electrical definitions, merges connected nodes and solves a grounded nodal system with pivoting and bounded nonlinear iteration. The electrical limit is 200 unknown node voltages. The transient solver uses backward Euler. Capacitors store charge and inductors store flux so live tuning can preserve the physical state. Finite leakage, winding resistance and source impedance affect measured values.

The small-signal calculation starts at the converged DC operating point and replaces reactive branches with complex admittances. The response viewer accepts a unit voltage or current drive, up to 64 unknown nodes and up to 481 frequencies. The experiment runner's frequency mode uses a voltage drive. Sample-and-hold and latched SCR/triac circuits lack an operating-point model in the response viewer. For switching or clipping, inspect the transient waveform.

Use DC for the settled bias, transient simulation for changing inputs, and Frequency response for linearized gain and phase. At a minimum, resolve the fastest source period and the fastest relevant circuit time constant. Repeat with the time step halved to check sensitivity. Backward Euler damps rapid oscillations at large steps. A fast playback setting cannot compensate for undersampling. A nonconvergent step or a missing value requires investigation before interpreting later samples.

A resistor's tolerance corner and temperature coefficient use its configured values. A thermistor uses its beta law at the specified temperature. A MOSFET or bipolar transistor approximates switching and bias with the parameters shown in Properties. Use measured device data before making hardware decisions. Verify absolute ratings independently.

## Signs, motion and power

Terminal current is positive into a device. A wire has its own reference from its stored start to its end. For a uniquely determined branch, the solver applies Kirchhoff's current law to the two sides of that wire. This includes return paths to ground and identifiable branches leading into ideal-wire loops. Parallel ideal conductors can have an indeterminate split. A missing number is different from measured zero.

- A positive wire current appears green. Negative appears red. The visibility threshold is 1 nA. A smaller current, an open path or an unresolved split has no current markers.
- The marker rate increases with absolute current on a compressed scale. Its visual speed has no units of carrier drift. Current Speed scales the animation independently of the timestep and playback rate.
- Color by Voltage uses the instantaneous potential at the node relative to ground. The tint changes up to 5 V magnitude. A capacitor can reverse the current while the voltage remains positive. Check a return wire at 0 V to see the distinction.
- Signed terminal power uses the passive sign convention. A load usually absorbs power and a source can deliver power. Stored energy can return to the network. Power in watts alone does not give a temperature.

For a simple independent check use the Resistor network with its original switches. The ideal result is 5 V divided by (80 Ω + 200 Ω), or about 17.86 mA. Contact and source resistances give a small correction. For an RC low-pass circuit, the ideal corner frequency is 1/(2πRC). At that frequency expect about −3.01 dB and −45° across the capacitor.

## Solenoid and DC motor

The solenoid has two winding terminals. Coil resistance R, initial inductance L₀, drive coefficient K, spring k, plunger mass m, damping b and maximum travel determine its response. The displacement x changes inductance according to L(x) = L₀ + 2Kx. Magnetic energy at the given current is L(x)i²/2. The attractive force is Ki², so reversing current still pulls the plunger inward.

The winding obeys V = Ri + d(Li)/dt. The electrical and mechanical states are solved together, keeping the previous flux. Between the stops, m x″ + b x′ + kx = Ki². Motion adds a voltage 2Ki x′. At a travel stop the plunger speed is set to zero. Under DC drive the displacement is Ki²/k limited by available travel. Frequency response includes small motion about a free, biased operating point. A stationary stop constrains the small motion.

Select the solenoid while running. Compare the displayed force, travel, speed, inductance and induced voltage as the drive changes. The drawing follows the plunger. The model assumes linear magnetics, axial travel and inelastic stops. Saturation, hysteresis, detailed gap geometry and mechanical attachments are outside its range.

A DC motor develops shaft torque from winding current. Rotor speed contributes back EMF. Inertia, damping and external load determine the acceleration. Inspect the start-up current and compare the loaded and unloaded speeds in Electromechanical-Demo.ewb.

## Displays and audio

Open **Displays-and-Sound.ewb**. The **Hex display** decodes D0 through D3, least significant bit first. It renders 0–F. An unknown or disconnected input blanks the segments and reports X or Z. Brightness is visual. The model has no segment-current or optical calculation.

For an analog audio sheet, open **Audio monitor**, enable audio and start at low volume. Sound is off by default. A speaker or passive buzzer uses the AC component of simulated coil current. The active buzzer draws a resistive load and uses a tone gated by the measured positive supply threshold. Muting affects playback only.

An embedded worker simulates a detached half-second interval from the current state. The main simulation clock stays unchanged. The worker oversamples, removes DC, applies a windowed-sinc filter and produces 48 kHz mono audio with 12 ms fades and a peak ceiling of 0.12 full scale before the volume control. The preview limits source frequency to 16 kHz, the network to 32 unknowns and active voices to 16, with an additional work budget. This is an audible electrical preview. Sound pressure, mechanical response and room acoustics are uncalibrated.

## Reproduce the electrical checks

Open Engineering-Tests.ewb and use Testbenches & sweeps. The saved cases exercise digital sequences, DC bias, transient thresholds and frequency response. In the source distribution, npm test checks 59 runs, 768 assertions in the saved testbenches and 2,233 sampled time or frequency positions. It also compares independently calculated reference values. The solenoid tests check coupled winding and motion equations, travel limits and small-signal behavior.

Use the example settings when comparing with the saved checks. Changing the component models, input sequence, time step or reference node changes the expected result.
