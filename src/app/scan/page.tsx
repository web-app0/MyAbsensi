"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SessionUser } from "@/types";
import { AppShell } from "@/components/AppShell";
import { IconQrScan } from "@/components/Icons";
import { getCachedData, invalidateCachePrefix, setCachedData } from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

interface ScanResultRecord {
  attendancecode: string;
  status: string;
  scannedat: string;
  classname: string;
  subjectname: string;
  teachername: string;
  sessioncode: string;
  qrseq: number;
}

export default function StudentScanPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [user, setUser] = useState<SessionUser | null>(() =>
    getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [authLoading, setAuthLoading] = useState<boolean>(
    () => !getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [scanResult, setScanResult] = useState<ScanResultRecord | null>(null);
  const [scanError, setScanError] = useState("");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scannerRef = useRef<any>(null);
  const lockRef = useRef(false);

  useEffect(() => {
    if (getCachedData<SessionUser>("auth:me", 300_000)) {
      setAuthLoading(false);
      return;
    }
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const json = await res.json();
        setCachedData("auth:me", json.user);
        setUser(json.user);
      } catch {
        showToast("Gagal memeriksa akun.", "error");
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [router, showToast]);

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // Ignore stop errors if already stopped
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const submitToken = useCallback(
    async (tokenValue: string) => {
      if (lockRef.current) return;
      lockRef.current = true;
      setSubmitting(true);
      setScanError("");

      try {
        const res = await fetch("/api/attendance/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: tokenValue.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          setScanError(data.error || "Gagal memproses QR.");
          showToast(data.error || "Scan QR gagal.", "error");
          return;
        }

        await stopCamera();
        invalidateCachePrefix("dashboard");
        invalidateCachePrefix("rekap");
        setScanResult(data.record);
        showToast("Absensi berhasil dicatat!", "success");
      } catch {
        setScanError("Koneksi gagal saat mengirim data absen.");
      } finally {
        setSubmitting(false);
        setTimeout(() => {
          lockRef.current = false;
        }, 1200);
      }
    },
    [showToast, stopCamera]
  );

  const startCamera = async () => {
    setCameraError("");
    setScanError("");
    setScanResult(null);

    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (scannerRef.current) {
        await stopCamera();
      }
      const instance = new Html5Qrcode("qr-reader-box");
      scannerRef.current = instance;
      setCameraActive(true);

      await instance.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        (decodedText) => {
          if (!lockRef.current) {
            submitToken(decodedText);
          }
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      setCameraActive(false);
      const msg =
        err instanceof Error
          ? err.message
          : "Kamera tidak dapat diakses. Izinkan akses kamera di browser atau gunakan input kode manual.";
      setCameraError(msg);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (user.role !== "murid") {
    return (
      <AppShell user={user}>
        <div className="px-4 py-10 max-w-md mx-auto">
          <div className="bg-white rounded-3xl p-6 shadow-card border border-slate-100 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-royal-600 flex items-center justify-center mb-4">
              <IconQrScan className="w-8 h-8" />
            </div>
            <h1 className="text-lg font-extrabold text-navy-900">
              Halaman Khusus Murid
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Akun Anda berperan sebagai <strong className="uppercase">{user.role}</strong>.
              Untuk menampilkan kode QR absensi kepada murid, silakan buka halaman Tampil QR Guru.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Link
                href="/qr-session"
                className="w-full py-3 rounded-2xl bg-navy-900 text-white font-bold text-sm"
              >
                Buka Halaman Tampil QR
              </Link>
              <Link
                href="/"
                className="w-full py-3 rounded-2xl bg-slate-100 text-navy-800 font-bold text-sm"
              >
                Kembali ke Beranda
              </Link>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      {/* Compact Header */}
      <div className="bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] px-5 pt-6 pb-10 text-white md:rounded-b-3xl md:mx-4 md:mt-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold">Scan QR Absensi</h1>
            <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
              {user.fullname} • {user.classname || "Belum ada kelas"}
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

      <div className="px-4 md:px-8 -mt-6 space-y-4 max-w-xl mx-auto">
        {scanResult ? (
          <div className="bg-white rounded-3xl p-6 shadow-card border border-emerald-100 text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" className="w-8 h-8">
                <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
              </svg>
            </div>
            <span
              className={`inline-block px-3.5 py-1 rounded-full text-xs font-extrabold uppercase ${
                scanResult.status === "hadir"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              Status: {scanResult.status}
            </span>
            <h2 className="mt-3 text-xl font-extrabold text-navy-900">
              Absensi Berhasil Tercatat!
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Kode QR #{scanResult.qrseq} otomatis terganti untuk murid berikutnya.
            </p>

            <div className="mt-5 bg-slate-50 rounded-2xl p-4 text-left space-y-2 text-sm border border-slate-100">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Mata Pelajaran</span>
                <span className="font-bold text-navy-900 text-right">
                  {scanResult.subjectname}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Kelas</span>
                <span className="font-bold text-navy-900">{scanResult.classname}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Guru</span>
                <span className="font-bold text-navy-900 text-right">
                  {scanResult.teachername}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Kode Bukti</span>
                <span className="font-mono font-bold text-royal-600">
                  {scanResult.attendancecode}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Waktu Tercatat</span>
                <span className="font-bold text-navy-900">
                  {new Date(scanResult.scannedat).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    timeZone: "Asia/Jakarta",
                  })}{" "}
                  WIB
                </span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <Link
                href="/"
                className="py-3 rounded-2xl bg-navy-900 text-white font-bold text-sm"
              >
                Ke Beranda
              </Link>
              <Link
                href="/rekap"
                className="py-3 rounded-2xl bg-blue-50 text-royal-700 font-bold text-sm"
              >
                Lihat Riwayat
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Camera Card */}
            <div className="bg-white rounded-3xl p-5 shadow-card border border-slate-100">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="font-extrabold text-navy-900 text-base">
                    Kamera Pemindai QR
                  </h2>
                  <p className="text-xs text-slate-500">
                    Arahkan kamera ke kode QR di layar Guru.
                  </p>
                </div>
                {cameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold"
                  >
                    Matikan
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="px-3.5 py-2 rounded-xl bg-royal-500 text-white text-xs font-bold shadow-soft"
                  >
                    Aktifkan Kamera
                  </button>
                )}
              </div>

              <div className="relative rounded-2xl overflow-hidden bg-navy-950 min-h-[260px] flex items-center justify-center">
                <div id="qr-reader-box" className="w-full" />
                {!cameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
                    <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-3">
                      <IconQrScan className="w-8 h-8 text-blue-300" />
                    </div>
                    <p className="text-sm font-bold">Kamera Siap Dipindai</p>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      Tekan tombol &quot;Aktifkan Kamera&quot; di atas, lalu arahkan ke QR milik guru.
                    </p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2D7BE5] to-[#4A9EFF] text-white text-xs font-extrabold shadow-fab"
                    >
                      Buka Kamera Sekarang
                    </button>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="mt-3 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 font-medium">
                  Kamera tidak terbuka otomatis: {cameraError}. Anda bisa memakai input kode token di bawah ini.
                </div>
              )}

              {scanError && (
                <div className="mt-3 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs sm:text-sm text-rose-700 font-semibold">
                  {scanError}
                </div>
              )}

              {submitting && (
                <div className="mt-3 rounded-2xl bg-blue-50 p-3 text-xs font-bold text-royal-700 text-center">
                  Memvalidasi token QR 1x pakai ke database Neon...
                </div>
              )}
            </div>

            {/* Fallback Manual Token Input */}
            <div className="bg-white rounded-3xl p-5 shadow-soft border border-slate-100">
              <h3 className="text-sm font-extrabold text-navy-900">
                Input Kode Token Manual (Cadangan)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Jika kamera bermasalah, ketik kode token yang tampil di bawah QR Guru.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (manualToken.trim()) {
                    submitToken(manualToken);
                  }
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  placeholder="Contoh: MYABS-1-..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-mono text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
                />
                <button
                  type="submit"
                  disabled={submitting || !manualToken.trim()}
                  className="px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold disabled:opacity-50"
                >
                  Kirim
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
