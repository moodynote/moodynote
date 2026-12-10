// The suites truncate every table: never point them at a database that is kept.
/** @type {import('jest').Config} */
module.exports = {
  rootDir: '.',
  testRegex: '.*\\.int-spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
  testEnvironment: 'node',
  testTimeout: 30_000,
  maxWorkers: 1,
};
