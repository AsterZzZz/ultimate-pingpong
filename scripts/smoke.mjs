#!/usr/bin/env node
/* global document, window -- page.evaluate callbacks run in the browser. */
/**
 * Ultimate Pingpong browser smoke script (TASK-016).
 *
 * Serves the production build locally (`vite preview`) and drives a locally
 * installed Chromium-based browser with `playwright-core`. No network access
 * beyond localhost, no paid services, no downloaded browser binaries.
 *
 * Usage:
 *   npm run smoke                 # builds, serves dist on 127.0.0.1:4173
 *   node scripts/smoke.mjs        # serve existing dist + run checks
 *   SMOKE_URL=http://127.0.0.1:5174/ node scripts/smoke.mjs   # existing server
 *   CHROME_PATH=/path/to/chrome node scripts/smoke.mjs
 */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const HOST = '127.0.0.1';
const PORT = Number(process.env.SMOKE_PORT || 4173);
const EXTERNAL_URL = process.env.SMOKE_URL || '';
const BASE_URL = EXTERNAL_URL || `http://${HOST}:${PORT}/`;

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

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? '' });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push({ name, ok: false, detail: message });
    console.log(`FAIL  ${name} — ${message}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

let previewServer = null;
let browser = null;

try {
  if (!EXTERNAL_URL) {
    previewServer = await preview({
      preview: { host: HOST, port: PORT, strictPort: true },
      logLevel: 'error',
    });
  }

  const executablePath = findBrowserExecutable();
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) =>
    errors.push(`requestfailed: ${request.url()} (${request.failure()?.errorText ?? 'failed'})`),
  );

  await check('menu loads with a rendered WebGL canvas', async () => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('canvas', { timeout: 20000 });
    await page.getByRole('heading', { name: /ULTIMATE/ }).waitFor({ timeout: 10000 });
    const canvas = await page.evaluate(() => {
      const element = document.querySelector('canvas');
      return element
        ? { width: element.width, height: element.height, clientWidth: element.clientWidth }
        : null;
    });
    assert(canvas !== null, 'canvas element missing');
    assert(canvas.width > 0 && canvas.height > 0, 'canvas has zero drawing buffer');
    assert(canvas.clientWidth > 0, 'canvas has zero layout width');
    return `${canvas.width}x${canvas.height}`;
  });

  await check('production build strips the DEV debug bridge', async () => {
    const hasBridge = await page.evaluate(() => '__ultimatePingpong' in window);
    assert(!hasBridge, 'window.__ultimatePingpong should not exist in production');
  });

  await check('Settings modal exposes variant controls, persists, and restores focus', async () => {
    const settingsButton = page.getByRole('button', { name: 'Settings' });
    await settingsButton.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 5000 });
    const activeInDialog = await page.evaluate(() => {
      const dialogEl = document.querySelector('[role="dialog"]');
      return dialogEl !== null && document.activeElement !== null
        ? dialogEl.contains(document.activeElement)
        : false;
    });
    assert(activeInDialog, 'focus did not move inside the Settings dialog');

    const labels = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="dialog"] select')).map((select) =>
        select.getAttribute('aria-label'),
      ),
    );
    for (const label of ['Starting AI', 'Match Length', 'Match Format', 'Arena Palette']) {
      assert(labels.includes(label), `missing select: ${label}`);
    }
    await page.selectOption('select[aria-label="Starting AI"]', 'rookie');
    await page.selectOption('select[aria-label="Match Length"]', 'rapid');
    await page.selectOption('select[aria-label="Match Format"]', 'best-of-3');
    await page.selectOption('select[aria-label="Arena Palette"]', 'twilight');
    const persisted = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('ultimate-pingpong.settings') || '{}'),
    );
    assert(persisted.startingAi === 'rookie', 'startingAi not persisted');
    assert(persisted.matchLength === 'rapid', 'matchLength not persisted');
    assert(persisted.matchFormat === 'best-of-3', 'matchFormat not persisted');
    assert(persisted.arenaPalette === 'twilight', 'arenaPalette not persisted');

    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached', timeout: 5000 });
    const focusOnTrigger = await page.evaluate(
      () => document.activeElement?.textContent?.trim() === 'Settings',
    );
    assert(focusOnTrigger, 'focus did not return to the Settings button');
    // Restore defaults for the remaining checks.
    await settingsButton.click();
    await page.selectOption('select[aria-label="Starting AI"]', 'balanced');
    await page.selectOption('select[aria-label="Match Length"]', 'standard');
    await page.selectOption('select[aria-label="Match Format"]', 'single');
    await page.selectOption('select[aria-label="Arena Palette"]', 'classic');
    await page.getByRole('button', { name: 'Close' }).click();
    await dialog.waitFor({ state: 'detached' });
  });

  await check('How to Play dialog closes on Escape and restores focus', async () => {
    const button = page.getByRole('button', { name: 'How to Play' });
    await button.click();
    await page.getByRole('dialog').waitFor();
    assert(
      await page.evaluate(() => {
        const text = document.body.textContent || '';
        return text.includes('Timing is everything') && text.includes('alternates every two points');
      }),
      'How to Play copy missing',
    );
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert(
      await page.evaluate(
        () => document.activeElement?.textContent?.trim() === 'How to Play',
      ),
      'focus did not return to the How to Play button',
    );
  });

  await check('match starts, HUD renders, and the rally scores', async () => {
    const startedAt = Date.now();
    await page.getByRole('button', { name: 'Start Match' }).click();
    await page.waitForSelector('.score-hud', { timeout: 8000 });
    const pips = await page.evaluate(
      () => document.querySelectorAll('.pips--player .pip').length,
    );
    assert(pips === 7, `expected 7 default score pips, got ${pips}`);
    // Headless software WebGL can render slowly; the simulation is clamped to
    // 5 fixed steps per frame, so allow generous wall time for the first point.
    await page.waitForFunction(
      () => document.querySelectorAll('.score-hud .pip--filled').length > 0,
      undefined,
      { timeout: 60000, polling: 250 },
    );
    return `auto-serve rally produced a point in ${Date.now() - startedAt} ms`;
  });

  await check('pause modal opens with focus trapped and resumes with Escape', async () => {
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause-panel', { timeout: 5000 });
    const initialFocus = await page.evaluate(
      () => document.activeElement?.textContent?.trim() ?? '',
    );
    assert(initialFocus === 'Resume', `expected Resume focus, got "${initialFocus}"`);

    // Shift+Tab from the first control wraps to the last control in the dialog.
    await page.keyboard.press('Shift+Tab');
    const wrappedToLast = await page.evaluate(() => {
      const dialog = document.querySelector('.pause-panel');
      const controls = dialog
        ? Array.from(
            dialog.querySelectorAll(
              'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.getAttribute('aria-hidden') !== 'true')
        : [];
      return controls.length > 0 && document.activeElement === controls[controls.length - 1];
    });
    assert(wrappedToLast, 'Shift+Tab did not wrap to the last pause-dialog control');
    // Tab from the last control wraps back to the first (Resume).
    await page.keyboard.press('Tab');
    const backToFirst = await page.evaluate(
      () => document.activeElement?.textContent?.trim() === 'Resume',
    );
    assert(backToFirst, 'Tab did not wrap back to Resume');

    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause-panel', { state: 'detached', timeout: 5000 });
  });

  await check('Reduced Motion preference applies the reduced-motion shell class', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(
      () => document.querySelector('.app-shell')?.classList.contains('app-shell--reduced-motion'),
      undefined,
      { timeout: 5000 },
    );
    const sweepAnimation = await page.evaluate(() => {
      const shell = document.querySelector('.app-shell');
      return shell !== null && shell.classList.contains('app-shell--reduced-motion');
    });
    assert(sweepAnimation, 'reduced-motion class missing');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(
      () => !document.querySelector('.app-shell')?.classList.contains('app-shell--reduced-motion'),
      undefined,
      { timeout: 5000 },
    );
  });

  await check('resize updates the canvas drawing buffer', async () => {
    await page.setViewportSize({ width: 900, height: 600 });
    // TASK-031 QA hardening: poll for the async resize/R3F buffer update
    // instead of a fixed 300 ms sleep (failed sporadically under headless).
    await page.waitForFunction(
      () => document.querySelector('canvas')?.clientWidth === 900,
      undefined,
      { timeout: 5000 },
    );
    const small = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      return canvas
        ? { width: canvas.width, height: canvas.height, css: canvas.clientWidth }
        : null;
    });
    assert(small !== null, 'canvas missing after resize');
    assert(small.css === 900, `expected 900 css width, got ${small.css}`);
    assert(small.width >= 900 && small.height >= 600, `unexpected buffer ${small.width}x${small.height}`);

    await page.setViewportSize({ width: 1400, height: 820 });
    await page.waitForFunction(
      () => document.querySelector('canvas')?.clientWidth === 1400,
      undefined,
      { timeout: 5000 },
    );
    await page.waitForTimeout(100);
    const large = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      return canvas
        ? { width: canvas.width, height: canvas.height, css: canvas.clientWidth }
        : null;
    });
    assert(large !== null && large.css === 1400, 'canvas did not grow to 1400');
    assert(large.width >= 1400 && large.height >= 820, `unexpected buffer ${large.width}x${large.height}`);
    return `${small.width}x${small.height} -> ${large.width}x${large.height}`;
  });

  await check('no console, page, or request errors occurred', async () => {
    assert(errors.length === 0, errors.join(' | '));
  });
} catch (error) {
  console.error('SMOKE SETUP FAILED:', error instanceof Error ? error.message : error);
  results.push({ name: 'smoke setup', ok: false, detail: String(error) });
} finally {
  if (browser) {
    await browser.close().catch(() => {});
  }
  if (previewServer) {
    await previewServer.close().catch(() => {});
  }
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} smoke checks passed.`);
if (failed.length > 0) {
  process.exitCode = 1;
}
