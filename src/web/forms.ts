import type { FormEvent } from 'react';
import { RequestFailed } from './api.js';
import { Store, storesByKey, useStore } from './store.js';

interface FormState {
  values: Record<string, string>;
  saving: boolean;
  error: string;
}

const forms = storesByKey(() => new Store<FormState>({ values: {}, saving: false, error: '' }));

export const hasUnsavedText = () =>
  forms.all().some((form) => form.get().saving || Object.values(form.get().values).some((value) => value !== ''));

/**
 * A form whose text is kept until it is saved: through failures, through typing during a save,
 * and through leaving the screen.
 */
export function useForm(key: string, save: (values: Record<string, string>) => Promise<unknown>) {
  const form = forms.get(key);
  const state = useStore(form);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.get().saving) return;
    const sent = form.get().values;
    form.set({ saving: true, error: '' });
    try {
      await save(sent);
      // Clear what was saved, and keep what was typed since.
      const values = Object.fromEntries(
        Object.entries(form.get().values).map(([name, value]) => [name, value === sent[name] ? '' : value]),
      );
      form.set({ saving: false, values });
    } catch (error) {
      const message = error instanceof RequestFailed ? error.message : 'Something went wrong.';
      form.set({ saving: false, error: message });
    }
  }

  const input = (name: string) => ({
    name,
    value: state.values[name] ?? '',
    onChange: (event: { target: { value: string } }) =>
      form.set({ values: { ...form.get().values, [name]: event.target.value } }),
  });

  return { ...state, submit, input };
}
