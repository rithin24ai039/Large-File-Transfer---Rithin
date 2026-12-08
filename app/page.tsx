"use client";

import { useRef, useState } from "react";
import * as tus from "tus-js-client";

type PickedFile = File & { webkitRelativePath?: string };
type UploadItem = { id: string; path: string; token: string; file: { name: string; size: number } };
type CreatedTransfer = { token: string; files: UploadItem[]; expiresAt: string };

function readDroppedEntry(entry: FileSystemEntry, parentPath = ""): Promise<PickedFile[]> {
  return new Promise((resolve, reject) => {
    if (entry.isFile) {
      (entry as FileSystemFileEntry).file((file) => {
        Object.defineProperty(file, "webkitRelativePath", { value: parentPath + file.name });
        resolve([file as PickedFile]);
      }, reject);
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const children: FileSystemEntry[] = [];
      const readBatch = () => reader.readEntries((batch) => {
        if (batch.length) { children.push(...batch); readBatch(); return; }
        Promise.all(children.map((child) => readDroppedEntry(child, parentPath + entry.name + "/")))
          .then((groups) => resolve(groups.flat())).catch(reject);
      }, reject);
      readBatch();
      return;
    }
    resolve([]);
  });
}

function readableSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024, unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return size.toFixed(1) + " " + units[unit];
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [error, setError] = useState("");

  const addFiles = (incoming: FileList | File[]) => {
    const next = Array.from(incoming) as PickedFile[];
    if (!next.length) return;
    setFiles((old) => [...old, ...next]);
    setShareUrl("");
    setError("");
  };

  async function startUpload() {
    if (!files.length || busy) return;
    setBusy(true); setError(""); setShareUrl(""); setProgress(0);
    try {
      setStatus("Preparing your transfer…");
      const response = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: files.map((file) => ({
            name: file.name,
            relativePath: file.webkitRelativePath || file.name,
            size: file.size,
            contentType: file.type || "application/octet-stream",
          })),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not create transfer.");
      const transfer = payload as CreatedTransfer;
      const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
      let completedBytes = 0;

      for (let index = 0; index < transfer.files.length; index++) {
        const item = transfer.files[index];
        const localFile = files[index];
        setStatus(`Uploading ${index + 1} of ${transfer.files.length}: ${localFile.name}`);
        await new Promise<void>((resolve, reject) => {
          const upload = new tus.Upload(localFile, {
            endpoint: `${process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(".supabase.co", ".storage.supabase.co")}/storage/v1/upload/resumable/sign`,
            chunkSize: 6 * 1024 * 1024,
            retryDelays: [0, 3000, 5000, 10000, 20000],
            headers: {
              apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
              "x-signature": item.token,
            },
            uploadDataDuringCreation: true,
            removeFingerprintOnSuccess: true,
            metadata: {
              bucketName: "transfers",
              objectName: item.path,
              contentType: localFile.type || "application/octet-stream",
              cacheControl: "3600",
            },
            onError: (uploadError) => reject(uploadError),
            onProgress: (uploaded) => {
              const current = completedBytes + uploaded;
              setProgress(totalBytes ? Math.min(99, Math.round((current / totalBytes) * 100)) : 0);
            },
            onSuccess: () => { completedBytes += localFile.size; resolve(); },
          });
          upload.start();
        });
      }

      setStatus("Finishing transfer…");
      const finish = await fetch(`/api/transfers/${transfer.token}`, { method: "POST" });
      const finishData = await finish.json();
      if (!finish.ok) throw new Error(finishData.error || "Could not finish transfer.");
      setProgress(100);
      const url = `${window.location.origin}/t/${transfer.token}`;
      setShareUrl(url);
      setStatus("Your transfer is ready. The link expires in 7 days.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
      setStatus("Transfer could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">↥</span> Large File Transfer</div>
        <div className="top-note">Simple. Secure. Temporary.</div>
      </header>
      <main>
        <h1>Send files without the hassle.</h1>
        <p className="subtitle">Share large files and entire project folders with your team. Upload once, share one link.</p>
        <div className={`dropzone ${dragging ? "active" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault(); setDragging(false);
            const items = Array.from(event.dataTransfer.items) as (DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null })[];
            const entries = items.map((item) => item.webkitGetAsEntry?.()).filter((entry): entry is FileSystemEntry => Boolean(entry));
            if (entries.length) Promise.all(entries.map((entry) => readDroppedEntry(entry)))
              .then((groups) => addFiles(groups.flat())).catch(() => setError("Could not read that folder. Please use Choose folder instead."));
            else addFiles(event.dataTransfer.files);
          }}>
          <div className="upload-icon">
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m0 0L7 9m5-5 5 5"/><path d="M20 16.5v2A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5v-2"/></svg>
          </div>
          <div className="drop-title">Drop your files or folders here</div>
          <div className="drop-help">Choose individual files or an entire project folder</div>
          <div className="actions">
            <button className="primary" onClick={() => inputRef.current?.click()}>Choose files</button>
            <button className="secondary" onClick={() => { const picker = document.getElementById("folder-picker") as HTMLInputElement | null; picker?.setAttribute("webkitdirectory", ""); picker?.click(); }}>Choose folder</button>
          </div>
          <input ref={inputRef} hidden type="file" multiple onChange={(event) => { addFiles(event.target.files || []); event.target.value = ""; }} />
          <input hidden id="folder-picker" type="file" multiple onChange={(event) => { addFiles(event.target.files || []); event.target.value = ""; }} />
        </div>
        <div className="settings">
          <span className="pill">◷ Link expires after <b>7 days</b></span>
          <span className="pill">♧ Private file storage</span>
          <span className="pill">↯ Resumable uploads</span>
        </div>

        {files.length > 0 && <section className="panel">
          <div className="panel-head"><span>Selected files ({files.length})</span><span className="file-size">{readableSize(totalSize)}</span></div>
          <div className="file-list">{files.map((file, index) => <div className="file-row" key={index}>
            <span>▤</span><span className="file-name" title={file.webkitRelativePath || file.name}>{file.webkitRelativePath || file.name}</span><span className="file-size">{readableSize(file.size)}</span>
          </div>)}</div>
          {busy && <><div className="progress"><span style={{ width: progress + "%" }} /></div><div className="status">{status} · {progress}%</div></>}
          {!busy && !shareUrl && <div className="actions" style={{ justifyContent: "space-between", marginTop: 16 }}>
            <button className="secondary" onClick={() => setFiles([])}>Clear selection</button>
            <button className="primary" onClick={startUpload}>Upload and create link</button>
          </div>}
        </section>}

        {status && !busy && <p className="status" style={{ marginTop: 16, textAlign: "center" }}>{status}</p>}
        {error && <div className="error">{error}</div>}
        {shareUrl && <section className="panel">
          <div className="panel-head"><span>✓ Your link is ready</span><span className="file-size">Expires in 7 days</span></div>
          <div className="link-box"><input readOnly value={shareUrl} /><button className="primary" onClick={() => navigator.clipboard.writeText(shareUrl)}>Copy link</button></div>
          <button className="secondary" style={{ marginTop: 12 }} onClick={() => { setFiles([]); setShareUrl(""); setStatus(""); setProgress(0); }}>Start another transfer</button>
        </section>}
      </main>
      <footer className="footer">Files are automatically scheduled for deletion after 7 days.</footer>
    </div>
  );
}
