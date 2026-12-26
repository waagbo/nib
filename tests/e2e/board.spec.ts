import {
  account,
  addCard,
  addList,
  card,
  centre,
  createBoard,
  drag,
  expect,
  lift,
  list,
  newPerson,
  signUp,
  test,
  titles,
} from './fixtures.ts';

const moved = (response: { url(): string }) => response.url().endsWith('/move');

test('a card dragged to another list is there after a reload', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addList(page, 'Done');
  await addCard(page, 'To do', 'Write the story');

  const empty = (await list(page, 'Done').boundingBox())!;
  const saved = page.waitForResponse(moved);
  await drag(page, 'Write the story', { x: empty.x + empty.width / 2, y: empty.y + 60 });
  await saved;
  await page.reload();

  await expect(titles(page, 'Done')).toHaveText(['Write the story']);
  await expect(titles(page, 'To do')).toHaveCount(0);
});

test('cards keep the order they are dragged into, by mouse and by keyboard', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  for (const title of ['One', 'Two', 'Three']) await addCard(page, 'To do', title);

  let saved = page.waitForResponse(moved);
  await drag(page, 'Three', await centre(page, 'One'));
  await saved;
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Three', 'One', 'Two']);

  saved = page.waitForResponse(moved);
  await lift(page, 'Three');
  const spoken = page.locator('[id^="DndLiveRegion"]');
  await page.keyboard.press('ArrowDown');
  await expect(spoken).toContainText(/card-(\d+) was moved over droppable area card-(?!\1\.)/);
  await page.keyboard.press('Space');
  await saved;
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['One', 'Three', 'Two']);
});

test('a card dropped below the last card of its own list goes last', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  for (const title of ['Alpha', 'Beta', 'Gamma']) await addCard(page, 'To do', title);

  const last = (await card(page, 'Gamma').boundingBox())!;
  const saved = page.waitForResponse(moved);
  await drag(page, 'Alpha', { x: last.x + last.width / 2, y: last.y + last.height + 20 });
  await saved;
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Beta', 'Gamma', 'Alpha']);
});

for (const filled of [false, true]) {
  test(`the arrow keys take a card to ${filled ? 'a filled' : 'an empty'} list and back`, async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    await addList(page, 'Done');
    for (const title of ['Alpha', 'Beta']) await addCard(page, 'To do', title);
    if (filled) await addCard(page, 'Done', 'Gamma');
    const there = filled ? ['Alpha', 'Gamma'] : ['Alpha'];

    for (const [key, todo, done] of [
      ['ArrowRight', ['Beta'], there],
      ['ArrowLeft', ['Alpha', 'Beta'], filled ? ['Gamma'] : []],
    ] as const) {
      await lift(page, 'Alpha');
      await page.keyboard.press(key);
      await expect(titles(page, 'Done')).toHaveText([...done]);
      const saved = page.waitForResponse(moved);
      await page.keyboard.press('Space');
      await saved;
      await page.reload();
      await expect(titles(page, 'To do')).toHaveText([...todo]);
      await expect(titles(page, 'Done')).toHaveText([...done]);
    }
  });
}

test('keeps what is typed while a card is being added', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/lists/*/cards', async (route) => {
    await held;
    await route.continue();
  });

  const field = page.getByLabel('New card in To do');
  await field.fill('First');
  await field.press('Enter');
  await field.pressSequentially('Second');
  release();
  await expect(card(page, 'First')).toBeVisible();
  await expect(field).toHaveValue('Second');
});

test('a card that is being saved stays open until it is', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Slow');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/cards/*', async (route) => {
    await held;
    await route.continue();
  });
  const questions: string[] = [];
  page.on('dialog', (question) => {
    questions.push(question.message());
    void question.accept();
  });

  await card(page, 'Slow').click();
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await dialog.getByLabel('Description').fill('Text');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  expect(questions).toEqual([]);
  release();
  await expect(dialog).toBeHidden();
});

test('a card dropped between two others goes there', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  for (const title of ['Alpha', 'Beta', 'Gamma']) await addCard(page, 'To do', title);

  const beta = (await card(page, 'Beta').boundingBox())!;
  const gamma = (await card(page, 'Gamma').boundingBox())!;
  const gap = (beta.y + beta.height + gamma.y) / 2;
  const saved = page.waitForResponse(moved);
  // Straight from above, so the pointer comes to rest between the two.
  await drag(page, 'Alpha', { x: gamma.x + gamma.width / 2, y: gap });
  await saved;
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Beta', 'Gamma', 'Alpha']);
});

test('a card shows its title, due date and person, and saves what changed', async ({ page }) => {
  const who = await signUp(page, account('Grace'));
  await createBoard(page);
  await addList(page, 'Done');
  await addCard(page, 'Done', 'Report');

  await card(page, 'Report').press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await dialog.getByLabel('Description').fill('All of it');
  await dialog.getByLabel('Due date').fill('2020-01-31');
  await dialog.getByLabel('Assigned to').selectOption({ label: who.name });
  const patch = page.waitForRequest((request) => request.method() === 'PATCH');
  await dialog.getByRole('button', { name: 'Save' }).click();
  expect(Object.keys((await patch).postDataJSON()).sort()).toEqual(['assigneeId', 'description', 'dueDate']);

  // Overdue even in a list called "Done".
  await expect(card(page, 'Report')).toContainText('Overdue');
  await expect(card(page, 'Report')).toContainText('Grace');
  await page.reload();
  await card(page, 'Report').click();
  await expect(dialog.getByLabel('Description')).toHaveValue('All of it');
  await expect(dialog.getByLabel('Due date')).toHaveValue('2020-01-31');
});

test('a card due today is not overdue', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-05-10T23:30:00'));
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Soon');
  await card(page, 'Soon').click();
  await page.getByLabel('Due date').fill('2030-05-10');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(card(page, 'Soon')).toContainText('Due ');
  await expect(card(page, 'Soon')).not.toContainText('Overdue');

  await page.clock.setFixedTime(new Date('2030-05-11T00:30:00'));
  await page.reload();
  await expect(card(page, 'Soon')).toContainText('Overdue');
});

test('asks before throwing away unsaved text', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Draft');
  await card(page, 'Draft').click();
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await dialog.getByLabel('Description').fill('Not saved yet');

  const questions: string[] = [];
  let answer = false;
  page.on('dialog', (question) => {
    questions.push(question.type());
    void (answer ? question.accept() : question.dismiss());
  });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect.poll(() => questions.length).toBe(4);
  await expect(dialog.getByLabel('Description')).toHaveValue('Not saved yet');
  await expect(page).toHaveURL(/\/boards\/\d+$/);

  answer = true;
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await card(page, 'Draft').click();
  await expect(dialog.getByLabel('Description')).toHaveValue('');
  // Nothing to lose, nothing to ask.
  questions.length = 0;
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(questions).toEqual([]);
});

test('unsaved text survives an expired login', async ({ page, context }) => {
  const who = await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Keep me');
  await card(page, 'Keep me').click();
  await page.getByLabel('Description').fill('Long and careful text');

  await context.clearCookies();
  await page.getByRole('button', { name: 'Save' }).click();
  const login = page.getByRole('dialog', { name: 'Log in again' });
  await expect(login).toBeVisible();
  // The dialog says it. No other message is needed.
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('notice')).toBeEmpty();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(login).toBeVisible();
  await login.getByLabel('Password').fill(who.password);
  await login.getByRole('button', { name: 'Log in' }).click();

  await expect(login).toBeHidden();
  await expect(page.getByLabel('Description')).toHaveValue('Long and careful text');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.reload();
  await card(page, 'Keep me').click();
  await expect(page.getByLabel('Description')).toHaveValue('Long and careful text');
});

test('lists are renamed, moved and deleted after asking', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'A');
  await addList(page, 'B');
  const headings = page.getByTestId('board').getByRole('heading');

  await page.getByRole('button', { name: 'Move left: B' }).click();
  await expect(headings).toHaveText(['B', 'A']);
  await page.getByRole('button', { name: 'Move right: B' }).click();
  await expect(headings).toHaveText(['A', 'B']);

  await page.getByRole('button', { name: 'List name: A' }).click();
  await page.getByRole('textbox', { name: 'List name' }).fill('Ideas');
  await page.keyboard.press('Enter');
  await page.reload();
  await expect(headings).toHaveText(['Ideas', 'B']);

  page.once('dialog', (question) => question.dismiss());
  await page.getByRole('button', { name: 'Delete list: B' }).click();
  await expect(headings).toHaveText(['Ideas', 'B']);
  page.once('dialog', (question) => question.accept());
  await page.getByRole('button', { name: 'Delete list: B' }).click();
  await expect(headings).toHaveText(['Ideas']);

  page.once('dialog', (question) => question.accept());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a member is invited, works on the board, and leaves', async ({ page, browser }) => {
  await signUp(page, account('Owner'));
  await createBoard(page, 'Shared');
  await addList(page, 'To do');
  const friend = await newPerson(browser, 'Friend');

  await page.getByRole('button', { name: 'Members (1)' }).click();
  await page.getByLabel('Email of the person to invite').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByTestId('notice')).toContainText('No account uses that email');
  await page.getByLabel('Email of the person to invite').fill(friend.who.email);
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByRole('dialog').getByText(friend.who.email)).toBeVisible();

  const other = friend.page;
  await other.reload();
  await other.getByRole('link', { name: 'Shared' }).click();
  await addCard(other, 'To do', 'From a friend');
  await expect(other.getByRole('button', { name: 'Delete board' })).toHaveCount(0);
  await other.getByRole('button', { name: 'Members (2)' }).click();
  other.once('dialog', (question) => question.accept());
  await other.getByRole('button', { name: 'Leave board' }).click();
  await expect(other.getByTestId('notice')).toContainText('You left "Shared"');
  await expect(other.getByText('You have no boards yet')).toBeVisible();
  await friend.context.close();
});

test('says when someone else has deleted it, and reloads', async ({ page, context }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Going');
  const second = await context.newPage();
  await second.goto(page.url());

  await card(page, 'Going').click();
  await page.getByLabel('Title').fill('Changed');
  await card(second, 'Going').click();
  second.once('dialog', (question) => question.accept());
  await second.getByRole('button', { name: 'Delete card' }).click();
  await expect(card(second, 'Going')).toHaveCount(0);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('notice')).toContainText('already deleted by someone else');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(card(page, 'Going')).toHaveCount(0);

  // The whole board, while text is unsaved: there is nothing to ask about.
  await addCard(page, 'To do', 'Last');
  await card(page, 'Last').click();
  await page.getByLabel('Title').fill('Changed');
  await second.reload();
  second.once('dialog', (question) => question.accept());
  await second.getByRole('button', { name: 'Delete board' }).click();
  await expect(second.getByText('You have no boards yet')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('notice')).toContainText('has been deleted');
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('logs out and in again', async ({ page }) => {
  const who = await signUp(page);
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Email').fill(who.email.toUpperCase());
  await page.getByLabel('Password').fill('wrong password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('offers to try again when the board cannot be loaded', async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await page.route('**/api/boards/*', (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('notice')).toContainText('Cannot reach the server');
  await page.unroute('**/api/boards/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Board name: Work' })).toBeVisible();
});
