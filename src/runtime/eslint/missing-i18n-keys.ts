import type { Linter, Rule } from 'eslint';
import type { Literal, ObjectExpression, Property } from 'estree';

const LINK = /(?<!\\|\{')@(?:\.\w+)?:(?:\{'([^']*)'\}|(\([^\s)]*\)|[^ {@|()]+))/g; // @:key, @:{'key'}, @.modifier:key; @:(key) is vue-i18n 8 syntax and never resolves, so it always fails; \@ and {'@'} are plain text

const missingI18nKeys: Rule.RuleModule = {
  meta: {
    messages: { missing: 'The linked translation "{{ key }}" does not exist in this file.' },
    schema: [],
    type: 'problem',
  },

  create: (context) => ({
    'ExportDefaultDeclaration ObjectExpression'({ properties }: ObjectExpression) {
      const messages = properties.filter((property): property is Property => property.type === 'Property');
      const keys = new Set(messages.map(({ key }) => key.type === 'Identifier' ? key.name : String((key as Literal).value)));

      messages.forEach(({ value }) => {
        if (value.type !== 'Literal') {
          return;
        }

        [...String(value.value).matchAll(LINK)]
          .map(([, literal, key]) => (literal ?? key)!)
          .filter(key => !keys.has(key))
          .forEach(key => context.report({ data: { key }, messageId: 'missing', node: value }));
      });
    },
  }),
};

const config: Linter.Config = {
  files: ['locales/*.ts'],
  name: 'merkaly/missing-i18n-keys',
  plugins: { merkaly: { rules: { 'missing-i18n-keys': missingI18nKeys } } },
  rules: { 'merkaly/missing-i18n-keys': 'error' },
};

export default config;
