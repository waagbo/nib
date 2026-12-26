import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import {
  answerNextQuestion,
  card,
  cardsIn,
  drag,
  list,
  member,
  members,
  moveByDrag,
  newEmail,
  openBoard,
  otherUser,
  post,
} from './helpers.js';

const down = (route: Route) => route.fulfill({ status: 503, json: { error: 'The database cannot be reached.' } });

async function invite(page: Page, email: string) {
  await page.getByLabel('Email of the new member').fill(email);
  await page.getByRole('button', { name: 'Add member' }).click();
}

/** Ada's board, shared with Grace, open in both browsers. */
async function sharedBoard(page: Page, browser: Browser, lists: Record<string, string[]> = {}) {
  const board = await openBoard(page, lists);
  const grace = await otherUser(browser);
  await post(page, `/api/boards/${board.id}/members`, { email: grace.email });
  await page.reload();
  await grace.page.goto(`/boards/${board.id}`);
  await expect(member(grace.page, 'Grace')).toBeVisible();
  return { ...board, grace };
}

test('the owner adds a member, who finds the board and works on it', async ({ page, browser }) => {
  const { email } = await openBoard(page, { 'To do': ['alpha'], Done: [] });
  const grace = await otherUser(browser);
  await grace.page.goto('/');
  await expect(grace.page.getByText('No boards yet')).toBeVisible();

  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await invite(page, grace.email.toUpperCase());
  await expect(member(page, 'Grace')).toContainText(grace.email);
  await expect(member(page, 'Ada')).toContainText(email);
  await expect(member(page, 'Ada')).toContainText('Owner');
  await expect(page.getByLabel('Email of the new member')).toHaveValue('');

  await grace.page.reload();
  await grace.page.getByRole('link', { name: 'Work' }).click();
  await expect(members(grace.page).getByRole('listitem')).toHaveCount(2);
  await moveByDrag(grace.page, card(grace.page, 'alpha'), list(grace.page, 'Done'));
  await page.reload();
  await expect(cardsIn(page, 'Done')).toHaveText(['alpha']);
  await grace.close();
});

test('only the owner is offered to add and remove, and only the others to leave', async ({ page, browser }) => {
  const { grace } = await sharedBoard(page, browser);
  await expect(page.getByLabel('Email of the new member')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Grace' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Ada' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Leave board' })).toHaveCount(0);
  await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeVisible();
  await expect(grace.page.getByLabel('Email of the new member')).toHaveCount(0);
  await expect(grace.page.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await grace.close();
});

test('the owner is asked before a member is removed', async ({ page, browser }) => {
  const { grace } = await sharedBoard(page, browser);

  let question = answerNextQuestion(page, 'no');
  await page.getByRole('button', { name: 'Remove Grace' }).click();
  expect(await question).toContain(`Remove Grace (${grace.email})`);
  await page.reload();
  await expect(member(page, 'Grace')).toBeVisible();

  question = answerNextQuestion(page, 'yes');
  await page.getByRole('button', { name: 'Remove Grace' }).click();
  await question;
  await expect(member(page, 'Grace')).toHaveCount(0);
  await page.reload();
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await grace.close();
});

test('a member is asked before leaving, and then lands on My boards', async ({ page, browser }) => {
  const { grace } = await sharedBoard(page, browser);

  let question = answerNextQuestion(grace.page, 'no');
  await grace.page.getByRole('button', { name: 'Leave board' }).click();
  expect(await question).toContain('Leave the board “Work”?');
  await grace.page.reload();
  await expect(member(grace.page, 'Grace')).toBeVisible();

  question = answerNextQuestion(grace.page, 'yes');
  await grace.page.getByRole('button', { name: 'Leave board' }).click();
  await question;
  await expect(grace.page.getByText('No boards yet')).toBeVisible();
  await expect(grace.page).toHaveURL('/');
  await expect(grace.page.getByRole('alert')).toHaveCount(0);
  await expect(grace.page.getByText('no longer have access')).toHaveCount(0);
  await grace.close();
});

test.describe('a user who is removed while on the board is told and sent to My boards', () => {
  const actions: Record<string, (page: Page) => Promise<void>> = {
    'adding a card': async (page) => {
      await list(page, 'To do').getByLabel('New card').fill('Write');
      await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    },
    'adding a list': async (page) => {
      await page.getByLabel('New list').fill('Doing');
      await page.getByRole('button', { name: 'Add list' }).click();
    },
    'moving a card': (page) => drag(page, card(page, 'alpha'), list(page, 'Done')),
    leaving: async (page) => {
      const question = answerNextQuestion(page, 'yes');
      await page.getByRole('button', { name: 'Leave board' }).click();
      await question;
    },
  };
  for (const [name, act] of Object.entries(actions)) {
    test(`when ${name}`, async ({ page, browser }) => {
      const { grace } = await sharedBoard(page, browser, { 'To do': ['alpha'], Done: [] });
      const question = answerNextQuestion(page, 'yes');
      await page.getByRole('button', { name: 'Remove Grace' }).click();
      await question;
      await expect(member(page, 'Grace')).toHaveCount(0);

      await act(grace.page);
      await expect(grace.page.getByText('You no longer have access to the board “Work”.')).toBeVisible();
      await expect(grace.page).toHaveURL('/');
      await expect(grace.page.getByText('No boards yet')).toBeVisible();

      // The message belongs to this one visit.
      await grace.page.getByLabel('New board').fill('Mine');
      await grace.page.getByRole('button', { name: 'Create board' }).click();
      await grace.page.getByRole('link', { name: 'Mine' }).click();
      await grace.page.getByRole('link', { name: 'My boards' }).click();
      await expect(grace.page.getByRole('link', { name: 'Mine' })).toBeVisible();
      await expect(grace.page.getByText('no longer have access')).toHaveCount(0);
      await grace.close();
    });
  }
});

test.describe('a change of members that fails', () => {
  test('keeps the typed email and says why', async ({ page, browser }) => {
    const { grace, email } = await sharedBoard(page, browser);
    const field = page.getByLabel('Email of the new member');
    for (const [typed, message] of [
      [newEmail(), 'Nobody has signed up with that email'],
      [email, 'That user is already a member'],
    ] as const) {
      await invite(page, typed);
      await expect(members(page).getByRole('alert')).toContainText(message);
      await expect(field).toHaveValue(typed);
    }
    await page.route('**/api/boards/*/members', down);
    await invite(page, 'linus@example.test');
    await expect(members(page).getByRole('alert')).toContainText('The database cannot be reached.');
    await expect(field).toHaveValue('linus@example.test');
    await page.route('**/api/boards/*/members', (route) => route.abort());
    await invite(page, 'linus@example.test');
    await expect(members(page).getByRole('alert')).toContainText('The server cannot be reached.');
    await expect(field).toHaveValue('linus@example.test');
    await grace.close();
  });

  test('to remove says that the outcome is not known', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    await page.route('**/api/boards/*/members/*', down);
    const question = answerNextQuestion(page, 'yes');
    await page.getByRole('button', { name: 'Remove Grace' }).click();
    await question;
    await expect(page.getByRole('alert')).toContainText('It is not known whether Grace was removed from the board “Work”. The database cannot be reached.');
    await expect(member(page, 'Grace')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Grace' })).toBeEnabled();
    await grace.close();
  });

  test('to remove someone who has left shows an error and reloads the board', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    const left = answerNextQuestion(grace.page, 'yes');
    await grace.page.getByRole('button', { name: 'Leave board' }).click();
    await left;
    await expect(grace.page.getByText('No boards yet')).toBeVisible();

    const question = answerNextQuestion(page, 'yes');
    await page.getByRole('button', { name: 'Remove Grace' }).click();
    await question;
    await expect(page.getByRole('alert')).toContainText('Grace was not removed from the board “Work”.');
    await expect(member(page, 'Grace')).toHaveCount(0);
    await grace.close();
  });

  test('to leave says that the outcome is not known', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    await grace.page.route('**/api/boards/*/members/*', down);
    const question = answerNextQuestion(grace.page, 'yes');
    await grace.page.getByRole('button', { name: 'Leave board' }).click();
    await question;
    await expect(grace.page.getByRole('alert')).toContainText('It is not known whether you left the board “Work”. The database cannot be reached.');
    await expect(member(grace.page, 'Grace')).toBeVisible();
    await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeEnabled();
    await grace.close();
  });
});

const MEMBER = '**/api/boards/*/members/*';

/** The server handles the request, and its answer is lost on the way back. */
const loseAnswer = async (route: Route) => {
  await route.fetch();
  await route.abort();
};

async function removeGrace(page: Page) {
  const question = answerNextQuestion(page, 'yes');
  await page.getByRole('button', { name: 'Remove Grace' }).click();
  await question;
}

async function leave(page: Page) {
  const question = answerNextQuestion(page, 'yes');
  await page.getByRole('button', { name: 'Leave board' }).click();
  await question;
}

/** Holds the requests that end a membership until `release` is called, which then lets `handle` answer them. */
async function holdBack(page: Page, handle: (route: Route) => Promise<void> = (route) => route.continue()) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(MEMBER, async (route) => {
    await released;
    await handle(route);
  });
  return release;
}

test('a removed member is gone from the board even when it cannot be reloaded', async ({ page, browser }) => {
  const { grace } = await sharedBoard(page, browser);
  await page.route('**/api/boards/*', down);
  await removeGrace(page);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(member(page, 'Grace')).toHaveCount(0);
  await grace.close();
});

test.describe('a change of members whose answer is lost', () => {
  test('after removing says that the outcome is not known, and shows what the server has', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    await page.route(MEMBER, loseAnswer);
    await removeGrace(page);
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether Grace was removed from the board “Work”. The server cannot be reached.',
    );
    await expect(member(page, 'Grace')).toHaveCount(0);
    await grace.close();
  });

  test('after leaving ends on My boards', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    await grace.page.route(MEMBER, loseAnswer);
    await leave(grace.page);
    await expect(grace.page.getByText('You no longer have access to the board “Work”.')).toBeVisible();
    await expect(grace.page.getByText('No boards yet')).toBeVisible();
    await grace.close();
  });

  test('after adding claims no failure, keeps the email and shows the member', async ({ page }) => {
    await openBoard(page, {});
    const grace = await page.context().browser()!.newContext();
    const email = newEmail();
    await grace.request.post(new URL('/api/signup', page.url()).href, {
      data: { name: 'Grace', email, password: 'correct horse' },
    });
    await page.route('**/api/boards/*/members', loseAnswer);
    await invite(page, email);
    await expect(members(page).getByRole('alert')).toHaveText('The server cannot be reached.');
    await expect(page.getByLabel('Email of the new member')).toHaveValue(email);
    await expect(member(page, 'Grace')).toBeVisible();
    await grace.close();
  });
});

test.describe('a change of members that gets no answer for 10 seconds', () => {
  const never = () => new Promise<void>(() => {});

  test('to remove keeps the button off until then', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    await page.route(MEMBER, never);
    await removeGrace(page);
    await expect(page.getByRole('button', { name: 'Remove Grace' })).toBeDisabled();
    await expect(page.getByRole('alert')).toContainText(
      'It is not known whether Grace was removed from the board “Work”. The server did not answer in time.',
      { timeout: 15_000 },
    );
    await expect(page.getByRole('button', { name: 'Remove Grace' })).toBeEnabled();
    await grace.close();
  });

  test('to leave keeps the button off until then', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    await grace.page.route(MEMBER, never);
    await leave(grace.page);
    await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeDisabled();
    await expect(grace.page.getByRole('alert')).toContainText(
      'It is not known whether you left the board “Work”. The server did not answer in time.',
      { timeout: 15_000 },
    );
    await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeEnabled();
    await grace.close();
  });
});

test.describe('a user who goes elsewhere while a change of members is running', () => {
  /** Grace starts to leave, then opens a board of their own. */
  async function leaveAndGoElsewhere(page: Page, browser: Browser, handle?: (route: Route) => Promise<void>) {
    const { grace } = await sharedBoard(page, browser);
    await post(grace.page, '/api/boards', { name: 'Mine' });
    const release = await holdBack(grace.page, handle);
    await leave(grace.page);
    await grace.page.getByRole('link', { name: 'My boards' }).click();
    await grace.page.getByRole('link', { name: 'Mine' }).click();
    await expect(grace.page.getByRole('heading', { name: 'Mine' })).toBeVisible();
    return { grace, release };
  }

  test('stays there, and hears that they have left', async ({ page, browser }) => {
    const { grace, release } = await leaveAndGoElsewhere(page, browser);
    release();
    await expect(grace.page.getByRole('alert')).toHaveText('You have left the board “Work”.');
    await expect(grace.page.getByRole('heading', { name: 'Mine' })).toBeVisible();
    // The message belongs to the screen it appeared on.
    await grace.page.getByRole('link', { name: 'My boards' }).click();
    await expect(grace.page.getByRole('link', { name: 'Mine' })).toBeVisible();
    await expect(grace.page.getByText('You have left')).toHaveCount(0);
    await grace.close();
  });

  test('stays there, and hears of a failure', async ({ page, browser }) => {
    const { grace, release } = await leaveAndGoElsewhere(page, browser, down);
    release();
    await expect(grace.page.getByRole('alert')).toHaveText(
      'It is not known whether you left the board “Work”. The database cannot be reached.',
    );
    await expect(grace.page.getByRole('heading', { name: 'Mine' })).toBeVisible();
    await grace.close();
  });

  test('to My boards no longer sees the board there once they have left', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    const release = await holdBack(grace.page);
    await leave(grace.page);
    await grace.page.getByRole('link', { name: 'My boards' }).click();
    await expect(grace.page.getByRole('link', { name: 'Work' })).toBeVisible();
    release();
    await expect(grace.page.getByRole('alert')).toHaveText('You have left the board “Work”.');
    await expect(grace.page.getByRole('link', { name: 'Work' })).toHaveCount(0);
    await grace.close();
  });

  test('hears of a member who was not removed', async ({ page, browser }) => {
    const { grace } = await sharedBoard(page, browser);
    const release = await holdBack(page, (route) => route.fulfill({ status: 404, json: { error: 'Not found' } }));
    await removeGrace(page);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByRole('link', { name: 'Work' })).toBeVisible();
    release();
    await expect(page.getByRole('alert')).toHaveText('Grace was not removed from the board “Work”. Not found');
    await grace.close();
  });
});
