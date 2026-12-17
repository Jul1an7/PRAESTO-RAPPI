"""
ETL de disponibilidad de tiendas.
Uso:  python etl.py <carpeta_con_csv> [salida.json]
Lee todos los CSV (formato ancho: 1 fila, 1 columna por cada 10 s),
los pasa a formato largo (timestamp, valor), elimina solapes y duplicados
y escribe un único JSON limpio + un reporte de calidad por consola.
Solo lee archivos locales y escribe el JSON: no usa red ni ejecuta nada externo.
"""
import csv, glob, json, os, re, sys
from datetime import datetime, timedelta

carpeta = sys.argv[1] if len(sys.argv) > 1 else "."
salida = sys.argv[2] if len(sys.argv) > 2 else "data.json"
FECHA = re.compile(r"\w{3} (\w{3} \d+ \d+ [\d:]+)")  # "Fri Feb 06 2026 19:59:40 GMT-0500 (...)"
META = 4                                               # columnas previas a los datos
VENTANA_COMPLETA = 363                                 # 1 h + 20 s de margen, cada 10 s

puntos, conflictos, parciales, vistos = {}, 0, [], set()
archivos = sorted(glob.glob(os.path.join(carpeta, "**", "*.csv"), recursive=True))
metrica, total_leidos, repetidos = None, 0, 0

for ruta in archivos:
    filas = list(csv.reader(open(ruta, encoding="utf-8")))
    if len(filas) < 2 or len(filas[0]) <= META:
        continue
    encabezado, fila = filas[0], filas[1]
    firma = (encabezado[META], encabezado[-1], tuple(fila[META:]))
    if firma in vistos:                      # archivo idéntico a otro ya leído
        repetidos += 1
        continue
    vistos.add(firma)
    metrica = metrica or fila[1]
    n = 0
    for fecha, valor in zip(encabezado[META:], fila[META:]):
        m = FECHA.match(fecha)
        if not m or valor in ("", "null"):
            continue
        ts = datetime.strptime(m.group(1), "%b %d %Y %H:%M:%S")
        v = int(float(valor))
        if ts in puntos and puntos[ts] != v:   # mismo instante, distinto valor
            conflictos += 1
        puntos[ts] = v
        n += 1
    total_leidos += n
    if n < VENTANA_COMPLETA:
        parciales.append((os.path.basename(ruta), n))

serie = sorted(puntos.items())
huecos = [(a, b) for (a, _), (b, _) in zip(serie, serie[1:]) if b - a > timedelta(seconds=10)]

with open(salida, "w", encoding="utf-8") as f:
    json.dump({
        "metric": metrica,
        "timezone": "America/Bogota (UTC-5)",
        "interval_seconds": 10,
        "points": [[ts.strftime("%Y-%m-%dT%H:%M:%S-05:00"), v] for ts, v in serie],
    }, f, separators=(",", ":"))

print(f"Archivos CSV encontrados:        {len(archivos)}")
print(f"Archivos idénticos descartados:  {repetidos}")
print(f"Puntos leídos (con solapes):     {total_leidos}")
print(f"Puntos únicos finales:           {len(serie)}  (solapes eliminados: {total_leidos - len(serie)})")
print(f"Conflictos (mismo instante, valor distinto): {conflictos}")
print(f"Archivos parciales (<{VENTANA_COMPLETA} puntos): {parciales}")
print(f"Rango: {serie[0][0]} -> {serie[-1][0]}")
print(f"Huecos (> 10 s): {len(huecos)}")
for a, b in huecos[:10]:
    print(f"   {a} -> {b}  ({b - a})")
print(f"Guardado en: {salida}")
