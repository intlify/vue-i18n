// Inlines `const enum` members and removes the declarations, as `tsc` does without `isolatedModules`.
//
// Rolldown transforms each file on its own (Oxc), so it keeps an exported `const enum` as an object
// (`@intlify/message-compiler` would export `NodeTypes` and `HelperNameMap`, and `@intlify/core-base` would import them).
// rollup-plugin-typescript2 compiled with the type information, so the v11 packages have never had them.
import { globbySync } from 'globby'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

import type { Plugin } from 'rolldown'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const packagesDir = path.resolve(__dirname, '../packages')

type EnumValues = Map<string, Map<string, string | number>>

let enums: EnumValues | undefined
const transformed = new Map<string, string | null>()

function collect(): EnumValues {
  const result: EnumValues = new Map()
  for (const rel of globbySync('*/src/**/*.ts', { cwd: packagesDir })) {
    const file = path.join(packagesDir, rel)
    const code = readFileSync(file, 'utf8')
    if (!/\bconst\s+enum\b/.test(code)) continue
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
    for (const st of sf.statements) {
      if (!isConstEnum(st)) continue
      const name = st.name.text
      if (result.has(name)) {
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
      result.set(name, members)
    }
  }
  return result
}

function isConstEnum(node: ts.Node): node is ts.EnumDeclaration {
  return (
    ts.isEnumDeclaration(node) &&
    !!node.modifiers?.some(m => m.kind === ts.SyntaxKind.ConstKeyword)
  )
}

function inline(code: string, id: string, enums: EnumValues): string | null {
  const sf = ts.createSourceFile(id, code, ts.ScriptTarget.Latest, true)
  const edits: [number, number, string][] = []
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
  if (!edits.length) return null
  let result = code
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0])) {
    result = result.slice(0, start) + text + result.slice(end)
  }
  return result
}

export function inlineConstEnums(): Plugin {
  enums ||= collect()
  const names = [...enums.keys()]
  const filter = new RegExp(`\\b(?:${names.join('|')})\\b|\\bconst\\s+enum\\b`)
  return {
    name: 'inline-const-enums',
    transform: {
      filter: { id: /\.ts$/, code: filter },
      handler(code, id) {
        // the result does not depend on the format, so every build of this process shares it
        if (!transformed.has(id)) {
          transformed.set(id, inline(code, id, enums!))
        }
        const result = transformed.get(id)
        return result == null ? null : { code: result, map: null }
      }
    }
  }
}
