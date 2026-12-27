const { test, expect } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

let server;
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(process.cwd(), pathname === '/' ? 'index.html' : '.' + pathname);
    const relative = path.relative(process.cwd(), file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(file).on('error', () => {
      res.writeHead(404).end();
    }).pipe(res);
  }).listen(4173);
});
test.afterAll(async () => server && server.close());

test('menu loads cleanly and preserves the game identity', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173');
  await expect(page).toHaveTitle(/STARFALL/);
  await expect(page.getByRole('button', { name: /Begin flight/i })).toBeVisible();
  await expect(page.locator('#best')).toHaveText('0');
  expect(errors).toEqual([]);
});

test('game runs continuously without browser exceptions', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#wave')).toHaveText('01');
  await expect(page.locator('#hp')).toHaveText('100');

  const canvas = page.locator('#game');
  await page.mouse.move(250, 250);
  await page.mouse.down();
  await page.waitForTimeout(3000);
  await page.mouse.up();

  const changed = await canvas.evaluate(c => {
    const g = c.getContext('2d');
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let checksum = 0;
    for (let i = 0; i < data.length; i += 97) checksum = (checksum * 33 + data[i]) >>> 0;
    return checksum !== 0;
  });
  expect(changed).toBeTruthy();
  expect(errors).toEqual([]);
});

test('pause freezes the canvas and both resume controls work', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: /PAUSE/i }).click();
  await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible();

  const snapshot = () => page.locator('#game').evaluate(c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let hash = 2166136261;
    for (let i = 0; i < d.length; i += 31) hash = Math.imul(hash ^ d[i], 16777619);
    return hash >>> 0;
  });
  const before = await snapshot();
  await page.waitForTimeout(350);
  expect(await snapshot()).toBe(before);

  await page.keyboard.press('Escape');
  await expect(page.locator('#paused')).toBeHidden();
  await page.keyboard.press('p');
  await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible();
  await page.getByRole('button', { name: /Resume flight/i }).click();
  await expect(page.locator('#paused')).toBeHidden();
  expect(errors).toEqual([]);
});

test('mobile-sized layout resizes the canvas and keeps pause accessible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await expect(page.locator('#hud')).toBeVisible();
  const size = await page.locator('#game').evaluate(c => ({
    width: c.width,
    height: c.height,
    cssWidth: c.getBoundingClientRect().width,
    cssHeight: c.getBoundingClientRect().height
  }));
  expect(size.width).toBeGreaterThan(0);
  expect(size.height).toBeGreaterThan(0);
  expect(size.cssWidth).toBe(390);
  expect(size.cssHeight).toBe(844);
  await expect(page.getByRole('button', { name: /PAUSE/i })).toBeVisible();
});


test('switching away from the game automatically pauses the run', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible();
});


test('pointer steering settles smoothly without target jitter', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await page.mouse.move(195, 300);
  await page.mouse.down();
  await page.waitForTimeout(1600);
  const first = await page.evaluate(() => window.__STARFALL_TEST__.snapshot().ship);
  await page.waitForTimeout(350);
  const second = await page.evaluate(() => window.__STARFALL_TEST__.snapshot().ship);
  await page.mouse.up();
  expect(Math.hypot(second.x - 195, second.y - 300)).toBeLessThan(2);
  expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeLessThan(1);
  expect(Math.hypot(second.vx, second.vy)).toBeLessThan(1);
});

test('sentry pair fires from both sides and aims at the nearest target', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await page.evaluate(() => window.__STARFALL_TEST__.enableSentry());
  await page.waitForTimeout(70);
  const state = await page.evaluate(() => window.__STARFALL_TEST__.snapshot());
  const sentries = state.shots.filter(s => s.kind === 'sentry');
  expect(sentries).toHaveLength(2);
  expect(sentries[0].x).toBeLessThan(state.ship.x);
  expect(sentries[1].x).toBeGreaterThan(state.ship.x);
  for (const shot of sentries) {
    expect(shot.vy).toBeLessThan(0);
    expect(Math.hypot(shot.vx, shot.vy)).toBeGreaterThan(500);
  }
});

test('touch input is supported by the canvas', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await page.locator('canvas').dispatchEvent('pointerdown', {
    pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 300, isPrimary: true
  });
  await page.locator('canvas').dispatchEvent('pointerup', {
    pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 300, isPrimary: true
  });
  await expect(page.locator('#hud')).toBeVisible();
});
