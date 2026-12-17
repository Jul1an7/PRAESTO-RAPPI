// Funciones deterministas que el chatbot puede llamar.
// El modelo NO calcula: decide qué función usar y redacta la respuesta con el resultado.
import { meta, days, incidents, series } from '../src/data/dataset.js';

const norm = (s = '') => String(s).trim().replace('T', ' ').slice(0, 16);
const dayOf = (date) => days.find((d) => d.date === String(date).trim().slice(0, 10));
const pct = (a, b) => (a == null || !b ? null : +(((a - b) / b) * 100).toFixed(1));
const hour = (h) => `${String(h).padStart(2, '0')}:00`;
const validDates = () => `Fechas disponibles: ${days.map((d) => d.date).join(', ')}`;

function getOverview() {
  return {
    metric: meta.metric,
    description: meta.description,
    timezone: meta.timezone,
    from: meta.from,
    to: meta.to,
    days: days.map(({ date, weekday, peak, peak_time, partial, incidents }) => ({ date, weekday, peak, peak_time, partial, incidents })),
    incidents_total: incidents.length,
    incident_rules: meta.rules,
    limitations:
      'Solo hay un conteo agregado de tiendas visibles: no hay datos por tienda, ciudad, país, vertical, pedidos ni causa de los cambios. ' +
      'Cada noche faltan datos entre ~00:06 y 06:11. El 1 feb empieza a las 06:11 y el 11 feb termina a las 15:00.',
  };
}

function getDaySummary({ date }) {
  const d = dayOf(date);
  if (!d) return { error: `No hay datos para ${date}. ${validDates()}` };
  const hourly = {};
  d.hourly_avg.forEach((v, h) => { if (v != null) hourly[hour(h)] = v; });
  return { ...d, hourly_avg: hourly, incidents: incidents.filter((e) => e.start.startsWith(d.date)) };
}

function getRangeStats({ start, end }) {
  const a = norm(start), b = norm(end || start);
  const pts = series.filter(([t]) => t >= a && t <= b);
  if (!pts.length) return { error: `Sin datos entre ${a} y ${b}. Rango total: ${meta.from} a ${meta.to}.` };
  let min = pts[0], max = pts[0], sum = 0;
  for (const p of pts) { if (p[1] < min[1]) min = p; if (p[1] > max[1]) max = p; sum += p[1]; }
  let drop = { change: 0 }, rise = { change: 0 };
  for (let i = 5; i < pts.length; i++) {
    const c = pts[i][1] - pts[i - 5][1];
    if (c < drop.change) drop = { change: c, from: pts[i - 5][0], to: pts[i][0] };
    if (c > rise.change) rise = { change: c, from: pts[i - 5][0], to: pts[i][0] };
  }
  const first = pts[0], last = pts.at(-1);
  return {
    start: first[0], end: last[0], minutes_with_data: pts.length,
    first_value: first[1], last_value: last[1],
    net_change: last[1] - first[1], net_change_pct: pct(last[1], first[1]),
    min: { time: min[0], value: min[1] }, max: { time: max[0], value: max[1] },
    avg: Math.round(sum / pts.length),
    biggest_drop_5min: drop, biggest_rise_5min: rise,
    note: 'Resolución de 1 minuto (último valor de cada minuto).',
  };
}

function listIncidents({ date, type } = {}) {
  let r = incidents;
  if (date) r = r.filter((e) => e.start.startsWith(String(date).trim().slice(0, 10)));
  if (type) r = r.filter((e) => e.type === type);
  return {
    rules: meta.rules,
    count: r.length,
    incidents: r,
    caveat: 'Detectados con reglas sobre el conteo agregado. La causa (falla real, cierre masivo o falla del monitoreo) no está en los datos.',
  };
}

function compareDays({ date_a, date_b }) {
  const a = dayOf(date_a), b = dayOf(date_b);
  if (!a || !b) return { error: `Alguna fecha no existe. ${validDates()}` };
  const hourly = {};
  for (let h = 0; h < 24; h++) {
    const va = a.hourly_avg[h], vb = b.hourly_avg[h];
    if (va != null || vb != null) hourly[hour(h)] = { [a.date]: va, [b.date]: vb, diff_pct: pct(va, vb) };
  }
  const pick = (d) => ({ date: d.date, weekday: d.weekday, peak: d.peak, peak_time: d.peak_time, half_peak_time: d.half_peak_time, avg_10_22: d.avg_10_22, incidents: d.incidents, partial: d.partial });
  return {
    a: pick(a), b: pick(b),
    peak_diff_pct_a_vs_b: pct(a.peak, b.peak),
    avg_10_22_diff_pct_a_vs_b: pct(a.avg_10_22, b.avg_10_22),
    hourly_avg: hourly,
  };
}

export const toolFns = {
  get_overview: getOverview,
  get_day_summary: getDaySummary,
  get_range_stats: getRangeStats,
  list_incidents: listIncidents,
  compare_days: compareDays,
};

const fecha = { type: 'string', description: 'Fecha en formato YYYY-MM-DD (año 2026)' };

export const toolDeclarations = [
  {
    name: 'get_overview',
    description: 'Resumen del dataset: rango de fechas, días con su pico, total de incidentes, reglas de detección y limitaciones. Úsala si no sabes qué fechas existen.',
  },
  {
    name: 'get_day_summary',
    description: 'KPIs de un día: pico y su hora, hora en que llega al 50 % del pico, promedio de 10 a 22 h, cobertura de datos, promedio por hora e incidentes del día.',
    parameters: { type: 'object', properties: { date: fecha }, required: ['date'] },
  },
  {
    name: 'get_range_stats',
    description: 'Estadísticas en un rango de tiempo: valor inicial y final, cambio neto, mínimo y máximo con su hora, promedio y mayor caída/subida en ~5 min. Para el valor en un momento puntual, usa el mismo minuto como inicio y fin.',
    parameters: {
      type: 'object',
      properties: {
        start: { type: 'string', description: 'Inicio, formato YYYY-MM-DD HH:MM (hora de Bogotá)' },
        end: { type: 'string', description: 'Fin, formato YYYY-MM-DD HH:MM (hora de Bogotá)' },
      },
      required: ['start', 'end'],
    },
  },
  {
    name: 'list_incidents',
    description: 'Lista los incidentes detectados (caídas bruscas de tiendas visibles y huecos de datos), opcionalmente filtrados por día o por tipo.',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Opcional. Fecha YYYY-MM-DD' },
        type: { type: 'string', enum: ['caida', 'hueco'], description: 'Opcional. caida o hueco' },
      },
    },
  },
  {
    name: 'compare_days',
    description: 'Compara dos días: pico, hora del pico, promedio de 10 a 22 h, incidentes y promedio hora a hora con su diferencia porcentual (a frente a b).',
    parameters: { type: 'object', properties: { date_a: fecha, date_b: fecha }, required: ['date_a', 'date_b'] },
  },
];
