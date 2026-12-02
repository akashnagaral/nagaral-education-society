import { addPayment } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return financeRoute(request, async (user) => {
    const body = await readBody(request);
    return { payment: await addPayment(user, body) };
  });
}
