import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data: expired, error } = await supabaseAdmin.from("transfers")
    .select("id").lte("expires_at", new Date().toISOString()).limit(1000);
  if (error) return NextResponse.json({ error: "Could not find expired transfers." }, { status: 500 });
  let removed = 0;
  for (const transfer of expired ?? []) {
    const { data: files } = await supabaseAdmin.from("transfer_files")
      .select("storage_path").eq("transfer_id", transfer.id);
    const paths = (files ?? []).map((file) => file.storage_path);
    if (paths.length) {
      const { error: storageError } = await supabaseAdmin.storage.from("transfers").remove(paths);
      if (storageError) continue;
    }
    const { error: deleteError } = await supabaseAdmin.from("transfers").delete().eq("id", transfer.id);
    if (!deleteError) removed++;
  }
  return NextResponse.json({ removed });
}
