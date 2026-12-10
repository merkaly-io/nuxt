// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    files: ['**/*.vue'],
    rules: {
      'vue/no-restricted-syntax': ['error', { // plain text is fine; a {{ }} as text node is not
        message: 'Interpolations go through v-text: <span v-text="..." />',
        selector: 'VElement > VExpressionContainer',
      }],
    },
  },
)
