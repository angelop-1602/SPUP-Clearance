// Private, per-dialog cache: reuse only a successful in-flight or completed load.
// Reset aborts the old scope and makes a fresh scope for React Strict Mode.
export function createPreviewSession<T>() {
  let controller = new AbortController();
  let pending: Promise<T> | undefined;

  return {
    get signal() { return controller.signal; },
    load(loader: (signal: AbortSignal) => Promise<T>): Promise<T> {
      if (pending) return pending;
      const signal = controller.signal;
      const request = Promise.resolve().then(() => {
        signal.throwIfAborted();
        return loader(signal);
      });
      pending = request;
      void request.catch(() => {
        if (pending === request) pending = undefined;
      });
      return request;
    },
    reset() {
      controller.abort();
      pending = undefined;
      controller = new AbortController();
    },
  };
}
