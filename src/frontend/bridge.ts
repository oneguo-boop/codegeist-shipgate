import { invoke } from '@forge/bridge';

/**
 * Unwraps `@forge/bridge` invoke() response cleanly across both raw payloads
 * and `InvokeResponseWithMetadata<T>` shapes introduced in Forge Bridge v5+.
 */
export async function invokeData<T>(
  functionKey: string,
  payload?: Record<string, unknown>
): Promise<T> {
  const result = await invoke<T>(functionKey, payload);
  if (
    result &&
    typeof result === 'object' &&
    'body' in (result as Record<string, unknown>) &&
    'headers' in (result as Record<string, unknown>) &&
    'status' in (result as Record<string, unknown>)
  ) {
    return (result as unknown as { body: T }).body;
  }
  return result as T;
}
