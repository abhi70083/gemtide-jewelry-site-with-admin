export async function request<T>(path: string, body?: unknown, adminKey?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(path, {
      headers: { 'Content-Type': 'application/json', ...(adminKey ? { 'x-admin-key': adminKey } : {}) }, signal: controller.signal, cache: 'no-store',
      ...(body === undefined ? {} : {
        method: 'POST', body: JSON.stringify(body)
      })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || (body !== undefined && data.success !== true)) {
      throw new Error(typeof data?.error === 'string' ? data.error : 'Could not confirm the request. Please retry.');
    }
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Request timed out. Please retry.');
    if (error instanceof TypeError) throw new Error('Could not reach the store. Check your connection.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
