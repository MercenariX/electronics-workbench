import { z } from 'zod'
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .refine((k) => !Object.hasOwn(Object.prototype, k))
const step = z.int().min(0).max(100000)
const parameter = z.strictObject({
  id: z.union([id, z.literal('@')]),
  key: z.string().regex(/^[a-zA-Z0-9_.-]{1,220}$/),
})
export const rangeSchema = z.union([
  z.strictObject({ kind: z.literal('list'), values: z.array(z.number()).min(1).max(1024) }),
  z.strictObject({
    kind: z.enum(['linear', 'log']),
    start: z.number(),
    stop: z.number(),
    count: z.int().min(2).max(1024),
  }),
])
export const activeModes = ['digital', 'analog', 'dc', 'frequency'] as const
// Old project files can carry saved experiments from retired editors.
export const modes = ['digital', 'analog', 'dc', 'thermal', 'frequency', 'integrity'] as const
export const reductions = ['last', 'minimum', 'maximum', 'mean', 'rms', 'riseTime', 'fallTime'] as const
export const quantities = [
  'logic',
  'logicVoltage',
  'voltage',
  'current',
  'power',
  'temp',
  'heat',
  'nodeV',
  'flow',
  'acGain',
  'acDb',
  'phase',
  'sourceV',
  'received',
  'reflected',
  'nextV',
  'fextV',
  'z0',
  'delay',
  'reflection',
  'attenuation',
  'capMutual',
  'indMutual',
  'bodyLoss',
  'actualFlow',
  'actualRpm',
  'fanPower',
] as const
export const signalSchema = z.strictObject({
  id: z.union([id, z.literal('@')]),
  pin: id.optional(),
  kind: z.enum(quantities),
  reduce: z.enum(reductions),
  threshold: z.number().optional(),
})
export const experimentSchema = z.strictObject({
  id,
  name: z.string().trim().min(1).max(128),
  mode: z.enum(modes),
  steps: step,
  dt: z.number().min(1e-15).max(100),
  ambient: z.number().min(-273.14).max(1000).optional(),
  steady: z.boolean().optional(),
  drive: id.optional(),
  hz: z.number().min(1e-6).max(1e12).optional(),
  positive: z.string().max(201).optional(),
  negative: z.string().max(201).optional(),
  pair: z.tuple([id, id]).optional(),
  events: z.array(parameter.extend({ step, value: z.number() })).max(4096),
  signals: z.array(signalSchema).min(1).max(12),
  checks: z
    .array(
      z.strictObject({
        signal: z.int().min(0).max(11),
        at: step.optional(),
        until: step.optional(),
        op: z.enum(['=', '≤', '≥']),
        target: z.union([z.number(), z.enum(['0', '1', 'X', 'Z'])]),
        tolerance: z.number().min(0).optional(),
      }),
    )
    .max(4096),
  axes: z.array(parameter.extend({ range: rangeSchema })).max(2),
  baseline: z.boolean().optional(),
})
export const experimentsSchema = z
  .array(experimentSchema)
  .max(48)
  .refine((a) => new Set(a.map((o) => o.id)).size === a.length)
export type Experiment = z.infer<typeof experimentSchema>
export type ExperimentMode = Experiment['mode']
export type Measurement = Experiment['signals'][number]
export type Quantity = Measurement['kind']
export type Stimulus = Experiment['events'][number]
export type Criterion = Experiment['checks'][number]
export type Axis = Experiment['axes'][number]
export type Range = Axis['range']
export type Setting = Pick<Stimulus, 'id' | 'key' | 'value'>
