import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceArea, BarChart, Bar, Cell, Legend,
} from 'recharts';
import { meta, days, incidents, series } from './data/dataset.js';
import Chat from './Chat.jsx';
import { num, compact, pct, pctText, toMin, hhmm, dayLabel, shortDay } from './format.js';

// Colores de los gráficos para modo claro y oscuro (sigue la configuración del navegador).
const PALETA = {
  claro: { main: '#ff441f', cmp: '#7b8494', muted: '#f6c3b6', grid: '#e7e9ee', axis: '#6b7280', cursor: '#f3f4f6', caida: '#dc2626', hueco: '#64748b' },
  oscuro: { main: '#ff6a4d', cmp: '#9aa3b2', muted: '#5b2c22', grid: '#2a2f38', axis: '#9ca3af', cursor: '#1f242c', caida: '#f87171', hueco: '#94a3b8' },
};

function useModoOscuro() {
  const q = '(prefers-color-scheme: dark)';
  const [oscuro, setOscuro] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = (e) => setOscuro(e.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return oscuro;
}

// Serie por día con 1.440 minutos; null donde no hay datos, para que el gráfico muestre los huecos.
const POR_DIA = (() => {
  const m = Object.fromEntries(days.map((d) => [d.date, Array(1440).fill(null)]));
  for (const [t, v] of series) m[t.slice(0, 10)][toMin(t.slice(11))] = v;
  return m;
})();

// Vista de todos los días: un punto cada 5 min, cortando la línea en los huecos.
const SEMANA = (() => {
  const out = [];
  let prev = null;
  series.forEach(([t, v], i) => {
    if (i % 5) return;
    const ms = Date.parse(t.replace(' ', 'T'));
    if (prev && ms - prev > 15 * 60e3) out.push({ i: out.length, t: null, v: null });
    out.push({ i: out.length, t, v });
    prev = ms;
  });
  return out;
})();

// Incidentes ubicados sobre los puntos de la vista de todos los días (eje por categorías).
const AREAS_SEMANA = (() => {
  const ts = SEMANA.map((p) => p.t);
  const idx = (s) => { const k = s.slice(0, 16); const i = ts.findIndex((t) => t && t >= k); return i < 0 ? ts.length - 1 : i; };
  return incidents.map((e) => {
    const i = idx(e.start);
    const j = Math.max(idx(e.end), i + 2); // ancho mínimo para que se vea a esta escala
    return { id: e.id, type: e.type, x1: i, x2: j };
  });
})();
// Primer punto de cada día, para las marcas del eje
const TICKS_SEMANA = days.map((d) => SEMANA.findIndex((p) => p.t && p.t.startsWith(d.date))).filter((i) => i >= 0);

const semanaAntes = (date) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - 7);
  const k = d.toISOString().slice(0, 10);
  return days.some((x) => x.date === k) ? k : '';
};

const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 12 };

function Kpi({ label, value, sub, delta }) {
  return (
    <div className="kpi card">
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      {sub && <span className="kpi-sub">{sub}</span>}
      {delta && <span className="kpi-delta">{delta}</span>}
    </div>
  );
}

function TooltipDia({ active, payload, label, a, b }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="tt-title">{hhmm(label)}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="tt-row">
          <i style={{ background: p.color }} /> {p.dataKey === 'a' ? a : b}: <b>{num(p.value)}</b>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const C = PALETA[useModoOscuro() ? 'oscuro' : 'claro'];
  const [day, setDay] = useState('2026-02-10');
  const [cmp, setCmp] = useState('2026-02-03');
  const [vista, setVista] = useState('dia');
  const [verPicos, setVerPicos] = useState(false);
  const [verIncidentes, setVerIncidentes] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [pending, setPending] = useState(null);

  const sel = days.find((d) => d.date === day);
  const ref = days.find((d) => d.date === cmp);
  const delDia = incidents.filter((e) => e.start.startsWith(day));
  const caidasDia = delDia.filter((e) => e.type === 'caida');
  const peorCaida = caidasDia.reduce((m, e) => (e.drop_pct > (m?.drop_pct ?? 0) ? e : m), null);

  const dataDia = useMemo(
    () => POR_DIA[day].map((v, m) => ({ m, a: v, b: cmp ? POR_DIA[cmp][m] : null })).slice(5 * 60),
    [day, cmp],
  );

  const elegirDia = (d) => { setDay(d); setCmp(semanaAntes(d)); setVista('dia'); };
  const preguntar = (q) => { setChatOpen(true); setPending(q); };
  const vs = ref ? `vs ${shortDay(ref)}` : '';
  const contexto = { day, compare: cmp, label: `${dayLabel(sel)}${ref ? ` vs ${dayLabel(ref)}` : ''}` };

  return (
    <div className={`page${chatOpen ? ' wide' : ''}`}>
      <header className="top">
        <div>
          <span className="brand">praesto · rappi operaciones</span>
          <h1>Disponibilidad De Tiendas</h1>
          <ul className="subtitle">
            <li>Tiendas visibles en la plataforma.</li>
            <li>Medición cada 10 segundos.</li>
            <li>Del 1 al 11 de febrero de 2026 (hora de Bogotá).</li>
          </ul>
        </div>
      </header>

      <div className={`layout${chatOpen ? ' with-chat' : ''}`}>
      <main>
        <section className="filters card" aria-label="Filtros">
          <label>
            Día
            <select value={day} onChange={(e) => elegirDia(e.target.value)}>
              {days.map((d) => <option key={d.date} value={d.date}>{dayLabel(d)}{d.partial ? ' (parcial)' : ''}</option>)}
            </select>
          </label>
          <label>
            Comparar con
            <select value={cmp} onChange={(e) => setCmp(e.target.value)}>
              <option value="">Sin comparar</option>
              {days.filter((d) => d.date !== day).map((d) => <option key={d.date} value={d.date}>{dayLabel(d)}</option>)}
            </select>
          </label>
          <button className="explain" onClick={() => preguntar('Explica los resultados de este día')}>✦ EXPLICAR ESTE DÍA</button>
          <div className="seg" role="group" aria-label="Vista">
            <button className={vista === 'dia' ? 'on' : ''} onClick={() => setVista('dia')}>Día</button>
            <button className={vista === 'semana' ? 'on' : ''} onClick={() => setVista('semana')}>Todos los días</button>
          </div>
        </section>

        <section className="kpis">
          <Kpi label="Pico de tiendas visibles" value={num(sel.peak)} sub={`a las ${sel.peak_time}`}
            delta={ref && `${pctText(pct(sel.peak, ref.peak))} ${vs}`} />
          <Kpi label="Llega al 50 % del pico" value={sel.half_peak_time} sub="ritmo de apertura"
            delta={ref && `${ref.half_peak_time} el ${shortDay(ref)}`} />
          <Kpi label="Promedio 10 a 22 h" value={compact(sel.avg_10_22)}
            delta={ref && `${pctText(pct(sel.avg_10_22, ref.avg_10_22))} ${vs}`} />
          <Kpi label="Mayor posible caída" value={peorCaida ? `−${String(peorCaida.drop_pct).replace('.', ',')} %` : 'Ninguna'}
            sub={peorCaida ? `${peorCaida.start.slice(11, 16)} · ${Math.round(peorCaida.duration_min)} min · −${compact(peorCaida.stores_lost)} tiendas` : 'según las reglas de detección'} />
          <Kpi label="Cobertura de datos" value={`${String(sel.coverage_h).replace('.', ',')} h`}
            sub={sel.partial ? `parcial: ${sel.first} a ${sel.last}` : `${sel.first} a ${sel.last}`} />
        </section>

        <section className="card chart-card">
          <div className="card-head">
            <h2>{vista === 'dia' ? `Tiendas visibles · ${dayLabel(sel)}` : 'Tiendas visibles · todos los días'}</h2>
            {(vista === 'semana' || delDia.length > 0) && (
              <span className="hint"><i className="sw caida" /> posible caída <i className="sw hueco" /> sin registros</span>
            )}
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              {vista === 'dia' ? (
                <LineChart data={dataDia} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="m" type="number" domain={[300, 1439]} ticks={[360, 480, 600, 720, 840, 960, 1080, 1200, 1320, 1439]}
                    tickFormatter={(m) => hhmm(Math.min(m, 1439))} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={compact} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip content={<TooltipDia a={shortDay(sel)} b={ref && shortDay(ref)} />} />
                  {delDia.map((e) => (
                    <ReferenceArea key={e.id} x1={toMin(e.start.slice(11, 16))}
                      x2={e.end.slice(0, 10) === day ? toMin(e.end.slice(11, 16)) : 1439}
                      fill={e.type === 'caida' ? C.caida : C.hueco} fillOpacity={0.12}
                      label={{ value: `#${e.id}`, position: 'insideTop', fill: C.axis, fontSize: 11 }} />
                  ))}
                  {ref && <Line dataKey="b" name={dayLabel(ref)} stroke={C.cmp} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
                  <Line dataKey="a" name={dayLabel(sel)} stroke={C.main} strokeWidth={2} dot={false} isAnimationActive={false} />
                  {ref && <Legend verticalAlign="top" align="right" iconType="plainline" wrapperStyle={{ fontSize: 12, paddingBottom: 8, color: C.axis }} />}
                </LineChart>
              ) : (
                <LineChart data={SEMANA} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="i" type="number" domain={[0, SEMANA.length - 1]} ticks={TICKS_SEMANA} tickFormatter={(i) => `${Number(SEMANA[i].t.slice(8, 10))} feb`}
                    tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={compact} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [num(v), 'Tiendas visibles']} labelFormatter={(i) => SEMANA[i]?.t || ''} />
                  {AREAS_SEMANA.map((a) => (
                    <ReferenceArea key={a.id} x1={a.x1} x2={a.x2} fill={a.type === 'caida' ? C.caida : C.hueco} fillOpacity={0.25} ifOverflow="visible" />
                  ))}
                  <Line dataKey="v" stroke={C.main} strokeWidth={1.5} dot={false} isAnimationActive={false} />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>

        {(verPicos || verIncidentes) && (
          <div className={`two${verPicos && verIncidentes ? '' : ' one'}`}>
            {verPicos && (
              <section className="card">
                <div className="card-head">
                  <h2>Pico diario</h2>
                  <span className="hint">Haz clic en un día para verlo</span>
                </div>
                <div className="chart small">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke={C.grid} vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(d) => `${Number(d.slice(8))}`} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} interval={0} />
                      <YAxis tickFormatter={compact} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={56} />
                      <Tooltip cursor={{ fill: C.cursor }} contentStyle={tooltipStyle} formatter={(v) => [num(v), 'Pico']}
                        labelFormatter={(d) => { const x = days.find((y) => y.date === d); return `${dayLabel(x)} · ${x.peak_time}${x.partial ? ' (día parcial)' : ''}`; }} />
                      <Bar dataKey="peak" radius={[4, 4, 0, 0]} onClick={(d) => elegirDia(d.date)} style={{ cursor: 'pointer' }}>
                        {days.map((d) => <Cell key={d.date} fill={d.date === day ? C.main : C.muted} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            {verIncidentes && (
              <section className="card">
                <div className="card-head">
                  <h2>Incidentes detectados ({incidents.length})</h2>
                  <span className="hint">Clic en una fila para ver ese día</span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>#</th><th>Tipo</th><th>Inicio</th><th>Duración</th><th>Impacto</th></tr>
                    </thead>
                    <tbody>
                      {incidents.map((e) => (
                        <tr key={e.id} className={e.start.startsWith(day) ? 'sel' : ''} onClick={() => elegirDia(e.start.slice(0, 10))}>
                          <td>{e.id}</td>
                          <td><span className={`tag ${e.type}`}>{e.type === 'caida' ? `Posible caída ${e.severity}` : 'Sin registros'}</span></td>
                          <td>{shortDay(days.find((d) => d.date === e.start.slice(0, 10)))} {e.start.slice(11, 16)}</td>
                          <td>{e.duration_min} min</td>
                          <td>{e.type === 'caida' ? `−${String(e.drop_pct).replace('.', ',')} % (−${compact(e.stores_lost)})` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details className="rules">
                  <summary>Detectado por reglas automáticas · ¿cómo?</summary>
                  <p><b>Posible caída:</b> {meta.rules.caida}</p>
                  <p><b>Sin registros:</b> {meta.rules.hueco}</p>
                  <p>La bajada del conteo y los minutos sin registros son hechos del dataset; la etiqueta y la severidad salen de estas reglas, y la causa no está en los datos.</p>
                </details>
              </section>
            )}
          </div>
        )}

        <section className="card explore" aria-label="Más vistas">
          <h2>EXPLORA MÁS</h2>
          <div className="explore-actions">
            <button className={`toggle${verPicos ? ' on' : ''}`} aria-expanded={verPicos} onClick={() => setVerPicos((v) => !v)}>PICO DIARIO</button>
            <button className={`toggle${verIncidentes ? ' on' : ''}`} aria-expanded={verIncidentes} onClick={() => setVerIncidentes((v) => !v)}>
              INCIDENTES ({incidents.length})
            </button>
            <button className={`toggle primary${chatOpen ? ' on' : ''}`} aria-expanded={chatOpen} onClick={() => setChatOpen((v) => !v)}>
              ✦ {chatOpen ? 'CERRAR ASISTENTE' : 'ASISTENTE'}
            </button>
          </div>
        </section>

        <footer className="note">
          <h2>LIMITACIONES</h2>
          <p>
            El dataset es un conteo agregado de tiendas visibles. No incluye tiendas individuales, ciudad, vertical,
            pedidos ni la causa de cada cambio, así que una caída puede ser una falla real, un cierre masivo o una falla del monitoreo.
          </p>
        </footer>
      </main>

      <Chat open={chatOpen} onClose={() => setChatOpen(false)} context={contexto} pending={pending} onPendingDone={() => setPending(null)} />
      </div>
    </div>
  );
}
