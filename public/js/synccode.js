// The sync code: 40 characters, same style as Niklas' other apps, derived from
// the sync key. Every device shows the same code; the worker accepts it too.
export const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const cleanCode = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const showCode = c => (c.match(/.{1,5}/g) || []).join('-');
// a fresh random code, exactly like "Neuen Code erzeugen" in Rezepte
export function newCode() {
  let out = '';
  while (out.length < 40) for (const b of crypto.getRandomValues(new Uint8Array(64))) if (b < 248 && out.length < 40) out += CODE_ABC[b % 31];
  return out;
}
export const isCode = s => /^[a-z0-9]{40}$/.test(s);
export async function syncCode(secret) {
  if (isCode(secret)) return secret;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  let out = '';
  for (let i = 0; out.length < 40; i++) {
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('hive-code:' + i)));
    for (const b of mac) if (b < 248 && out.length < 40) out += CODE_ABC[b % 31];
  }
  return out;
}
