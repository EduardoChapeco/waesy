/**
 * Helpers canônicos para tratamento uniforme de falhas de consulta ao Postgres/Supabase.
 */

export function throwIfQueryFailed(error: { message?: string } | null, message: string): void {
  if (error) {
    throw new Error(error.message ? `${message}: ${error.message}` : message);
  }
}
