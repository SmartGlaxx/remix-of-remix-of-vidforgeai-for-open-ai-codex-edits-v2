// Saving finished work must survive a blip. A save is a merge, so repeating it is
// safe; a lost lease or a rejected request is final and is never repeated.
export async function retrySave(send, { wait, attempts = 4 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await send(); }
    catch (error) {
      const transient = !error?.status || error.status === 429 || error.status >= 500;
      if (!transient || attempt >= attempts) throw error;
      await wait(500 * 2 ** (attempt - 1));
    }
  }
}

// A clip that reached storage just before an interruption is finished work:
// reuse it instead of rendering the scene again. Anything unreadable is rendered anew.
export async function reuseStoredClip(path, { download, keep, check }) {
  const found = await download(path).catch(error => ({ error }));
  if (!found || found.error || !found.data) return false;
  try {
    await keep(found.data);
    await check();
    return true;
  } catch { return false; }
}
