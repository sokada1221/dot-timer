#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../../../../');

const CHROME_CANDIDATES = [
  process.env.DOT_VERIFY_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function getRunId(flags) {
  const raw = String(flags['run-id'] || process.env.DOT_VERIFY_RUN_ID || 'default');
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getStateDir(runId) {
  return `/tmp/dot-timer-verify-${runId}`;
}

function getSessionPath(runId) {
  return path.join(getStateDir(runId), 'session.json');
}

function getDefaultEvidenceDir(runId) {
  return `/tmp/dot-timer-evidence/${runId}`;
}

function getGitRev() {
  try {
    return execFileSync('git', ['-C', REPO_ROOT, 'rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'unknown';
  }
}

function findChromeBinary() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    'No Chrome/Chromium binary found. Install Google Chrome or set DOT_VERIFY_CHROME=/path/to/chrome.',
  );
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== 'number') {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function killPidTree(pid) {
  if (!isPidAlive(pid)) {
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      return;
    }
  }

  for (let i = 0; i < 20; i += 1) {
    if (!isPidAlive(pid)) {
      return;
    }
    await sleep(100);
  }

  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already exited.
    }
  }
}

async function waitForHttp(url, timeoutMs = 15_000, predicate = (res) => res.ok) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (await predicate(res)) {
        return res;
      }
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.eventWaiters = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(new Error(`CDP WebSocket connection failed: ${err?.message || 'error'}`));
      };
      const cleanup = () => {
        this.ws.removeEventListener('open', onOpen);
        this.ws.removeEventListener('error', onError);
      };
      this.ws.addEventListener('open', onOpen);
      this.ws.addEventListener('error', onError);
    });

    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
        } else {
          resolve(msg.result);
        }
        return;
      }
      if (msg.method) {
        const remaining = [];
        for (const waiter of this.eventWaiters) {
          if (waiter.method === msg.method && (!waiter.match || waiter.match(msg.params))) {
            clearTimeout(waiter.timer);
            waiter.resolve(msg.params);
          } else {
            remaining.push(waiter);
          }
        }
        this.eventWaiters = remaining;
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, 15_000);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(method, timeoutMs = 10_000, match = null) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.eventWaiters = this.eventWaiters.filter((w) => w !== waiter);
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeoutMs);
      const waiter = { method, match, resolve, timer };
      this.eventWaiters.push(waiter);
    });
  }

  close() {
    if (this.ws && this.ws.readyState <= 1) {
      this.ws.close();
    }
  }
}

async function resolvePageTargetWs(cdpPort) {
  const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
  if (!res.ok) {
    throw new Error(`CDP /json/list returned HTTP ${res.status}`);
  }
  const targets = await res.json();
  const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) {
    throw new Error('No live page target found in headless Chrome.');
  }
  return page.webSocketDebuggerUrl;
}

async function withCdp(session, fn, { applySavedViewport = true } = {}) {
  const wsUrl = await resolvePageTargetWs(session.cdpPort);
  const cdp = new CdpClient(wsUrl);
  await cdp.connect();
  try {
    await cdp.send('Page.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Accessibility.enable');
    if (applySavedViewport && session.viewport?.width && session.viewport?.height) {
      await applyViewport(cdp, session.viewport.width, session.viewport.height);
    }
    return await fn(cdp);
  } finally {
    cdp.close();
  }
}

async function evalJson(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (res.exceptionDetails) {
    throw new Error(
      `Page evaluation failed: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`,
    );
  }
  return res.result?.value;
}

function readSession(runId) {
  const sessionPath = getSessionPath(runId);
  if (!fs.existsSync(sessionPath)) {
    throw new Error(
      `No active verification session for run "${runId}". Start one with: control-dot.mjs launch --run-id ${runId}`,
    );
  }
  return JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
}

async function waitForAppShell(cdp, { expectedOrigin = null, expectReload = false, timeoutMs = 12_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastSnapshot = null;
  while (Date.now() < deadline) {
    try {
      const snap = await evalJson(
        cdp,
        `({
          href: window.location.href,
          origin: window.location.origin,
          readyState: document.readyState,
          hasShell: Boolean(document.querySelector('.app-shell')),
          reloadToken: window.__dotReloadToken || null
        })`,
      );
      lastSnapshot = snap;
      const originOk = !expectedOrigin || snap.origin === expectedOrigin;
      const reloadOk = !expectReload || snap.reloadToken === null;
      if (originOk && reloadOk && snap.readyState === 'complete' && snap.hasShell) {
        return snap;
      }
    } catch {
      // Context may briefly tear down during navigation; keep polling until ready.
    }
    await sleep(100);
  }
  throw new Error(
    `Timed out waiting for Dot app to mount (last state: ${JSON.stringify(lastSnapshot)}).`,
  );
}

async function installErrorHook(cdp) {
  const source = `
    (() => {
      if (window.__dotVerifyErrorsInstalled) return;
      window.__dotVerifyErrorsInstalled = true;
      window.__dotVerifyErrors = [];
      window.addEventListener('error', (e) => {
        window.__dotVerifyErrors.push('error: ' + (e.message || String(e.error)));
      });
      window.addEventListener('unhandledrejection', (e) => {
        window.__dotVerifyErrors.push('unhandledrejection: ' + String(e.reason));
      });
    })();
  `;
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await evalJson(cdp, source);
}

async function applyViewport(cdp, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
    screenWidth: width,
    screenHeight: height,
  });
}

function normalizeAxRole(node) {
  return String(node.role?.value || '').toLowerCase();
}

function normalizeAxName(node) {
  return String(node.name?.value || '').trim();
}

function matchAccessibleName(actual, expected) {
  if (!expected) {
    return true;
  }
  if (expected.startsWith('/') && expected.endsWith('/') && expected.length > 2) {
    return new RegExp(expected.slice(1, -1), 'i').test(actual);
  }
  const actualLower = actual.toLowerCase();
  const expectedLower = expected.toLowerCase();
  return actualLower === expectedLower || actualLower.includes(expectedLower);
}

async function findAxNode(cdp, role, name) {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const wantedRole = role ? role.toLowerCase() : null;
  const matches = nodes.filter((node) => {
    if (node.ignored || !node.backendDOMNodeId) {
      return false;
    }
    const nodeRole = normalizeAxRole(node);
    if (wantedRole && nodeRole !== wantedRole) {
      return false;
    }
    return matchAccessibleName(normalizeAxName(node), name);
  });

  if (matches.length === 0) {
    return null;
  }
  // Prefer exact case-insensitive name match when multiple partial matches exist.
  if (name && !name.startsWith('/')) {
    const exact = matches.find(
      (n) => normalizeAxName(n).toLowerCase() === name.toLowerCase(),
    );
    if (exact) {
      return exact;
    }
  }
  return matches[0];
}

function formatAriaTree(nodes) {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const lines = [];

  function walk(nodeId, depth) {
    const node = byId.get(nodeId);
    if (!node) {
      return;
    }
    const role = node.role?.value || '';
    const name = normalizeAxName(node);
    const props = [];
    for (const p of node.properties || []) {
      if (['checked', 'selected', 'disabled', 'expanded', 'pressed', 'modal'].includes(p.name)) {
        if (p.value?.value !== false && p.value?.value !== undefined) {
          props.push(`${p.name}=${p.value.value}`);
        }
      }
    }

    const show = !node.ignored && role && role !== 'none' && role !== 'generic' && role !== 'StaticText';
    if (show) {
      const indent = '  '.repeat(depth);
      const namePart = name ? ` "${name}"` : '';
      const propPart = props.length > 0 ? ` [${props.join(', ')}]` : '';
      lines.push(`${indent}- ${role}${namePart}${propPart}`);
    }
    const nextDepth = show ? depth + 1 : depth;
    for (const childId of node.childIds || []) {
      walk(childId, nextDepth);
    }
  }

  if (nodes.length > 0) {
    walk(nodes[0].nodeId, 0);
  }
  return lines.join('\n') + '\n';
}

async function clickBackendNode(cdp, backendNodeId) {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId });
  if (!object?.objectId) {
    throw new Error('Could not resolve DOM element for accessible node.');
  }

  const info = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: `function() {
      this.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = this.getBoundingClientRect();
      const style = window.getComputedStyle(this);
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      const occluded = Boolean(topEl && topEl !== this && !this.contains(topEl) && !topEl.contains(this));
      const occludedBy = occluded
        ? (topEl.getAttribute('aria-label') || topEl.className || topEl.tagName)
        : null;
      return {
        disabled: Boolean(this.disabled),
        hidden: style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0,
        occluded,
        occludedBy,
        x: cx,
        y: cy,
        width: rect.width,
        height: rect.height,
        tag: this.tagName,
        type: this.type || '',
      };
    }`,
    returnByValue: true,
  });

  const rect = info.result?.value;
  if (!rect) {
    throw new Error('Target element could not be measured.');
  }
  if (rect.disabled) {
    throw new Error('Target element is disabled.');
  }
  if (rect.hidden || rect.width <= 0 || rect.height <= 0) {
    throw new Error('Target element is not visible in the viewport.');
  }
  if (rect.occluded) {
    throw new Error(`Target element is covered by "${rect.occludedBy}". Dismiss or wake the overlay first.`);
  }

  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: rect.x,
    y: rect.y,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: rect.x,
    y: rect.y,
    button: 'left',
    clickCount: 1,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: rect.x,
    y: rect.y,
    button: 'left',
    clickCount: 1,
  });
}

async function cmdLaunch(flags) {
  const runId = getRunId(flags);
  const stateDir = getStateDir(runId);
  const sessionPath = getSessionPath(runId);

  if (fs.existsSync(sessionPath)) {
    const existing = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
    if (isPidAlive(existing.serverPid) || isPidAlive(existing.chromePid)) {
      throw new Error(
        `Session "${runId}" is already running (server PID ${existing.serverPid}, Chrome PID ${existing.chromePid}). Run cleanup first or pass a different --run-id.`,
      );
    }
  }

  const distIndex = path.join(REPO_ROOT, 'dist', 'index.html');
  const distManifest = path.join(REPO_ROOT, 'dist', 'manifest.webmanifest');
  if (flags.rebuild || !fs.existsSync(distIndex) || !fs.existsSync(distManifest)) {
    execFileSync('npm', ['--prefix', REPO_ROOT, 'run', 'build'], {
      stdio: 'inherit',
      env: { ...process.env, VITE_BASE_PATH: './' },
    });
  }

  const chromeBin = findChromeBinary();
  const port = flags.port ? Number(flags.port) : await getFreePort();
  const cdpPort = flags['cdp-port'] ? Number(flags['cdp-port']) : await getFreePort();
  const width = flags.width ? Number(flags.width) : 412;
  const height = flags.height ? Number(flags.height) : 915;
  const evidenceDir = flags['evidence-dir']
    ? path.resolve(String(flags['evidence-dir']))
    : getDefaultEvidenceDir(runId);

  fs.mkdirSync(stateDir, { recursive: true });
  const profileDir = path.join(stateDir, 'chrome-profile');
  fs.mkdirSync(profileDir, { recursive: true });
  const serverLogPath = path.join(stateDir, 'server.log');
  const chromeLogPath = path.join(stateDir, 'chrome.log');

  const serverOut = fs.openSync(serverLogPath, 'w');
  const chromeOut = fs.openSync(chromeLogPath, 'w');

  let serverPid = null;
  let chromePid = null;

  try {
    const viteBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'vite');
    const serverProc = spawn(
      viteBin,
      ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      {
        cwd: REPO_ROOT,
        detached: true,
        stdio: ['ignore', serverOut, serverOut],
      },
    );
    serverProc.unref();
    serverPid = serverProc.pid;

    const url = `http://127.0.0.1:${port}`;
    await waitForHttp(`${url}/`, 15_000, async (res) => {
      if (!res.ok) return false;
      const body = await res.text();
      return body.includes('Dot — Minimal Timer');
    });
    await waitForHttp(`${url}/manifest.webmanifest`, 5_000);

    const chromeProc = spawn(
      chromeBin,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-crash-reporter',
        '--use-mock-keychain',
        '--password-store=basic',
        '--disable-background-networking',
        '--disable-sync',
        '--mute-audio',
        '--window-size=412,915',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${profileDir}`,
        `${url}/`,
      ],
      {
        detached: true,
        stdio: ['ignore', chromeOut, chromeOut],
      },
    );
    chromeProc.unref();
    chromePid = chromeProc.pid;

    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 15_000);
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/list`, 15_000, async (res) => {
      if (!res.ok) return false;
      const list = await res.json();
      return Array.isArray(list) && list.some((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    });

    const session = {
      runId,
      url,
      port,
      cdpPort,
      serverPid,
      chromePid,
      gitRev: getGitRev(),
      stateDir,
      profileDir,
      evidenceDir,
      viewport: { width, height },
      startedAt: new Date().toISOString(),
    };

    await withCdp(session, async (cdp) => {
      await applyViewport(cdp, width, height);
      await installErrorHook(cdp);
      await waitForAppShell(cdp, { expectedOrigin: url });
    });

    fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2) + '\n');
    console.log(JSON.stringify({ ok: true, ...session }, null, 2));
  } catch (err) {
    if (chromePid) await killPidTree(chromePid);
    if (serverPid) await killPidTree(serverPid);
    throw err;
  } finally {
    fs.closeSync(serverOut);
    fs.closeSync(chromeOut);
  }
}

async function cmdDoctor(flags) {
  const runId = getRunId(flags);
  const session = readSession(runId);
  const checks = {};

  checks.serverAlive = isPidAlive(session.serverPid);
  checks.chromeAlive = isPidAlive(session.chromePid);

  const currentRev = getGitRev();
  checks.gitRevMatch = session.gitRev === currentRev;

  try {
    const indexRes = await fetch(`${session.url}/`);
    const html = await indexRes.text();
    checks.indexOk = indexRes.ok && html.includes('Dot — Minimal Timer');
  } catch {
    checks.indexOk = false;
  }

  try {
    const manifestRes = await fetch(`${session.url}/manifest.webmanifest`);
    const manifest = await manifestRes.json();
    checks.manifestOk = manifestRes.ok && manifest.short_name === 'Dot';
  } catch {
    checks.manifestOk = false;
  }

  try {
    const swRes = await fetch(`${session.url}/sw.js`);
    checks.swOk = swRes.ok;
  } catch {
    checks.swOk = false;
  }

  try {
    const cdpRes = await fetch(`http://127.0.0.1:${session.cdpPort}/json/version`);
    const version = await cdpRes.json();
    checks.cdpOk = cdpRes.ok && Boolean(version.Browser);
  } catch {
    checks.cdpOk = false;
  }

  let pageErrors = [];
  if (checks.cdpOk) {
    try {
      pageErrors = await withCdp(session, async (cdp) =>
        (await evalJson(cdp, 'window.__dotVerifyErrors || []')) || [],
      );
    } catch {
      checks.cdpOk = false;
    }
  }
  checks.noPageErrors = pageErrors.length === 0;

  const healthy = Object.values(checks).every(Boolean);
  console.log(
    JSON.stringify(
      {
        healthy,
        runId: session.runId,
        url: session.url,
        cdpPort: session.cdpPort,
        serverPid: session.serverPid,
        chromePid: session.chromePid,
        gitRev: session.gitRev,
        currentRev,
        evidenceDir: session.evidenceDir,
        checks,
        pageErrors,
      },
      null,
      2,
    ),
  );

  if (!healthy) {
    process.exitCode = 1;
  }
}

async function cmdCleanup(flags) {
  const runId = getRunId(flags);
  const stateDir = getStateDir(runId);
  const sessionPath = getSessionPath(runId);

  let serverPid = null;
  let chromePid = null;
  let evidenceDir = getDefaultEvidenceDir(runId);

  if (fs.existsSync(sessionPath)) {
    const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
    serverPid = session.serverPid;
    chromePid = session.chromePid;
    evidenceDir = session.evidenceDir || evidenceDir;
    await killPidTree(chromePid);
    await killPidTree(serverPid);
  }

  if (fs.existsSync(stateDir)) {
    fs.rmSync(stateDir, { recursive: true, force: true });
  }

  console.log(
    JSON.stringify(
      {
        cleaned: true,
        runId,
        stoppedPids: { serverPid, chromePid },
        removedStateDir: stateDir,
        preservedEvidenceDir: evidenceDir,
      },
      null,
      2,
    ),
  );
}

async function cmdBrowser(subargs, flags) {
  const runId = getRunId(flags);
  const session = readSession(runId);
  const action = subargs[0];

  if (!action) {
    throw new Error(
      'Missing browser subcommand. Use one of: open, reload, viewport, click, set-range, press, wait-for, state, snapshot, screenshot, reset-storage',
    );
  }

  await withCdp(session, async (cdp) => {
    if (action === 'open') {
      const targetPath = subargs[1] || '/';
      const fullUrl = targetPath.startsWith('http')
        ? targetPath
        : `${session.url}${targetPath.startsWith('/') ? '' : '/'}${targetPath}`;
      await installErrorHook(cdp);
      const currentHref = await evalJson(cdp, 'window.location.href');
      await evalJson(cdp, 'window.__dotReloadToken = "nav"');
      if (currentHref === fullUrl) {
        await cdp.send('Page.reload', { ignoreCache: false });
      } else {
        const nav = await cdp.send('Page.navigate', { url: fullUrl });
        if (nav.errorText) {
          throw new Error(`Navigation failed: ${nav.errorText}`);
        }
      }
      await waitForAppShell(cdp, { expectedOrigin: session.url, expectReload: true });
      const currentUrl = await evalJson(cdp, 'window.location.href');
      console.log(JSON.stringify({ ok: true, url: currentUrl }));
      return;
    }

    if (action === 'reload') {
      await evalJson(cdp, 'window.__dotReloadToken = "reload"');
      await cdp.send('Page.reload', { ignoreCache: false });
      await waitForAppShell(cdp, { expectedOrigin: session.url, expectReload: true });
      const currentUrl = await evalJson(cdp, 'window.location.href');
      console.log(JSON.stringify({ ok: true, reloaded: true, url: currentUrl }));
      return;
    }

    if (action === 'viewport') {
      const width = Number(subargs[1]);
      const height = Number(subargs[2]);
      if (!width || !height) {
        throw new Error('Usage: browser viewport <width> <height>');
      }
      session.viewport = { width, height };
      fs.writeFileSync(getSessionPath(runId), JSON.stringify(session, null, 2) + '\n');
      await applyViewport(cdp, width, height);
      await sleep(150);
      console.log(JSON.stringify({ ok: true, viewport: { width, height } }));
      return;
    }

    if (action === 'click') {
      const role = flags.role ? String(flags.role) : null;
      const name = flags.name ? String(flags.name) : null;
      if (!role && !name) {
        throw new Error('Usage: browser click --role <role> --name <accessible-name>');
      }
      const node = await findAxNode(cdp, role, name);
      if (!node) {
        throw new Error(`No accessible node matched role="${role || '*'}" name="${name || '*'}"`);
      }
      await clickBackendNode(cdp, node.backendDOMNodeId);
      await sleep(150);
      console.log(
        JSON.stringify({
          ok: true,
          clicked: { role: normalizeAxRole(node), name: normalizeAxName(node) },
        }),
      );
      return;
    }

    if (action === 'set-range') {
      const name = String(flags.name || '');
      const value = Number(flags.value);
      if (!name || Number.isNaN(value)) {
        throw new Error('Usage: browser set-range --name <label> --value <number>');
      }
      const node = await findAxNode(cdp, 'slider', name);
      if (!node) {
        throw new Error(`No slider matched name="${name}"`);
      }
      const { object } = await cdp.send('DOM.resolveNode', {
        backendNodeId: node.backendDOMNodeId,
      });
      await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        arguments: [{ value: String(value) }],
        functionDeclaration: `function(val) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(this, val);
          this.dispatchEvent(new Event('input', { bubbles: true }));
          this.dispatchEvent(new Event('change', { bubbles: true }));
        }`,
      });
      await sleep(100);
      console.log(JSON.stringify({ ok: true, slider: normalizeAxName(node), value }));
      return;
    }

    if (action === 'press') {
      const key = String(flags.key || subargs[1] || '');
      if (!key) {
        throw new Error('Usage: browser press --key <Key>');
      }
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
      await sleep(120);
      console.log(JSON.stringify({ ok: true, pressed: key }));
      return;
    }

    if (action === 'wait-for') {
      const role = flags.role ? String(flags.role) : null;
      const name = flags.name ? String(flags.name) : null;
      const timeoutMs = flags.timeout ? Number(flags.timeout) : 10_000;
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const node = await findAxNode(cdp, role, name);
        if (node) {
          console.log(
            JSON.stringify({
              ok: true,
              found: { role: normalizeAxRole(node), name: normalizeAxName(node) },
            }),
          );
          return;
        }
        await sleep(150);
      }
      throw new Error(
        `Timed out waiting for accessible node role="${role || '*'}" name="${name || '*'}"`,
      );
    }

    if (action === 'reset-storage') {
      const currentHref = await evalJson(cdp, 'window.location.href');
      await evalJson(cdp, 'window.localStorage.clear(); window.__dotReloadToken = "reset";');
      if (currentHref === `${session.url}/`) {
        await cdp.send('Page.reload', { ignoreCache: false });
      } else {
        const nav = await cdp.send('Page.navigate', { url: `${session.url}/` });
        if (nav.errorText) {
          throw new Error(`Navigation failed: ${nav.errorText}`);
        }
      }
      await waitForAppShell(cdp, { expectedOrigin: session.url, expectReload: true });
      console.log(JSON.stringify({ ok: true, storageCleared: true }));
      return;
    }

    if (action === 'state') {
      const state = await evalJson(
        cdp,
        `(() => {
          const shell = document.querySelector('.app-shell');
          const topBar = document.querySelector('.top-bar');
          const surface = document.querySelector('.display-surface');
          const matrix = document.querySelector('.pixel-matrix');
          const dots = Array.from(document.querySelectorAll('.pixel-dot'));
          const themeMeta = document.querySelector('meta[name="theme-color"]');
          return {
            url: window.location.href,
            title: document.title,
            viewport: { width: window.innerWidth, height: window.innerHeight },
            overflow: {
              horizontal: document.documentElement.scrollWidth > window.innerWidth,
              vertical: document.documentElement.scrollHeight > window.innerHeight,
            },
            ambient: shell?.getAttribute('data-ambient') === 'true',
            isBreak: shell?.getAttribute('data-break') === 'true',
            backgroundColor: shell ? window.getComputedStyle(shell).backgroundColor : null,
            topBarOpacity: topBar ? window.getComputedStyle(topBar).opacity : null,
            themeColor: themeMeta?.getAttribute('content') || null,
            display: {
              kind: surface?.classList.contains('pixel-surface') ? 'pixels' : surface?.classList.contains('number-surface') ? 'numbers' : null,
              status: surface?.getAttribute('data-status') || null,
              ariaLabel: surface?.getAttribute('aria-label') || null,
              gridCols: matrix ? matrix.style.getPropertyValue('--grid-cols') : null,
              gridRows: matrix ? matrix.style.getPropertyValue('--grid-rows') : null,
              dotCount: dots.length,
              activeDots: dots.filter((d) => d.getAttribute('data-state') === 'active').length,
              remainingDots: dots.filter((d) => d.getAttribute('data-state') === 'remaining').length,
              elapsedDots: dots.filter((d) => d.getAttribute('data-state') === 'elapsed').length,
            },
            phaseLabel: document.querySelector('.phase-label')?.textContent?.trim() || null,
            localStorage: {
              settings: JSON.parse(window.localStorage.getItem('dot_timer_settings_v1') || 'null'),
              timerState: JSON.parse(window.localStorage.getItem('dot_timer_state_v1') || 'null'),
            },
            pageErrors: window.__dotVerifyErrors || [],
          };
        })()`,
      );
      if (flags.path) {
        const outPath = path.resolve(String(flags.path));
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, JSON.stringify(state, null, 2) + '\n');
      }
      console.log(JSON.stringify(state, null, 2));
      return;
    }

    if (action === 'snapshot') {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      const text = formatAriaTree(nodes);
      if (flags.path) {
        const outPath = path.resolve(String(flags.path));
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, text);
        console.log(JSON.stringify({ ok: true, path: outPath, lines: text.split('\n').length - 1 }));
      } else {
        process.stdout.write(text);
      }
      return;
    }

    if (action === 'screenshot') {
      const outPath = flags.path
        ? path.resolve(String(flags.path))
        : path.join(session.evidenceDir, `shot-${Date.now()}.png`);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, buf);
      console.log(JSON.stringify({ ok: true, path: outPath, bytes: buf.length }));
      return;
    }

    throw new Error(`Unknown browser subcommand: ${action}`);
  });
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const cmd = positionals[0];

  if (!cmd || cmd === 'help' || flags.help) {
    console.log(`Usage: control-dot.mjs <command> [args] [--run-id <id>]

Commands:
  launch [--run-id <id>] [--port <n>] [--cdp-port <n>] [--rebuild] [--evidence-dir <dir>]
  doctor [--run-id <id>]
  browser open <path>
  browser reload
  browser viewport <width> <height>
  browser click --role <role> --name <accessible-name>
  browser set-range --name <label> --value <number>
  browser press --key <Key>
  browser wait-for --role <role> --name <accessible-name> [--timeout <ms>]
  browser state [--path <file.json>]
  browser snapshot --aria [--path <file.aria.txt>]
  browser screenshot --path <file.png>
  browser reset-storage
  cleanup [--run-id <id>]`);
    return;
  }

  if (cmd === 'launch') {
    await cmdLaunch(flags);
  } else if (cmd === 'doctor') {
    await cmdDoctor(flags);
  } else if (cmd === 'browser') {
    await cmdBrowser(positionals.slice(1), flags);
  } else if (cmd === 'cleanup') {
    await cmdCleanup(flags);
  } else {
    throw new Error(`Unknown command: ${cmd}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
