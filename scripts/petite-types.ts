import ts from 'typescript'

/**
 * The members of the composer that `createComposer()` adds only without
 * `__LITE__`, so petite-vue-i18n does not have them. `pnpm check:dist` compares
 * the types with the composer.
 */
const FULL_MEMBERS = [
  'datetimeFormats',
  'numberFormats',
  'rt',
  'te',
  'tm',
  'd',
  'n',
  'getDateTimeFormat',
  'setDateTimeFormat',
  'mergeDateTimeFormat',
  'getNumberFormat',
  'setNumberFormat',
  'mergeNumberFormat'
]

/**
 * Change the declarations of petite-vue-i18n, which API Extractor makes from the
 * ones of vue-i18n-core, to what petite-vue-i18n has:
 *
 * - The `Composer` interface does not have the members above. The `VueI18n`
 *   interface does not have them either, because it refers to the composer.
 * - `global` of the `I18n` interface is always the composer, because
 *   petite-vue-i18n does not have the Legacy API.
 */
export function toPetiteTypes(code: string): string {
  const source = ts.createSourceFile(
    'petite-vue-i18n.d.ts',
    code,
    ts.ScriptTarget.Latest,
    true
  )
  const membersOf = (name: string): ts.TypeElement[] =>
    source.statements
      .filter(ts.isInterfaceDeclaration)
      .filter(statement => statement.name.text === name)
      .flatMap(statement => [...statement.members])
  const nameOf = (member: ts.TypeElement): string =>
    member.name?.getText() ?? ''

  const composer = membersOf('Composer').map(nameOf)
  const missing = FULL_MEMBERS.filter(name => !composer.includes(name))
  if (missing.length) {
    throw new Error(
      `The \`Composer\` interface does not have ${missing.join(', ')}`
    )
  }
  const edits = [...membersOf('Composer'), ...membersOf('VueI18n')]
    .filter(member => FULL_MEMBERS.includes(nameOf(member)))
    // `getFullStart()` is before the comments of the member
    .map(member => ({
      start: member.getFullStart(),
      end: member.end,
      text: ''
    }))

  const type = membersOf('I18n')
    .filter(ts.isPropertySignature)
    .find(member => nameOf(member) === 'global')?.type
  // `Legacy extends true ? VueI18n<…> : Legacy extends false ? Composer<…> : unknown`
  if (
    !type ||
    !ts.isConditionalTypeNode(type) ||
    !ts.isConditionalTypeNode(type.falseType)
  ) {
    throw new Error('The `I18n` interface does not have the type of `global`')
  }
  edits.push({
    start: type.getStart(),
    end: type.end,
    text: type.falseType.trueType.getText()
  })

  let result = ''
  let end = 0
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    result += code.slice(end, edit.start) + edit.text
    end = edit.end
  }
  return result + code.slice(end)
}
