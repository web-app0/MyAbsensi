"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SessionUser } from "@/types";
import { AppShell } from "@/components/AppShell";
import { getCachedData, invalidateCachePrefix, setCachedData } from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

const AVATAR_COLORS = [
  "#132644",
  "#1D4E9E",
  "#2D7BE5",
  "#19C864",
  "#0EA5E9",
  "#D97706",
];

export default function ProfilePage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [user, setUser] = useState<SessionUser | null>(() =>
    getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedData<SessionUser>("auth:me", 300_000)
  );
  const [saving, setSaving] = useState(false);

  const [fullname, setFullname] = useState(() => user?.fullname || "");
  const [phone, setPhone] = useState(() => user?.phone || "");
  const [email, setEmail] = useState(() => user?.email || "");
  const [avatarcolor, setAvatarcolor] = useState(
    () => user?.avatarcolor || "#2D7BE5"
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (getCachedData<SessionUser>("auth:me", 300_000)) {
      setLoading(false);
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
        const u: SessionUser = json.user;
        setCachedData("auth:me", u);
        setUser(u);
        setFullname(u.fullname);
        setPhone(u.phone || "");
        setEmail(u.email || "");
        setAvatarcolor(u.avatarcolor || "#2D7BE5");
      } catch {
        showToast("Gagal memuat data pribadi.", "error");
      } finally {
        setLoading(false);
      }
    })();
  }, [router, showToast]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullname,
          phone,
          email,
          avatarcolor,
          currentPassword,
          newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal menyimpan profil.", "error");
        return;
      }
      setUser(json.user);
      setCachedData("auth:me", json.user);
      setCurrentPassword("");
      setNewPassword("");
      invalidateCachePrefix("dashboard");
      showToast("Data pribadi berhasil diperbarui!", "success");
    } catch {
      showToast("Koneksi bermasalah saat menyimpan.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    invalidateCachePrefix();
    router.replace("/login");
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  const initials = user.fullname
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  return (
    <AppShell user={user}>
      <div className="bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] px-5 pt-6 pb-16 text-white md:rounded-b-3xl md:mx-4 md:mt-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-extrabold">Data Pribadi</h1>
          <Link
            href="/"
            className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
          >
            Beranda
          </Link>
        </div>
      </div>

      <div className="px-4 md:px-8 -mt-10 max-w-2xl mx-auto space-y-4">
        {/* Identity Summary Card */}
        <div className="bg-gradient-to-br from-[#0F203B] to-[#1A3560] rounded-3xl p-5 text-white shadow-card flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl border-2 border-white/40 flex items-center justify-center font-extrabold text-xl shrink-0"
            style={{ backgroundColor: avatarcolor }}
          >
            {initials}
          </div>
          <div className="min-w-0">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold uppercase">
              {user.role} • {user.usercode}
            </span>
            <h2 className="mt-1 text-lg font-extrabold truncate">{user.fullname}</h2>
            <p className="text-xs text-blue-100/90">
              Username: <strong>@{user.username}</strong>
              {user.identitynumber ? ` • NIS/NIP: ${user.identitynumber}` : ""}
              {user.classname ? ` • ${user.classname}` : ""}
            </p>
          </div>
        </div>

        {/* Profile Edit Form */}
        <form
          onSubmit={handleSave}
          className="bg-white rounded-3xl p-5 sm:p-6 shadow-card border border-slate-100 space-y-4"
        >
          <h3 className="text-base font-extrabold text-navy-900">
            Ubah Informasi Pribadi
          </h3>

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              value={fullname}
              onChange={(e) => setFullname(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-navy-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                No. HP / WhatsApp
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-navy-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@sekolah.id"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-navy-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">
              Warna Avatar
            </label>
            <div className="flex items-center gap-2.5">
              {AVATAR_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setAvatarcolor(col)}
                  aria-label={`Pilih warna ${col}`}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    avatarcolor === col
                      ? "ring-2 ring-offset-2 ring-navy-900 scale-110"
                      : "opacity-80"
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-sm font-extrabold text-navy-900 mb-2">
              Ganti Password (Opsional)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Password lama"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-navy-900"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password baru (min 6 karakter)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-navy-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 sm:flex-none px-6 py-3 rounded-2xl bg-gradient-to-r from-[#132644] to-[#1D4E9E] text-white font-bold text-sm shadow-soft disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-5 py-3 rounded-2xl bg-rose-50 text-rose-600 font-bold text-sm hover:bg-rose-100"
            >
              Keluar Akun
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
