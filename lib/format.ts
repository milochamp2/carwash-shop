export const peso = (n: number) => '₱' + n.toLocaleString('en-PH');

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const keyDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export function addDays(key: string, n: number): string {
  const d = keyDate(key);
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
}

export const fmtDay = (key: string) =>
  keyDate(key).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
export const fmtTime = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
export const fmtDateTime = (ms: number) => `${fmtDay(dayKey(ms))}, ${fmtTime(ms)}`;
export const fmtHour = (h: number) => `${h % 12 || 12}:00 ${h % 24 < 12 ? 'AM' : 'PM'}`;

/** Accepts 0917…, 917…, 63917… and +63 917 …; returns 09XXXXXXXXX or null. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, '');
  if (d.startsWith('63') && d.length === 12) d = '0' + d.slice(2);
  else if (d.startsWith('9') && d.length === 10) d = '0' + d;
  return /^09\d{9}$/.test(d) ? d : null;
}
export const fmtPhone = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`;

export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          let s = String(c);
          // Stop spreadsheets from running typed-in text as a formula.
          if (typeof c === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
          return `"${s.replace(/"/g, '""')}"`;
        })
        .join(','),
    )
    .join('\r\n');
}
