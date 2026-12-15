"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DashboardResponse } from "@/types";
import { AppShell } from "@/components/AppShell";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

const CACHE_KEY = "dashboard:main";

export default function ClassesPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [data, setData] = useState<DashboardResponse | null>(() =>
    getCachedData<DashboardResponse>(CACHE_KEY)
  );
  const [loading, setLoading] = useState(!getCachedData(CACHE_KEY));

  useEffect(() => {
    if (getCachedData(CACHE_KEY)) return;
    (async () => {
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const json = await res.json();
        if (res.ok) {
          setCachedData(CACHE_KEY, json);
          setData(json);
        }
      } catch {
        showToast("Gagal memuat daftar kelas.", "error");
      } finally {
        setLoading(false);
      }
    })();
  }, [router, showToast]);

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  const { user, classSubjects } = data;

  return (
    <AppShell user={user}>
      <div className="bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] px-5 pt-6 pb-10 text-white md:rounded-b-3xl md:mx-4 md:mt-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold">Daftar Kelas & Mapel</h1>
            <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
              {user.role === "murid"
                ? `Jadwal kelas ${user.classname || "Anda"}`
                : "Jadwal pengajaran dan status sesi QR"}
            </p>
          </div>
          <Link
            href="/"
            className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
          >
            Beranda
          </Link>
        </div>
      </div>

      <div className="px-4 md:px-8 -mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {classSubjects.length === 0 ? (
          <div className="col-span-full bg-white rounded-3xl p-6 shadow-soft border border-slate-100 text-sm text-slate-500">
            Belum ada kelas atau mata pelajaran yang ditugaskan.
          </div>
        ) : (
          classSubjects.map((cs, idx) => {
            const isBlue = idx % 2 === 1;
            const actionHref =
              user.role === "murid"
                ? "/scan"
                : cs.activesessionid
                ? `/qr-session?sessionId=${cs.activesessionid}`
                : `/qr-session?classSubjectId=${cs.id}`;

            return (
              <div
                key={cs.id}
                className={`rounded-3xl p-5 text-white shadow-card flex flex-col justify-between ${
                  isBlue
                    ? "bg-gradient-to-br from-[#1C5BC4] to-[#2D7BE5]"
                    : "bg-gradient-to-br from-[#0F203B] to-[#1D3964]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-xs font-bold">
                      {cs.classname}
                    </span>
                    {cs.hasactivesession ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500 text-[10px] font-extrabold">
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                        SESI LIVE
                      </span>
                    ) : (
                      <span className="text-[11px] text-blue-100/80 font-semibold">
                        {cs.sessioncount} Pertemuan
                      </span>
                    )}
                  </div>

                  <h2 className="mt-3 text-lg font-extrabold">{cs.subjectname}</h2>
                  <p className="text-xs text-blue-100/90 mt-0.5">
                    Guru: {cs.teachername}
                  </p>
                  {cs.scheduleinfo && (
                    <p className="text-xs text-blue-100/80 mt-0.5">
                      Jadwal: {cs.scheduleinfo}
                    </p>
                  )}
                </div>

                <div className="mt-5">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="flex-1 h-2 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#19C864]"
                        style={{ width: `${cs.percentage}%` }}
                      />
                    </div>
                    <span className="text-xs font-extrabold">{cs.percentage}%</span>
                  </div>

                  <Link
                    href={actionHref}
                    className="block w-full text-center py-2.5 rounded-2xl bg-white text-navy-900 font-extrabold text-xs hover:bg-blue-50 transition-colors"
                  >
                    {user.role === "murid"
                      ? cs.hasactivesession
                        ? "Scan QR Sekarang"
                        : "Buka Scanner QR"
                      : cs.hasactivesession
                      ? "Lihat QR Aktif"
                      : "Buka Sesi QR"}
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
