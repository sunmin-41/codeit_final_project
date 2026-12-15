export async function api(path, { method = 'GET', data } = {}) {
  const res = await fetch(path, { method, cache: 'no-store', headers: data ? { 'Content-Type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || 'error'), { status: res.status, code: out.error });
  return out;
}
