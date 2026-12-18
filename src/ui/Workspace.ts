import { createContext, useContext } from 'react'
import type { Project, Sheet, Lib, Part, Definition } from '../core/model'
import type { Key, Translate } from '../locales/catalog'
import type { Plan, Target } from '../core/revisions'
import type { Size } from '../core/geometry'

export type Attach = { source: string; target: Target }
export type Workspace = {
  doc: Project
  tab: Sheet
  l: Lib
  t: Translate
  size: Size
  ids: string[]
  commit: (doc: Project, ids?: string[]) => void
  apply: (plan: Plan, notes?: string[], then?: () => void) => void
  action: (k: Key) => void
  report: (k: Key) => void
  go: (sheet: Sheet, ids?: string[], fit?: boolean) => void
  models: (parts: Part[], target: string, setup?: Project, scope?: Target[]) => void
  link: (s: Sheet) => void
  editDefinition: (d: Definition, spatial?: boolean) => void
  ask: (key: Key, run: () => void) => void
}
export const WorkspaceContext = createContext<Workspace>(null!)
export const useWorkspace = () => useContext(WorkspaceContext)
