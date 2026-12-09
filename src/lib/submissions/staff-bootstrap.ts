export type StaffBootstrap<TUser, TPage> = { user: TUser | null; page?: TPage };

// A successful combined request replaces the separate identity request. A
// queue outage can fall back to identity-only verification, but a denial or
// cancelled auth event must never be retried as an authorization bypass.
export async function resolveStaffSession<TUser, TPage>(
  signal: AbortSignal,
  verify: () => Promise<TUser | null>,
  bootstrap?: () => Promise<StaffBootstrap<TUser, TPage>>,
): Promise<StaffBootstrap<TUser, TPage>> {
  signal.throwIfAborted();
  if (bootstrap) {
    try {
      const result = await bootstrap();
      signal.throwIfAborted();
      return result;
    } catch {
      signal.throwIfAborted();
    }
  }
  const user = await verify();
  signal.throwIfAborted();
  return { user };
}
