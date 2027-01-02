// @ts-check
import stylistic from '@stylistic/eslint-plugin'
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    plugins: { '@stylistic': stylistic },
    rules: { // every if with braces and its body on its own line
      'curly': ['error', 'all'],
      '@stylistic/curly-newline': ['error', { consistent: true, IfStatementAlternative: 'always', IfStatementConsequent: 'always' }],
    },
  },
  {
    rules: {
      'no-nested-ternary': 'error',
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    files: ['**/*.vue'],
    rules: {
      'vue/no-restricted-syntax': ['error', { // plain text is fine; a {{ }} as text node is not
        message: 'Interpolations go through v-text: <span v-text="..." />',
        selector: 'VElement > VExpressionContainer',
      }, { // no-nested-ternary only reads the script
        message: 'No nested ternaries: a named computed or a function with early return',
        selector: 'VElement ConditionalExpression > ConditionalExpression',
      }],
    },
  },
)
