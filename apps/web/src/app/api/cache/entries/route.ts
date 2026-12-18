import { NextResponse } from "next/server";
import { getServerlessCacheEntries } from "@/lib/serverlessAgent";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = Math.min(Number(searchParams.get("limit") ?? 20), 50);
  return NextResponse.json({ entries: getServerlessCacheEntries(limit) });
}
