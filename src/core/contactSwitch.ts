export const contactSwitches = ['spdt', 'dpdt', 'mbb', 'crossSwitch']
export const contactPositions = (type: string) => (type === 'mbb' ? 4 : 2)
export const contactPins = (type: string): [string[], string[]] =>
  type === 'dpdt'
    ? [
        ['C1', 'C2'],
        ['A1', 'B1', 'A2', 'B2'],
      ]
    : type === 'crossSwitch'
      ? [
          ['A', 'B'],
          ['C', 'D'],
        ]
      : [['COM'], ['A', 'B']]
export const contactPoles = (type: string): string[][] =>
  type === 'dpdt'
    ? [
        ['C1', 'A1', 'B1'],
        ['C2', 'A2', 'B2'],
      ]
    : type === 'crossSwitch'
      ? [
          ['A', 'C', 'D'],
          ['B', 'D', 'C'],
        ]
      : [['COM', 'A', 'B']]
export const throwClosed = (type: string, pos: number, side: number) =>
  type === 'mbb' ? pos % 2 === 1 || pos / 2 === side : pos === side
