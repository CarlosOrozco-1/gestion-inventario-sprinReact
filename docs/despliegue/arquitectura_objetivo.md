# Arquitectura objetivo de despliegue (SIGES)

> **Estado:** propuesta aprobada en conversación, **pendiente de implementación**.
> **Fecha:** 2026-12-13.
>
> Este documento **no cambia código ni servidores todavía**. Describe el flujo
> objetivo para retirar `deploy-local` y dejar de sincronizar por cherry-picks.
> Cuando se ejecute, reemplaza al procedimiento de la skill `sync-deploy-local`.

---

## 1. Problema que resuelve

Hoy conviven dos ejes mezclados:

1. **Código** (backend, frontend, migraciones) → debería ser uno solo.
2. **Entorno** (Oracle, Ubuntu local, dominio, túnel, CORS, puertos) → debería ser
   configuración.

La rama `deploy-local` duplica el código solo para cambiar configuración. Eso
obliga a cherry-picks selectivos, genera deriva y ya provocó conflictos. Además:

- El dominio DuckDNS (`*.duckdns.org`) y los quick tunnels
  (`*.trycloudflare.com`) son bloqueados por Fortinet con frecuencia.
- La producción no puede depender de un equipo personal que se apaga.
- El CORS de `desa`/`pro` está **hardcodeado** al dominio DuckDNS, mientras que
  `deploy-local` ya lo lee de `.env`. La rama “local” es hoy más portable que las
  ramas de aplicación.

**Objetivo:** un solo código, un solo repositorio y varios entornos resueltos con
`.env` + overlays de Docker Compose.

---

## 2. Decisiones tomadas

| # | Decisión | Detalle |
|---|---|---|
| D1 | **Un repositorio y una línea de código** | `desa → pre → pro`. Sin rama por entorno. |
| D2 | **Entornos por configuración** | `.env` + `deploy/<entorno>/compose.yml`. No se duplica código. |
| D3 | **Producción 24/7 en Oracle** | App + PostgreSQL en Oracle Cloud (Always Free / instancia existente). **Sujeto a aprobación de política de datos.** |
| D4 | **Ubuntu local = desarrollo/pre** | Puede apagarse sin afectar producción. |
| D5 | **Dominio propio `.com`** | `gestioninventariopdh.com` (`~$11.17/año`). DNS en Cloudflare. TLS con Caddy + Let's Encrypt. |
| D6 | **Sin DuckDNS ni quick tunnel en producción** | El túnel aleatorio se elimina del flujo productivo. |
| D7 | **Fortinet se resuelve con dominio propio + allowlist** | Reclasificación FortiGuard y/o *Web Rating Override* de TI. |
| D8 | **Seguridad de puertos** | En producción no se publican `5432` (DB) ni `8080` (backend); solo `80/443` del frontend/proxy. |

> **Decisión pendiente (bloqueante para D3):** confirmar con TI si la base de
> datos puede residir en Oracle. Si **no** se aprueba, se aplica el **Plan B**:
> un mini PC on-prem siempre encendido (con UPS) para producción + BD. El resto
> de la arquitectura (repo, dominio, overlays, CI) no cambia.

---

## 3. Arquitectura objetivo

```
Internet / Fortinet
        │  HTTPS  https://gestioninventariopdh.com
   Cloudflare DNS
        │  A / CNAME  → IP pública de Oracle
┌───────┴───────────────────────────────────────────┐
│ Oracle Cloud  = PRODUCCIÓN 24/7                    │
│                                                    │
│  Caddy (:80/:443, Let's Encrypt)                   │
│        └── frontend (nginx, :8081)                 │
│                 ├── /        → React (build)       │
│                 ├── /api/    → backend (:8080)     │
│                 └── /ws/     → backend (WebSocket) │
│                                                    │
│  PostgreSQL (solo red interna de Compose)          │
└────────────────────────────────────────────────────┘

Ubuntu local = DESARROLLO / PRE (best-effort, puede apagarse)
  docker compose -f deploy/local/compose.yml
```

### Flujo de ramas

```
desa  ──merge──▶  pre  ──merge──▶  pro
(dev)            (pruebas)        (producción Oracle)
```

- `pro` se despliega en Oracle.
- `pre` puede ser el Ubuntu local o un segundo stack en Oracle (subdominio
  `pre.gestioninventariopdh.com`), según recursos.
- `desa` es la rama de trabajo diaria.

---

## 4. El “interruptor”: qué cambia y qué no

La idea de “un interruptor local/remoto” es correcta, pero **el interruptor no
vive en el código**: es la combinación de overlay + `.env` con la que se arranca
el mismo artefacto.

| Cambia por entorno | No cambia |
|---|---|
| `.env` (DB, CORS, JWT, admin, dominio) | Código backend/frontend |
| Overlay de Compose (puertos, proxy, TLS) | Imagen Docker |
| Rama desplegada (`pre`/`pro`) | Lógica de negocio |

El frontend ya compila con `VITE_API_URL=/api` (`frontend/Dockerfile`), así que
**la misma imagen funciona en local y remoto**; nginx proxyfica `/api` y `/ws`.
No hay `if (local)` ni dos builds distintos.

### Comandos objetivo

```bash
# Local (dev)
docker compose -f deploy/local/compose.yml --env-file .env.local up -d --build

# Pre
docker compose -f deploy/pre/compose.yml --env-file .env.pre up -d

# Producción (Oracle)
docker compose -f deploy/pro/compose.yml --env-file .env.pro up -d
```

---

## 5. Estructura de repositorio propuesta

```
migracion-springboot-react/
├── backend/
├── frontend/
├── deploy/
│   ├── README.md
│   ├── local/
│   │   ├── compose.yml            # puertos LAN, sin TLS
│   │   └── .env.local.example
│   ├── pre/
│   │   ├── compose.yml            # segundo stack / Caddy pre
│   │   └── .env.pre.example
│   └── pro/
│       ├── compose.yml            # Oracle: Caddy + TLS, sin puertos DB/backend
│       ├── Caddyfile
│       └── .env.pro.example
├── docker-compose.yml             # se conserva como alias temporal
├── docker-compose.prod.yml        # se conserva hasta completar la migración
└── .env.example                   # plantilla única de variables
```

> `deploy-local.sh`, `tunnel-local/` y `DESPLIEGUE_LOCAL_UBUNTU.md` se mueven a
> `deploy/local/` (o se retiran cuando el túnel deje de usarse). **No se borran
> hasta completar la Fase 3.**

---

## 6. Variables de entorno objetivo

Además de las actuales (`DB_*`, `MAIL_*`, `JWT_SECRET`, `ADMIN_*`, `TZ`):

| Variable | Uso | Ejemplo producción |
|---|---|---|
| `PUBLIC_DOMAIN` | Dominio público de la app | `gestioninventariopdh.com` |
| `CORS_ALLOWED_ORIGINS` | Orígenes permitidos (coma) | `https://gestioninventariopdh.com` |
| `APP_PUERTO` / `API_PUERTO` | Puertos locales (solo `deploy/local`) | `8081` / `8080` |
| `TAG` | Imagen/commit a desplegar (si hay CI) | `sha-abc1234` |

Reglas:

- `CORS_ALLOWED_ORIGINS` debe ser **obligatorio** en producción; no usar
  comodines amplios como `https://*`.
- Secretos (`JWT_SECRET`, `DB_PASSWORD`, `MAIL_PASSWORD`) nunca en Git.
- `JWT_SECRET` ≥ 64 bytes (HS512).

---

## 7. Cambios de código pendientes (Fase 0, no ejecutada)

> Solo se documentan. No se han aplicado.

1. `backend/.../config/CorsConfig.java`: leer
   `@Value("${app.cors.allowed-origin-patterns}")` en vez del dominio hardcodeado.
2. `backend/.../config/SecurityConfig.java`: mismo cambio para el
   `CorsConfigurationSource`.
3. `backend/.../resources/application.properties` y
   `application-prod.properties`: agregar
   `app.cors.allowed-origin-patterns=${CORS_ALLOWED_ORIGINS:https://localhost:*}`.
4. `.env.example`: agregar `PUBLIC_DOMAIN`, `CORS_ALLOWED_ORIGINS` y los puertos
   locales.
5. Crear `deploy/local`, `deploy/pre`, `deploy/pro` con overlays y `.env` de
   ejemplo.
6. Actualizar `docs/despliegue/*`, `docs/git/trabajo-git.md` y las skills
   `sync-deploy-local` / `trabajo-git`.
7. **No** eliminar `deploy-local` hasta terminar la Fase 3.

---

## 8. Plan de migración por fases

### Fase 0 — Ordenar el repositorio (sin tocar servidores)

- [ ] Portar CORS por `.env` a `desa` (hoy está en `deploy-local`).
- [ ] Unificar `.env.example`.
- [ ] Crear overlays `deploy/local`, `deploy/pre`, `deploy/pro`.
- [ ] Documentar y actualizar skills.
- [ ] Validar: `npm run lint && npm run build && npm test`,
      `scripts/test_backend.sh`.
- [ ] **No** promover a `pro` todavía.

**Criterio de salida:** `desa` funciona igual que hoy y ya no necesita
`deploy-local` para CORS/puertos.

### Fase 1 — Dominio y TLS

- [ ] Comprar `gestioninventariopdh.com` y activar **auto-renovación**.
- [ ] Configurar DNS en Cloudflare.
- [ ] Crear `A`/`AAAA` hacia Oracle (o túnel nombrado si se decide on-prem).
- [ ] Caddy + Let's Encrypt en Oracle; verificar HTTPS.
- [ ] Enviar el dominio a FortiGuard y pedir allowlist a TI **desde el día 1**.

**Criterio de salida:** `https://gestioninventariopdh.com` responde 200 con TLS
válido desde LAN y desde fuera.

### Fase 2 — Producción en Oracle

- [ ] Confirmar aprobación de política de datos para la BD en Oracle.
- [ ] Respaldo de PostgreSQL on-prem (`pg_dump`).
- [ ] Restaurar en Oracle y validar Flyway.
- [ ] Desplegar `pro` con `deploy/pro` (sin publicar `5432`/`8080`).
- [ ] Smoke test: login, catálogo, movimientos, Kárdex, QR, WebSocket.
- [ ] Configurar respaldos automáticos y monitoreo básico.

**Criterio de salida:** la app opera 24/7 en Oracle y el Ubuntu local puede
apagarse sin afectar a los usuarios.

### Fase 3 — Retirar el flujo anterior

- [ ] Apagar el quick tunnel y retirar DuckDNS.
- [ ] Archivar la rama `deploy-local` y la skill `sync-deploy-local`.
- [ ] Actualizar `docs/despliegue/*`, `docs/git/trabajo-git.md` y AGENTS.md.
- [ ] Comunicar la nueva URL a los usuarios.

### Fase 4 (opcional) — CI/CD

- [ ] GitHub Actions: tests + build + push a GHCR con tag por commit.
- [ ] Oracle solo hace `docker compose pull && up -d`.
- [ ] Rollback por tag inmutable (nunca `latest` en producción).

---

## 9. Dominio: renovación, pérdida y cambio de dominio

### 9.1 Disponibilidad

`gestioninventariopdh.com` está **disponible**: la consulta WHOIS de Verisign
(2026-12-13) responde `No match for domain "GESTIONINVENTARIOPDH.COM"`, es decir,
no está registrado por nadie.

Precio indicado: **$11.17/año de renovación** (no es solo precio de primer año).
Confirmar el total con impuestos al momento de la compra.

### 9.2 Qué pasa si no se renueva

Un dominio es un **alquiler**, no una compra permanente. Para `.com`, el ciclo
aproximado es:

| Etapa | Duración típica | ¿Se puede recuperar? |
|---|---|---|
| Expiración | Día 0 | Sí, renovando normal (puede haber recargo) |
| *Auto-renew grace period* | 0–45 días | Sí, precio normal + posible recargo |
| *Redemption grace period* | ~30 días | Sí, con **tarifa de redención** (a menudo $50–100+) |
| *Pending delete* | ~5 días | Ya no |
| Liberado | — | Cualquiera puede registrarlo |

Recomendaciones obligatorias:

- **Auto-renovación activada** + método de pago vigente.
- Registrar a **2–5 años** si el presupuesto lo permite.
- Correo de contacto del dominio bajo control de la organización (no personal).
- 2FA y **registrar lock** en el registrador.
- Recordatorio en calendario 60/30/7 días antes del vencimiento.

### 9.3 ¿Se puede “migrar” a otro dominio?

Sí, **en cualquier momento y sin pedir permiso a nadie**. El dominio es solo un
nombre; **la app y la BD no dependen de él**. No hace falta “esperar a no
renovar”: puedes cambiar de dominio el primer año, el quinto o nunca.

Hay dos escenarios distintos:

- **Cambio planificado (recomendado):** registras el nuevo dominio **antes** de
  que venza el viejo, corres ambos en paralelo y dejas el viejo con un
  **301 redirect** mientras siga siendo tuyo. Cero interrupción.
- **No renuevas y el viejo se pierde:** igual puedes seguir usando el nuevo
  dominio, pero ya no podrás redirigir desde el viejo (quedó en manos de otro).

Pasos para cambiar de dominio:

1. Comprar el nuevo dominio.
2. Apuntar su DNS al mismo Oracle (o al túnel).
3. Actualizar `PUBLIC_DOMAIN`, `CORS_ALLOWED_ORIGINS`, el `Caddyfile` y los
   enlaces/correos que usen el dominio.
4. Reemitir TLS (Caddy lo hace automático).
5. Mantener el dominio viejo con **301 redirect** al nuevo mientras siga siendo
   tuyo.

Si el dominio viejo **expiró y lo tomó otra persona**, ya no se puede redirigir
desde él; solo se cambia la URL. Los usuarios deberán usar la nueva y volverán a
iniciar sesión (el JWT vive en `localStorage` por origen).

### 9.4 Transferir el dominio a otro registrador

Es distinto de cambiar de dominio. Una **transferencia de registrador** conserva
el mismo nombre:

- Se puede iniciar después de **60 días** desde el registro o la última
  transferencia.
- Requiere desbloquear el dominio y obtener el **código de autorización (EPP)**.
- Normalmente agrega **un año** al registro.
- No cambia el DNS si se mantienen los nameservers.

### 9.5 Recomendación

- Comprar `gestioninventariopdh.com` **ahora**, aunque el sistema no se migre
  todavía: asegura el nombre, empieza a “envejecer” el dominio y permite enviarlo
  a FortiGuard con antelación.
- Si la organización controla `pdh.org.gt`, evaluar `inventario.pdh.org.gt` como
  alternativa de largo plazo (más confiable y gratis). El `.com` sigue siendo
  válido.

---

## 10. Fortinet / FortiGuard

No se puede garantizar de antemano si un dominio será bloqueado: depende de la
política del FortiGate y de la categoría FortiGuard.

Hechos relevantes:

- Un dominio nuevo entra como **Newly Registered Domain** (~10 días) y luego
  queda **Unrated / Not Rated**. Muchos perfiles bloquean NRD/Unrated por
  defecto.
- `.win` tiene peor reputación histórica que `.com`; por eso se descartó.
- `.com` es más neutro, pero **igual** hay que reclasificarlo si es nuevo.

Runbook:

1. Consultar categoría: `https://fortiguard.com/webfilter`.
2. Si sale NRD/Unrated, enviar a reclasificar:
   `https://fortiguard.com/faq/wfratingsubmit`.
3. Pedir a TI un **Web Rating Override** o *static URL filter* “Allow” para
   `gestioninventariopdh.com` (y `www` si aplica).
4. Verificar desde una máquina detrás del FortiGate (LAN y remoto).
5. Si el FortiGate bloquea por categoría, la allowlist local es la solución
   definitiva; la reclasificación global puede tardar.

---

## 11. Seguridad

- No publicar `5432` ni `8080` en producción; solo `80/443` (Caddy) o el túnel.
- `JWT_SECRET` distinto por entorno y ≥ 64 bytes.
- `CORS_ALLOWED_ORIGINS` explícito, sin comodines amplios.
- Respaldos de PostgreSQL antes de cada migración Flyway.
- Firewall de Oracle: solo `22` (restringido a IPs de administración), `80` y
  `443`.
- Fail2ban/actualizaciones del host; Docker con `restart: unless-stopped`.
- No reutilizar el `.env` de producción en pre/local.

---

## 12. Riesgos y decisiones abiertas

| Riesgo / decisión | Impacto | Mitigación |
|---|---|---|
| TI no aprueba la BD en Oracle | Bloquea D3 | Plan B: mini PC on-prem + UPS |
| Fortinet bloquea el dominio | Usuarios sin acceso | Reclasificación + allowlist de TI |
| Dominio nuevo (NRD/Unrated) | Bloqueo temporal | Comprar con antelación + reclasificar |
| Pérdida del dominio por no renovar | URLs/email rotos | Auto-renew + multi-año + lock |
| Dependencia de una sola VM Oracle | Caída total | Respaldos + snapshot + plan de restauración |
| Migración de BD con datos reales | Pérdida de datos | `pg_dump`, restore en staging, ventana de mantenimiento |

---

## 13. Rollback

- **Fase 0:** no toca servidores; revertir commits de `desa`.
- **Fase 1:** cambiar DNS de vuelta o dejar el dominio sin usar; el sistema
  anterior sigue operativo.
- **Fase 2:** conservar el servidor on-prem y el respaldo de BD hasta validar
  24–48 h en Oracle. Si falla, repuntar DNS al on-prem.
- **Fase 3:** no archivar `deploy-local` hasta que Oracle lleve al menos una
  semana estable.

---

## 14. Lo que NO se debe hacer

- ❌ Mantener dos proyectos/repos con el mismo código.
- ❌ Hacer merge completo de `desa` a `deploy-local` (rompe la infra local).
- ❌ Mergear `deploy-local` hacia `desa`/`pre`/`pro`.
- ❌ Usar DuckDNS o quick tunnels en producción.
- ❌ Depender de un equipo personal para producción 24/7.
- ❌ Publicar `5432`/`8080` a Internet.
- ❌ Hardcodear el dominio en `CorsConfig`/`SecurityConfig`.
- ❌ Usar `latest` como tag de producción.

---

## 15. Referencias

- `docs/despliegue/estrategia_despliegue.md`
- `docs/despliegue/flujo_despliegue.md`
- `docs/despliegue/como_levantar_los_servicios.md`
- `docs/git/trabajo-git.md`
- `.opencode/skills/sync-deploy-local/SKILL.md` (se retira al completar la Fase 3)
