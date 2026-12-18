# Electronic Workbench 0.4.11

## Run one area of the board

Press **B** and drag a region around the circuit. Click the region title, then choose **Run this region** in Properties or the context menu. **F5** runs or pauses and **F6** steps the selected region. Use **Stop** or **Shift+F5** before selecting a new target.

The region includes devices with their centers inside the frame. A connection to an external part or junction requires enlarging the frame. This prevents the editor from dropping a load or silently extending the simulation onto another circuit. When both analog and digital circuits are inside, the current analysis mode determines which ones run. Testbenches retain their existing sheet scope.

Try [Run-Region.ewb](../examples/Run-Region.ewb). The DC load draws approximately 5 mA through a tilted 1 kΩ resistor. The other region contains a 50 Hz AC voltage source with a peak amplitude of 5 V. The current reverses every half cycle.

## Draw and edit

- Select a component in the library, then hold **Ctrl** or **Shift** while dragging on the board for free rotation. Drag the circular arrow of an existing selection, click it for 90°, or enter degrees under Rotation.
- Start on a compatible component pin or wire. A green ring previews each connection. A filled contact indicates directly connected pins. Separating them reveals their wire. Hold **Alt** to bypass automatic attachment.
- Insert a two-terminal component in series on a sloping wire. Undo restores the previous conductor.
- Search for components in English from any interface language. Try **AC voltage source**, **AC current source**, **operational amplifier** or **D flip flop**.
- Under **Inputs, Outputs & Sources**, choose either two-terminal AC source, or the single-terminal AC voltage rail with its implicit ground reference. **Shift+A** inserts a two-terminal AC voltage source.

## Files

For Windows x64, extract the complete ZIP and run `Electronic Workbench/Electronic Workbench.exe`. For the offline browser version open `index.html` in Chrome or Edge. See [the handbook](GUIDE.md) for detailed controls and [file compatibility](FORMAT.md) before returning to an older build. Save projects containing arbitrary angles separately. Earlier versions may reject fractional rotations.

The Windows package is unsigned and cross-built on Linux. Native Windows startup still requires a Windows test.
