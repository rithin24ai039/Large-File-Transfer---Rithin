import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
const BUCKET = "transfers";
const MAX_FILES = 500;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!Array.isArray(body.files) || body.files.length === 0) {
      return NextResponse.json({ error: "Choose at least one file." }, { status: 400 });
    }
    if (body.files.length > MAX_FILES) {
      return NextResponse.json({ error: `A transfer can contain up to ${MAX_FILES} files.` }, { status: 400 });
    }
    const files = body.files;
    for (const file of files) {
      if (typeof file.name !== "string" || typeof file.relativePath !== "string" ||
          !Number.isSafeInteger(file.size) || file.size < 0) {
        return NextResponse.json({ error: "Invalid file information." }, { status: 400 });
      }
      if (file.relativePath.startsWith("/") || file.relativePath.split("/").includes("..")) {
        return NextResponse.json({ error: "Invalid folder path." }, { status: 400 });
      }
    }

    const token = randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const totalBytes = files.reduce((sum: number, file: { size: number }) => sum + file.size, 0);

    const { data: transfer, error: transferError } = await supabaseAdmin
      .from("transfers")
      .insert({ token, expires_at: expiresAt, total_files: files.length, total_bytes: totalBytes, status: "uploading" })
      .select("id, token, expires_at")
      .single();
    if (transferError || !transfer) throw transferError || new Error("Could not create transfer.");

    const responseFiles = [];
    const rows = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const safeName = String(file.name).replace(/[\\/]/g, "_").slice(0, 180) || "file";
      const path = `${transfer.id}/${index}-${randomUUID()}-${safeName}`;
      const { data: signed, error: signError } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path);
      if (signError || !signed) throw signError || new Error("Could not prepare upload.");
      rows.push({
        transfer_id: transfer.id, storage_path: path, file_name: safeName,
        relative_path: file.relativePath.slice(0, 1000), size_bytes: file.size,
        content_type: String(file.contentType || "application/octet-stream").slice(0, 180),
      });
      responseFiles.push({ id: randomUUID(), path, token: signed.token, file: { name: safeName, size: file.size } });
    }

    const { error: filesError } = await supabaseAdmin.from("transfer_files").insert(rows);
    if (filesError) throw filesError;

    return NextResponse.json({ token: transfer.token, expiresAt: transfer.expires_at, files: responseFiles });
  } catch (error) {
    console.error("Create transfer error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create transfer." }, { status: 500 });
  }
}
