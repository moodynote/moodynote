/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'web',
        'api',
        'realtime',
        'worker',
        'shared-types',
        'board-doc',
        'ui',
        'infra',
        'docs',
        'deps',
      ],
    ],
    'scope-empty': [2, 'never'],
    'body-max-line-length': [0],
  },
};
