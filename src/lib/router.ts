import { useSyncExternalStore } from 'react';

// Tiny hash router: #/train, #/session/strength_a/2026-12-07, …
const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'today';

export function navigate(path: string, replace = false) {
  const url = `#/${path}`;
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo(0, 0);
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  window.addEventListener('popstate', cb);
  return () => {
    window.removeEventListener('hashchange', cb);
    window.removeEventListener('popstate', cb);
  };
}

export function useRoute(): string[] {
  const r = useSyncExternalStore(subscribe, read, () => 'today');
  return r.split('/');
}
