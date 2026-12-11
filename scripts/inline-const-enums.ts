// Inlines `const enum` members and removes the declarations, as `tsc` does without `isolatedModules`.
//
// Rolldown transforms each file on its own (Oxc), so it keeps an exported `const enum` as an object
// (`@intlify/message-compiler` would export `NodeTypes` and `HelperNameMap`, and `@intlify/core-base` would import them).
// rollup-plugin-typescript2 compiled with the type information, so the v11 packages have never had them.
import { globbySync } from 'globby'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { RolldownMagicString } from 'rolldown'
import ts from 'typescript'

import type { Plugin } from 'rolldown'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const packagesDir = path.resolve(__dirname, '../packages')

type EnumValues = Map<string, Map<string, string | number>>
type Edit = [start: number, end: number, text: string]

interface EnumState {
  enums: EnumValues
  /** the files that declare the `const enum`s */
  files: Set<string>
  /** the code that may need the transform */
  pattern: RegExp
}

// every build of a process shares the state: `pnpm build` runs many builds of the same sources.
// in watch mode, a change to a file with `const enum`s resets it (see `watchChange`)
let state: EnumState | undefined
const transformed = new Map<string, { source: string; edits: Edit[] | null }>()

function collect(): EnumState {
  const enums: EnumValues = new Map()
  const files = new Set<string>()
  for (const rel of globbySync('*/src/**/*.ts', { cwd: packagesDir })) {
    const file = path.join(packagesDir, rel)
    const code = readFileSync(file, 'utf8')
    if (!/\bconst\s+enum\b/.test(code)) continue
    files.add(file)
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
    for (const st of sf.statements) {
      if (!isConstEnum(st)) continue
      const name = st.name.text
      if (enums.has(name)) {
        throw new Error(`const enum "${name}" is declared twice (${rel})`)
      }
      const members = new Map<string, string | number>()
      let next: number | undefined = 0
      for (const m of st.members) {
        const key =
          ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)
            ? m.name.text
            : undefined
        if (key == null)
          throw new Error(
            `unsupported member name in const enum "${name}" (${rel})`
          )
        const init = m.initializer
        let value: string | number
        if (!init) {
          if (next == null)
            throw new Error(
              `const enum "${name}.${key}" needs an initializer (${rel})`
            )
          value = next
        } else if (
          ts.isStringLiteral(init) ||
          ts.isNoSubstitutionTemplateLiteral(init)
        ) {
          value = init.text
        } else if (ts.isNumericLiteral(init)) {
          value = Number(init.text)
        } else if (
          ts.isPrefixUnaryExpression(init) &&
          init.operator === ts.SyntaxKind.MinusToken &&
          ts.isNumericLiteral(init.operand)
        ) {
          value = -Number(init.operand.text)
        } else {
          throw new Error(
            `unsupported initializer of const enum "${name}.${key}" (${rel})`
          )
        }
        next = typeof value === 'number' ? value + 1 : undefined
        members.set(key, value)
      }
      enums.set(name, members)
    }
  }
  const names = [...enums.keys()]
  const pattern = names.length
    ? new RegExp(`\\b(?:${names.join('|')})\\b|\\bconst\\s+enum\\b`)
    : /\bconst\s+enum\b/
  return { enums, files, pattern }
}

function current(): EnumState {
  return (state ||= collect())
}

function isConstEnum(node: ts.Node): node is ts.EnumDeclaration {
  return (
    ts.isEnumDeclaration(node) &&
    !!node.modifiers?.some(m => m.kind === ts.SyntaxKind.ConstKeyword)
  )
}

function collectEdits(
  code: string,
  id: string,
  enums: EnumValues
): Edit[] | null {
  const sf = ts.createSourceFile(id, code, ts.ScriptTarget.Latest, true)
  const edits: Edit[] = []
  const visit = (node: ts.Node) => {
    if (isConstEnum(node)) {
      edits.push([node.getStart(sf), node.getEnd(), ''])
      return
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      enums.has(node.expression.text)
    ) {
      const members = enums.get(node.expression.text)!
      const member = node.name.text
      if (!members.has(member)) {
        throw new Error(`unknown member "${node.getText(sf)}" in ${id}`)
      }
      edits.push([
        node.getStart(sf),
        node.getEnd(),
        `${JSON.stringify(members.get(member))} /* ${node.getText(sf)} */`
      ])
      return
    }
    if (
      ts.isElementAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      enums.has(node.expression.text)
    ) {
      throw new Error(
        `unsupported access to a const enum: "${node.getText(sf)}" in ${id}`
      )
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return edits.length ? edits : null
}

export function inlineConstEnums(): Plugin {
  return {
    name: 'inline-const-enums',
    watchChange(id) {
      if (!state || !id.endsWith('.ts')) return
      let declares = false
      try {
        declares = /\bconst\s+enum\b/.test(readFileSync(id, 'utf8'))
      } catch {
        // removed
      }
      // the values may have changed: collect them again, and transform the users again
      if (declares || state.files.has(path.resolve(id))) {
        state = undefined
        transformed.clear()
      }
    },
    transform: {
      filter: { id: /\.ts$/ },
      handler(code, id) {
        const { enums, pattern } = current()
        if (!pattern.test(code)) return null
        let entry = transformed.get(id)
        // the edits do not depend on the format, so the builds of a process share them
        if (!entry || entry.source !== code) {
          entry = { source: code, edits: collectEdits(code, id, enums) }
          transformed.set(id, entry)
        }
        if (!entry.edits) return null
        // a magic string, so that Rolldown generates the source map of the edits
        const s = new RolldownMagicString(code, { filename: id })
        for (const [start, end, text] of entry.edits) {
          if (text) {
            s.overwrite(start, end, text)
          } else {
            s.remove(start, end)
          }
        }
        return { code: s }
      }
    }
  }
}
