import { runExperiment, truthBaseline } from './experiments'
import { serialize } from '../core/packages'
import type { Sheet, Lib, Project } from '../core/model'
import type { Experiment } from '../core/experimentSchema'
self.onmessage = ({
  data,
}: {
  data: { sheet: Sheet; lib: Lib; config: Experiment; baseline?: boolean } | { recovery: Project }
}) => {
  try {
    if ('recovery' in data) {
      self.postMessage({ snapshot: serialize(data.recovery) })
      return
    }
    const { sheet, lib, config } = data
    if (data.baseline) self.postMessage({ baseline: truthBaseline(sheet, lib, config.name) })
    else
      self.postMessage({
        report: runExperiment(config, sheet, lib, {
          progress: (p) => self.postMessage({ progress: p }),
        }),
      })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : 'unsupported' })
  }
}
