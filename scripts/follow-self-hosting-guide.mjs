// Follows docs/SELF-HOSTING.md from the install to the upgrade, running its commands as written.
// Only for a machine to throw away: it deletes the volumes of the stack.
//
//   node scripts/follow-self-hosting-guide.mjs --images edge --version edge-1a2b3c4 --from 0.5.0

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import tls from 'node:tls';
import { parseArgs } from 'node:util';

const GUIDE = 'docs/SELF-HOSTING.md';
const COMPOSE_FILE = 'docker-compose.standalone.yml';

// Caddy signs the certificate of a .localhost name itself, so the guide's lines work unchanged.
const HOSTNAME = 'moodynote.localhost';
const CADDY_URL = `https://${HOSTNAME}`;
const NGINX_PORT = 8081;
const NGINX_URL = `http://${HOSTNAME}:${NGINX_PORT}`;

// The database, the Redis and the storage of someone who has them already: the same three, in a
// project of their own, reached through the address of this machine.
const OWN_PROJECT = 'own-services';
const OWN_PORTS_FILE = 'own-ports.yml';
const OWN_PORTS = `services:
  postgres: { ports: ['5432:5432'] }
  redis: { ports: ['6379:6379'] }
  storage: { ports: ['9000:9000'] }
`;

const ACCOUNT = { email: 'ada@example.com', password: randomBytes(16).toString('hex') };
const BOARD_TITLE = 'Spring launch';
const LARGEST_FILE_BYTES = 50 * 1024 * 1024;

const SOCKET_TIMEOUT_MS = 15_000;
const CERTIFICATE_ATTEMPTS = 30;
const REPORTED_LINES = 15;

const readOptions = () => {
  const { values } = parseArgs({
    options: {
      images: { type: 'string' },
      version: { type: 'string' },
      from: { type: 'string' },
    },
  });
  if (!values.images || !values.version || !values.from) {
    console.error(
      'usage: follow-self-hosting-guide.mjs --images <tag> --version <what it reports> --from <release>',
    );
    process.exit(2);
  }
  return values;
};

const run = (commands, { cwd, env } = {}) => {
  console.log(commands.trimEnd().replace(/^/gm, '$ '));
  const { status, stdout } = spawnSync(
    'bash',
    ['-euo', 'pipefail', '-c', `exec 2>&1\n${commands}`],
    { cwd, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: Infinity },
  );
  console.log(stdout);
  if (status !== 0) {
    const lastLines = stdout.trim().split('\n').slice(-REPORTED_LINES).join('\n');
    throw new Error(`The commands stopped with exit code ${status}.\n${lastLines}`);
  }
  return stdout;
};

const readCodeBlocks = (markdown) => {
  const headingOrCode = /^#{2,3} (.+)$|^( *)```(\w+)\n([\s\S]*?)^\2```$/gm;
  const blocks = [];
  let section = '';
  for (const [, heading, indent, language, code] of markdown.matchAll(headingOrCode)) {
    if (heading === undefined) {
      const text = code.replace(new RegExp(`^${indent}`, 'gm'), '');
      blocks.push({ section, language, text, isFollowed: false });
    } else {
      section = heading;
    }
  }
  return blocks;
};

const codeBlocks = readCodeBlocks(readFileSync(GUIDE, 'utf8'));

const takeFromGuide = (section, language, position = 0) => {
  const block = codeBlocks.filter(
    (candidate) => candidate.section === section && candidate.language === language,
  )[position];
  if (block === undefined) {
    throw new Error(`${GUIDE} has no ${language} block ${position + 1} under "${section}".`);
  }
  block.isFollowed = true;
  return block.text;
};

const requireEveryCommandFollowed = () => {
  const missed = codeBlocks.filter(({ language, isFollowed }) => language === 'sh' && !isFollowed);
  if (missed.length === 0) return;
  const sections = missed.map(({ section }) => `"${section}"`).join(', ');
  throw new Error(`${GUIDE} has commands this script does not follow, under ${sections}.`);
};

const requireNoInstance = () => {
  const volumes = run('docker volume ls --quiet --filter name=moodynote_').trim();
  if (volumes !== '') throw new Error(`This machine already has an instance:\n${volumes}`);
};

const setVariable = (directory, name, value) => {
  const path = join(directory, '.env');
  const environment = readFileSync(path, 'utf8');
  const line = new RegExp(`^(?:# )?${name}=.*$`, 'm');
  if (!line.test(environment)) throw new Error(`.env.example has no ${name}.`);
  writeFileSync(
    path,
    environment.replace(line, () => `${name}=${value}`),
  );
};

const prepareDirectory = (revision, images) => {
  const directory = mkdtempSync(join(tmpdir(), 'moodynote-'));
  run(`git show ${revision}:infra/${COMPOSE_FILE} > "${join(directory, COMPOSE_FILE)}"`);
  run(`git show ${revision}:.env.example > "${join(directory, '.env')}"`);
  setVariable(directory, 'APP_DOMAIN', HOSTNAME);
  setVariable(directory, 'POSTGRES_PASSWORD', run('openssl rand -hex 24').trim());
  setVariable(directory, 'MINIO_ROOT_PASSWORD', run('openssl rand -hex 24').trim());
  setVariable(directory, 'JWT_SECRET', run('openssl rand -base64 48').trim());
  setVariable(directory, 'MOODYNOTE_SECRET_KEY', run('openssl rand -base64 32').trim());
  setVariable(directory, 'MOODYNOTE_VERSION', images);
  return directory;
};

const waitUntilHealthy = (directory) => {
  run(`docker compose -f ${COMPOSE_FILE} up -d --wait --wait-timeout 180`, { cwd: directory });
};

const install = (revision, images) => {
  const directory = prepareDirectory(revision, images);
  run(takeFromGuide('Installing', 'sh'), { cwd: directory });
  waitUntilHealthy(directory);
  return directory;
};

const startOwnServices = (directory) => {
  writeFileSync(join(directory, OWN_PORTS_FILE), OWN_PORTS);
  const compose = `docker compose -p ${OWN_PROJECT} -f ${COMPOSE_FILE} -f ${OWN_PORTS_FILE}`;
  run(`${compose} up -d --wait --wait-timeout 180 postgres redis storage`, { cwd: directory });
};

const installOnOwnServices = (images) => {
  const directory = prepareDirectory('HEAD', images);
  startOwnServices(directory);

  const host = run('hostname -I').trim().split(' ')[0];
  const password = run("grep '^POSTGRES_PASSWORD=' .env", { cwd: directory }).trim().split('=')[1];
  setVariable(directory, 'DATABASE_URL', `postgres://moodynote:${password}@${host}:5432/moodynote`);
  setVariable(directory, 'REDIS_URL', `redis://${host}:6379`);
  setVariable(directory, 'S3_ENDPOINT', `http://${host}:9000`);
  setVariable(directory, 'S3_BUCKET', 'own-bucket');
  waitUntilHealthy(directory);
  // With the bundled three stopped, whatever answers comes from the others.
  run('docker compose -p moodynote stop postgres redis storage');
};

const readCaddyRootCertificate = async () => {
  const read = 'docker exec guide-caddy cat /data/caddy/pki/authorities/local/root.crt';
  for (let attempt = 1; attempt < CERTIFICATE_ATTEMPTS; attempt += 1) {
    try {
      return run(read);
    } catch {
      await sleep(1000);
    }
  }
  return run(read);
};

const startCaddy = async (directory) => {
  const path = join(directory, 'Caddyfile');
  const lines = takeFromGuide('The reverse proxy', 'caddyfile');
  writeFileSync(path, lines.replace('moodynote.example.com', HOSTNAME));
  run(
    `docker run -d --name guide-caddy --network host -v ${path}:/etc/caddy/Caddyfile:ro caddy:2-alpine`,
  );

  const certificate = await readCaddyRootCertificate();
  const certificatePath = join(directory, 'caddy-root.crt');
  writeFileSync(certificatePath, certificate);
  tls.setDefaultCACertificates([...tls.getCACertificates(), certificate]);
  return certificatePath;
};

const startNginx = (directory) => {
  const path = join(directory, 'nginx.conf');
  const lines = takeFromGuide('The reverse proxy', 'nginx');
  writeFileSync(path, `server {\nlisten ${NGINX_PORT};\nserver_name ${HOSTNAME};\n${lines}}\n`);
  run(
    `docker run -d --name guide-nginx --network host -v ${path}:/etc/nginx/conf.d/default.conf:ro nginx:alpine`,
  );
};

const request = async (url, { token, method = 'GET', body } = {}) => {
  const headers = {};
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) {
    headers['content-type'] = Buffer.isBuffer(body)
      ? 'application/octet-stream'
      : 'application/json';
  }
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const answer = (await response.text()).slice(0, 300);
    throw new Error(`${method} ${url} answered ${response.status}: ${answer}`);
  }
  return response;
};

const requestJson = async (url, options) => (await request(url, options)).json();

const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');

const storeLargestFile = async (baseUrl, token, workspaceId) => {
  const bytes = randomBytes(LARGEST_FILE_BYTES);
  const { id } = await requestJson(
    `${baseUrl}/api/assets/files?workspaceId=${workspaceId}&filename=largest.bin`,
    { token, method: 'POST', body: bytes },
  );
  return { id, hash: hashOf(bytes) };
};

const requireFileIntact = async (baseUrl, token, file) => {
  const response = await request(`${baseUrl}/api/assets/${file.id}`, { token });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hashOf(bytes) !== file.hash) throw new Error('The file came back different.');
};

const signIn = async () => {
  const session = await requestJson(`${CADDY_URL}/api/auth/login`, {
    method: 'POST',
    body: ACCOUNT,
  });
  return session.accessToken;
};

const completeFirstRun = async () => {
  const { accessToken: token } = await requestJson(`${CADDY_URL}/api/auth/bootstrap`, {
    method: 'POST',
    body: { ...ACCOUNT, displayName: 'Ada', instanceName: 'Studio' },
  });
  const workspace = await requestJson(`${CADDY_URL}/api/workspaces`, {
    token,
    method: 'POST',
    body: { name: 'Studio' },
  });
  const board = await requestJson(`${CADDY_URL}/api/boards`, {
    token,
    method: 'POST',
    body: { parentBoardId: workspace.rootBoardId, title: BOARD_TITLE },
  });
  const file = await storeLargestFile(CADDY_URL, token, workspace.id);
  return { workspaceId: workspace.id, boardId: board.id, file };
};

const requireInstanceIntact = async ({ boardId, file }) => {
  const token = await signIn();
  const { title } = await requestJson(`${CADDY_URL}/api/boards/${boardId}`, { token });
  if (title !== BOARD_TITLE) throw new Error(`The board came back as "${title}".`);
  await requireFileIntact(CADDY_URL, token, file);
};

const requireVersion = async (expected) => {
  const { version } = await requestJson(`${CADDY_URL}/api/health`);
  if (version !== expected) throw new Error(`The instance runs ${version}, not ${expected}.`);
};

const openRealtimeSocket = async (baseUrl) => {
  const socket = new WebSocket(`${baseUrl.replace(/^http/, 'ws')}/realtime`);
  try {
    await once(socket, 'open', { signal: AbortSignal.timeout(SOCKET_TIMEOUT_MS) });
  } catch {
    throw new Error(`The realtime socket did not open through ${baseUrl}.`);
  }
  return socket;
};

const requireCleanStop = async () => {
  await openRealtimeSocket(CADDY_URL);
  run('docker compose -p moodynote stop');
  const exits = run("docker compose -p moodynote ps --all --format '{{.Service}} {{.ExitCode}}'");
  const unclean = exits.split('\n').filter((line) => line !== '' && !line.endsWith(' 0'));
  if (unclean.length > 0) throw new Error(`Killed, or stopped on an error: ${unclean.join(', ')}.`);
};

// The API compresses the pages itself and leaves its JSON answers to the proxy.
const requireCompressedAnswers = async (baseUrl, token, workspaceId) => {
  const boards = await request(`${baseUrl}/api/boards?workspaceId=${workspaceId}`, { token });
  await boards.arrayBuffer();
  if (!boards.headers.has('content-encoding')) {
    throw new Error(`The answers of the API are not compressed through ${baseUrl}.`);
  }
};

const checkProxy = async (baseUrl, { workspaceId, certificatePath }) => {
  run(`node scripts/verify-deployment.mjs ${baseUrl}`, {
    env: { NODE_EXTRA_CA_CERTS: certificatePath },
  });
  (await openRealtimeSocket(baseUrl)).close();

  const token = await signIn();
  await requireCompressedAnswers(baseUrl, token, workspaceId);
  const file = await storeLargestFile(baseUrl, token, workspaceId);
  await requireFileIntact(baseUrl, token, file);
};

const changeBoard = async ({ boardId }) => {
  await request(`${CADDY_URL}/api/boards/${boardId}`, {
    token: await signIn(),
    method: 'PATCH',
    body: { title: 'Changed after the backup' },
  });
};

const restoreBackup = (directory) => {
  const today = run('date +%F').trim();
  run(takeFromGuide('Restoring', 'sh').replace('<date>', today), { cwd: directory });
  waitUntilHealthy(directory);
};

const step = async (name, action) => {
  console.log(`::group::${name}`);
  try {
    return await action();
  } catch (error) {
    const reason = [error.message, error.cause?.message].filter(Boolean).join(' ');
    throw new Error(`${name}\n${reason}`, { cause: error });
  } finally {
    console.log('::endgroup::');
  }
};

const followGuide = async ({ images, version, from }) => {
  requireNoInstance();

  const directory = await step('Install', () => install('HEAD', images));
  const certificatePath = await step('Put Caddy in front', () => startCaddy(directory));
  await step('Put nginx in front', () => startNginx(directory));

  const instance = await step('First run', completeFirstRun);
  await step('Version', () => requireVersion(version));
  for (const baseUrl of [CADDY_URL, NGINX_URL]) {
    await step(`Through ${baseUrl}`, () =>
      checkProxy(baseUrl, { workspaceId: instance.workspaceId, certificatePath }),
    );
  }

  await step('Back up', () => {
    run(takeFromGuide('Backups', 'sh'), { cwd: directory });
    waitUntilHealthy(directory);
  });
  await step('Change the board', () => changeBoard(instance));
  await step('Restore', async () => {
    restoreBackup(directory);
    await requireInstanceIntact(instance);
  });

  await step('Stop with someone connected', requireCleanStop);
  run('docker compose -p moodynote down --volumes');

  await step('Use services of your own', async () => {
    installOnOwnServices(images);
    await requireInstanceIntact(await completeFirstRun());
  });
  run('docker compose -p moodynote down --volumes');
  run(`docker compose -p ${OWN_PROJECT} down --volumes`);

  const olderDirectory = await step(`Install ${from}`, () => install(`v${from}`, from));
  const olderInstance = await step(`First run of ${from}`, completeFirstRun);
  await step(`Upgrade ${from}`, async () => {
    setVariable(olderDirectory, 'MOODYNOTE_VERSION', images);
    run(takeFromGuide('Upgrading', 'sh'), { cwd: olderDirectory });
    waitUntilHealthy(olderDirectory);
    await requireVersion(version);
    await requireInstanceIntact(olderInstance);
    run(takeFromGuide('Upgrading', 'sh', 1), { cwd: olderDirectory });
  });
  await step('Bring the database up to date by hand', async () => {
    setVariable(olderDirectory, 'AUTO_MIGRATE_ENABLED', 'false');
    run(takeFromGuide('Upgrading', 'sh', 2), { cwd: olderDirectory });
    waitUntilHealthy(olderDirectory);
    await requireInstanceIntact(olderInstance);
  });

  requireEveryCommandFollowed();
};

// GitHub shows an annotation on the run's page, and reads its line breaks as %0A.
const annotateFailure = ({ message }) => {
  const escaped = message.replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A');
  console.log(`::error title=The self-hosting guide does not work as written::${escaped}`);
};

try {
  await followGuide(readOptions());
  console.log('The guide works as written.');
} catch (error) {
  annotateFailure(error);
  process.exitCode = 1;
}
