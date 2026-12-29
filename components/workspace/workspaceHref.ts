// Only camera inputs belong to the office. Keep list filters on Runs.
export function workspaceHref(
  params: Record<string, string | string[] | undefined>
) {
  const query = new URLSearchParams();
  for (const key of ['focus', 'floor']) {
    const value = params[key];
    if (typeof value === 'string' && value) query.set(key, value);
  }
  return query.size ? '/workspace?' + query.toString() : '/workspace';
}
