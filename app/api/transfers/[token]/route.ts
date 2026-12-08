import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

export async function POST(_request: NextRequest, context: Context) {
  const { token } = await context.params;
  const { data: transfer, error } = await supabaseAdmin.from("transfers")
    .select("id, expires_at, status").eq("token", token).maybeSingle();
  if (error || !transfer) return NextResponse.json({ error: "Transfer not found." }, { status: 404 });
  if (new Date(transfer.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "This transfer has expired." }, { status: 410 });
  }
  const { count } = await supabaseAdmin.from("transfer_files").select("*", { count: "exact", head: true }).eq("transfer_id", transfer.id);
  const { error: updateError } = await supabaseAdmin.from("transfers")
    .update({ status: "ready", total_files: count ?? 0, expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() }).eq("id", transfer.id);
  if (updateError) return NextResponse.json({ error: "Could not finalize transfer." }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function GET(_request: NextRequest, context: Context) {
  const { token } = await context.params;
  const { data: transfer, error } = await supabaseAdmin.from("transfers")
    .select("id, expires_at, status, total_files, total_bytes, created_at")
    .eq("token", token).maybeSingle();
  if (error || !transfer) return NextResponse.json({ error: "Transfer not found." }, { status: 404 });
  if (new Date(transfer.expires_at).getTime() <= Date.now() || transfer.status === "expired") {
    return NextResponse.json({ error: "This transfer has expired." }, { status: 410 });
  }
  if (transfer.status !== "ready") return NextResponse.json({ error: "This transfer is not ready yet." }, { status: 409 });
  const { data: files, error: filesError } = await supabaseAdmin.from("transfer_files")
    .select("id, file_name, relative_path, size_bytes, storage_path, content_type")
    .eq("transfer_id", transfer.id).order("created_at");
  if (filesError || !files) return NextResponse.json({ error: "Could not load files." }, { status: 500 });
  const result = [];
  for (const file of files) {
    const { data: signed, error: signedError } = await supabaseAdmin.storage.from("transfers")
      .createSignedUrl(file.storage_path, 60 * 60, { download: file.file_name });
    if (signedError || !signed) continue;
    result.push({ id: file.id, name: file.file_name, path: file.relative_path, size: file.size_bytes, url: signed.signedUrl });
  }
  return NextResponse.json({
    expiresAt: transfer.expires_at, totalFiles: transfer.total_files,
    totalBytes: transfer.total_bytes, files: result,
  });
}
