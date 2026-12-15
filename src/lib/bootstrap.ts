import { getPool, withTransaction } from "./db";
import { hashPassword } from "./auth";
import { generateSequentialCode } from "./codegen";

let initPromise: Promise<void> | null = null;
let alreadyVerified = false;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS appsettings (
    settingkey VARCHAR(80) PRIMARY KEY,
    settingvalue TEXT NOT NULL,
    updatedat TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS classes (
    id SERIAL PRIMARY KEY,
    classcode VARCHAR(30) UNIQUE NOT NULL,
    classname VARCHAR(80) NOT NULL,
    grade VARCHAR(30) DEFAULT '',
    createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    usercode VARCHAR(30) UNIQUE NOT NULL,
    username VARCHAR(50) UNIQUE NOT NULL,
    passwordhash TEXT NOT NULL,
    fullname VARCHAR(120) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'guru', 'murid')),
    identitynumber VARCHAR(50) DEFAULT '',
    classid INTEGER REFERENCES classes(id) ON DELETE SET NULL,
    phone VARCHAR(30) DEFAULT '',
    email VARCHAR(120) DEFAULT '',
    avatarcolor VARCHAR(20) DEFAULT '#2D7BE5',
    isactive BOOLEAN NOT NULL DEFAULT true,
    createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id SERIAL PRIMARY KEY,
    subjectcode VARCHAR(30) UNIQUE NOT NULL,
    subjectname VARCHAR(100) NOT NULL,
    createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS classsubjects (
    id SERIAL PRIMARY KEY,
    classid INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    subjectid INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    teacherid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scheduleinfo VARCHAR(100) DEFAULT '',
    createdat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (classid, subjectid)
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id SERIAL PRIMARY KEY,
    sessioncode VARCHAR(40) UNIQUE NOT NULL,
    classsubjectid INTEGER NOT NULL REFERENCES classsubjects(id) ON DELETE CASCADE,
    teacherid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic VARCHAR(150) DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    lateminutes INTEGER NOT NULL DEFAULT 15,
    startedat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    latethreshold TIMESTAMPTZ NOT NULL,
    closedat TIMESTAMPTZ
  )`,
  `CREATE TABLE IF NOT EXISTS qrtokens (
    id SERIAL PRIMARY KEY,
    sessionid INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    token VARCHAR(120) UNIQUE NOT NULL,
    seqno INTEGER NOT NULL DEFAULT 1,
    isused BOOLEAN NOT NULL DEFAULT false,
    usedby INTEGER REFERENCES users(id) ON DELETE SET NULL,
    usedat TIMESTAMPTZ,
    expiresat TIMESTAMPTZ NOT NULL,
    createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS attendances (
    id SERIAL PRIMARY KEY,
    attendancecode VARCHAR(40) UNIQUE NOT NULL,
    sessionid INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    studentid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL CHECK (status IN ('hadir', 'terlambat', 'izin', 'sakit', 'alpha')),
    scannedat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    qrtokenid INTEGER REFERENCES qrtokens(id) ON DELETE SET NULL,
    note TEXT DEFAULT '',
    UNIQUE (sessionid, studentid)
  )`,
  `CREATE INDEX IF NOT EXISTS idxusersrole ON users(role)`,
  `CREATE INDEX IF NOT EXISTS idxusersclass ON users(classid)`,
  `CREATE INDEX IF NOT EXISTS idxsessionsstatus ON sessions(status)`,
  `CREATE INDEX IF NOT EXISTS idxqrtokensactive ON qrtokens(sessionid, isused, expiresat)`,
  `CREATE INDEX IF NOT EXISTS idxattendancessession ON attendances(sessionid)`,
  `CREATE INDEX IF NOT EXISTS idxattendancesstudent ON attendances(studentid)`,
];

async function runBootstrap(): Promise<void> {
  await withTransaction(async (client) => {
    for (const stmt of SCHEMA_STATEMENTS) {
      await client.query(stmt);
    }

    const userCountRes = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM users`
    );
    if ((userCountRes.rows[0]?.cnt ?? 0) > 0) {
      return;
    }

    // Seed initial classes only when database is completely empty
    const kls1 = await generateSequentialCode(client, {
      table: "classes",
      column: "classcode",
      mode: "flat",
      prefix: "KLS",
    });
    const cls1Res = await client.query<{ id: number }>(
      `INSERT INTO classes (classcode, classname, grade) VALUES ($1, 'XI IPA 1', 'Kelas 11') RETURNING id`,
      [kls1]
    );
    const kls2 = await generateSequentialCode(client, {
      table: "classes",
      column: "classcode",
      mode: "flat",
      prefix: "KLS",
    });
    const cls2Res = await client.query<{ id: number }>(
      `INSERT INTO classes (classcode, classname, grade) VALUES ($1, 'XI IPS 1', 'Kelas 11') RETURNING id`,
      [kls2]
    );
    const class1Id = cls1Res.rows[0].id;
    const class2Id = cls2Res.rows[0].id;

    // Seed Admin, Guru, Murid
    const admCode = await generateSequentialCode(client, {
      table: "users",
      column: "usercode",
      mode: "monthly",
      prefix: "ADM",
    });
    await client.query(
      `INSERT INTO users (usercode, username, passwordhash, fullname, role, identitynumber, phone, email, avatarcolor)
       VALUES ($1, 'admin', $2, 'Administrator Sekolah', 'admin', 'ADM-001', '081200000001', 'admin@myabsensi.id', '#132644')`,
      [admCode, hashPassword("admin123")]
    );

    const gru1Code = await generateSequentialCode(client, {
      table: "users",
      column: "usercode",
      mode: "monthly",
      prefix: "GRU",
    });
    const guru1Res = await client.query<{ id: number }>(
      `INSERT INTO users (usercode, username, passwordhash, fullname, role, identitynumber, phone, email, avatarcolor)
       VALUES ($1, 'guru1', $2, 'Ustadz Ahmad Fauzi', 'guru', '198801012015011001', '081200000002', 'ahmad@myabsensi.id', '#1D4E9E')
       RETURNING id`,
      [gru1Code, hashPassword("guru123")]
    );

    const gru2Code = await generateSequentialCode(client, {
      table: "users",
      column: "usercode",
      mode: "monthly",
      prefix: "GRU",
    });
    const guru2Res = await client.query<{ id: number }>(
      `INSERT INTO users (usercode, username, passwordhash, fullname, role, identitynumber, phone, email, avatarcolor)
       VALUES ($1, 'guru2', $2, 'Ibu Ratna Sari', 'guru', '199104122018022003', '081200000003', 'ratna@myabsensi.id', '#2D7BE5')
       RETURNING id`,
      [gru2Code, hashPassword("guru123")]
    );

    const studentSeeds = [
      { username: "rizki", fullname: "Rizki Pratama", nis: "20261101", classid: class1Id, color: "#19C864" },
      { username: "siti", fullname: "Siti Aminah", nis: "20261102", classid: class1Id, color: "#2D7BE5" },
      { username: "budi", fullname: "Budi Santoso", nis: "20261103", classid: class1Id, color: "#1D4E9E" },
      { username: "ayu", fullname: "Ayu Lestari", nis: "20261104", classid: class2Id, color: "#0EA5E9" },
    ];
    const studentIds: number[] = [];
    for (const s of studentSeeds) {
      const mrdCode = await generateSequentialCode(client, {
        table: "users",
        column: "usercode",
        mode: "monthly",
        prefix: "MRD",
      });
      const sRes = await client.query<{ id: number }>(
        `INSERT INTO users (usercode, username, passwordhash, fullname, role, identitynumber, classid, phone, email, avatarcolor)
         VALUES ($1, $2, $3, $4, 'murid', $5, $6, '081234567890', $7, $8)
         RETURNING id`,
        [
          mrdCode,
          s.username,
          hashPassword("murid123"),
          s.fullname,
          s.nis,
          s.classid,
          `${s.username}@myabsensi.id`,
          s.color,
        ]
      );
      studentIds.push(sRes.rows[0].id);
    }

    // Seed subjects
    const mpl1 = await generateSequentialCode(client, {
      table: "subjects",
      column: "subjectcode",
      mode: "flat",
      prefix: "MPL",
    });
    const sub1 = await client.query<{ id: number }>(
      `INSERT INTO subjects (subjectcode, subjectname) VALUES ($1, 'Matematika') RETURNING id`,
      [mpl1]
    );
    const mpl2 = await generateSequentialCode(client, {
      table: "subjects",
      column: "subjectcode",
      mode: "flat",
      prefix: "MPL",
    });
    const sub2 = await client.query<{ id: number }>(
      `INSERT INTO subjects (subjectcode, subjectname) VALUES ($1, 'Informatika') RETURNING id`,
      [mpl2]
    );
    const mpl3 = await generateSequentialCode(client, {
      table: "subjects",
      column: "subjectcode",
      mode: "flat",
      prefix: "MPL",
    });
    const sub3 = await client.query<{ id: number }>(
      `INSERT INTO subjects (subjectcode, subjectname) VALUES ($1, 'Bahasa Indonesia') RETURNING id`,
      [mpl3]
    );

    const cs1 = await client.query<{ id: number }>(
      `INSERT INTO classsubjects (classid, subjectid, teacherid, scheduleinfo)
       VALUES ($1, $2, $3, 'Senin, 07:30 - 09:00') RETURNING id`,
      [class1Id, sub1.rows[0].id, guru1Res.rows[0].id]
    );
    await client.query(
      `INSERT INTO classsubjects (classid, subjectid, teacherid, scheduleinfo)
       VALUES ($1, $2, $3, 'Selasa, 09:30 - 11:00')`,
      [class1Id, sub2.rows[0].id, guru2Res.rows[0].id]
    );
    await client.query(
      `INSERT INTO classsubjects (classid, subjectid, teacherid, scheduleinfo)
       VALUES ($1, $2, $3, 'Rabu, 08:00 - 09:30')`,
      [class2Id, sub3.rows[0].id, guru2Res.rows[0].id]
    );

    // Seed 1 closed sample session with attendance so Dashboard shows initial progress
    const absCode = await generateSequentialCode(client, {
      table: "sessions",
      column: "sessioncode",
      mode: "daily",
      prefix: "ABS",
    });
    const sessRes = await client.query<{ id: number }>(
      `INSERT INTO sessions (sessioncode, classsubjectid, teacherid, topic, status, lateminutes, startedat, latethreshold, closedat)
       VALUES ($1, $2, $3, 'Pertemuan 1: Pengantar Aljabar', 'closed', 15, NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '15 minutes', NOW() - INTERVAL '23 hours')
       RETURNING id`,
      [absCode, cs1.rows[0].id, guru1Res.rows[0].id]
    );

    const hdr1 = await generateSequentialCode(client, {
      table: "attendances",
      column: "attendancecode",
      mode: "daily",
      prefix: "HDR",
    });
    await client.query(
      `INSERT INTO attendances (attendancecode, sessionid, studentid, status, scannedat, note)
       VALUES ($1, $2, $3, 'hadir', NOW() - INTERVAL '23 hours 50 minutes', 'Scan QR Awal')`,
      [hdr1, sessRes.rows[0].id, studentIds[0]]
    );
    const hdr2 = await generateSequentialCode(client, {
      table: "attendances",
      column: "attendancecode",
      mode: "daily",
      prefix: "HDR",
    });
    await client.query(
      `INSERT INTO attendances (attendancecode, sessionid, studentid, status, scannedat, note)
       VALUES ($1, $2, $3, 'hadir', NOW() - INTERVAL '23 hours 49 minutes', 'Scan QR Awal')`,
      [hdr2, sessRes.rows[0].id, studentIds[1]]
    );
  });
}

export async function ensureDatabaseReady(): Promise<void> {
  if (alreadyVerified) return;

  if (!initPromise) {
    initPromise = (async () => {
      try {
        const pool = getPool();
        // Fast single HTTP check: if users table exists and has >=1 row, skip all DDL
        const quick = await pool.query<{ ok: number }>(`SELECT 1 AS ok FROM users LIMIT 1`);
        if ((quick.rowCount ?? 0) > 0) {
          alreadyVerified = true;
          return;
        }
      } catch {
        // Table doesn't exist yet — fall through to full idempotent bootstrap
      }
      await runBootstrap();
      alreadyVerified = true;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}
