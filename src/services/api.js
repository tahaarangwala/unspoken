export async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(`/api${path}`, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Unspoken-Client': 'web' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  } catch { throw new Error('Cannot reach the local API. Start the backend and retry.'); }
  let data;
  try { data = await response.json(); } catch { throw new Error('The local API is unavailable. Check that the backend is running.'); }
  if (!response.ok || !data.ok) { const error = new Error(data.error?.message || 'Request failed. Please retry.'); error.code = data.error?.code; throw error; }
  return data;
}
