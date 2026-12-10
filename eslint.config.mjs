// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

const LOOSE_TEXT = 'Template text goes through v-text: <span v-text="..." />'

export default withNuxt(
  {
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    files: ['**/*.vue'],
    rules: {
      'vue/no-restricted-syntax': ['error', // no text node in templates: mustaches nor loose words
        { message: LOOSE_TEXT, selector: 'VElement > VExpressionContainer' },
        { message: LOOSE_TEXT, selector: "VElement[name='template'] VText[value=/\\S/]" },
      ],
    },
  },
)
