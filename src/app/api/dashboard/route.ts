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

    // 1. Fetch class subjects scoped by user role
    let csQuery = `
      SELECT cs.id, cs.classid, c.classname, c.grade,
             cs.subjectid, sub.subjectname,
             cs.teacherid, t.fullname AS teachername,
             COALESCE(cs.scheduleinfo, '') AS scheduleinfo,
             (SELECT COUNT(*)::int FROM sessions s WHERE s.classsubjectid = cs.id) AS sessioncount,
             (SELECT s.id FROM sessions s WHERE s.classsubjectid = cs.id AND s.status = 'active' ORDER BY s.startedat DESC LIMIT 1) AS activesessionid
      FROM classsubjects cs
      JOIN classes c ON c.id = cs.classid
      JOIN subjects sub ON sub.id = cs.subjectid
      JOIN users t ON t.id = cs.teacherid
    `;
    const csParams: unknown[] = [];

    if (user.role === "guru") {
      csParams.push(user.id);
      csQuery += ` WHERE cs.teacherid = $1`;
    } else if (user.role === "murid" && user.classid) {
      csParams.push(user.classid);
      csQuery += ` WHERE cs.classid = $1`;
    }
    csQuery += ` ORDER BY c.classname ASC, sub.subjectname ASC`;

    const csRes = await pool.query<{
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
    }>(csQuery, csParams);

    const classSubjects: ClassSubjectItem[] = [];
    for (const row of csRes.rows) {
      let attended = 0;
      if (user.role === "murid") {
        const attRes = await pool.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt
           FROM attendances a
           JOIN sessions s ON s.id = a.sessionid
           WHERE s.classsubjectid = $1 AND a.studentid = $2 AND a.status IN ('hadir', 'terlambat')`,
          [row.id, user.id]
        );
        attended = attRes.rows[0]?.cnt ?? 0;
      } else {
        const attRes = await pool.query<{ cnt: number }>(
          `SELECT COUNT(DISTINCT a.sessionid)::int AS cnt
           FROM attendances a
           JOIN sessions s ON s.id = a.sessionid
           WHERE s.classsubjectid = $1`,
          [row.id]
        );
        attended = attRes.rows[0]?.cnt ?? 0;
      }
      const total = row.sessioncount;
      const pct = total > 0 ? Math.min(100, Math.round((attended / total) * 100)) : 0;
      classSubjects.push({
        ...row,
        attendedcount: attended,
        percentage: pct,
        hasactivesession: row.activesessionid !== null,
      });
    }

    // 2. Fetch recent attendance activities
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

    const actRes = await pool.query<ActivityItem>(actQuery, actParams);

    // 3. Summary metrics + notifications per role
    let summary: DashboardResponse["summary"];
    const notifications: NotificationItem[] = [];
    let stats: DashboardResponse["stats"] | undefined;

    const activeRow = classSubjects.find((c) => c.hasactivesession);

    if (user.role === "murid") {
      const totalSessionsRes = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM sessions s
         JOIN classsubjects cs ON cs.id = s.classsubjectid
         WHERE cs.classid = $1`,
        [user.classid ?? 0]
      );
      const attendedRes = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM attendances a
         WHERE a.studentid = $1 AND a.status IN ('hadir', 'terlambat')`,
        [user.id]
      );
      const totalSessions = totalSessionsRes.rows[0]?.cnt ?? 0;
      const attendedTotal = attendedRes.rows[0]?.cnt ?? 0;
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
      const sessTodayRes = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM sessions
         WHERE teacherid = $1
           AND (startedat AT TIME ZONE 'Asia/Jakarta')::date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date`,
        [user.id]
      );
      const totalSessRes = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM sessions WHERE teacherid = $1`,
        [user.id]
      );
      const activeSessRes = await pool.query<{
        id: number;
        subjectname: string;
        classname: string;
        presentcnt: number;
      }>(
        `SELECT s.id, sub.subjectname, c.classname,
                (SELECT COUNT(*)::int FROM attendances a WHERE a.sessionid = s.id) AS presentcnt
         FROM sessions s
         JOIN classsubjects cs ON cs.id = s.classsubjectid
         JOIN classes c ON c.id = cs.classid
         JOIN subjects sub ON sub.id = cs.subjectid
         WHERE s.teacherid = $1 AND s.status = 'active'
         ORDER BY s.startedat DESC
         LIMIT 1`,
        [user.id]
      );
      const activeSess = activeSessRes.rows[0] ?? null;
      const totalAssigned = classSubjects.length;
      const sessToday = sessTodayRes.rows[0]?.cnt ?? 0;
      const totalSess = totalSessRes.rows[0]?.cnt ?? 0;

      let pct = totalAssigned > 0 ? Math.min(100, Math.round((sessToday / totalAssigned) * 100)) : 0;
      if (activeSess) pct = 100;

      summary = {
        percentage: pct,
        primaryCount: activeSess ? activeSess.presentcnt : sessToday,
        totalCount: totalSess,
        label: activeSess ? "Sesi QR Sedang Aktif" : "Aktivitas Mengajar Hari Ini",
        highlightText: activeSess
          ? `${activeSess.presentcnt} Murid Sudah Scan`
          : `${sessToday} Sesi Dibuka Hari Ini`,
        subText: activeSess
          ? `${activeSess.classname} • ${activeSess.subjectname}`
          : `Total ${totalSess} Pertemuan Tersimpan`,
        activeSessionId: activeSess?.id ?? null,
        activeSessionLabel: activeSess
          ? `${activeSess.classname} - ${activeSess.subjectname}`
          : null,
      };

      if (activeSess) {
        notifications.push({
          id: `teacher-active-${activeSess.id}`,
          title: "Sesi QR Aktif",
          message: `${activeSess.classname} • ${activeSess.subjectname} (${activeSess.presentcnt} hadir)`,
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
      // Admin dashboard metrics
      const countsRes = await pool.query<{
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
      const c = countsRes.rows[0];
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
