# Gestión de secretos entre varios equipos (SIGES)

> **Estado:** guía propuesta, **sin cambios aplicados**.
> **Fecha:** 2026-12-13.
>
> Resuelve una pregunta concreta: cómo mantener el mismo proyecto en **dos
> equipos de desarrollo + un servidor de despliegue** sin subir `.env` a Git y
> sin perder las claves al cambiar de máquina.

---

## 1. Situación actual (verificada)

| Comprobación | Resultado |
|---|---|
| `.env` versionado en `desa`, `pre`, `pro`, `deploy-local` | ❌ No. Solo se versiona `.env.example`. |
| `.env` en el historial de Git | ❌ Nunca se ha commiteado. |
| `.gitignore` cubre `.env` y `frontend/.env*` | ✅ Sí. |
| Permisos actuales de `.env` | ⚠️ `644` (legible por otros usuarios del equipo). Debería ser `600`. |
| Claves que contiene el `.env` | `DB_USERNAME`, `DB_PASSWORD`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. |

Conclusión: **la base está bien** (nada sensible en Git), pero falta un lugar
canónico donde vivan las claves y un procedimiento para replicarlas entre los
tres equipos.

> `.env.example` es el **contrato** (nombres y significado de cada variable).
> El `.env` real es un **artefacto local** de cada máquina/entorno.

---

## 2. Principio: el secreto no viaja por Git

Regla de oro para cualquier tamaño de proyecto:

1. **En Git solo va la plantilla** (`.env.example`) y, si acaso, el secreto
   **cifrado**.
2. **Cada entorno tiene su propio `.env`** y sus propias claves. Nunca se
   reutiliza el `.env` de producción en desarrollo.
3. **Una sola fuente de verdad** para las claves (gestor de contraseñas o
   gestor de secretos). Las copias en disco son derivadas.
4. **Rotar es normal**: si un secreto se filtra, se cambia en la fuente, se
   actualiza el gestor y se redespliega. Reescribir Git **no** basta.

---

## 3. Opciones según el tamaño del equipo

| Opción | Cómo funciona | Ventajas | Cuándo usarla |
|---|---|---|---|
| **Gestor de contraseñas** (Bitwarden, 1Password, KeePassXC) | El `.env` completo se guarda como *nota segura*; se copia a cada máquina | Gratis/barato, cero infraestructura, fácil de entender | **Recomendada ahora** (3 equipos, 1 persona) |
| **SOPS + age** | El `.env` se cifra y **sí** se versiona (`*.env.enc`); cada máquina tiene la clave privada `age` | Versionado, auditable, reproducible, sirve para CI | Cuando quieras automatizar y no copiar a mano |
| **git-crypt** | Cifra archivos de forma transparente dentro del repo | Simple de usar | Equipos pequeños, pero gestión de claves rígida |
| **HashiCorp Vault** | Servidor central de secretos, credenciales dinámicas y auditoría | Estándar empresarial, rotación automática | Equipos grandes / cumplimiento |
| **Cloud Secret Manager** (AWS/GCP/Azure) o **Doppler/Infisical** | Secretos servidos por API a la app o al CI | Centralizado, auditoría, rotación | Cuando la app ya vive en la nube |
| **GitHub Actions Secrets** | Secretos inyectados solo en el pipeline | No quedan en disco ni en el repo | Solo para CI/CD, no para desarrollo local |
| **Docker secrets** | Secretos montados como archivos en el contenedor | No aparecen en `docker inspect` | Docker Swarm; en Compose simple no aporta mucho |

### Qué hacen los proyectos grandes

- Un **secret manager** central (Vault, AWS Secrets Manager, GCP Secret
  Manager, Azure Key Vault) con **credenciales de corta duración** y auditoría.
- **Nada de claves estáticas de larga vida** en el repo ni en imágenes.
- **Separación por entorno** y por servicio (mínimo privilegio).
- **Rotación programada** y *break-glass* documentado.
- Inyección en runtime (`vault agent`, `external-secrets`, CSI drivers), no
  archivos `.env` en producción.
- **Escaneo de secretos** en pre-commit y en CI (`gitleaks`, `trufflehog`,
  GitHub push protection).
- Para equipos pequeños, el equivalente proporcional es **SOPS + age** o un
  gestor de contraseñas con CLI.

Para SIGES (una persona, tres máquinas, pocas claves) **no hace falta Vault**.
La combinación recomendada es:

1. **Ahora:** gestor de contraseñas como fuente de verdad.
2. **Cuando automatices el despliegue:** SOPS + age (o el CLI del gestor).

---

## 4. Recomendación inmediata: gestor de contraseñas

### 4.1 Estructura de notas

Crear una nota segura por entorno, con el contenido **completo** del `.env`:

```
SIGES / .env local   (equipo de desarrollo 1)
SIGES / .env local   (equipo de desarrollo 2)   ← puede ser la misma nota
SIGES / .env pre     (Oracle o Ubuntu de pruebas)
SIGES / .env pro     (servidor de producción)
SIGES / claves de respaldo (age, si se usa SOPS)
```

Cada nota debe incluir además:

- Para qué entorno sirve y en qué ruta va (`/ruta/proyecto/.env`).
- Fecha de última rotación.
- Qué hacer si se pierde (a quién pedirla / cómo regenerarla).

### 4.2 Instalación en una máquina nueva

```bash
git clone git@github.com-personal:CarlosOrozco-1/gestion-inventario-sprinReact.git
cd gestion-inventario-sprinReact/migracion-springboot-react
# copiar el contenido de la nota segura correspondiente a .env
chmod 600 .env
docker compose up -d --build
```

### 4.3 Reglas de higiene

- `chmod 600 .env` siempre (hoy está en `644`).
- Nunca pegar el `.env` en chats, issues, capturas o commits.
- No reutilizar `JWT_SECRET`, `DB_PASSWORD` ni `MAIL_PASSWORD` entre entornos.
- `JWT_SECRET` ≥ 64 bytes (HS512): `openssl rand -base64 48`.
- El correo debe ser una cuenta dedicada del sistema, no la personal.
- Activar **2FA** en el gestor de contraseñas.
- Exportar un respaldo cifrado del gestor y guardarlo offline.

---

## 5. Opción escalable: SOPS + age

Sirve cuando quieras que el secreto **esté versionado pero cifrado**, sin
copiar archivos a mano. El repo guarda `secrets/*.env.enc`; la clave privada
`age` vive fuera del repo, respaldada en el gestor de contraseñas.

### 5.1 Instalación

```bash
# Debian/Ubuntu
sudo apt install age
# SOPS: descargar el binario desde github.com/getsops/sops/releases
#        (o `brew install sops age` en macOS)
```

### 5.2 Crear la clave (una vez por persona/máquina)

```bash
mkdir -p ~/.config/sops/age
age-keygen -o ~/.config/sops/age/keys.txt
# imprime la clave pública: age1...
chmod 600 ~/.config/sops/age/keys.txt
```

Guardar el contenido de `keys.txt` en el gestor de contraseñas. **Si se pierde
esa clave, se pierden los secretos cifrados.**

### 5.3 Configuración del repo

`.sops.yaml` en la raíz del proyecto:

```yaml
creation_rules:
  - path_regex: secrets/.*\.env\.enc$
    age: age1TUCLAVEPUBLICA...
```

`.gitignore` sigue ignorando `.env`, pero **no** `secrets/*.env.enc`.

### 5.4 Cifrar y descifrar

```bash
# Cifrar el .env actual (una vez, desde una máquina que ya lo tenga)
sops --encrypt --input-type dotenv --output-type dotenv \
     .env > secrets/pro.env.enc

# Descifrar en cualquier máquina autorizada
sops --decrypt --input-type dotenv --output-type dotenv \
     secrets/pro.env.enc > .env
chmod 600 .env
```

> Los comentarios del `.env` pueden perderse al cifrar; la documentación vive
> en `.env.example`.

### 5.5 Uso en el script de despliegue

```bash
# deploy.sh (ejemplo)
sops --decrypt --input-type dotenv --output-type dotenv \
     secrets/pro.env.enc > .env
chmod 600 .env
docker compose -f deploy/pro/compose.yml up -d
```

Así el servidor de despliegue **solo necesita la clave age**, no una copia
manual del `.env`.

---

## 6. Flujo por máquina

| Máquina | Rol | Secretos que necesita | Método |
|---|---|---|---|
| **Equipo dev 1** | Desarrollo diario | `.env` local (BD de prueba, JWT de dev) | Nota segura / SOPS |
| **Equipo dev 2** | Desarrollo diario | El mismo `.env` local | Nota segura / SOPS |
| **Servidor de deploy** | `pre` y/o `pro` | `.env.pre`, `.env.pro` | SOPS o copia segura; `chmod 600` |

Buenas prácticas:

- El servidor **no** debe tener el `.env` de desarrollo.
- Los equipos de desarrollo **no** deben tener el `.env` de producción.
- Si el servidor de deploy es la única máquina con acceso a producción, ahí
  vive la clave `age` de producción (o el `.env.pro` en el gestor).
- Nada de `.env` dentro de una imagen Docker: se inyecta en runtime.

---

## 7. Rotación y respuesta a incidentes

### Rotación normal (cada 6–12 meses o al salir alguien)

1. Generar el nuevo valor (contraseña, `JWT_SECRET`, app password).
2. Actualizarlo en el origen (PostgreSQL, Gmail, etc.).
3. Actualizar la nota segura / `secrets/*.env.enc`.
4. Redesplegar `pre` y `pro`.
5. Verificar login y envío de correo.

> Rotar `JWT_SECRET` **invalida todas las sesiones**: todos vuelven a iniciar
> sesión. Planificarlo.

### Si un secreto se filtró

1. Asumirlo comprometido y **rotarlo de inmediato**.
2. Revisar accesos/registros del servicio afectado.
3. Actualizar el gestor y los despliegues.
4. No confiar en borrar el commit: el valor ya pudo clonarse.

---

## 8. Checklist

- [ ] `.env` fuera de Git en todas las ramas (verificado).
- [ ] `.env.example` actualizado y sin valores reales.
- [ ] `chmod 600 .env` en las tres máquinas.
- [ ] Nota segura por entorno creada en el gestor de contraseñas.
- [ ] Respaldo offline del gestor (y de la clave `age`, si se usa SOPS).
- [ ] `JWT_SECRET` distinto por entorno y ≥ 64 bytes.
- [ ] Cuenta de correo dedicada con 2FA y app password.
- [ ] `ADMIN_PASSWORD` inicial cambiada tras el primer arranque.
- [ ] Escaneo de secretos en pre-commit (`gitleaks`/`trufflehog`) — opcional.
- [ ] Procedimiento de rotación documentado y probado una vez.

---

## 9. Anti-patrones (lo que NO se hace)

- ❌ Subir `.env` “solo por un momento” para probar en otra máquina.
- ❌ Compartir `.env` por WhatsApp, correo o captura de pantalla.
- ❌ Duplicar el mismo `JWT_SECRET` en local, pre y pro.
- ❌ Guardar secretos en `application.properties`, `docker-compose.yml` o en
  el `Dockerfile`.
- ❌ Usar `latest` o imágenes con secretos horneados.
- ❌ Confiar en que “borrar el commit” elimina el secreto del historial remoto.
- ❌ Dejar `.env` con permisos `644` en un servidor multiusuario.
