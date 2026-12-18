# Electronic Workbench 0.4.12

This is a focused update to wire-segment measurements.

- Right-click the wire segment you want to inspect and turn on **Show Current**, **Show Voltage**, or both. The label appears next to that segment as soon as it is enabled.
- In **Digital Logic**, **Show Voltage** displays the resolved logic-level voltage above the selected segment, both while idle and during simulation. This uses the configured LOW and HIGH voltages, not a fixed mapping. Floating or unresolved signals show a dash.
- In **Analog Circuits**, run or step the simulation to see measured voltage and current. Physical current is not available in Digital Logic.
- Current is the signed branch reading. Voltage is the node voltage relative to ground, not the voltage drop along an ideal wire.

Existing project files and saved measurement selections are compatible.
