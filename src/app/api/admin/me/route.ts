import { requireAdmin } from "@/lib/api/admin";
import { jsonError, privateJson } from "@/lib/api/http";

export async function GET() {
  try {
    return privateJson({ user: await requireAdmin() });
  } catch (error) {
    return jsonError(error, "admin-session");
  }
}
