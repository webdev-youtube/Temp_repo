const { test, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
let server;
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const file = path.join(process.cwd(), req.url === '/' ? 'index.html' : req.url);
    if (!file.startsWith(process.cwd())) { res.writeHead(403).end(); return; }
    fs.createReadStream(file).on('error', () => { res.writeHead(404).end(); }).pipe(res);
  }).listen(4173);
});
test.afterAll(async () => server && server.close());
test('menu renders with title and high score', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await expect(page).toHaveTitle(/STARFALL/);
  await expect(page.getByRole('button', { name: /Begin flight/i })).toBeVisible();
  await expect(page.locator('#best')).toHaveText('0');
});
test('launch starts a playable session and shows HUD', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#wave')).toHaveText('01');
  await expect(page.locator('#hp')).toHaveText('100');
  await expect(page.getByRole('button', { name: /PAUSE/i })).toBeVisible();
  await page.mouse.move(250, 250);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.up();
  const canvas = await page.locator('canvas').evaluate(c => ({w:c.width,h:c.height}));
  expect(canvas.w).toBeGreaterThan(0);
  expect(canvas.h).toBeGreaterThan(0);
  await page.getByRole('button', { name: /PAUSE/i }).click();
  await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible();
  await page.getByRole('button', { name: /Resume flight/i }).click();
  await expect(page.locator('#hud')).toBeVisible();
});
test('touch input is supported by the canvas', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: /Begin flight/i }).click();
  await page.locator('canvas').dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 300, isPrimary: true });
  await page.locator('canvas').dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 300, isPrimary: true });
  await expect(page.locator('#hud')).toBeVisible();
});
