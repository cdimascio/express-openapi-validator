import { MissingRefError } from 'ajv';
import { HttpError } from '../framework/types';

// Ajv retains generated code references even after removeSchema. Build once
// per declaration, including when only part of a validator table compiles.
// Snapshot safe diagnostics before error handlers can mutate the original.
type Failure = {
  message: string;
  type: ErrorConstructor;
  reference?: { missingRef: string; missingSchema: string };
};

export type Compilation<T> = { value: T } | { failure: Failure };

export function compileOnce<K, T>(
  cache: Map<K, Compilation<T>>,
  key: K,
  build: () => T,
): T {
  const cached = cache.get(key);
  if (cached) {
    if ('failure' in cached) throw replayFailure(cached.failure);
    return cached.value;
  }
  try {
    const value = build();
    cache.set(key, { value });
    return value;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    cache.set(key, { failure: describeFailure(err) });
    throw err;
  }
}

function describeFailure(err: unknown): Failure {
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof MissingRefError) {
    const { missingRef, missingSchema } = err;
    return { message, type: Error, reference: { missingRef, missingSchema } };
  }
  const type =
    [SyntaxError, TypeError, RangeError, ReferenceError, URIError].find(
      (type) => err instanceof type,
    ) ?? Error;
  return { message, type };
}

function replayFailure({ type: Type, message, reference }: Failure): Error {
  const error = new Type(message);
  if (reference) {
    // The Ajv constructor resolves the URI again and needs the original
    // resolver. Restore only its already resolved diagnostic fields.
    Object.setPrototypeOf(error, MissingRefError.prototype);
    Object.assign(error, reference);
  }
  return error;
}
