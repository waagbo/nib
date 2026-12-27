/**
 * Who is logged in, and what the tab remembers for them: typed text, what was read from the server
 * and moves on their way. It is kept when the session ends, for the same user to find again, and
 * forgotten on logout or when another user logs in.
 */
import type { User } from '../shared/api.js';
import { RequestFailed, newLogin, request, requestsFor, whenSessionEnds } from './api.js';
import { boardStores } from './boardStore.js';
import { forms } from './forms.js';
import { Resource, resources } from './resource.js';
import { navigate } from './router.js';
import { Store } from './store.js';

export const me = new Resource<User>('/api/me');

me.subscribe(() => requestsFor(me.get().data?.id));

export const session = new Store<{
  /** Which screen to show someone without a session. */
  entry: 'signup' | 'login';
  /** The session of the user in `me` has ended: nothing of theirs may show until they log in. */
  ended: boolean;
  loggingOut: boolean;
  logoutError: string;
}>({ entry: 'signup', ended: false, loggingOut: false, logoutError: '' });

whenSessionEnds(() => {
  // Without a user, there was no session to end. While logging out, it is meant to end.
  if (me.get().data && !session.get().loggingOut) session.set({ ended: true, entry: 'login', logoutError: '' });
});

function forgetEverything() {
  forms.clear();
  boardStores.all().forEach((board) => board.forget());
  boardStores.clear();
  resources.clear();
  navigate('/');
}

export function loggedIn(user: User) {
  newLogin();
  const before = me.get().data;
  if (before && before.id !== user.id) forgetEverything();
  forms.delete('signup');
  forms.delete('login');
  me.set({ data: user, loading: false, failure: undefined });
  session.set({ ended: false, entry: 'signup', logoutError: '' });
}

export async function logOut() {
  session.set({ loggingOut: true, logoutError: '' });
  try {
    await request('POST', '/api/logout');
  } catch (error) {
    const reason = (error as RequestFailed).message;
    session.set({ loggingOut: false, logoutError: `Could not log out. ${reason}` });
    return;
  }
  // Answers still on their way belong to the session that is gone.
  newLogin();
  forgetEverything();
  me.set({ data: undefined, loading: false, failure: new RequestFailed(401, 'You are not logged in.') });
  session.set({ loggingOut: false, ended: false, entry: 'login' });
}
