/** Unsaved form input; survives background re-renders and changing the page. */
export const drafts = new Map();
export const draft = (k, init) => { if (!drafts.has(k)) drafts.set(k, typeof init === 'function' ? init() : init); return drafts.get(k); };
