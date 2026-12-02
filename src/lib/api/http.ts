import "server-only";

import { NextResponse } from "next/server";

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function privateJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function jsonError(error: unknown, operation: string) {
  if (error instanceof ApiError) {
    const response = privateJson({ error: error.message }, error.status);
    if (error.status === 429) response.headers.set("Retry-After", "60");
    return response;
  }

  // Avoid logging upstream URLs, signed credentials or submitted fields.
  console.error("Unexpected API failure", { operation, errorType: error instanceof Error ? error.name : typeof error });
  return privateJson({ error: "Unexpected server error" }, 500);
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expectedOrigin = process.env.APP_ORIGIN ?? new URL(request.url).origin;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expectedOrigin)) {
    throw new ApiError(403, "Cross-origin requests are forbidden");
  }
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "Send an application/json request");
  }

  const limit = 32 * 1024;
  if (Number(request.headers.get("content-length")) > limit) {
    throw new ApiError(413, "Request exceeds the allowed size");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Missing JSON request body");

  const decoder = new TextDecoder();
  let size = 0;
  let json = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, "Request exceeds the allowed size");
      }
      json += decoder.decode(value, { stream: true });
    }
    json += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new ApiError(400, "Invalid JSON request body");
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "Expected a JSON object");
  }

  return value as Record<string, unknown>;
}
