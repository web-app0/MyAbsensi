"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { SessionUser } from "@/types";
import {
  IconChart,
  IconGrid,
  IconHome,
  IconQrScan,
  IconUser,
} from "./Icons";
import { invalidateCachePrefix } from "@/lib/client-cache";
import { useToast } from "./ToastContext";

interface AppShellProps {
  user: SessionUser;
  children: React.ReactNode;
  hideBottomNav?: boolean;
}

export function AppShell({ user, children, hideBottomNav = false }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [moreOpen, setMoreOpen] = useState(false);

  const centerRoute =
    user.role === "murid"
      ? "/scan"
      : user.role === "guru"
      ? "/qr-session"
      : "/admin";

  const centerLabel =
    user.role === "murid"
      ? "Scan QR"
      : user.role === "guru"
      ? "Tampil QR"
      : "Kelola";

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    invalidateCachePrefix();
    showToast("Berhasil keluar dari akun.", "info");
    router.replace("/login");
  };

  const navItems = [
    { href: "/", label: "Beranda", match: (p: string) => p === "/" },
    {
      href: "/classes",
      label: "Kelas",
      match: (p: string) => p.startsWith("/classes"),
    },
    {
      href: "/rekap",
      label: "Rekap",
      match: (p: string) => p.startsWith("/rekap"),
    },
    {
      href: "/profile",
      label: "Profil",
      match: (p: string) => p.startsWith("/profile"),
    },
  ];

  return (
    <div className="min-h-screen bg-[#F3F6FB] flex flex-col">
      {/* Desktop Top Navigation Bar (visible on md+ screens) */}
      <header className="hidden md:block sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] flex items-center justify-center text-white shadow-soft">
              <IconQrScan className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-navy-900 tracking-tight text-base">
                My Absensi
              </span>
              <span className="ml-2 text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-royal-600">
                {user.role}
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5">
            {navItems.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-all ${
                    active
                      ? "bg-navy-800 text-white shadow-soft"
                      : "text-slate-600 hover:bg-slate-100 hover:text-navy-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href={centerRoute}
              className={`ml-1 px-4 py-2 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#2563EB] to-[#3B82F6] shadow-soft hover:opacity-95 transition-all flex items-center gap-1.5`}
            >
              <IconQrScan className="w-4 h-4" />
              {centerLabel}
            </Link>
            {user.role === "admin" && pathname !== "/qr-session" && (
              <Link
                href="/qr-session"
                className="px-3 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Pantau QR
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="ml-2 px-3 py-2 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
            >
              Keluar
            </button>
          </nav>
        </div>
      </header>

      {/* Main Responsive Content Container */}
      <main className="flex-1 w-full max-w-5xl mx-auto pb-28 md:pb-10">
        {children}
      </main>

      {/* Mobile Floating Bottom Navigation Bar (matching reference image!) */}
      {!hideBottomNav && (
        <nav
          aria-label="Navigasi Utama"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md rounded-t-[26px] shadow-nav border-t border-slate-100 px-3 pt-2 pb-3"
        >
          <div className="max-w-md mx-auto grid grid-cols-5 items-center">
            {/* 1. Beranda */}
            <Link
              href="/"
              className={`flex flex-col items-center justify-center py-1 transition-colors ${
                pathname === "/" ? "text-navy-900" : "text-slate-400"
              }`}
            >
              <IconHome className="w-6 h-6" filled={pathname === "/"} />
              <span
                className={`mt-1 w-1.5 h-1.5 rounded-full transition-opacity ${
                  pathname === "/" ? "bg-navy-900 opacity-100" : "opacity-0"
                }`}
              />
            </Link>

            {/* 2. Kelas */}
            <Link
              href="/classes"
              className={`flex flex-col items-center justify-center py-1 transition-colors ${
                pathname.startsWith("/classes")
                  ? "text-navy-900"
                  : "text-slate-400"
              }`}
            >
              <IconGrid className="w-6 h-6" />
              <span
                className={`mt-1 w-1.5 h-1.5 rounded-full transition-opacity ${
                  pathname.startsWith("/classes")
                    ? "bg-navy-900 opacity-100"
                    : "opacity-0"
                }`}
              />
            </Link>

            {/* 3. Iconic Center Floating Action Button */}
            <div className="flex justify-center">
              <Link
                href={centerRoute}
                aria-label={centerLabel}
                className="-mt-9 w-16 h-16 rounded-full bg-gradient-to-br from-[#3B8BFF] to-[#1D5ED1] text-white border-[4px] border-[#F3F6FB] shadow-fab flex items-center justify-center active:scale-95 transition-transform"
              >
                <IconQrScan className="w-7 h-7" />
              </Link>
            </div>

            {/* 4. Rekap */}
            <Link
              href="/rekap"
              className={`flex flex-col items-center justify-center py-1 transition-colors ${
                pathname.startsWith("/rekap")
                  ? "text-navy-900"
                  : "text-slate-400"
              }`}
            >
              <IconChart className="w-6 h-6" />
              <span
                className={`mt-1 w-1.5 h-1.5 rounded-full transition-opacity ${
                  pathname.startsWith("/rekap")
                    ? "bg-navy-900 opacity-100"
                    : "opacity-0"
                }`}
              />
            </Link>

            {/* 5. Profil */}
            <Link
              href="/profile"
              className={`flex flex-col items-center justify-center py-1 transition-colors ${
                pathname.startsWith("/profile")
                  ? "text-navy-900"
                  : "text-slate-400"
              }`}
            >
              <IconUser className="w-6 h-6" />
              <span
                className={`mt-1 w-1.5 h-1.5 rounded-full transition-opacity ${
                  pathname.startsWith("/profile")
                    ? "bg-navy-900 opacity-100"
                    : "opacity-0"
                }`}
              />
            </Link>
          </div>
        </nav>
      )}

      {/* Optional Mobile Overflow Menu Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl p-6 shadow-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4" />
            <h3 className="font-bold text-navy-900 text-base mb-3">Menu Lainnya</h3>
            <div className="flex flex-col gap-2">
              <Link
                href="/profile"
                onClick={() => setMoreOpen(false)}
                className="px-4 py-3 rounded-xl bg-slate-50 font-semibold text-sm text-navy-800"
              >
                Data Pribadi
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-3 rounded-xl bg-rose-50 font-semibold text-sm text-rose-600 text-left"
              >
                Keluar Akun
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
