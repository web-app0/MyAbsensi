export type UserRole = "admin" | "guru" | "murid";

export type AttendanceStatus = "hadir" | "terlambat" | "izin" | "sakit" | "alpha";

export interface SessionUser {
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
  avatarcolor: string;
  isactive: boolean;
}

export interface ClassSubjectItem {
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
  attendedcount: number;
  percentage: number;
  hasactivesession: boolean;
  activesessionid: number | null;
}

export interface ActivityItem {
  id: number;
  attendancecode: string;
  status: AttendanceStatus;
  scannedat: string;
  subjectname: string;
  classname: string;
  teachername: string;
  studentname: string;
  sessioncode: string;
  topic: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  type: "info" | "success" | "warning";
}

export interface DashboardResponse {
  user: SessionUser;
  summary: {
    percentage: number;
    primaryCount: number;
    totalCount: number;
    label: string;
    highlightText: string;
    subText: string;
    activeSessionId: number | null;
    activeSessionLabel: string | null;
  };
  classSubjects: ClassSubjectItem[];
  recentActivities: ActivityItem[];
  notifications: NotificationItem[];
  stats?: {
    totalStudents?: number;
    totalTeachers?: number;
    totalClasses?: number;
    activeSessionsNow?: number;
  };
}
