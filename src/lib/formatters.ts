import * as XLSX from 'xlsx';

const THAI_MONTHS = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

const THAI_MONTHS_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

export function sanitizeId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
}

export function getCurrentDateISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPeriodKey(dateStr?: string): string {
  if (dateStr && /^\d{4}-\d{2}/.test(dateStr)) {
    return dateStr.slice(0, 7);
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getPreviousPeriodKey(periodKey: string): string {
  const [yStr, mStr] = periodKey.split('-');
  let y = Number(yStr);
  let m = Number(mStr) - 1;
  if (m === 0) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function formatPeriodLabel(periodKey: string, calendar: 'BE' | 'CE' = 'BE'): string {
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (Number.isNaN(year) || monthIdx < 0 || monthIdx > 11) return periodKey;
  const displayYear = calendar === 'BE' ? year + 543 : year;
  return `${THAI_MONTHS_FULL[monthIdx]} ${displayYear}`;
}

export function formatDate(dateInput: string | undefined, calendar: 'BE' | 'CE' = 'BE'): string {
  if (!dateInput) return '-';
  const d = new Date(dateInput.length === 10 ? `${dateInput}T00:00:00` : dateInput);
  if (Number.isNaN(d.getTime())) return dateInput;
  const day = d.getDate();
  const month = THAI_MONTHS[d.getMonth()];
  const year = calendar === 'BE' ? d.getFullYear() + 543 : d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDateTime(dateInput: string | undefined, calendar: 'BE' | 'CE' = 'BE'): string {
  if (!dateInput) return '-';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return dateInput;
  const day = d.getDate();
  const month = THAI_MONTHS[d.getMonth()];
  const year = calendar === 'BE' ? d.getFullYear() + 543 : d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year} · ${hh}:${mm}`;
}

export function formatQty(val: number | undefined): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '0';
  return Number.isInteger(val)
    ? val.toLocaleString('en-US')
    : val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatCurrency(val: number | undefined): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '฿0.00';
  return `฿${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function generateDocNo(prefix: string): string {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${ym}-${rand}`;
}

export function exportToExcel(rows: Record<string, unknown>[], filename: string, sheetName = 'Report'): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, `${filename}.xlsx`);
}

export function exportToCsv(rows: Record<string, unknown>[], filename: string): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
