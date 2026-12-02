// a symbol and not a string key, which would be read through `Object.prototype` (CVE-2024-52809)
export const StaticMessageSymbol: unique symbol =
  /* #__PURE__*/ Symbol('__staticMessage')

export type StaticMessage = { [StaticMessageSymbol]?: string }
