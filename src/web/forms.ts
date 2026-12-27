import type { FormEvent } from 'react';
import { RequestFailed } from './api.js';
import { Store, storesByKey, useStore } from './store.js';

interface FormState {
  values: Record<string, string>;
  saving: boolean;
  error: string;
  /** The id sent with these values, kept until they are saved, so that a retry says the same. */
  attempt?: { id: string; values: Record<string, string> };
}

class Form extends Store<FormState> {
  /** The user can no longer get to this form, to read its text or clear it. */
  outOfReach = () => false;
}

export const forms = storesByKey(() => new Form({ values: {}, saving: false, error: '' }));

/** The keys of the forms on a board, under which their text is kept. */
export const formKeys = {
  newList: (boardId: string) => `new-list:${boardId}`,
  invite: (boardId: string) => `invite:${boardId}`,
  newCard: (listId: string) => `new-card:${listId}`,
};

/** A random UUID. `crypto.randomUUID` exists only on HTTPS and localhost. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const sameValues = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys({ ...a, ...b }).every((name) => a[name] === b[name]);

/** Text the user would miss. What is out of reach is kept, but nobody is asked about it. */
export const hasUnsavedText = () =>
  forms
    .all()
    .some(
      (form) =>
        !form.outOfReach() && (form.get().saving || Object.values(form.get().values).some((value) => value !== '')),
    );

/**
 * A form whose text is kept until it is saved: through failures, through typing during a save,
 * and through leaving the screen.
 */
export function useForm(
  key: string,
  save: (values: Record<string, string>, id: string) => Promise<unknown>,
  outOfReach = () => false,
) {
  const form = forms.get(key);
  form.outOfReach = outOfReach;
  const state = useStore(form);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.get().saving) return;
    const { values: sent, attempt } = form.get();
    const id = attempt && sameValues(attempt.values, sent) ? attempt.id : newId();
    form.set({ saving: true, error: '', attempt: { id, values: sent } });
    try {
      await save(sent, id);
      // Clear what was saved, and keep what was typed since.
      const values = Object.fromEntries(
        Object.entries(form.get().values).map(([name, value]) => [name, value === sent[name] ? '' : value]),
      );
      form.set({ saving: false, values, attempt: undefined });
    } catch (error) {
      let message = 'Something went wrong.';
      // Said also when the login screen shows: this is read after logging in again.
      if (error instanceof RequestFailed) {
        message = error.needsLogin ? 'Not saved, because you were not logged in. Try again.' : error.message;
      }
      // The id belongs to something else, so the next try needs another.
      const taken = error instanceof RequestFailed && error.status === 409;
      form.set({ saving: false, error: message, ...(taken && { attempt: undefined }) });
    }
  }

  const input = (name: string) => ({
    name,
    value: state.values[name] ?? '',
    onChange: (event: { target: { value: string } }) => {
      const { value } = event.target;
      // Emptying a field gives up that text, so what is typed next is something new.
      const givenUp = value === '' && !form.get().saving;
      form.set({ values: { ...form.get().values, [name]: value }, ...(givenUp && { attempt: undefined }) });
    },
  });

  return { ...state, submit, input };
}
