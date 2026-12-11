// Checks a running instance through its public endpoints. It changes nothing.
//
//   node scripts/verify-deployment.mjs https://moodynote.example.com

const TIMEOUT_MS = 15_000;

const parseArgs = (argv) => {
  const base = argv[0];
  if (!base) {
    console.error('usage: node scripts/verify-deployment.mjs <base-url>');
    process.exit(2);
  }

  return { base: base.replace(/\/$/, '') };
};

const request = async (url) => {
  const startedAt = Date.now();
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, text, json, elapsedMs: Date.now() - startedAt };
};

// A check's assert returns a detail to print, or throws with the reason it failed.
const buildChecks = ({ base }) => [
  {
    name: 'web bundle is served',
    url: `${base}/`,
    assert: ({ status, text }) => {
      if (status !== 200) throw new Error(`expected 200, got ${status}`);
      if (!text.includes('id="root"')) throw new Error('response is not the app shell');
      return 'app shell returned';
    },
  },
  {
    name: 'api liveness',
    url: `${base}/api/health`,
    assert: ({ status, json }) => {
      if (status !== 200) throw new Error(`expected 200, got ${status}`);
      if (json?.status !== 'ok') throw new Error(`unexpected body: ${JSON.stringify(json)}`);
      return `version ${json.version}, up ${json.uptimeSeconds}s`;
    },
  },
  {
    name: 'api readiness (postgres + redis reachable)',
    url: `${base}/api/health/ready`,
    assert: ({ status, json }) => {
      const dependencies = json?.dependencies;
      if (!dependencies) throw new Error(`unexpected body: ${JSON.stringify(json)}`);
      const unreachable = Object.entries(dependencies)
        .filter(([, dependency]) => dependency.status !== 'up')
        .map(([name, dependency]) => `${name}: ${dependency.error ?? 'down'}`);
      if (unreachable.length > 0) throw new Error(unreachable.join('; '));
      if (status !== 200) throw new Error(`dependencies up but status ${status}`);
      return `postgres ${dependencies.database.latencyMs}ms, redis ${dependencies.redis.latencyMs}ms`;
    },
  },
  {
    // Off unless API_DOCS_ENABLED is true, which an instance people use leaves unset.
    name: 'openapi document, where it is on',
    url: `${base}/api/docs-json`,
    assert: ({ status, json }) => {
      if (status === 404) return 'off';
      if (status !== 200) throw new Error(`expected 200 or 404, got ${status}`);
      const paths = Object.keys(json?.paths ?? {});
      if (paths.length === 0) throw new Error('document contains no paths');
      return `${paths.length} path(s) documented`;
    },
  },
  {
    name: 'unknown api route returns the error envelope',
    url: `${base}/api/does-not-exist`,
    assert: ({ status, json }) => {
      if (status !== 404) throw new Error(`expected 404, got ${status}`);
      if (typeof json?.error?.code !== 'string') {
        throw new Error(`missing error.code: ${JSON.stringify(json)}`);
      }
      return `code ${json.error.code}`;
    },
  },
  {
    name: 'unknown app route falls through to the SPA',
    url: `${base}/some/client/route`,
    assert: ({ status, text }) => {
      if (status !== 200) throw new Error(`expected 200, got ${status}`);
      if (!text.includes('id="root"')) throw new Error('did not return the app shell');
      return 'SPA fallback works';
    },
  },
];

const main = async () => {
  const target = parseArgs(process.argv.slice(2));

  console.log(`\nVerifying ${target.base}\n`);

  const checks = buildChecks(target);
  let failed = 0;

  for (const check of checks) {
    try {
      const response = await request(check.url);
      const detail = check.assert(response);
      console.log(`  PASS  ${check.name.padEnd(46)} ${detail} (${response.elapsedMs}ms)`);
    } catch (error) {
      failed += 1;
      const reason = error instanceof Error ? error.message : String(error);
      console.log(`  FAIL  ${check.name.padEnd(46)} ${reason}`);
      console.log(`        ${check.url}`);
    }
  }

  console.log('');
  if (failed > 0) {
    console.log(`${failed} of ${checks.length} checks failed.`);
    // Not process.exit: on Windows it aborts while the connections of the checks are closing.
    process.exitCode = 1;
    return;
  }
  console.log(`All ${checks.length} checks passed.`);
};

await main();
