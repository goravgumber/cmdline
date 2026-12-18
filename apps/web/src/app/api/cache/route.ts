import { NextResponse } from "next/server";
import { clearServerlessCache } from "@/lib/serverlessAgent";

export async function DELETE() {
  return NextResponse.json({ cleared: true, ...clearServerlessCache() });
}
