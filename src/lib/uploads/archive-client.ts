import type { ArchiveResult, ArchiveWorkerMessage, ArchiveWorkerRequest } from "./archive-protocol";

class WorkerUnavailable extends Error {}
const STARTUP_TIMEOUT_MS = 10_000;

function runWorker(files: File[], onProgress?: (percent: number) => void): Promise<ArchiveResult> {
  return new Promise<ArchiveResult>((resolve, reject) => {
    let worker: Worker;
    try {
      // Keep the literal URL inline so Next.js/webpack can emit a worker bundle.
      worker = new Worker(new URL("./archive.worker.ts", import.meta.url), { type: "module" });
    } catch {
      reject(new WorkerUnavailable("Archive worker could not start"));
      return;
    }

    let started = false;
    let settled = false;
    const finish = (error: Error | null, result?: ArchiveResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(startupTimer);
      worker.terminate();
      if (error) reject(error);
      else if (result) resolve(result);
      else reject(new Error("Archive worker did not return a result"));
    };
    const startupTimer = setTimeout(() => {
      finish(new WorkerUnavailable("Archive worker did not start"));
    }, STARTUP_TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent<ArchiveWorkerMessage>) => {
      const message = event.data;
      switch (message.type) {
        case "ready": {
          if (started || settled) return;
          clearTimeout(startupTimer);
          try {
            const request: ArchiveWorkerRequest = { files };
            worker.postMessage(request);
            started = true;
          } catch {
            finish(new WorkerUnavailable("Archive worker could not receive files"));
          }
          break;
        }
        case "progress":
          if (started && !settled) onProgress?.(message.percent);
          break;
        case "result":
          finish(null, message.result);
          break;
        case "error":
          finish(new Error(message.message));
          break;
      }
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      finish(started ? new Error("Document compression was interrupted. Please try again.")
        : new WorkerUnavailable("Archive worker could not load"));
    };
    worker.onmessageerror = () => {
      finish(started ? new Error("Could not receive the compressed documents. Please try again.")
        : new WorkerUnavailable("Archive worker is unavailable"));
    };
  });
}

export async function buildArchiveOffThread(
  files: File[], onProgress?: (percent: number) => void,
): Promise<ArchiveResult> {
  if (files.length === 0) return { fileList: [], archive: null };
  if (typeof Worker !== "undefined") {
    try {
      return await runWorker(files, onProgress);
    } catch (error) {
      // Only fall back on startup failures. Validation and compression errors
      // should reach the existing form error handler, not trigger a second job.
      if (!(error instanceof WorkerUnavailable)) throw error;
    }
  }
  return (await import("./archive")).buildSubmissionArchive(files, onProgress);
}
