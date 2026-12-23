import { expect, finish, line, main, status, test } from './fixtures.mjs';

// Where the handle's centre is for a value: its travel is the box less one handle.
const at = async (page, value) => {
  const box = await line(page).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + 22 + ((value - 10) / 80) * (box.height - 44) };
};
const near = async (page, value) => expect(Math.abs(Number(await line(page).inputValue()) - value)).toBeLessThanOrEqual(2);

test('the handle starts at 69% on the line, inside the window', async ({ page }) => {
  await page.goto('/');
  await expect(line(page)).toHaveValue('69');
  await expect(line(page)).toHaveAttribute('aria-valuetext', '69% from the top');
  const video = await page.locator('#view').boundingBox();
  const { y } = await at(page, 69);
  expect(y).toBeGreaterThan(video.y);
  expect(y).toBeLessThan(video.y + video.height);
});

test('keyboard: arrows move the line the way they point', async ({ page }) => {
  await page.goto('/');
  await line(page).focus();
  for (const [key, value] of [['ArrowUp', '68'], ['ArrowDown', '69'], ['PageDown', '79'], ['PageUp', '69'], ['Home', '10'], ['End', '90']]) {
    await page.keyboard.press(key);
    await expect(line(page)).toHaveValue(value);
    await expect(line(page)).toHaveAttribute('aria-valuetext', `${value}% from the top`);
  }
});

test('mouse: dragging the handle moves the line', async ({ page }) => {
  await page.goto('/');
  const from = await at(page, 69), to = await at(page, 40);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await near(page, 40);
});

test('touch: tapping and dragging move the line', async ({ page, hasTouch, browserName }) => {
  test.skip(!hasTouch, 'needs a touch screen');
  await page.goto('/');
  const tap = await at(page, 30);
  await page.touchscreen.tap(tap.x, tap.y);
  await near(page, 30);
  if (browserName !== 'chromium') return; // only Chromium can be given a finger that moves
  const to = await at(page, 75);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: tap.x, y }] : [] });
  await touch('touchStart', tap.y);
  for (let i = 1; i <= 8; i++) await touch('touchMove', tap.y + ((to.y - tap.y) * i) / 8);
  await touch('touchEnd');
  await near(page, 75);
});

test('a moved line changes what is counted', async ({ page }) => {
  await page.goto('/');
  await line(page).focus();
  await page.keyboard.press('Home');
  await main(page).click();
  await expect(status(page)).toHaveText(/^Done: /);
  await expect(status(page)).not.toHaveText(/4 in .* 1 out/);
  await expect(line(page)).toBeEnabled();
  await finish(page); // a fresh visit starts at 69% again
});
