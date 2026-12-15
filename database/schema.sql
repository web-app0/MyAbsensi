-- ==============================================================================
-- SKEMA DATABASE NEON (POSTGRESQL) - MY ABSENSI
-- Dapat dijalankan langsung via Neon SQL Editor (aman dijalankan berulang kali).
-- Penamaan tabel konsisten tanpa karakter underscore (_).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS appsettings (
  settingkey VARCHAR(80) PRIMARY KEY,
  settingvalue TEXT NOT NULL,
  updatedat TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS classes (
  id SERIAL PRIMARY KEY,
  classcode VARCHAR(30) UNIQUE NOT NULL,
  classname VARCHAR(80) NOT NULL,
  grade VARCHAR(30) DEFAULT '',
  createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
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
);

CREATE TABLE IF NOT EXISTS subjects (
  id SERIAL PRIMARY KEY,
  subjectcode VARCHAR(30) UNIQUE NOT NULL,
  subjectname VARCHAR(100) NOT NULL,
  createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS classsubjects (
  id SERIAL PRIMARY KEY,
  classid INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subjectid INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  teacherid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduleinfo VARCHAR(100) DEFAULT '',
  createdat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (classid, subjectid)
);

CREATE TABLE IF NOT EXISTS sessions (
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
);

CREATE TABLE IF NOT EXISTS qrtokens (
  id SERIAL PRIMARY KEY,
  sessionid INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  token VARCHAR(120) UNIQUE NOT NULL,
  seqno INTEGER NOT NULL DEFAULT 1,
  isused BOOLEAN NOT NULL DEFAULT false,
  usedby INTEGER REFERENCES users(id) ON DELETE SET NULL,
  usedat TIMESTAMPTZ,
  expiresat TIMESTAMPTZ NOT NULL,
  createdat TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendances (
  id SERIAL PRIMARY KEY,
  attendancecode VARCHAR(40) UNIQUE NOT NULL,
  sessionid INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  studentid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL CHECK (status IN ('hadir', 'terlambat', 'izin', 'sakit', 'alpha')),
  scannedat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  qrtokenid INTEGER REFERENCES qrtokens(id) ON DELETE SET NULL,
  note TEXT DEFAULT '',
  UNIQUE (sessionid, studentid)
);

CREATE INDEX IF NOT EXISTS idxusersrole ON users(role);
CREATE INDEX IF NOT EXISTS idxusersclass ON users(classid);
CREATE INDEX IF NOT EXISTS idxsessionsstatus ON sessions(status);
CREATE INDEX IF NOT EXISTS idxqrtokensactive ON qrtokens(sessionid, isused, expiresat);
CREATE INDEX IF NOT EXISTS idxattendancessession ON attendances(sessionid);
CREATE INDEX IF NOT EXISTS idxattendancesstudent ON attendances(studentid);
