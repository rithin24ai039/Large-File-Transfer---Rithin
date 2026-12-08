"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

type TransferFile = { id: string; name: string; path: string; size: number; url: string };
type TransferData = { expiresAt: string; totalFiles: number; totalBytes: number; files: TransferFile[] };

function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024, i = 0;
  while (size >= 1024 && i < units.length - 1) { size /= 1024; i++; }
  return size.toFixed(1) + " " + units[i];
}

export default function TransferPage() {
  const params = useParams<{ token: string }>();
  const [data, setData] = useState<TransferData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/transfers/${params.token}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Transfer unavailable.");
        setData(result);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load transfer."))
      .finally(() => setLoading(false));
  }, [params.token]);

  return (
    <div className="shell">
      <header className="topbar"><a className="brand" href="/"><span className="brand-mark">↥</span> Large File Transfer</a><span className="top-note">Shared with you</span></header>
      <main>
        <h1>Your files are ready.</h1>
        <p className="subtitle">Download the files shared with you. This transfer is temporary and will expire automatically.</p>
        {loading && <section className="panel status">Loading transfer details…</section>}
        {error && <section className="panel"><div className="error">{error}</div><p className="status">The link may have expired or may be incorrect.</p></section>}
        {data && <section className="panel">
          <div className="panel-head"><span>{data.totalFiles} files</span><span className="file-size">{formatSize(Number(data.totalBytes))}</span></div>
          <p className="status">Available until {new Date(data.expiresAt).toLocaleString()}</p>
          <div className="file-list">{data.files.map((file) => <div className="file-row" key={file.id}>
            <span>▤</span><span className="file-name" title={file.path}>{file.path}</span><span className="file-size">{formatSize(Number(file.size))}</span>
            <a className="secondary" style={{ textDecoration: "none", padding: "8px 11px" }} href={file.url}>Download</a>
          </div>)}</div>
          {data.files.length === 0 && <p className="status">No downloadable files were found.</p>}
        </section>}
      </main>
      <footer className="footer">Shared files are automatically deleted after 7 days.</footer>
    </div>
  );
}
