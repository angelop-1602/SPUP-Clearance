export type ArchiveResult = { fileList: string[]; archive: Blob | null };
export type ArchiveWorkerRequest = { files: File[] };
export type ArchiveWorkerMessage =
  | { type: "ready" }
  | { type: "progress"; percent: number }
  | { type: "result"; result: ArchiveResult }
  | { type: "error"; message: string };
