import { decideRequest, FinanceError } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function POST(request: Request, { params }: Ctx) {
  return financeRoute(
    request,
    async (user) => {
      const { id } = await params;
      const body = await readBody(request);
      const decision = body.decision;
      if (decision !== "approve" && decision !== "reject") {
        throw new FinanceError("Decision must be approve or reject");
      }
      return decideRequest(user, id, decision, String(body.note ?? ""));
    },
    { ceoOnly: true },
  );
}
