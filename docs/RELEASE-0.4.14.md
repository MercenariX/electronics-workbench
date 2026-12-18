# Electronic Workbench 0.4.14

- **Analog without Ground.** Supported isolated circuits with a two-terminal source can use an automatic local 0 V reference. An explicit Ground still takes precedence. Voltage between disconnected floating circuits stays undefined.
- **Battery discharge.** Set battery capacity in mAh and an initial charge percentage to see remaining charge and estimated time at the current load. Discharge follows simulation time and cuts output at empty. Capacity zero keeps the original unlimited model.
- **Region simulation** uses the selected mode and explains when a region is incompatible instead of switching modes automatically.
- The wire-segment voltage and current readouts from 0.4.12 remain available. Existing project files remain compatible.
