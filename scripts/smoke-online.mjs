#!/usr/bin/env node
/* global document -- page.evaluate callbacks run in the browser. */
/**
 * Two-client online smoke (`TASK-029`).
 *
 * Starts the built authoritative room server (`dist-server/index.js`) and a
 * local Vite preview of `dist/`, then drives two independent Chromium-based
 * browsers through the full B-18 flow: Play Online → create room → `?room=`
 * invite join → both ready → online match HUD/ping → shared pause/resume →
 * leave forfeit → result → back to menu, with zero console/page/request errors.
 *
 * Run with:  npm run smoke:online
 * Options:   CHROME_PATH, ROOM_PORT (default 8787 — the client's derived default), WEB_PORT (default 4174),
 *            SMOKE_ONLINE_URL (existing deployment, e.g. http://<lan-ip>/ultimate-pingpong/ — skips spawning servers)
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const HOST = '127.0.0.1';
const ROOM_PORT = Number(process.env.ROOM_PORT || 8787);
const WEB_PORT = Number(process.env.WEB_PORT || 4174);
const EXTERNAL_URL = process.env.SMOKE_ONLINE_URL || '';
const BASE_URL = EXTERNAL_URL
  ? EXTERNAL_URL.endsWith('/')
    ? EXTERNAL_URL
    : `${EXTERNAL_URL}/`
  : `http://${HOST}:${WEB_PORT}/`;
const HEALTH_URL = `http://${HOST}:${ROOM_PORT}/health`;

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    ...(process.platform === 'win32'
      ? [
          'C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
          'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/usr/bin/microsoft-edge',
          ]),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    'No Chromium-based browser found. Install Chrome/Edge/Chromium or set CHROME_PATH.',
  );
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs = 8000) {
  const started = Date.now();
  for (;;) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // server still starting
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timed out waiting for ${url}`);
    }
    await delay(100);
  }
}

let previewServer = null;
let roomProcess = null;
const browsers = [];
let failures = 0;

function pass(name, detail = '') {
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, error) {
  failures += 1;
  const message = error instanceof Error ? error.message : String(error);
  console.log(`FAIL  ${name} — ${message}`);
}

async function launchClient(executablePath, label, errors) {
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  browsers.push(browser);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`${label} console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => errors.push(`${label} pageerror: ${error.message}`));
  page.on('requestfailed', (request) =>
    errors.push(
      `${label} requestfailed: ${request.url()} (${request.failure()?.errorText ?? 'failed'})`,
    ),
  );
  return page;
}

const errors = [];
let currentStep = 'startup';

try {
  const executablePath = findBrowserExecutable();
  if (!EXTERNAL_URL) {
    roomProcess = spawn(process.execPath, ['dist-server/index.js'], {
      env: { ...process.env, PORT: String(ROOM_PORT), HOST },
      stdio: 'ignore',
    });
    roomProcess.on('error', () => undefined);

    await waitForHttp(HEALTH_URL);
    previewServer = await preview({
      preview: { host: HOST, port: WEB_PORT, strictPort: true },
      logLevel: 'error',
    });
  }

  const a = await launchClient(executablePath, 'A', errors);
  const b = await launchClient(executablePath, 'B', errors);

  currentStep = 'Play Online opens B-18 and Create Room allocates a code';
  await a.goto(BASE_URL, { waitUntil: 'networkidle' });
  await a.getByRole('button', { name: 'Play Online' }).click();
  await a.getByRole('button', { name: 'Create Room' }).click();
  await a.getByTestId('room-code').waitFor({ timeout: 8000 });
  const code = (await a.getByTestId('room-code').textContent())?.trim();
  assert(code && /^[A-Z0-9]{6}$/.test(code), 'room code should be 6 uppercase characters');
  const invite = await a.locator('.online-lobby__invite code').textContent();
  assert(invite?.includes(`?room=${code}`), 'invite link should include ?room=CODE');
  pass(currentStep, code);

  currentStep = '?room=CODE prefills join code and guest joins lobby';
  await b.goto(`${BASE_URL}?room=${code}`, { waitUntil: 'networkidle' });
  await b.getByRole('button', { name: 'Play Online' }).click();
  const codeInput = b.getByLabel('Room code');
  assert((await codeInput.inputValue()) === code, 'join code should be prefilled');
  await b.getByRole('button', { name: 'Join Room' }).click();
  await b.locator('.online-lobby__players').waitFor({ timeout: 8000 });
  await a.waitForFunction(
    () =>
      document.querySelectorAll(
        '.online-player--opponent .online-player__meta:not(.online-player__meta--waiting)',
      ).length === 1,
    null,
    { timeout: 8000 },
  );
  pass(currentStep, `lobby shows both players`);

  currentStep = 'both Ready starts the online match with HUD and no AI meter';
  await a.getByRole('button', { name: 'Ready', exact: true }).click();
  await b.getByRole('button', { name: 'Ready', exact: true }).click();
  await a.locator('.score-hud').waitFor({ timeout: 12000 });
  await b.locator('.score-hud').waitFor({ timeout: 12000 });
  assert((await a.locator('.ai-meter').count()) === 0, 'AI meter should be hidden online');
  assert((await b.locator('.ai-meter').count()) === 0, 'AI meter should be hidden online');
  const hudText = (await a.locator('.score-hud').innerText()).replace(/\s+/g, ' ');
  assert(/YOU/.test(hudText) && /OPPONENT/.test(hudText), 'HUD should label YOU/OPPONENT');
  pass(currentStep, hudText.slice(0, 80));

  currentStep = 'online status chip shows ping/RTT';
  await a.waitForFunction(
    () => /ONLINE · \d+ ms/.test(document.querySelector('.online-chip')?.textContent ?? ''),
    null,
    { timeout: 8000 },
  );
  pass(currentStep, (await a.locator('.online-chip').textContent())?.trim() ?? '');

  currentStep = 'Escape requests shared pause; Resume continues both clients';
  await a.keyboard.press('Escape');
  await a.locator('.pause-panel').waitFor({ timeout: 8000 });
  await b.locator('.pause-panel').waitFor({ timeout: 8000 });
  await a.locator('.pause-panel').getByRole('button', { name: 'Resume' }).click();
  await a.locator('.pause-panel').waitFor({ state: 'detached', timeout: 8000 });
  await b.locator('.pause-panel').waitFor({ state: 'detached', timeout: 8000 });
  pass(currentStep);

  currentStep = 'leaving forfeits, opponent sees result, both return to menu';
  await a.waitForTimeout(800);
  await b.getByRole('button', { name: 'Leave Match' }).click();
  await b.getByRole('heading', { name: /ULTIMATE/ }).waitFor({ timeout: 8000 });
  await a.locator('.match-result').waitFor({ timeout: 8000 });
  const resultText = (await a.locator('.match-result').innerText()).replace(/\s+/g, ' ');
  assert(/VICTORY/i.test(resultText), 'winner should see VICTORY');
  assert(/FORFEIT/i.test(resultText), 'result should mention forfeit');
  await a.locator('.match-result').getByRole('button', { name: 'Leave', exact: true }).click();
  await a.getByRole('heading', { name: /ULTIMATE/ }).waitFor({ timeout: 8000 });
  pass(currentStep, resultText.slice(0, 80));
} catch (error) {
  fail(currentStep, error);
} finally {
  for (const browser of browsers) {
    await browser.close().catch(() => undefined);
  }
  if (previewServer) {
    await previewServer.close().catch(() => undefined);
  }
  if (roomProcess) {
    roomProcess.kill();
    await delay(150);
  }
}

try {
  assert(errors.length === 0, errors.join(' | '));
  pass('no console, page, or request errors occurred');
} catch (error) {
  fail('no console, page, or request errors occurred', error);
}

console.log(failures === 0 ? '\nOnline smoke checks passed.' : `\n${failures} online smoke check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
