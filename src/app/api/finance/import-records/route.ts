import { importFullRecords, type FullImportInput } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function POST(request: Request) {
  return financeRoute(
    request,
    async (user) => {
      const body = await readBody(request);
      return { result: await importFullRecords(user, body as FullImportInput) };
    },
    { ceoOnly: true },
  );
}
