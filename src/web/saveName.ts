import type { PatchListBody, RenameBoardBody } from '../shared/api';
import { api, ApiError } from './api';

/**
 * Saves a new name of a board or a list, shows it, and loads the board again.
 * Loads it also when the thing is gone, so that the screen does not keep it.
 */
export async function saveName(
  path: string,
  body: RenameBoardBody | PatchListBody,
  show: () => void,
  load: () => Promise<void>,
) {
  try {
    await api('PATCH', path, body);
  } catch (e) {
    // A failed load must not hide the reason.
    if (e instanceof ApiError && e.status === 404) await load().catch(() => {});
    throw e;
  }
  // The load does not show while a card move waits, so show the name now.
  show();
  await load();
}
