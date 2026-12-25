import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/auth-guards";
import { runDunningCheckCore } from "@/app/actions";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!requireCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runDunningCheckCore(7);
  if (!result.success) {
    return NextResponse.json(result, { status: 500 });
  }

  return NextResponse.json(result);
}
