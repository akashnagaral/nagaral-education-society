import { getMeta } from "@/lib/finance";
import { financeRoute } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(request, async (user) => ({
    user: {
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      college: user.college ?? null,
    },
    ...(await getMeta(user)),
  }));
}
