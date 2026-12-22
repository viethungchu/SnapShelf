import { useEffect, useState } from 'react';

export interface HashRoute {
  path: string;
  query: URLSearchParams;
}

export function parseHash(hash = window.location.hash): HashRoute {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  return {
    path: pathPart || '/',
    query: new URLSearchParams(queryPart),
  };
}

export function navigate(path: string) {
  const target = `#${path.startsWith('/') ? path : `/${path}`}`;
  if (window.location.hash === target) return;
  window.location.hash = target;
}

export function useHashRoute(): HashRoute {
  const [route, setRoute] = useState<HashRoute>(() => parseHash());
  useEffect(() => {
    const onChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
