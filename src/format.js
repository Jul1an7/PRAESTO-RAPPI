const nf = new Intl.NumberFormat('es-CO');

export const num = (n) => (n == null ? '—' : nf.format(n));

export const compact = (n) => {
  if (n == null) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} mil`;
  return String(n);
};

export const pct = (a, b) => (a == null || !b ? null : ((a - b) / b) * 100);

export const pctText = (p) => (p == null ? '' : `${p >= 0 ? '▲ +' : '▼ '}${p.toFixed(1).replace('.', ',')} %`);

export const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const dayLabel = (d) => `${d.weekday} ${Number(d.date.slice(8))} feb`;

export const shortDay = (d) => `${d.weekday.slice(0, 3)} ${Number(d.date.slice(8))}`;
