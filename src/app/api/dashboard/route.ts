import { NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/auth";
import { getPool } from "@/lib/db";
import type {
  ActivityItem,
  ClassSubjectItem,
  DashboardResponse,
  NotificationItem,
} from "@/types";

export async function GET() {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }

    const pool = getPool();

    // 1. Single consolidated query for classSubjects + attendance count (no N+1 loop!)
    const csParams: unknown[] = [];
    let attendedExpr = `(SELECT COUNT(DISTINCT a.sessionid)::int FROM attendances a JOIN sessions s ON s.id = a.sessionid WHERE s.classsubjectid = cs.id)`;
    let csWhere = "";

    if (user.role === "murid") {
      csParams.push(user.id);
      attendedExpr = `(SELECT COUNT(*)::int FROM attendances a JOIN sessions s ON s.id = a.sessionid WHERE s.classsubjectid = cs.id AND a.studentid = $1 AND a.status IN ('hadir', 'terlambat'))`;
      if (user.classid) {
        csParams.push(user.classid);
        csWhere = `WHERE cs.classid = $2`;
      }
    } else if (user.role === "guru") {
      csParams.push(user.id);
      csWhere = `WHERE cs.teacherid = $1`;
    }

    const csQuery = `
      SELECT cs.id, cs.classid, c.classname, c.grade,
             cs.subjectid, sub.subjectname,
             cs.teacherid, t.fullname AS teachername,
             COALESCE(cs.scheduleinfo, '') AS scheduleinfo,
             (SELECT COUNT(*)::int FROM sessions s WHERE s.classsubjectid = cs.id) AS sessioncount,
             (SELECT s.id FROM sessions s WHERE s.classsubjectid = cs.id AND s.status = 'active' ORDER BY s.startedat DESC LIMIT 1) AS activesessionid,
             ${attendedExpr} AS attendedcount
      FROM classsubjects cs
      JOIN classes c ON c.id = cs.classid
      JOIN subjects sub ON sub.id = cs.subjectid
      JOIN users t ON t.id = cs.teacherid
      ${csWhere}
      ORDER BY c.classname ASC, sub.subjectname ASC
    `;

    // 2. Recent activities query
    let actQuery = `
      SELECT a.id, a.attendancecode, a.status, a.scannedat,
             sub.subjectname, c.classname, t.fullname AS teachername,
             st.fullname AS studentname, s.sessioncode, COALESCE(s.topic, '') AS topic
      FROM attendances a
      JOIN sessions s ON s.id = a.sessionid
      JOIN classsubjects cs ON cs.id = s.classsubjectid
      JOIN classes c ON c.id = cs.classid
      JOIN subjects sub ON sub.id = cs.subjectid
      JOIN users t ON t.id = s.teacherid
      JOIN users st ON st.id = a.studentid
    `;
    const actParams: unknown[] = [];
    if (user.role === "murid") {
      actParams.push(user.id);
      actQuery += ` WHERE a.studentid = $1`;
    } else if (user.role === "guru") {
      actParams.push(user.id);
      actQuery += ` WHERE s.teacherid = $1`;
    }
    actQuery += ` ORDER BY a.scannedat DESC LIMIT 8`;

    // 3. Role-specific summary query run in parallel with csQuery & actQuery
    const summaryPromise =
      user.role === "murid"
        ? pool.query<{ totalsess: number; attendedtotal: number }>(
            `SELECT
               (SELECT COUNT(*)::int FROM sessions s JOIN classsubjects cs ON cs.id = s.classsubjectid WHERE cs.classid = $1) AS totalsess,
               (SELECT COUNT(*)::int FROM attendances a WHERE a.studentid = $2 AND a.status IN ('hadir', 'terlambat')) AS attendedtotal`,
            [user.classid ?? 0, user.id]
          )
        : user.role === "guru"
        ? pool.query<{
            sesstoday: number;
            totalsess: number;
            activesessid: number | null;
            activesubject: string | null;
            activeclass: string | null;
            presentcnt: number;
          }>(
            `SELECT
               (SELECT COUNT(*)::int FROM sessions WHERE teacherid = $1 AND (startedat AT TIME ZONE 'Asia/Jakarta')::date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date) AS sesstoday,
               (SELECT COUNT(*)::int FROM sessions WHERE teacherid = $1) AS totalsess,
               s.id AS activesessid,
               sub.subjectname AS activesubject,
               c.classname AS activeclass,
               COALESCE((SELECT COUNT(*)::int FROM attendances a WHERE a.sessionid = s.id), 0) AS presentcnt
             FROM (SELECT 1) dummy
             LEFT JOIN LATERAL (
               SELECT s.id, s.classsubjectid
               FROM sessions s
               WHERE s.teacherid = $1 AND s.status = 'active'
               ORDER BY s.startedat DESC
               LIMIT 1
             ) s ON true
             LEFT JOIN classsubjects cs ON cs.id = s.classsubjectid
             LEFT JOIN classes c ON c.id = cs.classid
             LEFT JOIN subjects sub ON sub.id = cs.subjectid`,
            [user.id]
          )
        : pool.query<{
            students: number;
            teachers: number;
            classes: number;
            activesessions: number;
            todaypresent: number;
          }>(`
            SELECT
              (SELECT COUNT(*)::int FROM users WHERE role = 'murid' AND isactive = true) AS students,
              (SELECT COUNT(*)::int FROM users WHERE role = 'guru' AND isactive = true) AS teachers,
              (SELECT COUNT(*)::int FROM classes) AS classes,
              (SELECT COUNT(*)::int FROM sessions WHERE status = 'active') AS activesessions,
              (SELECT COUNT(DISTINCT a.studentid)::int FROM attendances a
               WHERE (a.scannedat AT TIME ZONE 'Asia/Jakarta')::date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date
                 AND a.status IN ('hadir', 'terlambat')) AS todaypresent
          `);

    const [csRes, actRes, sumRes] = await Promise.all([
      pool.query<{
        id: number;
        classid: number;
        classname: string;
        grade: string;
        subjectid: number;
        subjectname: string;
        teacherid: number;
        teachername: string;
        scheduleinfo: string;
        sessioncount: number;
        activesessionid: number | null;
        attendedcount: number;
      }>(csQuery, csParams),
      pool.query<ActivityItem>(actQuery, actParams),
      summaryPromise,
    ]);

    const classSubjects: ClassSubjectItem[] = csRes.rows.map((row) => {
      const total = row.sessioncount;
      const pct =
        total > 0 ? Math.min(100, Math.round((row.attendedcount / total) * 100)) : 0;
      return {
        ...row,
        percentage: pct,
        hasactivesession: row.activesessionid !== null,
      };
    });

    const activeRow = classSubjects.find((c) => c.hasactivesession);
    const notifications: NotificationItem[] = [];
    let summary: DashboardResponse["summary"];
    let stats: DashboardResponse["stats"] | undefined;

    if (user.role === "murid") {
      const row = (sumRes.rows[0] as { totalsess: number; attendedtotal: number } | undefined);
      const totalSessions = row?.totalsess ?? 0;
      const attendedTotal = row?.attendedtotal ?? 0;
      const pct =
        totalSessions > 0
          ? Math.min(100, Math.round((attendedTotal / totalSessions) * 100))
          : 100;

      summary = {
        percentage: pct,
        primaryCount: attendedTotal,
        totalCount: totalSessions,
        label: "Progres Kehadiran Kamu",
        highlightText: `${attendedTotal} dari ${totalSessions} Sesi`,
        subText: "Hadir & Tepat Waktu",
        activeSessionId: activeRow?.activesessionid ?? null,
        activeSessionLabel: activeRow
          ? `${activeRow.subjectname} (${activeRow.classname})`
          : null,
      };

      if (activeRow) {
        notifications.push({
          id: `active-${activeRow.activesessionid}`,
          title: "Sesi Absen Sedang Dibuka",
          message: `${activeRow.subjectname} oleh ${activeRow.teachername}. Segera scan QR!`,
          time: "Aktif Sekarang",
          type: "info",
        });
      }
      for (const act of actRes.rows.slice(0, 3)) {
        notifications.push({
          id: `act-${act.id}`,
          title: `Absen ${act.subjectname}`,
          message: `Status tercatat: ${act.status.toUpperCase()}`,
          time: new Date(act.scannedat).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Jakarta",
          }),
          type: act.status === "hadir" ? "success" : "warning",
        });
      }
    } else if (user.role === "guru") {
      const row = sumRes.rows[0] as
        | {
            sesstoday: number;
            totalsess: number;
            activesessid: number | null;
            activesubject: string | null;
            activeclass: string | null;
            presentcnt: number;
          }
        | undefined;
      const hasActive = Boolean(row?.activesessid);
      const totalAssigned = classSubjects.length;
      const sessToday = row?.sesstoday ?? 0;
      const totalSess = row?.totalsess ?? 0;

      let pct =
        totalAssigned > 0
          ? Math.min(100, Math.round((sessToday / totalAssigned) * 100))
          : 0;
      if (hasActive) pct = 100;

      summary = {
        percentage: pct,
        primaryCount: hasActive ? row?.presentcnt ?? 0 : sessToday,
        totalCount: totalSess,
        label: hasActive ? "Sesi QR Sedang Aktif" : "Aktivitas Mengajar Hari Ini",
        highlightText: hasActive
          ? `${row?.presentcnt ?? 0} Murid Sudah Scan`
          : `${sessToday} Sesi Dibuka Hari Ini`,
        subText: hasActive
          ? `${row?.activeclass} • ${row?.activesubject}`
          : `Total ${totalSess} Pertemuan Tersimpan`,
        activeSessionId: row?.activesessid ?? null,
        activeSessionLabel: hasActive
          ? `${row?.activeclass} - ${row?.activesubject}`
          : null,
      };

      if (hasActive && row?.activesessid) {
        notifications.push({
          id: `teacher-active-${row.activesessid}`,
          title: "Sesi QR Aktif",
          message: `${row.activeclass} • ${row.activesubject} (${row.presentcnt} hadir)`,
          time: "Live",
          type: "info",
        });
      }
      for (const act of actRes.rows.slice(0, 3)) {
        notifications.push({
          id: `act-${act.id}`,
          title: `${act.studentname} (${act.classname})`,
          message: `Scan ${act.subjectname} — ${act.status.toUpperCase()}`,
          time: new Date(act.scannedat).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Jakarta",
          }),
          type: "success",
        });
      }
    } else {
      const c = sumRes.rows[0] as
        | {
            students: number;
            teachers: number;
            classes: number;
            activesessions: number;
            todaypresent: number;
          }
        | undefined;
      const totalStudents = c?.students ?? 0;
      const todayPresent = c?.todaypresent ?? 0;
      const pct =
        totalStudents > 0
          ? Math.min(100, Math.round((todayPresent / totalStudents) * 100))
          : 0;

      stats = {
        totalStudents,
        totalTeachers: c?.teachers ?? 0,
        totalClasses: c?.classes ?? 0,
        activeSessionsNow: c?.activesessions ?? 0,
      };

      summary = {
        percentage: pct,
        primaryCount: todayPresent,
        totalCount: totalStudents,
        label: "Kehadiran Sekolah Hari Ini",
        highlightText: `${todayPresent} dari ${totalStudents} Murid`,
        subText: `${c?.activesessions ?? 0} Sesi QR Aktif • ${c?.teachers ?? 0} Guru`,
        activeSessionId: activeRow?.activesessionid ?? null,
        activeSessionLabel: activeRow
          ? `${activeRow.classname} - ${activeRow.subjectname}`
          : null,
      };

      for (const act of actRes.rows.slice(0, 4)) {
        notifications.push({
          id: `act-${act.id}`,
          title: `${act.studentname} • ${act.classname}`,
          message: `${act.subjectname} (${act.status.toUpperCase()})`,
          time: new Date(act.scannedat).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Jakarta",
          }),
          type: "success",
        });
      }
    }

    const payload: DashboardResponse = {
      user,
      summary,
      classSubjects,
      recentActivities: actRes.rows,
      notifications,
      stats,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat dashboard.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
