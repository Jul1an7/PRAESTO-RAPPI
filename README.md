# PRAESTO · Disponibilidad de tiendas Rappi (prueba AI Interns)

Dashboard + chatbot sobre el histórico de **tiendas visibles** en la plataforma
(`synthetic_monitoring_visible_stores`, una medición cada 10 s, 1 al 11 de febrero de 2026, hora de Bogotá).

**Problema:** el dato vive en más de 200 CSV crudos de una hora cada uno. Operaciones no puede responder rápido
si la disponibilidad de hoy es normal, cuándo cayó, cuántas tiendas se perdieron o cómo se compara con otro día.

## Qué hace
- **Dashboard:** curva del día con comparación contra otro día (por defecto, el mismo día de la semana anterior),
  KPIs (pico y su hora, hora al 50 % del pico, promedio 10 a 22 h, peor caída, cobertura), pico por día
  e incidentes detectados por reglas (posibles caídas y minutos sin registros) resaltados en el gráfico.
- **Chatbot:** responde preguntas sobre los datos con *function calling*. El modelo decide qué función usar;
  las cifras las calcula el servidor con los datos reales, así que no inventa números. Cada respuesta muestra
  qué funciones se ejecutaron. Si el modelo está saturado, reintenta y pasa a un modelo de respaldo; solo responde sobre estos datos.

## Arquitectura
```
CSV (201 archivos, formato ancho)
  └─ scripts/etl.py      → data.json: formato largo (timestamp, valor), sin duplicados ni solapes
      └─ scripts/analyze.py → src/data/dataset.js: serie a 1 min, KPIs por día, incidentes
          ├─ React + Recharts (dashboard)
          └─ api/chat.js (función serverless en Vercel) → Gemini + 5 funciones de api/_tools.js
```

| Función | Para qué |
|---|---|
| `get_overview` | Rango de fechas, días disponibles, reglas y limitaciones |
| `get_day_summary` | KPIs y promedio por hora de un día |
| `get_range_stats` | Mínimo, máximo, cambio y mayor caída en un rango (o valor a una hora) |
| `list_incidents` | Caídas y huecos detectados, por día o tipo |
| `compare_days` | Comparación de dos días, hora a hora |

### Reglas de incidentes (deterministas)
- **Caída:** entre 08:00 y 21:00, el valor baja del 85 % (media) o del 70 % (alta) del máximo de los 15 minutos
  previos; termina al volver al 90 % de ese máximo. Se excluye la noche porque el cierre de tiendas es esperado.
- **Hueco de datos:** más de 60 s sin datos, salvo el hueco nocturno habitual (00:00 a 06:30).

## Limitaciones
Es un conteo agregado: no hay datos por tienda, ciudad, vertical, pedidos ni causa, así que una caída puede ser
una falla real, un cierre masivo o una falla del monitoreo. **Próximos pasos:** eventos online/offline por tienda
con motivo, ciudad y vertical, horario programado de cada tienda y pedidos en el mismo momento.

## Uso de IA
- **Claude:** análisis exploratorio del dataset, diseño del producto, scripts de ETL y análisis, y código de la web.
  Validé cada paso con los reportes de los scripts (0 conflictos entre solapes, incidentes revisados contra la curva).
- **Gemini (API):** motor del chatbot, solo para entender la pregunta y redactar; los números salen de las funciones.

## Correr en local
```bash
npm install
echo GEMINI_API_KEY=tu_key > .env.local   # opcional: GEMINI_MODEL=gemini-2.5-flash
npm run dev
```
Regenerar los datos: `python scripts/etl.py <carpeta_csv> data.json` y luego
`python scripts/analyze.py data.json src/data/dataset.js`.

## Despliegue
Vercel detecta Vite solo. Configura la variable de entorno `GEMINI_API_KEY` (opcionales: `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`). `vercel.json` da hasta 60 s a la función del chat.
