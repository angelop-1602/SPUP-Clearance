import { buildSubmissionArchive } from "./archive";
import type { ArchiveWorkerMessage, ArchiveWorkerRequest } from "./archive-protocol";

// The application tsconfig uses DOM types; describe only the worker APIs used
// here rather than adding conflicting WebWorker global declarations.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ArchiveWorkerRequest>) => void) | null;
  postMessage: (message: ArchiveWorkerMessage) => void;
};

scope.onmessage = (event: MessageEvent<ArchiveWorkerRequest>) => {
  void buildSubmissionArchive(event.data.files, (percent: number) => {
    scope.postMessage({ type: "progress", percent });
  }).then((result) => {
    scope.postMessage({ type: "result", result });
  }).catch((error: unknown) => {
    scope.postMessage({ type: "error", message: error instanceof Error ? error.message : "Could not prepare your documents." });
  });
};
scope.postMessage({ type: "ready" });
