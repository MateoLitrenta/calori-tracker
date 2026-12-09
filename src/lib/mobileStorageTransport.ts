const bucketRules = {
  avatars: { maxBytes: 512 * 1024, mimeTypes: ['image/jpeg', 'image/webp'] },
  'meal-photos': { maxBytes: 1024 * 1024, mimeTypes: ['image/jpeg'] },
} as const;
type Bucket = keyof typeof bucketRules;
export type NativeStorageDownload = { maxBytes: number; mimeTypes: readonly string[] };

type NativeStorageRequest = {
  url: string;
  headers: Record<string, string>;
  data?: unknown;
  dataType?: 'formData';
  download?: NativeStorageDownload;
};

const invalidStorageRequest = () => new Error('Invalid native Supabase Storage request');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function storageOwner(authorization: string): string {
  const match = authorization.length <= 8192 ? /^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/i.exec(authorization) : null;
  if (match) {
    try {
      // The claim only narrows the local route. Supabase verifies the JWT and RLS.
      const { sub, role } = JSON.parse(atob(match[1].replaceAll('-', '+').replaceAll('_', '/')));
      if (role === 'authenticated' && typeof sub === 'string' && uuid.test(sub)) return sub;
    } catch { /* Invalid or non-user JWT. */ }
  }
  throw invalidStorageRequest();
}

function ownerPath(raw: string, bucket: Bucket, owner: string, encoded: boolean): string {
  if (raw.length > 1024) throw invalidStorageRequest();
  let parts: string[];
  try { parts = raw.split('/').map(part => encoded ? decodeURIComponent(part) : part); }
  catch { throw invalidStorageRequest(); }
  if (parts.length < 2 || parts[0] !== owner ||
      parts.some(part => !part || part === '.' || part === '..' || /[/\\%\p{Cc}\p{Cf}]/u.test(part))) {
    throw invalidStorageRequest();
  }
  const path = parts.join('/');
  if (bucket === 'avatars' && path !== owner + '/profile.jpg' && path !== owner + '/profile.webp') throw invalidStorageRequest();
  return path;
}

function encodeBytes(bytes: Uint8Array): string {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(text);
}

export async function prepareNativeStorageRequest(request: Request, url: URL, body: BodyInit | null | undefined): Promise<NativeStorageRequest> {
  const match = /^\/storage\/v1\/object(\/authenticated)?\/(avatars|meal-photos)(?:\/(.+))?$/.exec(url.pathname);
  if (!match || url.search) throw invalidStorageRequest();
  const [, authenticated, bucketName, rawPath] = match;
  const bucket = bucketName as Bucket;
  const rules = bucketRules[bucket];
  const authorization = request.headers.get('authorization') ?? '';
  const owner = storageOwner(authorization);
  const headers = { authorization, apikey: request.headers.get('apikey') ?? '' };

  if (request.method === 'DELETE' && !authenticated && bucket === 'avatars' && !rawPath) {
    if (typeof body !== 'string' || body.length > 512 ||
        !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) throw invalidStorageRequest();
    let data: { prefixes?: unknown } | null;
    try { data = JSON.parse(body); } catch { throw invalidStorageRequest(); }
    if (!data || Object.keys(data).length !== 1 || !Array.isArray(data.prefixes) ||
        data.prefixes.length !== 1 || typeof data.prefixes[0] !== 'string') throw invalidStorageRequest();
    ownerPath(data.prefixes[0], bucket, owner, false);
    return { url: url.href, headers: { ...headers, 'Content-Type': 'application/json' }, data };
  }

  if (!rawPath) throw invalidStorageRequest();
  const path = ownerPath(rawPath, bucket, owner, true);
  const canonicalPath = path.split('/').map(encodeURIComponent).join('/');
  if (request.method === 'GET') {
    return {
      url: url.origin + '/storage/v1/object/authenticated/' + bucket + '/' + canonicalPath,
      headers: { ...headers, 'Cache-Control': 'no-store' },
      download: rules,
    };
  }

  if (request.method !== 'POST' || authenticated || !(body instanceof FormData)) throw invalidStorageRequest();
  // The SDK wraps Blob uploads in a multipart body with a single unnamed file.
  const cacheControl = body.get('cacheControl');
  const file = body.get('');
  const upsert = request.headers.get('x-upsert');
  if ([...body.keys()].length !== 2 || typeof cacheControl !== 'string' || !/^\d{1,5}$/.test(cacheControl) ||
      !(file instanceof Blob) || file.size < 1 || file.size > rules.maxBytes ||
      !(rules.mimeTypes as readonly string[]).includes(file.type) ||
      (upsert !== 'false' && !(upsert === 'true' && bucket === 'avatars')) ||
      (bucket === 'avatars' && (path.endsWith('.webp') ? 'image/webp' : 'image/jpeg') !== file.type)) {
    throw invalidStorageRequest();
  }
  return {
    url: url.origin + '/storage/v1/object/' + bucket + '/' + canonicalPath,
    headers: { ...headers, 'Content-Type': 'multipart/form-data', 'x-upsert': upsert },
    // Capacitor's multipart implementation decodes file entries on Android 24–25 as well.
    dataType: 'formData',
    data: [
      { key: 'cacheControl', value: cacheControl, type: 'string' },
      { key: '', value: encodeBytes(new Uint8Array(await file.arrayBuffer())), type: 'base64File',
        fileName: file.type === 'image/webp' ? 'photo.webp' : 'photo.jpg', contentType: file.type },
    ],
  };
}

export function nativeStorageDownload(data: unknown, headers: Headers, rules: NativeStorageDownload): Uint8Array<ArrayBuffer> {
  const mimeType = headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() ?? '';
  const encodedLimit = Math.ceil(rules.maxBytes / 3) * 4;
  // Android's base64 encoder wraps lines. iOS does not.
  if (!rules.mimeTypes.includes(mimeType) || typeof data !== 'string' || !data ||
      data.length > encodedLimit + Math.ceil(encodedLimit / 76) * 2) throw invalidStorageRequest();
  const normalized = data.replace(/[\r\n]/g, '');
  if (normalized.length > encodedLimit || !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) throw invalidStorageRequest();
  let decoded: string;
  try { decoded = atob(normalized); } catch { throw invalidStorageRequest(); }
  if (!decoded.length || decoded.length > rules.maxBytes) throw invalidStorageRequest();
  return Uint8Array.from(decoded, byte => byte.charCodeAt(0));
}
