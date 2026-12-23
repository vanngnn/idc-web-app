import Link from "next/link";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { canBrowse } from "@/lib/fileAccess";
import { listEntries, oneDriveRoot } from "@/lib/folders";
import { getT } from "@/lib/i18n-server";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Files" };

function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** Browse a voyage / customer folder over the web (works through the tunnel, unlike "📁 Mở"). */
export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const user = await requireUser();
  const { t } = await getT();
  const rel = path
    .normalize((await searchParams).path ?? "")
    .replace(/^\/+/, "");
  if (!canBrowse(user, rel))
    return <p className="error">{t("c.noPermission")}</p>;
  if (!oneDriveRoot()) return <p className="error">{t("err.noRoot")}</p>;

  const entries = listEntries(rel);
  const parts = rel.split("/").filter(Boolean);

  return (
    <div className="space-y-4">
      <h1 className="h1">{t("files.title")}</h1>
      <nav className="flex flex-wrap items-center gap-1 text-sm">
        {parts.map((p, i) => {
          const sub = parts.slice(0, i + 1).join("/");
          return (
            <span key={sub} className="flex items-center gap-1">
              {i > 0 && <span className="text-slate-400">/</span>}
              {i === parts.length - 1 || i === 0 ? (
                <span className="font-medium">{p}</span>
              ) : (
                <Link
                  className="link"
                  href={`/files?path=${encodeURIComponent(sub)}`}
                >
                  {p}
                </Link>
              )}
            </span>
          );
        })}
      </nav>
      {!entries ? (
        <p className="error">{t("files.missing")}</p>
      ) : entries.length === 0 ? (
        <p className="muted">{t("files.empty")}</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>{t("files.name")}</th>
                <th>{t("files.modified")}</th>
                <th className="text-right">{t("files.size")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const sub = `${rel}/${e.name}`;
                return (
                  <tr key={e.name}>
                    <td>
                      {e.isDir ? (
                        <Link
                          className="link"
                          href={`/files?path=${encodeURIComponent(sub)}`}
                        >
                          📁 {e.name}
                        </Link>
                      ) : (
                        <span className="flex items-center gap-3">
                          <a
                            className="link"
                            href={`/api/files?path=${encodeURIComponent(sub)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            📄 {e.name}
                          </a>
                          <a
                            className="text-xs text-slate-500 hover:underline"
                            href={`/api/files?path=${encodeURIComponent(sub)}&download=1`}
                          >
                            ⬇
                          </a>
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {fmtDateTime(e.mtime)}
                    </td>
                    <td className="text-right">
                      {e.isDir ? "" : fmtSize(e.size)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
