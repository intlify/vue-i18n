import ts from 'typescript'

/**
 * The members of the composer that `createComposer()` adds only without `__LITE__`,
 * so petite-vue-i18n does not have them. `pnpm check:dist` compares the types with the composer.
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
 * Remove the members that petite-vue-i18n does not have from the `Composer` interface
 *
 * @param code - The type declarations of `packages/vue-i18n-core/src/composer.ts`
 */
export function omitFullMembers(code: string): string {
  const source = ts.createSourceFile('composer.d.ts', code, ts.ScriptTarget.Latest, true)
  const members = source.statements
    .filter(statement => ts.isInterfaceDeclaration(statement))
    .filter(statement => statement.name.text === 'Composer')
    .flatMap(statement => [...statement.members])
    .filter(member => member.name && FULL_MEMBERS.includes(member.name.getText()))

  const names = members.map(member => member.name!.getText())
  const missing = FULL_MEMBERS.filter(name => !names.includes(name))
  if (missing.length) {
    throw new Error(`The \`Composer\` interface does not have ${missing.join(', ')}`)
  }

  let result = ''
  let end = 0
  for (const member of members) {
    // `getFullStart()` is before the comments of the member
    result += code.slice(end, member.getFullStart())
    end = member.end
  }
  return result + code.slice(end)
}
