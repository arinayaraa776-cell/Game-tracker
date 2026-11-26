export function generateId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function formatCoins(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0));
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export function formatIDR(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0));
}

export function coinsToIDR(coins: number, pricePer1000: number): number {
  return ((coins || 0) / 1000) * (pricePer1000 || 0);
}

export function toLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function toLocalDateString(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

export function formatDateTimeShort(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateShort(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * Calculates the active Daily Quest cycle key (YYYY-MM-DD) based on local device time
 * and user-configured daily reset time (HH:mm).
 * If current local time is before reset time, it belongs to yesterday's cycle.
 */
export function getDailyCycleKey(resetTime = '05:00', now = new Date()): string {
  const [hStr, mStr] = resetTime.split(':');
  const resetH = Number(hStr) || 0;
  const resetM = Number(mStr) || 0;

  const boundaryToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    resetH,
    resetM,
    0,
    0
  );

  const cycleDate = new Date(now);
  if (now.getTime() < boundaryToday.getTime()) {
    cycleDate.setDate(cycleDate.getDate() - 1);
  }
  return toLocalDateString(cycleDate);
}

/**
 * Calculates the active Weekly Quest cycle key (YYYY-MM-DD of the cycle's start reset date)
 * based on local device time, weekly reset day (0=Sun..6=Sat), and reset time (HH:mm).
 */
export function getWeeklyCycleKey(
  resetDay = 1,
  resetTime = '05:00',
  now = new Date()
): string {
  const [hStr, mStr] = resetTime.split(':');
  const resetH = Number(hStr) || 0;
  const resetM = Number(mStr) || 0;

  const currentDay = now.getDay();
  let diffDays = (currentDay - resetDay + 7) % 7;

  const candidateReset = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - diffDays,
    resetH,
    resetM,
    0,
    0
  );

  if (now.getTime() < candidateReset.getTime()) {
    candidateReset.setDate(candidateReset.getDate() - 7);
  }

  return `W-${toLocalDateString(candidateReset)}`;
}

export function getNextDailyResetDate(
  resetTime = '05:00',
  now = new Date()
): Date {
  const [hStr, mStr] = resetTime.split(':');
  const resetH = Number(hStr) || 0;
  const resetM = Number(mStr) || 0;
  const next = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    resetH,
    resetM,
    0,
    0
  );
  if (now.getTime() >= next.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

export function getNextWeeklyResetDate(
  resetDay = 1,
  resetTime = '05:00',
  now = new Date()
): Date {
  const [hStr, mStr] = resetTime.split(':');
  const resetH = Number(hStr) || 0;
  const resetM = Number(mStr) || 0;
  const diffDays = (resetDay - now.getDay() + 7) % 7;
  const next = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + diffDays,
    resetH,
    resetM,
    0,
    0
  );
  if (now.getTime() >= next.getTime()) {
    next.setDate(next.getDate() + 7);
  }
  return next;
}

export function formatCountdown(target: Date, now = new Date()): string {
  const diffMs = Math.max(0, target.getTime() - now.getTime());
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}h ${hours}j ${mins}m`;
  return `${hours}j ${mins}m`;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadBinaryFile(
  filename: string,
  bytes: Uint8Array,
  mime = 'application/octet-stream'
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function rowsToCSV(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (s.includes('"') || s.includes(',') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  return [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');
}

export function parseCSV(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export const DAY_NAMES_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const ACCOUNT_COLORS = [
  '#38BDF8', // Sky
  '#818CF8', // Indigo
  '#34D399', // Emerald
  '#FBBF24', // Amber
  '#F472B6', // Pink
  '#A78BFA', // Violet
  '#2DD4BF', // Teal
  '#FB7185', // Rose
];
