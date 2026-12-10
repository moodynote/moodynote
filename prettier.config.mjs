/** @type {import('prettier').Config} */
export default {
  singleQuote: true,
  semi: true,
  trailingComma: 'all',
  printWidth: 100,
  endOfLine: 'lf',
  overrides: [{ files: '*.md', options: { proseWrap: 'preserve' } }],
};
