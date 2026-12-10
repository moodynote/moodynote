import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const FORMATTABLE_FILE = /\.(ts|tsx|js|mjs|json|md|yml|yaml|css|html)$/;
// Windows caps a command line at 8191 characters, so prettier takes the files a few at a time.
const FILES_PER_RUN = 40;

const staged = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
  encoding: 'utf8',
})
  .split('\n')
  .map((file) => file.trim())
  .filter((file) => file !== '' && FORMATTABLE_FILE.test(file));

if (staged.length > 0) {
  const require = createRequire(import.meta.url);
  const prettier = require.resolve('prettier/bin/prettier.cjs');

  for (let start = 0; start < staged.length; start += FILES_PER_RUN) {
    execFileSync(
      process.execPath,
      [prettier, '--write', ...staged.slice(start, start + FILES_PER_RUN)],
      { stdio: 'inherit' },
    );
  }
}
