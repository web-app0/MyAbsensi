"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { IconQrScan } from "@/components/Icons";
import { useToast } from "@/components/ToastContext";
import { invalidateCachePrefix, setCachedData } from "@/lib/client-cache";

const LAST_USER_STORAGE_KEY = "myabsensi_last_username";

export default function LoginPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    try {
      const savedUsername = window.localStorage.getItem(LAST_USER_STORAGE_KEY);
      if (savedUsername) {
        setUsername(savedUsername);
      }
    } catch {
      // Ignore storage access restrictions
    }

    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (json?.user) {
            setCachedData("auth:me", json.user);
            router.replace("/");
            return;
          }
        }
      } catch {
        // Proceed to login form
      } finally {
        setCheckingSession(false);
      }
    })();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const cleanUser = username.trim();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUser,
          password,
          rememberMe,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Login gagal.");
        setLoading(false);
        return;
      }

      try {
        if (rememberMe) {
          window.localStorage.setItem(LAST_USER_STORAGE_KEY, cleanUser);
        } else {
          window.localStorage.removeItem(LAST_USER_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }

      invalidateCachePrefix();
      setCachedData("auth:me", data.user);
      showToast(`Selamat datang, ${data.user.fullname}!`, "success");
      router.replace("/");
    } catch {
      setErrorMsg("Koneksi gagal. Pastikan server dan database Neon aktif.");
      setLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
          <p className="text-xs font-bold text-navy-800">Memeriksa sesi perangkat...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F6FB] flex flex-col justify-between">
      {/* Top Hero Gradient matching Dashboard theme */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#1E4D8C] via-[#276AD0] to-[#3E8CF2] pt-12 pb-24 px-6 text-white">
        <div className="pointer-events-none absolute -top-12 -right-12 w-56 h-56 rounded-full border-[26px] border-white/10" />
        <div className="pointer-events-none absolute top-20 -right-20 w-44 h-44 rounded-full bg-white/5" />

        <div className="max-w-md mx-auto flex items-center gap-3.5 relative z-10">
          <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-soft">
            <IconQrScan className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">My Absensi</h1>
            <p className="text-xs sm:text-sm text-blue-100 font-medium">
              Absensi QR Dinamis 1x Pakai • Anti Titip Absen
            </p>
          </div>
        </div>
      </div>

      {/* Main Login Card */}
      <div className="flex-1 px-4 -mt-14 pb-10 relative z-20">
        <div className="max-w-md mx-auto bg-white rounded-[26px] shadow-card border border-slate-100 p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-extrabold text-navy-900">Masuk Akun</h2>
            <p className="text-sm text-slate-500 mt-1">
              Masukkan username dan password untuk melanjutkan.
            </p>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5"
              >
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-navy-900 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-royal-500 focus:bg-white transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPass ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-3.5 pr-20 rounded-2xl bg-slate-50 border border-slate-200 text-navy-900 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-royal-500 focus:bg-white transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg text-xs font-bold text-royal-600 hover:bg-blue-50 transition-colors"
                >
                  {showPass ? "Tutup" : "Lihat"}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-navy-800 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded accent-royal-600"
              />
              <span>Tetap masuk di perangkat ini</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#132644] to-[#1D4E9E] text-white font-bold text-sm shadow-card hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {loading ? "Memverifikasi Akun..." : "Masuk Sekarang"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
