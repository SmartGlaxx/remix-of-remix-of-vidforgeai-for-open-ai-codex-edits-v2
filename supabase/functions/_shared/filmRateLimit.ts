export function rateLimitDelay(message: unknown): number | undefined {
  if (typeof message !== "string" || !/^Rate limit exceeded\b/i.test(message)) return;
  const match = /Retry after (\d+)ms/i.exec(message);
  return match ? Math.min(60000, Math.max(4000, Number(match[1]) + 250)) : 4000;
}