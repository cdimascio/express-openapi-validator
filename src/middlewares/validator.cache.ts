import { HttpError } from '../framework/types';

// Ajv retains generated code references even after removeSchema. Build once
// per declaration, including when only part of a validator table compiles.
// Keep only the failure message so error handlers can safely mutate each error.
export type Compilation<T> = { value: T } | { failure: string };

export function compileOnce<K, T>(
  cache: Map<K, Compilation<T>>,
  key: K,
  build: () => T,
): T {
  const cached = cache.get(key);
  if (cached) {
    if ('failure' in cached) throw new Error(cached.failure);
    return cached.value;
  }
  try {
    const value = build();
    cache.set(key, { value });
    return value;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    cache.set(key, { failure: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}
