"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DashboardResponse } from "@/types";
import { AppShell } from "@/components/AppShell";
import {
  IconArrowRight,
  IconBell,
  IconBookMenu,
  IconCalendarMenu,
  IconClipboardMenu,
  IconFolderMenu,
  IconMoreMenu,
  IconQrMenu,
  IconUploadCsvMenu,
  IconUserCardMenu,
} from "@/components/Icons";
import {
  getCachedData,
  invalidateCachePrefix,
  setCachedData,
} from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

const CACHE_KEY = "dashboard:main";

export default function DashboardPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [data, setData] = useState<DashboardResponse | null>(() =>
    getCachedData<DashboardResponse>(CACHE_KEY)
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedData(CACHE_KEY));
  const [quickToggle, setQuickToggle] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const loadDashboard = useCallback(
    async (force = false) => {
      if (force) {
        invalidateCachePrefix("dashboard");
      } else {
        const cached = getCachedData<DashboardResponse>(CACHE_KEY);
        if (cached) {
          setData(cached);
          setLoading(false);
          return;
        }
      }
      setLoading(true);
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const json = await res.json();
        if (!res.ok) {
          showToast(json.error || "Gagal memuat dashboard.", "error");
          return;
        }
        setCachedData(CACHE_KEY, json);
        setData(json);
      } catch {
        showToast("Gagal terhubung ke server.", "error");
      } finally {
        setLoading(false);
      }
    },
    [router, showToast]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-navy-800">
            Menyiapkan My Absensi...
          </p>
        </div>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const { user, summary, classSubjects, recentActivities, notifications, stats } =
    data;
  const firstName = user.fullname.split(" ")[0] || user.username;
  const initials = user.fullname
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  const roleSubtitle =
    user.role === "murid"
      ? `${user.classname || "Belum ada kelas"} • Murid`
      : user.role === "guru"
      ? `Pengajar • ${classSubjects.length} Kelas Ampuan`
      : `Administrator Sistem`;

  const ctaHref =
    user.role === "murid"
      ? "/scan"
      : user.role === "guru"
      ? summary.activeSessionId
        ? `/qr-session?sessionId=${summary.activeSessionId}`
        : "/qr-session"
      : "/admin";

  const ctaText =
    user.role === "murid"
      ? "Scan QR"
      : user.role === "guru"
      ? summary.activeSessionId
        ? "Lihat QR Live"
        : "Buka QR"
      : "Kelola Data";

  // SVG Circular Ring math
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.min(100, Math.max(0, summary.percentage)) / 100) * circumference;

  interface MenuGridItem {
    title: string;
    href: string;
    active?: boolean;
    icon: React.ReactNode;
    badge?: string;
    badgeType?: "green" | "red";
    isMore?: boolean;
    isExternalDownload?: boolean;
  }

  const menuItems: MenuGridItem[] =
    user.role === "murid"
      ? [
          {
            title: "Scan QR",
            href: "/scan",
            active: true,
            icon: <IconQrMenu active />,
            badge: summary.activeSessionId ? "LIVE" : undefined,
            badgeType: "green" as const,
          },
          {
            title: "Kelas Saya",
            href: "/classes",
            icon: <IconBookMenu />,
            badge: "NEW",
            badgeType: "green" as const,
          },
          {
            title: "Aktivitas",
            href: "/rekap",
            icon: <IconClipboardMenu />,
            badge:
              recentActivities.length > 0
                ? String(recentActivities.length)
                : undefined,
            badgeType: "red" as const,
          },
          {
            title: "Data Pribadi",
            href: "/profile",
            icon: <IconUserCardMenu />,
          },
          {
            title: "Jadwal Mapel",
            href: "/classes",
            icon: <IconCalendarMenu />,
          },
          {
            title: "Rekap Absen",
            href: "/rekap",
            icon: <IconFolderMenu />,
          },
          {
            title: "Riwayat",
            href: "/rekap",
            icon: <IconClipboardMenu />,
          },
          {
            title: "Lainnya",
            href: "#more",
            isMore: true,
            icon: <IconMoreMenu />,
          },
        ]
      : user.role === "guru"
      ? [
          {
            title: "Tampil QR",
            href: "/qr-session",
            active: true,
            icon: <IconQrMenu active />,
            badge: summary.activeSessionId ? "LIVE" : undefined,
            badgeType: "green" as const,
          },
          {
            title: "Kelas Ajar",
            href: "/classes",
            icon: <IconBookMenu />,
            badge: "NEW",
            badgeType: "green" as const,
          },
          {
            title: "Rekap Kelas",
            href: "/rekap",
            icon: <IconFolderMenu />,
            badge:
              recentActivities.length > 0
                ? String(recentActivities.length)
                : undefined,
            badgeType: "red" as const,
          },
          {
            title: "Data Pribadi",
            href: "/profile",
            icon: <IconUserCardMenu />,
          },
          {
            title: "Proyektor",
            href: summary.activeSessionId
              ? `/qr-session?sessionId=${summary.activeSessionId}&projector=1`
              : "/qr-session?projector=1",
            icon: <IconQrMenu />,
          },
          {
            title: "Jadwal",
            href: "/classes",
            icon: <IconCalendarMenu />,
          },
          {
            title: "Export CSV",
            href: "/api/attendance/rekap?format=csv",
            isExternalDownload: true,
            icon: <IconUploadCsvMenu />,
          },
          {
            title: "Lainnya",
            href: "#more",
            isMore: true,
            icon: <IconMoreMenu />,
          },
        ]
      : [
          {
            title: "Kelola Akun",
            href: "/admin",
            active: true,
            icon: <IconUserCardMenu />,
          },
          {
            title: "Import CSV",
            href: "/admin?tab=import",
            icon: <IconUploadCsvMenu />,
            badge: "NEW",
            badgeType: "green" as const,
          },
          {
            title: "Kelas & Mapel",
            href: "/admin?tab=academics",
            icon: <IconBookMenu />,
          },
          {
            title: "Rekap Sekolah",
            href: "/rekap",
            icon: <IconFolderMenu />,
            badge: stats?.activeSessionsNow
              ? String(stats.activeSessionsNow)
              : undefined,
            badgeType: "red" as const,
          },
          {
            title: "Pantau QR",
            href: "/qr-session",
            icon: <IconQrMenu />,
          },
          {
            title: "Jadwal",
            href: "/classes",
            icon: <IconCalendarMenu />,
          },
          {
            title: "Data Pribadi",
            href: "/profile",
            icon: <IconClipboardMenu />,
          },
          {
            title: "Lainnya",
            href: "#more",
            isMore: true,
            icon: <IconMoreMenu />,
          },
        ];

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    invalidateCachePrefix();
    router.replace("/login");
  };

  return (
    <AppShell user={user}>
      {/* TOP GRADIENT HEADER + OVERLAPPING NAVY SUMMARY CARD */}
      <section className="relative">
        <div className="relative overflow-hidden bg-gradient-to-br from-[#1E4D8C] via-[#276AD0] to-[#418DF2] pt-6 pb-24 px-5 md:rounded-b-[32px] md:mt-4 md:mx-4">
          {/* Decorative translucent rings like reference image */}
          <div className="pointer-events-none absolute -top-10 -right-10 w-52 h-52 rounded-full border-[24px] border-white/10" />
          <div className="pointer-events-none absolute top-16 -right-14 w-36 h-36 rounded-full bg-white/5" />

          {/* Header Top Row */}
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-12 h-12 rounded-full border-2 border-white/60 flex items-center justify-center text-white font-extrabold text-base shadow-soft shrink-0"
                style={{ backgroundColor: user.avatarcolor || "#132644" }}
              >
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold text-white truncate">
                  Halo {firstName},
                </h1>
                <p className="text-xs sm:text-sm text-blue-100/95 truncate font-medium">
                  {roleSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* ON / OFF Toggle Pill matching reference screenshot */}
              <button
                type="button"
                onClick={() => {
                  setQuickToggle((v) => !v);
                  showToast(
                    quickToggle
                      ? "Mode Ringkas diaktifkan."
                      : "Mode Notifikasi Langsung aktif.",
                    "info"
                  );
                }}
                aria-label="Sakelar status cepat"
                className="flex items-center bg-white/95 rounded-full p-0.5 shadow-soft text-[11px] font-extrabold transition-all"
              >
                <span
                  className={`px-2.5 py-1 rounded-full transition-colors ${
                    quickToggle
                      ? "bg-royal-500 text-white"
                      : "text-slate-400"
                  }`}
                >
                  ON
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full transition-colors ${
                    !quickToggle
                      ? "bg-navy-800 text-white"
                      : "text-slate-400"
                  }`}
                >
                  OFF
                </span>
              </button>

              {/* Notification Bell */}
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Notifikasi"
                className="relative w-10 h-10 rounded-xl bg-[#0F2442]/45 hover:bg-[#0F2442]/65 border border-white/15 flex items-center justify-center text-white transition-colors"
              >
                <IconBell className="w-5 h-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-[#1E4D8C]" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* FLOATING DARK NAVY SUMMARY CARD */}
        <div className="relative z-20 px-4 md:px-8 -mt-16">
          <div className="relative bg-gradient-to-br from-[#0F203B] via-[#132644] to-[#1A3560] rounded-[24px] p-5 sm:p-6 text-white shadow-card border border-white/10">
            <div className="flex items-center gap-4 sm:gap-5">
              {/* Circular SVG Progress Ring */}
              <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 84 84">
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="#3E506C"
                    strokeWidth="8.5"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="#19C864"
                    strokeWidth="8.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <span className="absolute text-base font-extrabold text-white">
                  {summary.percentage}%
                </span>
              </div>

              {/* Progress Details */}
              <div className="flex-1 min-w-0 pb-3">
                <p className="text-xs sm:text-sm text-blue-100/90 font-medium">
                  {summary.label}
                </p>
                <p className="mt-1 text-base sm:text-xl font-extrabold leading-tight">
                  <span className="text-[#19C864]">
                    {summary.highlightText.split(" ")[0]}
                  </span>{" "}
                  <span>
                    {summary.highlightText.split(" ").slice(1).join(" ")}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs text-slate-300 truncate">
                  {summary.subText}
                </p>

                {/* Thin Horizontal Progress Bar */}
                <div className="mt-2.5 w-36 sm:w-48 h-1.5 rounded-full bg-slate-600/70 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#19C864] transition-all duration-700"
                    style={{ width: `${summary.percentage}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Signature Overlapping Floating Pill CTA Button */}
            <Link
              href={ctaHref}
              className="absolute -bottom-4 right-5 inline-flex items-center gap-2.5 pl-4 pr-1.5 py-1.5 rounded-full bg-gradient-to-r from-[#287DF2] to-[#4A9EFF] text-white font-bold text-xs sm:text-sm shadow-fab hover:brightness-105 active:scale-95 transition-all"
            >
              <span>{ctaText}</span>
              <span className="w-7 h-7 rounded-full bg-[#0F203B] text-white flex items-center justify-center">
                <IconArrowRight className="w-3.5 h-3.5" />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* BODY SECTIONS */}
      <div className="px-4 md:px-8 mt-9 space-y-7">
        {/* 1. MENU UTAMA (4-Column Grid matching reference screenshot) */}
        <section>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-base sm:text-lg font-extrabold text-navy-900">
              Menu Utama
            </h2>
            <button
              type="button"
              onClick={() => loadDashboard(true)}
              className="text-xs font-bold text-royal-600 hover:text-royal-700 transition-colors"
            >
              Refresh Data
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2.5 sm:gap-3.5">
            {menuItems.map((item) => {
              const cardInner = (
                <div
                  className={`relative h-full min-h-[86px] sm:min-h-[96px] rounded-2xl p-2.5 flex flex-col items-center justify-center text-center transition-all hover:-translate-y-0.5 active:scale-[0.98] ${
                    item.active
                      ? "bg-gradient-to-br from-[#10213D] to-[#1C3863] text-white shadow-card"
                      : "bg-white text-navy-900 shadow-soft border border-slate-100 hover:border-blue-100"
                  }`}
                >
                  {item.badge && (
                    <span
                      className={`absolute -top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none shadow-sm ${
                        item.badgeType === "red"
                          ? "bg-rose-500 text-white"
                          : "bg-emerald-500 text-white"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  <div className="mb-1.5">{item.icon}</div>
                  <span
                    className={`text-[11px] sm:text-xs font-bold leading-tight ${
                      item.active ? "text-white" : "text-navy-800"
                    }`}
                  >
                    {item.title}
                  </span>
                </div>
              );

              if (item.isMore) {
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => setMoreOpen(true)}
                    className="text-left focus:outline-none"
                  >
                    {cardInner}
                  </button>
                );
              }

              if (item.isExternalDownload) {
                return (
                  <a key={item.title} href={item.href}>
                    {cardInner}
                  </a>
                );
              }

              return (
                <Link key={item.title} href={item.href}>
                  {cardInner}
                </Link>
              );
            })}
          </div>
        </section>

        {/* 2. DAFTAR KELAS (Horizontal Scroll Cards matching "Kategori Kelas") */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base sm:text-lg font-extrabold text-navy-900">
              Daftar Kelas
            </h2>
            <Link
              href="/classes"
              className="text-xs sm:text-sm font-bold text-royal-600 underline underline-offset-4 hover:text-royal-700"
            >
              Lihat Semua
            </Link>
          </div>

          {classSubjects.length === 0 ? (
            <div className="bg-white rounded-2xl p-5 border border-slate-100 text-sm text-slate-500 shadow-soft">
              Belum ada jadwal kelas yang terdaftar untuk akun ini.
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
              {classSubjects.map((cs, idx) => {
                const isBlueCard = idx % 2 === 1;
                const targetHref =
                  user.role === "murid"
                    ? "/scan"
                    : cs.activesessionid
                    ? `/qr-session?sessionId=${cs.activesessionid}`
                    : `/qr-session?classSubjectId=${cs.id}`;

                return (
                  <Link
                    key={cs.id}
                    href={targetHref}
                    className={`min-w-[172px] sm:min-w-[205px] rounded-2xl p-4 text-white shadow-card transition-transform hover:-translate-y-0.5 shrink-0 flex flex-col justify-between ${
                      isBlueCard
                        ? "bg-gradient-to-br from-[#1C5BC4] to-[#2D7BE5]"
                        : "bg-gradient-to-br from-[#0F203B] to-[#1D3964]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-blue-50">
                          {cs.classname}
                        </span>
                        {cs.hasactivesession && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-[10px] font-extrabold text-white">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                            LIVE
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2.5 font-extrabold text-sm sm:text-base leading-snug">
                        {cs.subjectname}
                      </h3>
                      <p className="text-[11px] text-blue-100/85 mt-0.5">
                        *{cs.sessioncount} Pertemuan • {cs.teachername.split(" ")[0]}
                      </p>
                    </div>

                    <div className="mt-3.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-white/20 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#19C864]"
                          style={{ width: `${cs.percentage}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold">{cs.percentage}%</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. AKTIVITAS HARIAN */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base sm:text-lg font-extrabold text-navy-900">
              Aktivitas Harian
            </h2>
            <Link
              href="/rekap"
              className="text-xs font-bold text-royal-600 hover:underline"
            >
              Semua Riwayat
            </Link>
          </div>

          {recentActivities.length === 0 ? (
            <div className="bg-white rounded-2xl p-5 border border-slate-100 text-sm text-slate-500 shadow-soft">
              Belum ada aktivitas absensi terbaru.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {recentActivities.map((act) => {
                const timeStr = new Date(act.scannedat).toLocaleTimeString(
                  "id-ID",
                  {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Jakarta",
                  }
                );
                const statusBadge =
                  act.status === "hadir"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : act.status === "terlambat"
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-blue-50 text-royal-700 border-blue-200";

                return (
                  <div
                    key={act.id}
                    className="bg-white rounded-2xl p-3.5 shadow-soft border border-slate-100 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-royal-600 flex items-center justify-center shrink-0 font-extrabold text-xs">
                        {act.classname.slice(0, 4)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-navy-900 truncate">
                          {user.role === "murid"
                            ? act.subjectname
                            : `${act.studentname} • ${act.subjectname}`}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {act.topic || act.sessioncode} • {timeStr} WIB
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase border shrink-0 ${statusBadge}`}
                    >
                      {act.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* NOTIFICATION DRAWER / MODAL */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setNotifOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-card max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-extrabold text-navy-900">
                Notifikasi Terbaru
              </h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="text-xs font-bold text-slate-500 px-2.5 py-1 rounded-lg bg-slate-100"
              >
                Tutup
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada notifikasi baru.</p>
            ) : (
              <div className="space-y-2.5">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-navy-900">{n.title}</p>
                      <span className="text-[11px] font-semibold text-royal-600">
                        {n.time}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MORE OVERFLOW MENU DRAWER */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />
            <h3 className="text-lg font-extrabold text-navy-900 mb-3">
              Menu Tambahan
            </h3>
            <div className="space-y-2">
              <Link
                href="/profile"
                onClick={() => setMoreOpen(false)}
                className="block px-4 py-3 rounded-2xl bg-slate-50 hover:bg-slate-100 text-sm font-bold text-navy-900"
              >
                Data Pribadi & Ganti Password
              </Link>
              <Link
                href="/rekap"
                onClick={() => setMoreOpen(false)}
                className="block px-4 py-3 rounded-2xl bg-slate-50 hover:bg-slate-100 text-sm font-bold text-navy-900"
              >
                Rekap & Laporan Kehadiran
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  loadDashboard(true);
                }}
                className="w-full text-left px-4 py-3 rounded-2xl bg-blue-50 hover:bg-blue-100 text-sm font-bold text-royal-700"
              >
                Sinkronkan Data Terbaru (Neon)
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-4 py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-sm font-bold text-rose-600"
              >
                Keluar dari Akun
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
