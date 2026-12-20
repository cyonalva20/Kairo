const MIGRATION_FLAG_PREFIX = 'kairo_migrated_to_supabase_';

export function hasMigratedForUser(userId: string): boolean {
  try {
    return localStorage.getItem(`${MIGRATION_FLAG_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

export function markMigratedForUser(userId: string): void {
  try {
    localStorage.setItem(`${MIGRATION_FLAG_PREFIX}${userId}`, '1');
  } catch {
    // ignore
  }
}

export function clearMigratedFlagForUser(userId: string): void {
  try {
    localStorage.removeItem(`${MIGRATION_FLAG_PREFIX}${userId}`);
  } catch {
    // ignore
  }
}
