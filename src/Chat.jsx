import { useEffect, useRef, useState } from 'react';

const SUGERENCIAS = [
  'Explica los resultados de este día',
  '¿Cuál fue la peor caída de la semana?',
  '¿Qué día tuvo el pico más alto?',
  '¿Cuántas tiendas había el 10 feb a las 15:40?',
];

const SALUDO = {
  role: 'model',
  text: 'Hola 👋 Pregúntame por los datos: picos, caídas, comparaciones entre días o el valor a una hora. También puedo explicarte el día que estás viendo.',
};

// Markdown mínimo: **negrita**, *cursiva* y viñetas
function Texto({ text }) {
  return text.split('\n').filter((l) => l.trim()).map((linea, i) => {
    const l = linea.replace(/^\s*[*-]\s+/, '• ');
    return (
      <p key={i}>
        {l.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, j) => {
          if (p.startsWith('**')) return <strong key={j}>{p.slice(2, -2)}</strong>;
          if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={j}>{p.slice(1, -1)}</em>;
          return p;
        })}
      </p>
    );
  });
}

export default function Chat({ open, onClose, context, pending, onPendingDone }) {
  const [msgs, setMsgs] = useState([SALUDO]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const fin = useRef(null);

  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs, loading]);
  useEffect(() => {
    if (!loading) return;
    setSegundos(0);
    const id = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [loading]);
  useEffect(() => {
    if (pending && !loading) { send(pending); onPendingDone(); }
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(texto) {
    const q = (texto ?? input).trim();
    if (!q || loading) return;
    const next = [...msgs, { role: 'user', text: q }];
    setMsgs(next);
    setInput('');
    setLoading(true);
    try {
      const historial = next.slice(1).filter((m) => !m.error).map(({ role, text }) => ({ role, text }));
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: historial, context }),
      });
      const data = await r.json();
      setMsgs((m) => [...m, r.ok
        ? { role: 'model', text: data.answer, tools: data.toolsUsed }
        : { role: 'model', text: `⚠️ ${data.error || 'Error inesperado'}`, error: true }]);
    } catch {
      setMsgs((m) => [...m, { role: 'model', text: '⚠️ No se pudo conectar con el servidor.', error: true }]);
    } finally {
      setLoading(false);
    }
  }

  const ultimo = msgs.at(-1);
  const mostrarSugerencias = !loading && (msgs.length === 1 || ultimo.error);

  return (
    <aside className="chat" hidden={!open} aria-label="Asistente de datos">
      <header className="chat-head">
        <div>
          <h2>✦ Asistente de datos</h2>
          <p>Viendo: {context.label}</p>
        </div>
        <div className="chat-actions">
          <button onClick={() => setMsgs([SALUDO])} title="Nueva conversación" aria-label="Nueva conversación">↺</button>
          <button onClick={onClose} title="Cerrar" aria-label="Cerrar asistente">×</button>
        </div>
      </header>

      <div className="chat-body">
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}${m.error ? ' error' : ''}`}>
            <Texto text={m.text} />
            {m.tools?.length > 0 && (
              <div className="tools" title="Funciones que ejecutó el servidor para calcular la respuesta">
                calculado con: {[...new Set(m.tools.map((t) => t.name))].join(' · ')}
              </div>
            )}
          </div>
        ))}
        {loading && <div className="msg model typing">Consultando los datos… {segundos > 3 ? `${segundos} s` : ''}</div>}
        <div ref={fin} />
      </div>

      {mostrarSugerencias && (
        <div className="chips">
          {SUGERENCIAS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
        </div>
      )}

      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Pregunta sobre los datos…" aria-label="Pregunta" maxLength={500} />
        <button type="submit" disabled={loading || !input.trim()}>Enviar</button>
      </form>
    </aside>
  );
}
