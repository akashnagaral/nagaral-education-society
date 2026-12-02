import { NextResponse } from "next/server";
import { exportEverything } from "@/lib/finance";
import { financeRoute } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(
    request,
    async () => {
      const data = await exportEverything();
      const day = new Date().toISOString().slice(0, 10);
      return new NextResponse(JSON.stringify(data, null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="nes-fees-backup-${day}.json"`,
          "Cache-Control": "no-store",
        },
      });
    },
    { ceoOnly: true },
  );
}
