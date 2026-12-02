import { listRequests } from "@/lib/finance";
import { financeRoute } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(request, async (user) => ({ requests: await listRequests(user) }));
}
