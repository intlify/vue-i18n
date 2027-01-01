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
  // on Windows, a checkout from before the `eol=lf` of `.gitattributes` still has CRLF
  const page = readFileSync(
    path.resolve(__dirname, '../../../docs/guide/extra/errors.md'),
    'utf8'
  ).replace(/\r\n/g, '\n')
  const major = `v${version.split('.')[0]}`

  // a section has the anchors of its errors, a heading, and a table: `| v11 | v12 | Error |`
  const documented: Record<string, string> = {}
  const allAnchors: string[] = []
  for (const section of page.split(/\n\n(?=<a id=)/).slice(1)) {
    const anchors = [...section.matchAll(/<a id="([^"]+)">/g)].map(([, id]) => id)
    const codes: string[] = []
    for (const line of section.split('\n')) {
      const [, v11, v12, error] = line.split('|').map(cell => cell.replace(/<[^>]*>/g, '').trim())
      for (const [key, code] of Object.entries({ v11, v12 })) {
        if (/^\d+$/.test(code)) {
          codes.push(`${key}-${code}`)
          if (key === major) {
            documented[code] = error
          }
        }
      }
    }
    expect(anchors.sort()).toEqual(codes.sort())
    allAnchors.push(...anchors)
  }
  expect(new Set(allAnchors).size).toBe(allAnchors.length)

  const errors: Record<string, string> = {}
  for (const messages of [compileErrorMessages, coreErrorMessages, errorMessages]) {
    for (const [code, text] of Object.entries(messages)) {
      errors[code] = text.replace(/\{\d\}/g, '…')
    }
  }
  expect(documented).toEqual(errors)
})
