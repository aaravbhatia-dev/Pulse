/** Old links keep working: redirects carry their query string to the new route. */
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function withQuery(path: string, searchParams: SearchParams): Promise<string> {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') query.set(key, value);
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}
