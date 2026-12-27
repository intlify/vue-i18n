import { errorMessages as compileErrorMessages } from '@intlify/message-compiler'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { version } from '../../../package.json'
import { errorMessages as coreErrorMessages } from '../../core-base/src/errors'
import { createI18nError, errorMessages, I18nErrorCodes } from '../src/errors'

test('I18nErrorCodes', () => {
  expect(I18nErrorCodes.UNEXPECTED_RETURN_TYPE).toBe(23)
})

test('createI18nError', () => {
  expect(() => {
    throw createI18nError(I18nErrorCodes.MUST_BE_CALL_SETUP_TOP)
  }).toThrow('Must be called at the top of a `setup` function')
})

// The errors link to this page in production (see `describeError()` of core-base). The docs site is
// built from the `v11` branch, so a new code needs its row and its anchor in the page there, too.
test('docs/guide/extra/errors.md explains all the errors', () => {
  const page = readFileSync(path.resolve(__dirname, '../../../docs/guide/extra/errors.md'), 'utf8')
  const major = `v${version.split('.')[0]}`

  // the rows of the tables: `| v11 | v12 | Error |`
  const documented: Record<string, string> = {}
  let column = -1
  for (const line of page.split('\n')) {
    const cells = line.split('|').map(cell => cell.replace(/<[^>]*>/g, '').trim())
    if (cells.includes(major)) {
      column = cells.indexOf(major)
    } else if (/^\d+$/.test(cells[column])) {
      documented[cells[column]] = cells[3]
    }
  }

  const errors: Record<string, string> = {}
  for (const messages of [compileErrorMessages, coreErrorMessages, errorMessages]) {
    for (const [code, text] of Object.entries(messages)) {
      errors[code] = text.replace(/\{\d\}/g, '…')
    }
  }
  expect(documented).toEqual(errors)

  const anchors = [...page.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)
  expect(new Set(anchors).size).toBe(anchors.length)
  expect(anchors.filter(id => id.startsWith(`${major}-`)).sort()).toEqual(
    Object.keys(errors)
      .map(code => `${major}-${code}`)
      .sort()
  )
})
