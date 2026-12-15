"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { SessionUser, UserRole } from "@/types";
import { AppShell } from "@/components/AppShell";
import { invalidateCachePrefix } from "@/lib/client-cache";
import { useToast } from "@/components/ToastContext";

interface AdminUserRow {
  id: number;
  usercode: string;
  username: string;
  fullname: string;
  role: UserRole;
  identitynumber: string;
  classid: number | null;
  classname: string | null;
  phone: string;
  email: string;
  isactive: boolean;
}

interface AcademicClass {
  id: number;
  classcode: string;
  classname: string;
  grade: string;
  studentcount: number;
}

interface AcademicSubject {
  id: number;
  subjectcode: string;
  subjectname: string;
}

interface AcademicAssignment {
  id: number;
  classid: number;
  classname: string;
  subjectid: number;
  subjectname: string;
  teacherid: number;
  teachername: string;
  scheduleinfo: string;
}

interface TeacherOption {
  id: number;
  usercode: string;
  fullname: string;
}

function parseCsvText(raw: string): Array<{
  username: string;
  password: string;
  fullname: string;
  role: UserRole;
  identitynumber: string;
  classname: string;
  phone: string;
  email: string;
}> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes(";") ? ";" : ",";
  const splitLine = (line: string) =>
    line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));

  const firstCols = splitLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCols.includes("username") || firstCols.includes("fullname") || firstCols.includes("nama");
  const startIdx = hasHeader ? 1 : 0;

  const out: Array<{
    username: string;
    password: string;
    fullname: string;
    role: UserRole;
    identitynumber: string;
    classname: string;
    phone: string;
    email: string;
  }> = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 3) continue;
    const roleRaw = (cols[3] || "murid").toLowerCase();
    const role: UserRole =
      roleRaw === "admin" || roleRaw === "guru" ? roleRaw : "murid";
    out.push({
      username: cols[0] || "",
      password: cols[1] || "123456",
      fullname: cols[2] || "",
      role,
      identitynumber: cols[4] || "",
      classname: cols[5] || "",
      phone: cols[6] || "",
      email: cols[7] || "",
    });
  }
  return out;
}

function AdminContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast, confirmAction } = useToast();

  const tabParam = searchParams.get("tab");
  const initialTab: "users" | "import" | "academics" =
    tabParam === "import"
      ? "import"
      : tabParam === "academics"
      ? "academics"
      : "users";

  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"users" | "import" | "academics">(initialTab);

  // Users tab state
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);

  // Modal create/edit user
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [formUsername, setFormUsername] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formFullname, setFormFullname] = useState("");
  const [formRole, setFormRole] = useState<UserRole>("murid");
  const [formIdentity, setFormIdentity] = useState("");
  const [formClassId, setFormClassId] = useState<number>(0);
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formActive, setFormActive] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  // Academics state
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [subjects, setSubjects] = useState<AcademicSubject[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [assignments, setAssignments] = useState<AcademicAssignment[]>([]);

  const [newClassName, setNewClassName] = useState("");
  const [newClassGrade, setNewClassGrade] = useState("");
  const [newSubjectName, setNewSubjectName] = useState("");
  const [assignClassId, setAssignClassId] = useState(0);
  const [assignSubjectId, setAssignSubjectId] = useState(0);
  const [assignTeacherId, setAssignTeacherId] = useState(0);
  const [assignSchedule, setAssignSchedule] = useState("");

  // CSV Import state
  const [csvRows, setCsvRows] = useState<ReturnType<typeof parseCsvText>>([]);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    inserted: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const loadAcademics = useCallback(async () => {
    const res = await fetch("/api/admin/academics", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setClasses(json.classes || []);
    setSubjects(json.subjects || []);
    setTeachers(json.teachers || []);
    setAssignments(json.classSubjects || []);
    if (json.classes?.[0]) {
      setAssignClassId((p) => p || json.classes[0].id);
      setFormClassId((p) => p || json.classes[0].id);
    }
    if (json.subjects?.[0]) {
      setAssignSubjectId((p) => p || json.subjects[0].id);
    }
    if (json.teachers?.[0]) {
      setAssignTeacherId((p) => p || json.teachers[0].id);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    const qs = new URLSearchParams({
      q: userSearch.trim(),
      role: roleFilter,
      page: String(page),
      limit: "10",
    }).toString();
    const res = await fetch(`/api/admin/users?${qs}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setUsersList(json.items || []);
    setTotalPages(json.totalPages || 1);
    setTotalUsers(json.total || 0);
  }, [page, roleFilter, userSearch]);

  useEffect(() => {
    (async () => {
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (meRes.status === 401) {
          router.replace("/login");
          return;
        }
        const meJson = await meRes.json();
        setUser(meJson.user);
        if (meJson.user?.role === "admin") {
          await Promise.all([loadAcademics(), loadUsers()]);
        }
      } catch {
        showToast("Gagal memuat panel admin.", "error");
      } finally {
        setLoading(false);
      }
    })();
  }, [loadAcademics, loadUsers, router, showToast]);

  useEffect(() => {
    if (user?.role === "admin") {
      loadUsers();
    }
  }, [loadUsers, user?.role]);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormUsername("");
    setFormPassword("");
    setFormFullname("");
    setFormRole("murid");
    setFormIdentity("");
    setFormClassId(classes[0]?.id || 0);
    setFormPhone("");
    setFormEmail("");
    setFormActive(true);
    setUserModalOpen(true);
  };

  const openEditModal = (u: AdminUserRow) => {
    setEditingUser(u);
    setFormUsername(u.username);
    setFormPassword("");
    setFormFullname(u.fullname);
    setFormRole(u.role);
    setFormIdentity(u.identitynumber || "");
    setFormClassId(u.classid || 0);
    setFormPhone(u.phone || "");
    setFormEmail(u.email || "");
    setFormActive(u.isactive);
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      if (editingUser) {
        const res = await fetch(`/api/admin/users/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullname: formFullname,
            role: formRole,
            identitynumber: formIdentity,
            classid: formRole === "murid" ? formClassId || null : null,
            phone: formPhone,
            email: formEmail,
            isactive: formActive,
            newPassword: formPassword,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          showToast(json.error || "Gagal update pengguna.", "error");
          return;
        }
        showToast("Pengguna berhasil diperbarui.", "success");
      } else {
        const res = await fetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: formUsername,
            password: formPassword,
            fullname: formFullname,
            role: formRole,
            identitynumber: formIdentity,
            classid: formRole === "murid" ? formClassId || null : null,
            phone: formPhone,
            email: formEmail,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          showToast(json.error || "Gagal menambah pengguna.", "error");
          return;
        }
        showToast("Pengguna baru berhasil ditambahkan.", "success");
      }
      setUserModalOpen(false);
      invalidateCachePrefix("dashboard");
      await Promise.all([loadUsers(), loadAcademics()]);
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: AdminUserRow) => {
    const ok = await confirmAction({
      title: `Hapus ${u.fullname}?`,
      message: `Akun @${u.username} dan riwayat terkait akan dihapus permanen.`,
      confirmLabel: "Hapus Akun",
      danger: true,
    });
    if (!ok) return;

    const res = await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Gagal menghapus akun.", "error");
      return;
    }
    invalidateCachePrefix("dashboard");
    showToast("Akun dihapus.", "success");
    loadUsers();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportSummary(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const parsed = parseCsvText(text);
      setCsvRows(parsed);
      if (parsed.length === 0) {
        showToast("Tidak ada baris valid terbaca dari file CSV.", "error");
      }
    };
    reader.readAsText(file);
  };

  const downloadCsvTemplate = () => {
    const sample = [
      "username,password,fullname,role,identitynumber,classname,phone,email",
      "andi26,murid123,Andi Wijaya,murid,20261105,XI IPA 1,081234567801,andi@sekolah.id",
      "guru3,guru123,Bapak Hendra,guru,198503102010011002,,081234567802,hendra@sekolah.id",
    ].join("\n");
    const blob = new Blob(["\uFEFF" + sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template-import-my-absensi.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = async () => {
    if (csvRows.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ importRows: csvRows }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal import CSV.", "error");
        return;
      }
      setImportSummary(json.summary);
      invalidateCachePrefix("dashboard");
      showToast(
        `Berhasil import ${json.summary.inserted} akun!`,
        "success"
      );
      await Promise.all([loadUsers(), loadAcademics()]);
    } finally {
      setImporting(false);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/academics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "class",
        classname: newClassName,
        grade: newClassGrade,
      }),
    });
    if (res.ok) {
      setNewClassName("");
      setNewClassGrade("");
      invalidateCachePrefix("dashboard");
      showToast("Kelas ditambahkan.", "success");
      loadAcademics();
    } else {
      const j = await res.json();
      showToast(j.error || "Gagal menambah kelas.", "error");
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/academics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "subject",
        subjectname: newSubjectName,
      }),
    });
    if (res.ok) {
      setNewSubjectName("");
      invalidateCachePrefix("dashboard");
      showToast("Mata pelajaran ditambahkan.", "success");
      loadAcademics();
    } else {
      const j = await res.json();
      showToast(j.error || "Gagal menambah mata pelajaran.", "error");
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/academics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "assign",
        classid: assignClassId,
        subjectid: assignSubjectId,
        teacherid: assignTeacherId,
        scheduleinfo: assignSchedule,
      }),
    });
    if (res.ok) {
      setAssignSchedule("");
      invalidateCachePrefix("dashboard");
      showToast("Jadwal kelas & guru berhasil disimpan.", "success");
      loadAcademics();
    } else {
      const j = await res.json();
      showToast(j.error || "Gagal menyimpan penugasan.", "error");
    }
  };

  const handleDeleteAcademic = async (type: string, id: number) => {
    const res = await fetch(`/api/admin/academics?type=${type}&id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      invalidateCachePrefix("dashboard");
      showToast("Data dihapus.", "info");
      loadAcademics();
    }
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <div className="px-4 py-10 max-w-md mx-auto">
          <div className="bg-white rounded-3xl p-6 shadow-card text-center">
            <h1 className="text-lg font-extrabold text-navy-900">
              Akses Terbatas Admin
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Halaman pengelolaan akun dan kelas hanya dapat dibuka oleh Administrator.
            </p>
            <Link
              href="/"
              className="mt-5 block py-3 rounded-2xl bg-navy-900 text-white font-bold text-sm"
            >
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <div className="bg-gradient-to-br from-[#1E4D8C] to-[#2D7BE5] px-5 pt-6 pb-10 text-white md:rounded-b-3xl md:mx-4 md:mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold">Panel Kelola Admin</h1>
            <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
              Kelola Guru, Murid, Import CSV, Kelas & Jadwal di Neon PostgreSQL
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

      <div className="px-4 md:px-8 -mt-5 space-y-4">
        {/* Tabs */}
        <div className="bg-white rounded-2xl p-1.5 shadow-card border border-slate-100 grid grid-cols-3 gap-1.5 max-w-lg">
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
              tab === "users"
                ? "bg-navy-900 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Akun ({totalUsers})
          </button>
          <button
            type="button"
            onClick={() => setTab("import")}
            className={`py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
              tab === "import"
                ? "bg-navy-900 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => setTab("academics")}
            className={`py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
              tab === "academics"
                ? "bg-navy-900 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Kelas & Mapel
          </button>
        </div>

        {/* TAB 1: USERS */}
        {tab === "users" && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl p-4 shadow-soft border border-slate-100 flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama, username, NIS/NIP..."
                className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
              >
                <option value="">Semua Peran</option>
                <option value="murid">Murid</option>
                <option value="guru">Guru</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#3B82F6] text-white text-xs sm:text-sm font-extrabold shadow-soft"
              >
                + Tambah Akun
              </button>
            </div>

            <div className="bg-white rounded-3xl shadow-soft border border-slate-100 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-extrabold uppercase text-slate-500">
                      <th className="py-3 px-3 sm:px-4">Nama & Kode</th>
                      <th className="py-3 px-3 sm:px-4">Username</th>
                      <th className="py-3 px-3 sm:px-4">Peran / Kelas</th>
                      <th className="py-3 px-3 sm:px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-blue-50/30">
                        <td className="py-3 px-3 sm:px-4">
                          <p className="font-bold text-navy-900">{u.fullname}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {u.usercode} {u.identitynumber ? `• ${u.identitynumber}` : ""}
                          </p>
                        </td>
                        <td className="py-3 px-3 sm:px-4 font-mono text-xs text-slate-700">
                          @{u.username}
                        </td>
                        <td className="py-3 px-3 sm:px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                              u.role === "admin"
                                ? "bg-navy-900 text-white"
                                : u.role === "guru"
                                ? "bg-blue-100 text-royal-700"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {u.role}
                          </span>
                          {u.classname && (
                            <span className="ml-1.5 text-xs text-slate-600 font-semibold">
                              {u.classname}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 text-xs font-bold mr-1.5"
                          >
                            Edit
                          </button>
                          {u.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold"
                            >
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-500">
                    Hal {page} / {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="px-3 py-1.5 rounded-xl bg-navy-900 text-white disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: CSV IMPORT */}
        {tab === "import" && (
          <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-card border border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-navy-900">
                  Import Massal Guru & Murid (CSV / Excel)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mendukung format CSV pemisah koma (,) atau titik koma (;). Jika kelas murid belum ada, sistem otomatis membuatkannya.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="px-4 py-2 rounded-xl bg-blue-50 text-royal-700 text-xs font-extrabold hover:bg-blue-100"
              >
                Unduh Template CSV
              </button>
            </div>

            <label className="block border-2 border-dashed border-blue-200 rounded-2xl p-6 text-center cursor-pointer hover:bg-blue-50/40 transition-colors">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <p className="text-sm font-bold text-navy-900">
                Klik untuk memilih file `.csv`
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Urutan kolom: username, password, fullname, role (murid/guru), identitynumber, classname, phone, email
              </p>
            </label>

            {csvRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-navy-900">
                    Pratinjau {csvRows.length} baris siap diimport
                  </p>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleImportSubmit}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50"
                  >
                    {importing ? "Mengimport ke Neon..." : "Import Sekarang"}
                  </button>
                </div>

                <div className="max-h-56 overflow-y-auto border border-slate-100 rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold">
                      <tr>
                        <th className="p-2.5">Username</th>
                        <th className="p-2.5">Nama</th>
                        <th className="p-2.5">Peran</th>
                        <th className="p-2.5">Kelas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {csvRows.slice(0, 20).map((r, i) => (
                        <tr key={i}>
                          <td className="p-2.5 font-mono">{r.username}</td>
                          <td className="p-2.5 font-semibold">{r.fullname}</td>
                          <td className="p-2.5 uppercase">{r.role}</td>
                          <td className="p-2.5">{r.classname || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importSummary && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <p className="font-extrabold text-navy-900">
                  Hasil Import: {importSummary.inserted} berhasil, {importSummary.skipped} dilewati.
                </p>
                {importSummary.errors.map((err, idx) => (
                  <p key={idx} className="text-rose-600">
                    • {err}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ACADEMICS */}
        {tab === "academics" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Classes */}
            <div className="bg-white rounded-3xl p-5 shadow-soft border border-slate-100 space-y-3">
              <h2 className="text-base font-extrabold text-navy-900">
                Master Kelas
              </h2>
              <form onSubmit={handleAddClass} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="Nama kelas (misal XII IPA 1)"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm"
                />
                <input
                  type="text"
                  value={newClassGrade}
                  onChange={(e) => setNewClassGrade(e.target.value)}
                  placeholder="Tingkat"
                  className="w-24 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold"
                >
                  Tambah
                </button>
              </form>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {classes.map((c) => (
                  <div
                    key={c.id}
                    className="px-3 py-2 rounded-xl bg-slate-50 flex items-center justify-between text-xs"
                  >
                    <span>
                      <strong className="text-navy-900">{c.classname}</strong> ({c.studentcount} murid)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteAcademic("class", c.id)}
                      className="text-rose-600 font-bold"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Subjects */}
            <div className="bg-white rounded-3xl p-5 shadow-soft border border-slate-100 space-y-3">
              <h2 className="text-base font-extrabold text-navy-900">
                Master Mata Pelajaran
              </h2>
              <form onSubmit={handleAddSubject} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="Nama mata pelajaran"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold"
                >
                  Tambah
                </button>
              </form>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {subjects.map((s) => (
                  <div
                    key={s.id}
                    className="px-3 py-2 rounded-xl bg-slate-50 flex items-center justify-between text-xs"
                  >
                    <strong className="text-navy-900">{s.subjectname}</strong>
                    <button
                      type="button"
                      onClick={() => handleDeleteAcademic("subject", s.id)}
                      className="text-rose-600 font-bold"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Assign Class + Subject + Teacher */}
            <div className="lg:col-span-2 bg-white rounded-3xl p-5 shadow-soft border border-slate-100 space-y-4">
              <h2 className="text-base font-extrabold text-navy-900">
                Penugasan Guru Mengajar Kelas & Mapel
              </h2>
              <form
                onSubmit={handleAssign}
                className="grid grid-cols-1 sm:grid-cols-5 gap-2.5"
              >
                <select
                  value={assignClassId}
                  onChange={(e) => setAssignClassId(Number(e.target.value))}
                  className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.classname}
                    </option>
                  ))}
                </select>
                <select
                  value={assignSubjectId}
                  onChange={(e) => setAssignSubjectId(Number(e.target.value))}
                  className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subjectname}
                    </option>
                  ))}
                </select>
                <select
                  value={assignTeacherId}
                  onChange={(e) => setAssignTeacherId(Number(e.target.value))}
                  className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullname}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={assignSchedule}
                  onChange={(e) => setAssignSchedule(e.target.value)}
                  placeholder="Jadwal (Kamis, 08:00)"
                  className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-royal-500 text-white text-xs sm:text-sm font-extrabold"
                >
                  Simpan Jadwal
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {assignments.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-extrabold text-navy-900">
                        {a.classname} — {a.subjectname}
                      </p>
                      <p className="text-slate-500">
                        {a.teachername} {a.scheduleinfo ? `• ${a.scheduleinfo}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAcademic("assign", a.id)}
                      className="text-rose-600 font-bold"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* USER CREATE / EDIT MODAL */}
      {userModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-navy-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setUserModalOpen(false)}
        >
          <form
            onSubmit={handleSaveUser}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-card space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-extrabold text-navy-900">
              {editingUser ? "Edit Akun Pengguna" : "Tambah Akun Baru"}
            </h3>

            {!editingUser && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={formFullname}
                onChange={(e) => setFormFullname(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Peran
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                >
                  <option value="murid">Murid</option>
                  <option value="guru">Guru</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  NIS / NIP
                </label>
                <input
                  type="text"
                  value={formIdentity}
                  onChange={(e) => setFormIdentity(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
            </div>

            {formRole === "murid" && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Kelas Murid
                </label>
                <select
                  value={formClassId}
                  onChange={(e) => setFormClassId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                >
                  <option value={0}>Pilih Kelas...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.classname}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                {editingUser ? "Reset Password (opsional)" : "Password"}
              </label>
              <input
                type="password"
                required={!editingUser}
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="No HP"
                className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
              <input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="Email"
                className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>

            {editingUser && (
              <label className="flex items-center gap-2 text-xs font-bold text-navy-900">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                />
                Akun Aktif
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="px-5 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingUser ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-4 border-royal-500 border-t-transparent animate-spin" />
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
