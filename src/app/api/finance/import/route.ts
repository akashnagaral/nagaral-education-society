import { FinanceError, importStudents, type ImportInputRow } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function POST(request: Request) {
  return financeRoute(
    request,
    async (user) => {
      const body = await readBody(request);
      if (!Array.isArray(body.rows)) throw new FinanceError("No rows to import");
      return { result: await importStudents(user, body.rows as ImportInputRow[]) };
    },
    { ceoOnly: true },
  );
}
