// Files used by the deployable artifact and by the reference evaluator.
import { readFileSync } from 'node:fs'
import { unpack } from './model.js'
export const files = { ko: ['syllables.bin'], en: ['words.bin', 'phrases.bin'] }
export function loadModels(convert = unpack) {
  return Object.fromEntries(
    Object.entries(files).map(([lang, paths]) => [
      lang,
      paths.map((file) => convert(readFileSync(new URL(file, import.meta.url)))),
    ])
  )
}
