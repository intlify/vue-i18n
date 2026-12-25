import { NUMBER_FORMAT_OPTIONS_KEYS } from '@intlify/core-base'
import { assign } from '@intlify/shared'
import { defineComponent } from 'vue'
import { useI18n } from '../i18n'
import { BaseFormatPropsValidators } from './base'
import { renderFormatter } from './formatRenderer'

import type { NumberOptions } from '@intlify/core-base'
import type { ComponentOptions, PropType, SetupContext, VNodeProps } from 'vue'
import type { ComposerInternalInstance } from '../composer'
import type { BaseFormatProps } from './base'
import type { FormattableProps } from './formatRenderer'

/**
 * NumberFormat Component Props
 *
 * @VueI18nComponent
 */
export type NumberFormatProps = FormattableProps<number | bigint, Intl.NumberFormatOptions>

// TODO:
/** @alias */
export const NumberFormatImpl: ComponentOptions<NumberFormatProps> = /* #__PURE__*/ defineComponent(
  {
    name: 'i18n-n', // eslint-disable-line vue/component-definition-name-casing
    props: /* #__PURE__*/ assign(
      {
        value: {
          // `BigInt` is not defined on the engines without its support.
          // For the cast, see https://github.com/vuejs/core/issues/5652
          type:
            typeof BigInt === 'undefined'
              ? Number
              : [Number, BigInt as unknown as PropType<bigint>],
          required: true
        },
        format: {
          type: [String, Object]
        }
      },
      BaseFormatPropsValidators
    ),
    setup(props: NumberFormatProps, context: SetupContext) {
      const i18n = (props.i18n ||
        useI18n({
          useScope: props.scope as 'global' | 'parent'
        })) as ComposerInternalInstance

      return renderFormatter<
        FormattableProps<number | bigint, Intl.NumberFormatOptions>,
        number | bigint,
        Intl.NumberFormatOptions,
        NumberOptions,
        Intl.NumberFormatPart
      >(props as NumberFormatProps, context, NUMBER_FORMAT_OPTIONS_KEYS, (...args: unknown[]) =>
        Reflect.apply(i18n.n, i18n, args)
      )
    }
  }
)

/**
 * export the public type for h/tsx inference
 * also to avoid inline import() in generated d.ts files
 */

/**
 * Number Format Component
 *
 * @remarks
 * See the following items for property about details:
 *
 * - {@linkcode FormattableProps}
 * - {@linkcode BaseFormatProps}
 * - [Custom Formatting](../../../guide/essentials/number#custom-formatting)
 *
 * > [!CAUTION]
 * > Not supported IE, due to no support `Intl.NumberFormat#formatToParts` in [IE](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/formatToParts)
 * >
 * > If you want to use it, you need to use [polyfill](https://github.com/formatjs/formatjs/tree/main/packages/intl-numberformat)
 *
 * @VueI18nComponent
 */
export const NumberFormat = NumberFormatImpl as unknown as {
  new (): {
    $props: VNodeProps & NumberFormatProps & BaseFormatProps
  }
}

/** @alias */
export const I18nN: typeof NumberFormat = NumberFormat
