import { PoolClient } from "@neondatabase/serverless";

export function getJakartaDateParts(): { ymd: string; ym: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value || "2026";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return {
    ymd: `${year}${month}${day}`,
    ym: `${year}${month}`,
  };
}

type AllowedTarget =
  | { table: "sessions"; column: "sessioncode"; mode: "daily"; prefix: "ABS" }
  | { table: "attendances"; column: "attendancecode"; mode: "daily"; prefix: "HDR" }
  | { table: "users"; column: "usercode"; mode: "monthly"; prefix: "ADM" | "GRU" | "MRD" }
  | { table: "classes"; column: "classcode"; mode: "flat"; prefix: "KLS" }
  | { table: "subjects"; column: "subjectcode"; mode: "flat"; prefix: "MPL" };

export async function generateSequentialCode(
  client: PoolClient,
  target: AllowedTarget
): Promise<string> {
  const { ymd, ym } = getJakartaDateParts();
  let stem: string = target.prefix;
  if (target.mode === "daily") {
    stem = `${target.prefix}-${ymd}`;
  } else if (target.mode === "monthly") {
    stem = `${target.prefix}-${ym}`;
  }

  const pattern = `${stem}-%`;
  const sql = `
    SELECT COALESCE(
      MAX(
        CASE
          WHEN split_part(${target.column}, '-', array_length(string_to_array(${target.column}, '-'), 1)) ~ '^[0-9]+$'
          THEN split_part(${target.column}, '-', array_length(string_to_array(${target.column}, '-'), 1))::INTEGER
          ELSE 0
        END
      ),
      0
    ) AS maxseq
    FROM ${target.table}
    WHERE ${target.column} LIKE $1
  `;
  const res = await client.query<{ maxseq: number }>(sql, [pattern]);
  const nextSeq = Number(res.rows[0]?.maxseq || 0) + 1;
  return `${stem}-${String(nextSeq).padStart(3, "0")}`;
}
