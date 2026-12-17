"""
analyze.py: prepara los datos de la web a partir de data.json (salida de etl.py).

Uso:  python scripts/analyze.py data.json src/data/dataset.js

Genera un módulo JS con:
  - series:    la serie reducida a 1 punto por minuto (para graficar rápido)
  - days:      KPIs por día (pico, hora del pico, hora al 50 %, promedio, cobertura...)
  - incidents: eventos detectados con reglas deterministas sobre los datos de 10 s

Reglas de incidentes:
  - CAIDA: entre 08:00 y 21:00, el valor baja de golpe frente al máximo de los
    15 minutos previos. Severidad alta si baja del 70 % de ese máximo, media si
    baja del 85 %. Termina cuando vuelve al 90 % del máximo de referencia.
  - HUECO: más de 60 s sin datos, salvo el hueco nocturno habitual (00:00 a 06:30).
Solo lee data.json y escribe el módulo JS: no usa red.
"""
import json, sys
from collections import deque, defaultdict
from datetime import datetime, timedelta

entrada = sys.argv[1] if len(sys.argv) > 1 else "data.json"
salida = sys.argv[2] if len(sys.argv) > 2 else "src/data/dataset.js"

DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
VENTANA = timedelta(minutes=15)
UMBRAL_ALTA, UMBRAL_MEDIA, RECUPERA = 0.70, 0.85, 0.90
HUECO_MIN = timedelta(seconds=60)

raw = json.load(open(entrada, encoding="utf-8"))
P = [(datetime.fromisoformat(t[:19]), int(v)) for t, v in raw["points"]]
fmt = lambda t: t.strftime("%Y-%m-%d %H:%M")
fmt_s = lambda t: t.strftime("%Y-%m-%d %H:%M:%S")


def en_horario(t):
    return timedelta(hours=8) <= timedelta(hours=t.hour, minutes=t.minute) <= timedelta(hours=21)


# ---------- 1. Caídas (sobre los datos de 10 s) ----------
incidentes = []
ventana = deque()          # (t, v) de los últimos 15 minutos
evento = None
for i, (t, v) in enumerate(P):
    # si hubo un hueco largo, la ventana deja de ser comparable
    if i and t - P[i - 1][0] > timedelta(minutes=5):
        ventana.clear()
        if evento:
            incidentes.append(evento); evento = None
    while ventana and t - ventana[0][0] > VENTANA:
        ventana.popleft()
    ref = max((x for _, x in ventana), default=0)

    if evento:
        if v < evento["_min"]:
            evento["_min"], evento["_min_t"] = v, t
        if v >= RECUPERA * evento["_ref"] or t.date() != evento["_start"].date():
            evento["_end"] = t
            incidentes.append(evento); evento = None
    elif en_horario(t) and ref > 50_000 and v < UMBRAL_MEDIA * ref and len(ventana) >= 60:
        evento = {"_start": t, "_ref": ref, "_min": v, "_min_t": t, "_end": None}
    ventana.append((t, v))
if evento:
    incidentes.append(evento)

caidas = []
for e in incidentes:
    fin = e["_end"] or e["_min_t"]
    pct = round(100 * (1 - e["_min"] / e["_ref"]), 1)
    caidas.append({
        "type": "caida",
        "severity": "alta" if e["_min"] < UMBRAL_ALTA * e["_ref"] else "media",
        "start": fmt_s(e["_start"]), "end": fmt_s(fin),
        "duration_min": round((fin - e["_start"]).total_seconds() / 60, 1),
        "reference_value": e["_ref"], "min_value": e["_min"], "min_time": fmt_s(e["_min_t"]),
        "drop_pct": pct, "stores_lost": e["_ref"] - e["_min"],
    })

# ---------- 2. Huecos de datos ----------
huecos = []
for (a, _), (b, _) in zip(P, P[1:]):
    if b - a > HUECO_MIN:
        nocturno = (a.hour == 0 or (a.hour == 23 and a.minute >= 55)) and b.hour == 6 and b.minute <= 30
        if not nocturno:
            huecos.append({
                "type": "hueco", "severity": "media",
                "start": fmt_s(a), "end": fmt_s(b),
                "duration_min": round((b - a).total_seconds() / 60, 1),
            })

eventos = sorted(caidas + huecos, key=lambda e: e["start"])
for n, e in enumerate(eventos, 1):
    e["id"] = n

# ---------- 3. Serie a 1 minuto (último valor de cada minuto) ----------
por_minuto = {}
for t, v in P:
    por_minuto[fmt(t)] = v
series = sorted(por_minuto.items())

# ---------- 4. KPIs por día ----------
por_dia = defaultdict(list)
for t, v in P:
    por_dia[t.date()].append((t, v))

dias = []
for d, s in sorted(por_dia.items()):
    pico_t, pico = max(s, key=lambda x: x[1])
    t50 = next(t for t, v in s if v >= 0.5 * pico)
    horario = [v for t, v in s if 10 <= t.hour < 22]
    hora = defaultdict(list)
    for t, v in s:
        hora[t.hour].append(v)
    clave = d.isoformat()
    dias.append({
        "date": clave,
        "weekday": DIAS[d.weekday()],
        "first": s[0][0].strftime("%H:%M"), "last": s[-1][0].strftime("%H:%M"),
        "partial": s[-1][0].time() < datetime.strptime("23:55", "%H:%M").time(),
        "points": len(s), "coverage_h": round(len(s) * 10 / 3600, 1),
        "peak": pico, "peak_time": pico_t.strftime("%H:%M"),
        "half_peak_time": t50.strftime("%H:%M"),
        "avg_10_22": round(sum(horario) / len(horario)) if horario else None,
        "hourly_avg": [round(sum(hora[h]) / len(hora[h])) if hora[h] else None for h in range(24)],
        "incidents": sum(1 for e in eventos if e["start"].startswith(clave)),
    })

meta = {
    "metric": raw.get("metric"),
    "description": "Número de tiendas visibles en la plataforma, medido cada 10 s por monitoreo sintético",
    "timezone": "America/Bogota (UTC-5)",
    "source_interval_s": 10, "chart_interval_s": 60,
    "from": fmt(P[0][0]), "to": fmt(P[-1][0]), "source_points": len(P),
    "rules": {
        "caida": f"entre 08:00 y 21:00, el valor baja del {int(UMBRAL_MEDIA*100)} % (media) o del "
                 f"{int(UMBRAL_ALTA*100)} % (alta) del máximo de los 15 min previos; termina al volver al "
                 f"{int(RECUPERA*100)} % de ese máximo.",
        "hueco": "Más de 60 s sin datos, salvo el hueco nocturno habitual (00:00 a 06:30).",
    },
}

with open(salida, "w", encoding="utf-8") as f:
    f.write("// Generado por scripts/analyze.py. No editar a mano.\n")
    for nombre, valor in (("meta", meta), ("days", dias), ("incidents", eventos), ("series", series)):
        f.write(f"export const {nombre} = {json.dumps(valor, ensure_ascii=False, separators=(',', ':'))};\n")

print(f"Serie: {len(P)} puntos de 10 s -> {len(series)} puntos de 1 min")
print(f"Días: {len(dias)} | Caídas: {len(caidas)} | Huecos: {len(huecos)}")
for e in eventos:
    extra = f"-{e['drop_pct']}% ({e['severity']})" if e["type"] == "caida" else ""
    print(f"  #{e['id']} {e['type']:5} {e['start']} -> {e['end'][11:]}  {e['duration_min']} min  {extra}")
print(f"Guardado en: {salida}")
