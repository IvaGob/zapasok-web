import { setupServer } from 'msw/node';

export const server = setupServer();

// Each Node HTTP client has its own synthetic cookie jar. Fetch in Node has none.
export function createMockBrowser(origin, initialCookies = {}) {
  const cookies = new Map(Object.entries(initialCookies));

  async function transport(input, init) {
    const request = new globalThis.Request(
      new globalThis.URL(input, origin),
      init,
    );
    if (
      request.credentials === 'include' &&
      new globalThis.URL(request.url).origin === origin
    ) {
      const header = [...cookies]
        .map(([name, value]) => `${name}=${value}`)
        .join('; ');
      if (header) request.headers.set('Cookie', header);
    }

    const response = await globalThis.fetch(request);
    if (
      request.credentials === 'include' &&
      new globalThis.URL(request.url).origin === origin
    ) {
      for (const header of response.headers.getSetCookie()) {
        const [pair, ...attributes] = header.split(';');
        const separator = pair.indexOf('=');
        const name = pair.slice(0, separator);
        if (
          attributes.some(
            (attribute) => attribute.trim().toLowerCase() === 'max-age=0',
          )
        ) {
          cookies.delete(name);
        } else {
          cookies.set(name, pair.slice(separator + 1));
        }
      }
    }
    return response;
  }

  return {
    fetch: transport,
    snapshotCookies: () => Object.fromEntries(cookies),
  };
}
