import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ baseURL: async ({}, use) => use(process.env.BASE_URL) });

let people = 0;
async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase()}-${process.pid}-${Date.now()}-${++people}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Sign up' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('long enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  return email;
}

async function makeBoard(page: Page, lists: Record<string, string[]>) {
  await page.getByLabel('New board name').fill('Work');
  await page.getByRole('button', { name: 'Create board' }).click();
  for (const [name, cards] of Object.entries(lists)) {
    await page.getByLabel('New list name').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    const list = column(page, name);
    await list.getByRole('button', { name: '+ Add a card' }).click();
    for (const title of cards) {
      await list.getByLabel('Card title').fill(title);
      await list.getByLabel('Card title').press('Enter');
      await expect(list.getByRole('button', { name: title })).toBeVisible();
    }
    await list.getByRole('button', { name: 'Cancel' }).click();
  }
}

const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const titles = (page: Page, list: string) => column(page, list).locator('.card-title');

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags with a mouse on the desktop, and by press, hold and slide on the phone. */
async function drag(page: Page, from: Locator, to: Locator, touch: boolean) {
  const start = await centre(from);
  const end = await centre(to);
  const steps = 12;
  const at = (n: number) => ({
    x: start.x + ((end.x - start.x) * n) / steps,
    y: start.y + ((end.y - start.y) * n) / steps,
  });
  if (!touch) {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let n = 1; n <= steps; n++) await page.mouse.move(at(n).x, at(n).y);
    await page.mouse.up();
    return;
  }
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [start]);
  await page.waitForTimeout(400);
  for (let n = 1; n <= steps; n++) {
    await send('touchMove', [at(n)]);
    await page.waitForTimeout(30);
  }
  await send('touchEnd', []);
}

const moved = (page: Page) => page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());

test('cards are dragged within a list and to another, and stay after a reload', async ({ page, hasTouch }) => {
  await signUp(page, 'Ada');
  await makeBoard(page, { 'To do': ['First', 'Second', 'Third'], Done: [] });
  // Narrow lists, so that both fit on the phone's screen during the drag.
  if (hasTouch) {
    // Narrow lists, so that two fit on the phone's screen during the drag.
    await page.addStyleTag({ content: '.list { flex-basis: 45vw !important; }' });
    // Making the lists left the board scrolled to the right.
    await page.locator('.lists').evaluate((lists) => lists.scrollTo(0, 0));
  }
  const card = (name: string) => page.getByRole('button', { name, exact: true });

  let saved = moved(page);
  await drag(page, card('Third'), card('First'), hasTouch);
  await saved;
  await expect(titles(page, 'To do')).toHaveText(['Third', 'First', 'Second']);

  saved = moved(page);
  await drag(page, card('First'), column(page, 'Done').getByRole('button', { name: '+ Add a card' }), hasTouch);
  await saved;
  await expect(titles(page, 'Done')).toHaveText(['First']);

  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Third', 'Second']);
  await expect(titles(page, 'Done')).toHaveText(['First']);
});

test('a card is edited, marked overdue and deleted', async ({ page }) => {
  await signUp(page, 'Ada');
  await makeBoard(page, { 'To do': ['Write report'] });
  await page.getByRole('button', { name: 'Write report' }).click();
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await dialog.getByLabel('Description').fill('Numbers for the year');
  await dialog.getByLabel('Due date').fill('2020-01-31');
  await dialog.getByLabel('Assigned to').selectOption({ label: 'Ada' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(column(page, 'To do')).toContainText('Overdue: 31 Jan 2020');
  await expect(column(page, 'To do').locator('.assignee')).toContainText('Ada');

  await page.reload();
  await page.getByRole('button', { name: /Write report/ }).click();
  await expect(dialog.getByLabel('Description')).toHaveValue('Numbers for the year');
  page.once('dialog', (confirm) => confirm.accept());
  await dialog.getByRole('button', { name: 'Delete card' }).click();
  await expect(titles(page, 'To do')).toHaveCount(0);
});

test('lists are renamed, reordered and deleted, and the board too', async ({ page }) => {
  await signUp(page, 'Ada');
  await makeBoard(page, { One: [], Two: [] });
  await page.getByRole('button', { name: 'Actions for Two' }).click();
  await page.getByRole('button', { name: '← Move left' }).click();
  const headings = page.locator('.list h2');
  await expect(headings).toHaveText(['Two', 'One']);
  await column(page, 'One').getByRole('button', { name: 'One', exact: true }).click();
  await page.getByLabel('list name', { exact: true }).fill('Uno');
  await page.getByLabel('list name', { exact: true }).press('Enter');
  await expect(headings).toHaveText(['Two', 'Uno']);
  page.once('dialog', (confirm) => confirm.accept());
  await page.getByRole('button', { name: 'Actions for Two' }).click();
  await page.getByRole('button', { name: 'Delete list' }).click();
  await expect(headings).toHaveText(['Uno']);

  await page.getByRole('button', { name: 'Work' }).click();
  await page.getByLabel('board name').fill('Home');
  await page.getByLabel('board name').press('Enter');
  await page.getByRole('link', { name: 'Taskboard' }).click();
  await page.getByRole('link', { name: 'Home' }).click();
  page.once('dialog', (confirm) => confirm.accept());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('an invited member sees the board until removed', async ({ page, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL })).newPage();
  const email = await signUp(other, 'Grace');
  await signUp(page, 'Ada');
  await makeBoard(page, { 'To do': ['Shared'] });

  await page.getByRole('button', { name: /Members/ }).click();
  const members = page.getByRole('dialog', { name: 'Members' });
  await members.getByLabel('Email to invite').fill('nobody@example.com');
  await members.getByRole('button', { name: 'Invite' }).click();
  await expect(members.getByRole('alert')).toHaveText('No one has signed up with that email');
  await members.getByLabel('Email to invite').fill(email);
  await members.getByRole('button', { name: 'Invite' }).click();
  await expect(members.getByText('Grace')).toBeVisible();

  await other.reload();
  await other.getByRole('link', { name: 'Work' }).click();
  await expect(other.getByRole('button', { name: 'Shared' })).toBeVisible();
  await expect(other.getByRole('button', { name: 'Delete board' })).toHaveCount(0);

  page.once('dialog', (confirm) => confirm.accept());
  await members.getByRole('button', { name: 'Remove' }).click();
  await expect(members.getByText('Grace')).toHaveCount(0);
  await other.reload();
  await expect(other.getByText('you are not a member of it')).toBeVisible();
  await other.context().close();
});

test('log out and log in again', async ({ page }) => {
  const email = await signUp(page, 'Ada');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
  await page.getByLabel('Password').fill('long enough');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a card is moved with the keyboard, and Enter opens it', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'no keyboard on the phone');
  await signUp(page, 'Ada');
  await makeBoard(page, { 'To do': ['First', 'Second'] });
  const first = page.getByRole('button', { name: 'First', exact: true });
  await first.focus();
  await page.keyboard.press('Space');
  // The drag starts to listen for arrow keys only after a tick.
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  const saved = moved(page);
  await page.keyboard.press('Space');
  await saved;
  await expect(titles(page, 'To do')).toHaveText(['Second', 'First']);
  await first.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Card' })).toBeVisible();
});
