import React from "react";

interface IconProps {
  className?: string;
}

export function IconQrScan({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="7" y="7" width="4" height="4" rx="1" fill="currentColor" opacity="0.9" />
      <rect x="13" y="7" width="4" height="4" rx="1" fill="currentColor" opacity="0.5" />
      <rect x="7" y="13" width="4" height="4" rx="1" fill="currentColor" opacity="0.5" />
      <path
        d="M13 13h4v4h-2v-2h-2v-2Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function IconQrMenu({ active = false }: { active?: boolean }) {
  const primary = active ? "#60A5FA" : "#2563EB";
  const secondary = active ? "#E0F2FE" : "#93C5FD";
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <rect x="4" y="4" width="10" height="10" rx="2.5" fill={primary} />
      <rect x="7" y="7" width="4" height="4" rx="1" fill={secondary} />
      <rect x="18" y="4" width="10" height="10" rx="2.5" fill={secondary} />
      <rect x="21" y="7" width="4" height="4" rx="1" fill={primary} />
      <rect x="4" y="18" width="10" height="10" rx="2.5" fill={secondary} />
      <rect x="7" y="21" width="4" height="4" rx="1" fill={primary} />
      <rect x="18" y="18" width="4.5" height="4.5" rx="1.2" fill={primary} />
      <rect x="23.5" y="23.5" width="4.5" height="4.5" rx="1.2" fill={primary} />
      <rect x="23.5" y="18" width="4.5" height="4.5" rx="1.2" fill={secondary} />
      <rect x="18" y="23.5" width="4.5" height="4.5" rx="1.2" fill={secondary} />
    </svg>
  );
}

export function IconBookMenu({ active = false }: { active?: boolean }) {
  const c1 = active ? "#93C5FD" : "#2563EB";
  const c2 = active ? "#FFFFFF" : "#60A5FA";
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <path
        d="M5 7.5A2.5 2.5 0 0 1 7.5 5H15v21H7.5A2.5 2.5 0 0 0 5 28V7.5Z"
        fill={c1}
      />
      <path
        d="M27 7.5A2.5 2.5 0 0 0 24.5 5H17v21h7.5A2.5 2.5 0 0 1 27 28V7.5Z"
        fill={c2}
      />
      <path d="M8.5 10h4M8.5 14h4M19.5 10h4M19.5 14h4" stroke="#EFF6FF" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconClipboardMenu() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <rect x="6" y="6" width="20" height="22" rx="4" fill="#DBEAFE" />
      <rect x="11" y="3.5" width="10" height="5" rx="2" fill="#2563EB" />
      <path d="M10.5 14h11M10.5 19h7" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="22.5" cy="21.5" r="4.5" fill="#19C864" />
      <path d="M20.7 21.5l1.2 1.2 2.4-2.4" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconFolderMenu() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <path
        d="M4 9a3 3 0 0 1 3-3h5.2a2 2 0 0 1 1.6.8l1.4 1.8a2 2 0 0 0 1.6.8H25a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9Z"
        fill="#2563EB"
      />
      <rect x="4" y="12" width="24" height="15" rx="3" fill="#60A5FA" />
      <path d="M20 12v6l2-1.2 2 1.2v-6h-4Z" fill="#EFF6FF" />
    </svg>
  );
}

export function IconUserCardMenu() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <rect x="4" y="6" width="24" height="20" rx="4" fill="#DBEAFE" />
      <circle cx="12" cy="14" r="3.2" fill="#2563EB" />
      <path d="M7.5 22c.8-2.6 2.6-3.8 4.5-3.8s3.7 1.2 4.5 3.8" fill="#2563EB" />
      <path d="M19 13h5.5M19 17.5h4.5" stroke="#1D4E9E" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconCalendarMenu() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <rect x="5" y="7" width="22" height="20" rx="4" fill="#DBEAFE" />
      <path d="M5 11a4 4 0 0 1 4-4h14a4 4 0 0 1 4 4v2.5H5V11Z" fill="#2563EB" />
      <rect x="10" y="4" width="2.6" height="5" rx="1.3" fill="#1E40AF" />
      <rect x="19.4" y="4" width="2.6" height="5" rx="1.3" fill="#1E40AF" />
      <rect x="9.5" y="16.5" width="3.5" height="3.5" rx="1" fill="#2563EB" />
      <rect x="14.5" y="16.5" width="3.5" height="3.5" rx="1" fill="#60A5FA" />
      <rect x="19.5" y="16.5" width="3.5" height="3.5" rx="1" fill="#19C864" />
      <rect x="9.5" y="21.5" width="3.5" height="3.5" rx="1" fill="#60A5FA" />
      <rect x="14.5" y="21.5" width="3.5" height="3.5" rx="1" fill="#2563EB" />
    </svg>
  );
}

export function IconUploadCsvMenu() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <rect x="6" y="5" width="20" height="22" rx="4" fill="#DBEAFE" />
      <path d="M16 20V11m0 0-3.8 3.8M16 11l3.8 3.8" stroke="#2563EB" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.5 23h11" stroke="#19C864" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function IconMoreMenu() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8" aria-hidden="true">
      <rect x="5" y="5" width="9.5" height="9.5" rx="2.5" fill="#132644" />
      <rect x="17.5" y="5" width="9.5" height="9.5" rx="2.5" fill="#60A5FA" />
      <rect x="5" y="17.5" width="9.5" height="9.5" rx="2.5" fill="#93C5FD" />
      <rect x="17.5" y="17.5" width="9.5" height="9.5" rx="2.5" fill="#FBBF24" />
    </svg>
  );
}

export function IconHome({ className = "w-6 h-6", filled = false }: { className?: string; filled?: boolean }) {
  return filled ? (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M11.47 3.84a.75.75 0 0 1 1.06 0l8.69 8.69a.75.75 0 1 0 1.06-1.06l-8.689-8.69a2.25 2.25 0 0 0-3.182 0l-8.69 8.69a.75.75 0 0 0 1.061 1.06l8.69-8.69Z" />
      <path d="m12 5.432 8.159 8.159c.03.03.06.058.091.086v6.198c0 1.035-.84 1.875-1.875 1.875H15a.75.75 0 0 1-.75-.75v-4.5a.75.75 0 0 0-.75-.75h-3a.75.75 0 0 0-.75.75V21a.75.75 0 0 1-.75.75H5.625a1.875 1.875 0 0 1-1.875-1.875v-6.198a2.29 2.29 0 0 0 .091-.086L12 5.432Z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="m3 11 9-8 9 8M5 10v10a1 1 0 0 0 1 1h4v-5h4v5h4a1 1 0 0 0 1-1V10" />
    </svg>
  );
}

export function IconGrid({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function IconChart({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M7 15v-4M12 15V7M17 15v-6" />
    </svg>
  );
}

export function IconUser({ className = "w-6 h-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path strokeLinecap="round" d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

export function IconBell({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v3.8l-1.4 2.1A1 1 0 0 0 4.9 16.5h14.2a1 1 0 0 0 .8-1.6l-1.4-2.1V9A6.5 6.5 0 0 0 12 2.5Zm0 19a3 3 0 0 0 2.8-2H9.2a3 3 0 0 0 2.8 2Z" />
    </svg>
  );
}

export function IconArrowRight({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}
