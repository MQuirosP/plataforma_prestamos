const BACKEND_ORIGIN = 'https://plataforma-prestamos-g2nw.onrender.com';

interface PagesContext {
  request: Request;
}

/**
 * Cloudflare Pages Function reverse proxy for `/api/*`.
 * Routes all API traffic through the same origin (`loans-cat.pages.dev`) so
 * `HttpOnly` refresh cookies are first-party and never blocked by browsers.
 */
export async function onRequest(context: PagesContext): Promise<Response> {
  const { request } = context;
  const incomingUrl = new URL(request.url);
  const targetUrl = `${BACKEND_ORIGIN}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('cf-connecting-ip');
  headers.delete('cf-ipcountry');
  headers.delete('cf-ray');
  headers.delete('cf-visitor');

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  const backendResponse = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: 'manual',
  });

  return new Response(backendResponse.body, {
    status: backendResponse.status,
    statusText: backendResponse.statusText,
    headers: backendResponse.headers,
  });
}
