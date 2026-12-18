import { tsImport } from 'tsx/esm/api'
export const { readFile: decodeProject } = await tsImport('../src/core/packages.ts', import.meta.url)
export async function autosaved(page) {
  return decodeProject(await page.evaluate(() => localStorage.getItem('ewb.current')))
}
