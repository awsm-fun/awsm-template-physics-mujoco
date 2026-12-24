// Keeps and shows the builds that tools/cloud/preview.mjs uploads: a Cloudflare
// Worker in front of an R2 bucket. docs/cloud.md says how to put it online.
//
//   PUT /<project>/<id>/<file>   needs the password, PREVIEW_TOKEN
//   GET /<project>/<id>/<file>   for everybody who knows the address
//
// The password can add and replace previews: not list them, not delete them, and
// not touch anything outside this bucket.
const TYPES = {
  css: 'text/css', glb: 'model/gltf-binary', html: 'text/html; charset=utf-8', ico: 'image/x-icon', jpg: 'image/jpeg',
  js: 'text/javascript', json: 'application/json', mjs: 'text/javascript', mp3: 'audio/mpeg', ogg: 'audio/ogg', png: 'image/png',
  svg: 'image/svg+xml', toml: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', wasm: 'application/wasm', wav: 'audio/wav',
  webp: 'image/webp', woff2: 'font/woff2',
};
const HEADERS = {
  // Threads in wasm need the first two.
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
const say = (status, text) => new Response(`${text}\n`, { status, headers: { ...HEADERS, 'content-type': TYPES.txt } });

async function allowed(request, password) {
  if (!password) return false;
  // Hashes, so that the time this takes says nothing about the password.
  const hash = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const [given, wanted] = await Promise.all([hash(request.headers.get('authorization') ?? ''), hash(`Bearer ${password}`)]);
  return given.every((byte, i) => byte === wanted[i]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let key;
    try { key = decodeURIComponent(url.pathname.slice(1)); } catch { return say(400, 'This address is not valid.'); }
    if (/^[a-z0-9-]+\/[0-9a-f]{16}$/.test(key)) return Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 302);
    if (!/^[a-z0-9-]+\/[0-9a-f]{16}\//.test(key)) return say(404, 'There is no preview here.');
    if (key.endsWith('/')) key += 'index.html';
    const type = TYPES[key.split('.').pop().toLowerCase()] ?? 'application/octet-stream';

    if (request.method === 'PUT') {
      if (!(await allowed(request, env.PREVIEW_TOKEN))) return say(401, 'The password is missing or wrong.');
      // R2 has to know the size first. A proxy on the way may have dropped it.
      const body = request.headers.has('content-length') ? request.body : await request.arrayBuffer();
      await env.PREVIEWS.put(key, body, { httpMetadata: { contentType: type } });
      return say(201, 'Saved.');
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return say(405, 'Only GET, HEAD and PUT work here.');

    const file = await (request.method === 'HEAD' ? env.PREVIEWS.head(key) : env.PREVIEWS.get(key));
    if (!file) return say(404, 'There is no such file. Previews are deleted after a while.');
    // A preview never changes: the next one has another address.
    return new Response(file.body, { headers: { ...HEADERS, 'content-type': type, 'cache-control': 'private, max-age=86400', etag: file.httpEtag } });
  },
};
