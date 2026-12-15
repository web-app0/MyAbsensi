"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import type { AttendanceStatus, SessionUser } from "@/types";
import { AppShell } from "@/components/AppShell";
import { IconQrScan } from "@/components/Icons";
import { getCachedData, invalidateCachePrefix, setCachedData } from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

interface ClassSubjectOption {
  id: number;
  classname: string;
  subjectname: string;
  teachername: string;
  scheduleinfo: string;
}

interface SessionSummaryRow {
  id: number;
  sessioncode: string;
  topic: string;
  status: "active" | "closed";
  lateminutes: number;
  startedat: string;
  classname: string;
  subjectname: string;
  attendee_count: number;
}

interface LiveSessionDetail {
  session: {
    id: number;
    sessioncode: string;
    classname: string;
    subjectname: string;
    teachername: string;
    topic: string;
    status: "active" | "closed";
    lateminutes: number;
    startedat: string;
    latethreshold: string;
  };
  activeToken: {
    id: number;
    token: string;
    seqno: number;
    expiresat: string;
    secondsleft: number;
  } | null;
  attendees: Array<{
    id: number;
    attendancecode: string;
    studentid: number;
    fullname: string;
    identitynumber: string;
    status: AttendanceStatus;
    scannedat: string;
    note: string;
  }>;
  roster: Array<{
    id: number;
    fullname: string;
    identitynumber: string;
    status: AttendanceStatus | null;
  }>;
}

function QrSessionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast, confirmAction } = useToast();

  const initialSessionParam = Number(searchParams.get("sessionId") || 0);
  const initialCsParam = Number(searchParams.get("classSubjectId") || 0);
  const initialProjector = searchParams.get("projector") === "1";

  const [user, setUser] = useState<SessionUser | null>(() =>
    getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [csOptions, setCsOptions] = useState<ClassSubjectOption[]>([]);
  const [sessionsList, setSessionsList] = useState<SessionSummaryRow[]>([]);

  const [selectedCsId, setSelectedCsId] = useState<number>(initialCsParam);
  const [topic, setTopic] = useState("Pertemuan Kelas");
  const [lateMinutes, setLateMinutes] = useState(15);
  const [creating, setCreating] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<number>(initialSessionParam);
  const [liveData, setLiveData] = useState<LiveSessionDetail | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [projectorMode, setProjectorMode] = useState<boolean>(initialProjector);
  const [liveTab, setLiveTab] = useState<"scanned" | "roster">("scanned");
  const [latestJoinName, setLatestJoinName] = useState<string>("");

  const prevAttendeeCountRef = useRef<number>(0);
  const rotatingRef = useRef<boolean>(false);

  const loadOverview = useCallback(async () => {
    try {
      const cachedUser = getCachedData<SessionUser>("auth:me", 300_000);
      if (cachedUser?.role === "murid") {
        setUser(cachedUser);
        setLoading(false);
        return;
      }

      const [meRes, sessRes] = await Promise.all([
        cachedUser ? Promise.resolve(null) : fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/sessions", { cache: "no-store" }),
      ]);

      if (meRes) {
        if (meRes.status === 401) {
          router.replace("/login");
          return;
        }
        const meJson = await meRes.json();
        setCachedData("auth:me", meJson.user);
        setUser(meJson.user);
        if (meJson.user?.role === "murid") {
          setLoading(false);
          return;
        }
      } else if (sessRes.status === 401) {
        router.replace("/login");
        return;
      }

      const sessJson = await sessRes.json();
      if (sessRes.ok) {
        setCsOptions(sessJson.classSubjects || []);
        setSessionsList(sessJson.sessions || []);
        if (!initialCsParam && sessJson.classSubjects?.[0]) {
          setSelectedCsId((prev) => prev || sessJson.classSubjects[0].id);
        }
        if (!initialSessionParam) {
          const liveOne = (sessJson.sessions || []).find(
            (s: SessionSummaryRow) => s.status === "active"
          );
          if (liveOne) {
            setActiveSessionId((prev) => prev || liveOne.id);
          }
        }
      }
    } catch {
      showToast("Gagal memuat data sesi.", "error");
    } finally {
      setLoading(false);
    }
  }, [initialCsParam, initialSessionParam, router, showToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const fetchLiveSession = useCallback(async (sid: number) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/sessions/${sid}`, { cache: "no-store" });
      if (!res.ok) return;
      const json: LiveSessionDetail = await res.json();

      if (
        prevAttendeeCountRef.current > 0 &&
        json.attendees.length > prevAttendeeCountRef.current
      ) {
        const newest = json.attendees[0];
        if (newest) {
          setLatestJoinName(`${newest.fullname} (${newest.status.toUpperCase()})`);
          setTimeout(() => setLatestJoinName(""), 5000);
        }
      }
      prevAttendeeCountRef.current = json.attendees.length;

      setLiveData(json);
      if (json.activeToken) {
        setSecondsLeft(json.activeToken.secondsleft);
      }
    } catch {
      // Silent retry on next poll
    }
  }, []);

  // Poll live session every 2.2s while tab is visible so QR swaps cleanly after student scan
  useEffect(() => {
    if (!activeSessionId) return;
    prevAttendeeCountRef.current = 0;
    fetchLiveSession(activeSessionId);

    const pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchLiveSession(activeSessionId);
      }
    }, 2200);

    return () => clearInterval(pollTimer);
  }, [activeSessionId, fetchLiveSession]);

  // Local 1s countdown + auto-rotate when 0
  useEffect(() => {
    if (!liveData || liveData.session.status !== "active") return;
    const tick = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (!rotatingRef.current && activeSessionId) {
            rotatingRef.current = true;
            fetch(`/api/sessions/${activeSessionId}/rotate`, { method: "POST" })
              .then(() => fetchLiveSession(activeSessionId))
              .finally(() => {
                rotatingRef.current = false;
              });
          }
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [activeSessionId, fetchLiveSession, liveData]);

  // Generate sharp QR SVG/DataURL whenever token changes
  useEffect(() => {
    const tokenVal = liveData?.activeToken?.token;
    if (!tokenVal) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(tokenVal, {
      width: projectorMode ? 440 : 320,
      margin: 2,
      color: {
        dark: "#0F203B",
        light: "#FFFFFF",
      },
      errorCorrectionLevel: "M",
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [liveData?.activeToken?.token, projectorMode]);

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCsId) {
      showToast("Pilih Kelas & Mata Pelajaran dulu.", "error");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classsubjectid: selectedCsId,
          topic: topic.trim(),
          lateminutes: lateMinutes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal memulai sesi.", "error");
        return;
      }
      invalidateCachePrefix("dashboard");
      showToast("Sesi QR dinamis berhasil dibuka!", "success");
      setActiveSessionId(json.session.id);
      loadOverview();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleManualRotate = async () => {
    if (!activeSessionId) return;
    const res = await fetch(`/api/sessions/${activeSessionId}/rotate`, {
      method: "POST",
    });
    if (res.ok) {
      showToast("Kode QR diperbarui.", "info");
      fetchLiveSession(activeSessionId);
    }
  };

  const handleCloseSession = async () => {
    if (!activeSessionId) return;
    const ok = await confirmAction({
      title: "Tutup Sesi Absensi?",
      message:
        "Setelah ditutup, QR tidak bisa lagi dipindai oleh murid untuk pertemuan ini.",
      confirmLabel: "Ya, Tutup Sesi",
      danger: true,
    });
    if (!ok) return;

    const res = await fetch(`/api/sessions/${activeSessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close" }),
    });
    if (res.ok) {
      invalidateCachePrefix("dashboard");
      showToast("Sesi absensi ditutup.", "success");
      setProjectorMode(false);
      fetchLiveSession(activeSessionId);
      loadOverview();
    }
  };

  const handleManualMark = async (
    studentid: number,
    status: AttendanceStatus
  ) => {
    if (!activeSessionId) return;
    const res = await fetch(`/api/sessions/${activeSessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark", studentid, status }),
    });
    if (res.ok) {
      invalidateCachePrefix("dashboard");
      invalidateCachePrefix("rekap");
      showToast(`Status murid diubah menjadi ${status.toUpperCase()}.`, "success");
      fetchLiveSession(activeSessionId);
    } else {
      showToast("Gagal mengubah status.", "error");
    }
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (user.role === "murid") {
    return (
      <AppShell user={user}>
        <div className="px-4 py-10 max-w-md mx-auto">
          <div className="bg-white rounded-3xl p-6 shadow-card border border-slate-100 text-center">
            <h1 className="text-lg font-extrabold text-navy-900">
              Halaman Khusus Guru
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Murid tidak dapat membuat atau menampilkan kode QR guru. Silakan gunakan halaman Scan QR untuk melakukan absensi.
            </p>
            <Link
              href="/scan"
              className="mt-5 block w-full py-3 rounded-2xl bg-royal-500 text-white font-bold text-sm"
            >
              Buka Halaman Scan QR
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  // Fullscreen Projector Overlay
  if (projectorMode && liveData?.session.status === "active") {
    return (
      <div className="min-h-screen bg-[#0D1B33] text-white flex flex-col justify-between p-6 md:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-extrabold border border-emerald-400/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              MODE PROYEKTOR LIVE • 1 QR = 1 MURID
            </span>
            <h1 className="mt-2 text-2xl md:text-3xl font-extrabold">
              {liveData.session.classname} — {liveData.session.subjectname}
            </h1>
            <p className="text-sm text-blue-200">
              {liveData.session.topic} • {liveData.session.teachername}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleManualRotate}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold"
            >
              Ganti QR
            </button>
            <button
              type="button"
              onClick={() => setProjectorMode(false)}
              className="px-4 py-2.5 rounded-xl bg-royal-500 hover:bg-royal-600 text-sm font-bold"
            >
              Keluar Proyektor
            </button>
          </div>
        </div>

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-6 max-w-6xl mx-auto w-full">
          {/* Giant QR Centerpiece */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="bg-white p-6 rounded-[32px] shadow-card">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt="Kode QR Absensi"
                  className="w-72 h-72 sm:w-96 sm:h-96 object-contain"
                />
              ) : (
                <div className="w-72 h-72 flex items-center justify-center text-navy-900 font-bold">
                  Memuat QR...
                </div>
              )}
            </div>

            <div className="mt-5 w-full max-w-md bg-white/10 rounded-2xl p-4">
              <div className="flex items-center justify-between text-sm font-bold">
                <span>QR #{liveData.activeToken?.seqno ?? 1}</span>
                <span className="text-emerald-300">
                  Berubah otomatis dalam {secondsLeft} detik
                </span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#19C864] transition-all duration-700"
                  style={{ width: `${Math.min(100, (secondsLeft / 60) * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] font-mono text-blue-200/80 truncate text-center">
                Token: {liveData.activeToken?.token}
              </p>
            </div>
          </div>

          {/* Real-time Attendees Panel */}
          <div className="lg:col-span-5 bg-white/10 backdrop-blur-md rounded-3xl p-5 border border-white/10 max-h-[520px] flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-extrabold">
                Baru Scan ({liveData.attendees.length})
              </h2>
              <span className="text-xs text-blue-200">Update Otomatis</span>
            </div>

            {latestJoinName && (
              <div className="mb-3 px-4 py-2.5 rounded-2xl bg-emerald-500 text-white font-extrabold text-sm animate-bounce">
                Baru Masuk: {latestJoinName}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {liveData.attendees.length === 0 ? (
                <p className="text-sm text-blue-200/80 py-8 text-center">
                  Menunggu murid pertama memindai kode QR...
                </p>
              ) : (
                liveData.attendees.map((a, idx) => (
                  <div
                    key={a.id}
                    className={`rounded-2xl px-4 py-3 flex items-center justify-between ${
                      idx === 0 ? "bg-emerald-500/20 border border-emerald-400/40" : "bg-white/5"
                    }`}
                  >
                    <div>
                      <p className="font-bold text-sm">{a.fullname}</p>
                      <p className="text-xs text-blue-200/80">
                        {new Date(a.scannedat).toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                          timeZone: "Asia/Jakarta",
                        })}{" "}
                        WIB
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase bg-white/15">
                      {a.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AppShell user={user}>
      <div className="bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] px-5 pt-6 pb-12 text-white md:rounded-b-3xl md:mx-4 md:mt-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold">Tampil QR Absensi (Guru)</h1>
            <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
              1 QR hanya untuk 1 murid • Otomatis berganti saat ada murid scan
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

      <div className="px-4 md:px-8 -mt-7 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Start Session Form + Recent Sessions */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-3xl p-5 shadow-card border border-slate-100">
            <h2 className="text-base font-extrabold text-navy-900 mb-3">
              Buka Sesi QR Baru
            </h2>
            <form onSubmit={handleStartSession} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Kelas & Mata Pelajaran
                </label>
                <select
                  value={selectedCsId}
                  onChange={(e) => setSelectedCsId(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
                >
                  {csOptions.length === 0 && (
                    <option value={0}>Belum ada jadwal kelas</option>
                  )}
                  {csOptions.map((cs) => (
                    <option key={cs.id} value={cs.id}>
                      {cs.classname} — {cs.subjectname}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Topik / Pertemuan
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Misal: Pertemuan 2 - Persamaan Linear"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Batas Tepat Waktu (Menit)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={lateMinutes}
                  onChange={(e) => setLateMinutes(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
                />
              </div>

              <button
                type="submit"
                disabled={creating || csOptions.length === 0}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#132644] to-[#1D4E9E] text-white font-bold text-sm shadow-soft hover:opacity-95 disabled:opacity-50"
              >
                {creating ? "Membuka Sesi..." : "Mulai & Tampilkan QR"}
              </button>
            </form>
          </div>

          {/* Session History Picker */}
          <div className="bg-white rounded-3xl p-5 shadow-soft border border-slate-100">
            <h3 className="text-sm font-extrabold text-navy-900 mb-3">
              Riwayat Sesi Terbaru
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {sessionsList.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada sesi dibuat.</p>
              ) : (
                sessionsList.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSessionId(s.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                      activeSessionId === s.id
                        ? "bg-blue-50 border-royal-400"
                        : "bg-slate-50 border-slate-100 hover:bg-slate-100"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-navy-900 truncate">
                        {s.classname} • {s.subjectname}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {s.topic} ({s.attendee_count} hadir)
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                        s.status === "active"
                          ? "bg-emerald-500 text-white"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {s.status === "active" ? "LIVE" : "Selesai"}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Active Dynamic QR Display & Real-Time Student List */}
        <div className="lg:col-span-7 space-y-4">
          {!liveData ? (
            <div className="bg-white rounded-3xl p-8 shadow-card border border-slate-100 text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 text-royal-600 flex items-center justify-center mb-3">
                <IconQrScan className="w-8 h-8" />
              </div>
              <h2 className="text-base font-extrabold text-navy-900">
                Belum Ada Sesi Dipilih
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Pilih kelas & mapel di sebelah kiri untuk memunculkan kode QR dinamis 1x pakai.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-card border border-slate-100">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-royal-600">
                      {liveData.session.sessioncode}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                        liveData.session.status === "active"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {liveData.session.status === "active" ? "Sesi Aktif" : "Ditutup"}
                    </span>
                  </div>
                  <h2 className="mt-1 text-lg font-extrabold text-navy-900">
                    {liveData.session.classname} — {liveData.session.subjectname}
                  </h2>
                  <p className="text-xs text-slate-500">{liveData.session.topic}</p>
                </div>

                {liveData.session.status === "active" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setProjectorMode(true)}
                      className="px-3.5 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold hover:opacity-95"
                    >
                      Mode Proyektor
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseSession}
                      className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold hover:bg-rose-100"
                    >
                      Tutup Sesi
                    </button>
                  </div>
                )}
              </div>

              {/* Dynamic Single-Use QR Block */}
              {liveData.session.status === "active" && liveData.activeToken && (
                <div className="py-5 flex flex-col items-center text-center border-b border-slate-100">
                  {latestJoinName && (
                    <div className="mb-3 px-4 py-2 rounded-full bg-emerald-500 text-white text-xs font-extrabold shadow-soft">
                      Baru Scan: {latestJoinName} — QR otomatis diperbarui!
                    </div>
                  )}

                  <div className="p-4 rounded-3xl bg-white border-2 border-blue-100 shadow-soft">
                    {qrDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={qrDataUrl}
                        alt="QR Absensi"
                        className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                      />
                    ) : (
                      <div className="w-56 h-56 flex items-center justify-center text-sm text-slate-400">
                        Menyiapkan QR...
                      </div>
                    )}
                  </div>

                  <div className="mt-4 w-full max-w-xs">
                    <div className="flex items-center justify-between text-xs font-bold text-navy-800">
                      <span>QR #{liveData.activeToken.seqno} (1x Pakai)</span>
                      <span className="text-royal-600">{secondsLeft} detik</span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-[#19C864] transition-all duration-700"
                        style={{
                          width: `${Math.min(100, (secondsLeft / 60) * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] font-mono text-slate-400 break-all">
                      {liveData.activeToken.token}
                    </p>
                    <button
                      type="button"
                      onClick={handleManualRotate}
                      className="mt-2.5 text-xs font-bold text-royal-600 hover:underline"
                    >
                      Putar Kode QR Sekarang
                    </button>
                  </div>
                </div>
              )}

              {/* Live Attendees & Class Roster Tabs */}
              <div className="mt-4">
                <div className="flex items-center gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => setLiveTab("scanned")}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      liveTab === "scanned"
                        ? "bg-navy-900 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Sudah Scan ({liveData.attendees.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveTab("roster")}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      liveTab === "roster"
                        ? "bg-navy-900 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Semua Murid ({liveData.roster.length})
                  </button>
                </div>

                {liveTab === "scanned" ? (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {liveData.attendees.length === 0 ? (
                      <p className="text-sm text-slate-500 py-4 text-center">
                        Belum ada murid yang scan QR pada sesi ini.
                      </p>
                    ) : (
                      liveData.attendees.map((a) => (
                        <div
                          key={a.id}
                          className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-sm font-bold text-navy-900">
                              {a.fullname}
                            </p>
                            <p className="text-xs text-slate-500">
                              {a.identitynumber || a.attendancecode} •{" "}
                              {new Date(a.scannedat).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                                timeZone: "Asia/Jakarta",
                              })}{" "}
                              WIB
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                              a.status === "hadir"
                                ? "bg-emerald-100 text-emerald-700"
                                : a.status === "terlambat"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-blue-100 text-royal-700"
                            }`}
                          >
                            {a.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {liveData.roster.map((st) => (
                      <div
                        key={st.id}
                        className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-bold text-navy-900">
                            {st.fullname}
                          </p>
                          <p className="text-xs text-slate-500">
                            NIS: {st.identitynumber || "-"} • Status:{" "}
                            <strong className="uppercase">
                              {st.status || "Belum Absen"}
                            </strong>
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          {(["hadir", "izin", "sakit", "alpha"] as AttendanceStatus[]).map(
                            (stt) => (
                              <button
                                key={stt}
                                type="button"
                                onClick={() => handleManualMark(st.id, stt)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase transition-colors ${
                                  st.status === stt
                                    ? "bg-navy-900 text-white"
                                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                {stt}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function QrSessionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
        </div>
      }
    >
      <QrSessionContent />
    </Suspense>
  );
}
