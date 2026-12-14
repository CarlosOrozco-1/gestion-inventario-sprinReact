# Accesos por Rol y Módulos del Sistema

> **Sistema:** SIGES — Sistema de Gestión de Inventarios
> **Versión:** 1.1
> **Última actualización:** 2026-12-13

---

## 1. Roles del Sistema

El sistema maneja **tres roles jerárquicos**, ordenados por el campo `level`
de la tabla `roles`.

| Rol        | Nivel | Descripción vigente |
| ---------- | ----- | ------------------- |
| `ADMIN`    | 100   | Acceso total, incluida gestión de usuarios y auditoría. |
| `JEFE`     | 80    | Catálogo, ajustes, proyecciones, reportería y auditoría. **No** gestiona usuarios. |
| `AUXILIAR` | 50    | Operación diaria: registra entradas/salidas y consulta el Kárdex. **No** ajusta stock ni administra catálogo, usuarios ni auditoría. |

> Los roles se almacenan y comparan en **MAYÚSCULAS** (`ADMIN`, `JEFE`,
> `AUXILIAR`). `DataSeeder` normaliza valores legados y siembra los tres roles
> al arrancar. La descripción sembrada para `AUXILIAR` todavía dice
> «Solo consulta de insumos»: es texto histórico, no refleja sus permisos
> reales (ver matriz).

---

## 2. Matriz de Acceso por Módulo

| Módulo | Ruta | ADMIN | JEFE | AUXILIAR |
| --- | --- | :---: | :--: | :------: |
| Inicio (Dashboard) | `/` | ✔ | ✔ | ✔ |
| Insumos (catálogo) | `/insumos` | ✔ | ✔ | ✘ |
| Movimientos (registro) | `/movimientos` | ✔ | ✔ | ✔ |
| Ajustes | `/ajustes` | ✔ | ✔ | ✘ |
| Kárdex / Reportería | `/reportes` | ✔ | ✔ | ✔ |
| Proyecciones | `/proyecciones` | ✔ | ✔ | ✘ |
| Gestión de Usuarios | `/usuarios` | ✔ | ✘ | ✘ |
| Auditoría | `/auditoria` | ✔ | ✔ | ✘ |

**Resumen:**

- **ADMIN:** todos los módulos.
- **JEFE:** todos excepto Gestión de Usuarios.
- **AUXILIAR:** Inicio, Movimientos (entradas/salidas) y Kárdex.

### Acceso de solo lectura que no aparece en el menú

`GET /api/insumos`, `GET /api/items` y `GET /api/usuarios` (resumen
`{id, name, rol}`) están permitidos a los tres roles porque alimentan los
selects del propio Kárdex y de Movimientos. **No** implican acceso a la
pantalla de Insumos ni a la gestión de usuarios: las mutaciones
(`POST`/`PUT` de catálogo y los endpoints `/usuarios/admin/**`) siguen siendo
exclusivas de `ADMIN`/`JEFE` o de `ADMIN`, según corresponda.

---

## 3. Cómo se aplica el control de acceso

### 3.1 Frontend — fuente única de verdad

La matriz vive en `frontend/src/access.ts`:

- `ROLES`: constantes de los tres roles.
- `MODULE_ACCESS`: mapa `ruta → [roles permitidos]`.
- `hasAccess(path, user)`: filtra los enlaces del menú lateral (`Layout.tsx`).
- `getRol(user)`: normaliza el rol de la respuesta de login.

`App.tsx` envuelve las rutas restringidas con `<RequireRole>`:

- `ADMIN` → `/usuarios`.
- `ADMIN` + `JEFE` → `/insumos`, `/ajustes`, `/proyecciones`, `/auditoria`.
- Todas las demás rutas protegidas → cualquier rol autenticado.

> Todo módulo de `MODULE_ACCESS` debe tener su ruta en `App.tsx`.

### 3.2 Backend — defensa real

La UI oculta botones, pero **la barrera es el backend**:

- `SecurityConfig` exige token JWT en `anyRequest()`; solo `/api/auth/**`,
  `/error` y `/ws/**` son públicos.
- Cada `@RestController` declara `@PreAuthorize` por endpoint o a nivel de
  clase (p. ej. `AuditController` → `ADMIN/JEFE`,
  `UsuarioController` → `ADMIN` salvo el resumen).
- `MovimientoService.registrarMovimiento` comprueba el rol **antes** de
  validar cantidades: un `AUXILIAR` no puede colarse con un
  `AJUSTE_POSITIVO`/`AJUSTE_NEGATIVO` por la API aunque `/movimientos` sea
  compartido con entradas y salidas.
- El usuario siempre se toma del email del JWT, nunca del cuerpo de la
  petición.

### 3.3 Verificación rápida

La comprobación se hace con un token por rol (no pegar secretos en el chat):

```bash
# Con un token de AUXILIAR:
curl -o /dev/null -w '%{http_code}\n' http://localhost:8081/api/reportes/excel \
  -H "Authorization: Bearer $TOKEN"   # 200: reportería permitida
curl -o /dev/null -w '%{http_code}\n' http://localhost:8081/api/auditoria \
  -H "Authorization: Bearer $TOKEN"   # 403: auditoría no permitida
```

---

## 4. Modelo de Gestión de Permisos

### Opción A — Cambiar el rol del usuario (vigente)

Se cambia el `rol_id` y el usuario hereda los accesos del rol. Simple,
predecible y ya soportado por la jerarquía. No permite excepciones por persona.

### Opción B — Permisos por módulo (futura)

Tabla puente `usuario_modulos (usuario_id, modulo, habilitado)` para dar
excepciones puntuales sobre la base del rol. Requiere pantalla de permisos y
más consultas; solo si el negocio lo pide.

### Opción C — Booleanos por módulo (descartada)

Cada módulo nuevo exigiría migración y cambios en el seeder; escala mal.

---

## 5. Usuarios y estado actual

- El usuario `ADMIN` se crea desde `ADMIN_EMAIL` / `ADMIN_PASSWORD` del
  `.env` (nunca desde credenciales escritas en el repositorio).
- El resto se crea en **Gestión de Usuarios** eligiendo su rol.
- Verificación del 2026-12-13: **1 ADMIN y 2 AUXILIAR activos; ningún JEFE**.
  Esto significa que hoy solo el ADMIN puede usar Insumos, Ajustes,
  Proyecciones y Auditoría. Si se necesita un supervisor que ajuste stock sin
  entrar en usuarios, hay que asignarle el rol `JEFE`.

> Al suspender un usuario (`active = false`) se le marca inactivo en la BD,
> pero **la sesión ya abierta sigue válida hasta que expira el JWT**: el
> `UserDetailsServiceImpl` actual no refleja `active` en `enabled`. Queda
> registrado para la revisión de la capa de seguridad.

---

## 6. Cambios realizados en esta revisión

- Matriz actualizada: `JEFE` sí entra a Insumos y Auditoría; `AUXILIAR` entra
  a Kárdex y puede registrar entradas/salidas.
- Aclarado que el backend **sí** valida roles con `@PreAuthorize` y una
  comprobación adicional en `MovimientoService`.
- Retiradas las credenciales de prueba antiguas (`admin@inventario.com` /
  `admin123`), que ya no son válidas.
