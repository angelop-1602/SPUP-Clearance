export class RequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function readJsonResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new RequestError(response.status, typeof payload?.error === "string" ? payload.error : "Request failed");
  }
  return payload as T;
}
