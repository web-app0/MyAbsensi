"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AttendanceStatus, SessionUser } from "@/types";
import { AppShell } from "@/components/AppShell";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

interface RekapItem {
  id: number;
  attendancecode: string;
  status: AttendanceStatus;
  scannedat: string;
  note: string;
  sessioncode: string;
  topic: string;
  classname: string;
  subjectname: string;
  teachername: string;
  studentname: string;
  identitynumber: string;
}

interface RekapResponse {
  items: RekapItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  classes: Array<{ id: number; classname: string }>;
}

export default function RekapPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [user, setUser] = useState<SessionUser | null>(() =>
    getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [data, setData] = useState<RekapResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [classid, setClassid] = useState("0");
  const [page, setPage] = useState(1);

  const loadRekap = useCallback(
    async (force = false) => {
      const qs = new URLSearchParams({
        q: q.trim(),
        status,
        classid,
        page: String(page),
        limit: "12",
      }).toString();
      const cacheKey = `rekap:${qs}`;

      if (!force) {
        const cached = getCachedData<RekapResponse>(cacheKey, 30_000);
        if (cached && user) {
          setData(cached);
          setLoading(false);
          return;
        }
      }

      setLoading(true);
      try {
        const [meRes, res] = await Promise.all([
          !user ? fetch("/api/auth/me", { cache: "no-store" }) : Promise.resolve(null),
          fetch(`/api/attendance/rekap?${qs}`, { cache: "no-store" }),
        ]);

        if (meRes) {
          if (meRes.status === 401) {
            router.replace("/login");
            return;
          }
          const meJson = await meRes.json();
          setCachedData("auth:me", meJson.user);
          setUser(meJson.user);
        }

        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const json: RekapResponse = await res.json();
        if (res.ok) {
          setCachedData(cacheKey, json);
          setData(json);
        }
      } catch {
        showToast("Gagal memuat rekap absensi.", "error");
      } finally {
        setLoading(false);
      }
    },
    [classid, page, q, router, showToast, status, user]
  );

  useEffect(() => {
    loadRekap(false);
  }, [loadRekap]);

  if (!user && loading) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user) return null;

  const csvParams = new URLSearchParams({
    q: q.trim(),
    status,
    classid,
    format: "csv",
  }).toString();

  return (
    <AppShell user={user}>
      <div className="bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] px-5 pt-6 pb-10 text-white md:rounded-b-3xl md:mx-4 md:mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold">Rekap & Riwayat Absensi</h1>
            <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
              Pencarian dan filter langsung dari database Neon ({data?.total ?? 0} data)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/attendance/rekap?${csvParams}`}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold shadow-soft"
            >
              Download CSV
            </a>
            <Link
              href="/"
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
            >
              Beranda
            </Link>
          </div>
        </div>
      </div>

      <div className="px-4 md:px-8 -mt-5 space-y-4">
        {/* Filter Bar */}
        <div className="bg-white rounded-3xl p-4 shadow-card border border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama / NIS / mapel..."
            className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
          />

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-navy-900"
          >
            <option value="all">Semua Status</option>
            <option value="hadir">Hadir</option>
            <option value="terlambat">Terlambat</option>
            <option value="izin">Izin</option>
            <option value="sakit">Sakit</option>
            <option value="alpha">Alpha</option>
          </select>

          {user.role !== "murid" ? (
            <select
              value={classid}
              onChange={(e) => {
                setClassid(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-navy-900"
            >
              <option value="0">Semua Kelas</option>
              {data?.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.classname}
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={() => loadRekap(true)}
              className="px-3.5 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-bold"
            >
              Segarkan
            </button>
          )}
        </div>

        {/* Responsive Fluid Table */}
        <div className="bg-white rounded-3xl shadow-soft border border-slate-100 overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm font-semibold text-slate-500">
              Memuat data dari Neon...
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Tidak ada catatan absensi yang cocok dengan pencarian Anda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] sm:text-xs font-extrabold uppercase text-slate-500">
                    <th className="py-3.5 px-3 sm:px-4">Kode & Waktu</th>
                    <th className="py-3.5 px-3 sm:px-4">Murid & Kelas</th>
                    <th className="py-3.5 px-3 sm:px-4">Mapel</th>
                    <th className="py-3.5 px-3 sm:px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {data.items.map((row) => (
                    <tr key={row.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3 px-3 sm:px-4 align-top">
                        <p className="font-mono font-bold text-navy-900 text-[11px] sm:text-xs">
                          {row.attendancecode}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {new Date(row.scannedat).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Asia/Jakarta",
                          })}{" "}
                          WIB
                        </p>
                      </td>
                      <td className="py-3 px-3 sm:px-4 align-top">
                        <p className="font-bold text-navy-900">{row.studentname}</p>
                        <p className="text-[11px] text-slate-500">
                          {row.classname} {row.identitynumber ? `• ${row.identitynumber}` : ""}
                        </p>
                      </td>
                      <td className="py-3 px-3 sm:px-4 align-top">
                        <p className="font-semibold text-navy-800">{row.subjectname}</p>
                        <p className="text-[11px] text-slate-500">{row.topic}</p>
                      </td>
                      <td className="py-3 px-3 sm:px-4 align-top text-right">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase ${
                            row.status === "hadir"
                              ? "bg-emerald-100 text-emerald-700"
                              : row.status === "terlambat"
                              ? "bg-amber-100 text-amber-700"
                              : row.status === "alpha"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-blue-100 text-royal-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {data && data.totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
              <span className="text-slate-500">
                Halaman {data.page} dari {data.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 text-navy-900 disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-xl bg-navy-900 text-white disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
