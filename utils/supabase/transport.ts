export function backendFetch(supabaseUrl: string): typeof fetch {
  const base = new URL(supabaseUrl.replace(/\/+$/, '') + '/');
  const services = [
    ['auth/v1/', process.env.GALLERY_INTERNAL_AUTH_URL],
    ['rest/v1/', process.env.GALLERY_INTERNAL_REST_URL],
    ['storage/v1/', process.env.GALLERY_INTERNAL_STORAGE_URL],
  ].flatMap(([prefix, target]) => target
    ? [{ prefix: base.pathname + prefix, target: target.replace(/\/+$/, '') }]
    : []);

  return (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const url = new URL(request?.url ?? String(input));
    const service = url.origin === base.origin ? services.find(route => url.pathname.startsWith(route.prefix)) : undefined;
    if (!service) return fetch(input, init);
    const destination = service.target + '/' + url.pathname.slice(service.prefix.length) + url.search;
    return fetch(request ? new Request(destination, request) : destination, { ...init, cache: 'no-store' });
  };
}
