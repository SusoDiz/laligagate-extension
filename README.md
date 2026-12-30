# 🛡️ #LaLigaGate: Detector de bloqueos

![Version](https://img.shields.io/badge/version-2.0.1-blue) ![License](https://img.shields.io/badge/license-GPL--3.0-green) ![Manifest](https://img.shields.io/badge/Manifest-V3-orange) ![Browsers](https://img.shields.io/badge/Chrome%20%7C%20Firefox%20%7C%20Android-compatible-brightgreen)

Extensión de análisis técnico para navegadores **Chromium (Chrome, Edge, Brave, Opera, Vivaldi)**, **Firefox** y **navegadores Android con soporte de extensiones** (Firefox para Android, Edge/Kiwi/Mises/Quetta). Detecta en tiempo real si el sitio web que visitas está afectado por los bloqueos de IP de **#LaLigaGate** en España, muestra el desglose por operadora e identifica su infraestructura (Cloudflare, Cloudflare R2, Vercel, Fastly, AWS CloudFront, GitHub Pages y otros CDN).

---

## 🚀 Novedades en v2.0.0

- **🧠 Persistencia real en Manifest V3:** Índice compacto almacenado en `storage.local` (~600 KB frente a los ~6 MB del JSON original) y estado por pestaña en `storage.session`, eliminando falsos negativos cuando el service worker se suspende.
- **⚡ Sincronización cada 5 min con caché condicional (`ETag`):** Respuestas `304 Not Modified` casi sin consumo de datos durante los partidos, más botón de actualización manual instantánea.
- **🌐 Soporte completo Multi-IP e IPv6 (RFC 5952):** Resuelve y evalúa todos los registros `A` (IPv4) y `AAAA` (IPv6) mediante DoH multi-proveedor (Google DNS, Cloudflare `1.1.1.1`, Quad9) y detecta cortes reales de conexión (`webRequest.onErrorOccurred`).
- **📊 Historial preciso de bloqueos:** Diferencia entre *bloqueada actualmente*, *bloqueada históricamente* (con recuento real de bloqueos, fecha y duración del último corte) y *monitorizada sin bloqueos* (corrigiendo falsos avisos históricos).
- **📡 Panel global de España:** Consulta en cualquier momento si hay bloqueos activos ahora mismo en España y cuántas IPs bloquea cada operadora (**Movistar, DIGI, Orange, Vodafone y MásMóvil**).
- **🎯 Selector de tu operadora habitual (ISP):** Prioriza el icono, el badge numérico y los avisos según tu conexión, diferenciando cuando una web está bloqueada en tu operadora frente a cuando solo lo está en otros ISPs.
- **🔍 Buscador manual integrado:** Comprueba cualquier dominio, URL o IP (IPv4/IPv6) desde el popup sin tener que abrir la página, con historial reciente de sesión.
- **🔔 Notificaciones de escritorio configurables:** Avisos opcionales (con anti-spam) al visitar webs bloqueadas o al comenzar/terminar oleadas de bloqueos en España o en tu operadora.
- **🌗 Rediseño moderno y modo oscuro automático:** Interfaz accesible con soporte nativo para tema claro/oscuro automático o manual, copia rápida de IPs, detección ampliada de CDN y POP de Cloudflare (`CF-Ray`).
- **🦊 Compatibilidad con Firefox (escritorio y Android) y navegadores móviles:** Manifiestos separados (`gecko` + `gecko_android`), diseño adaptable a pantallas táctiles con `pointer: coarse` e iconos dedicados en tamaños reales (`16×16`, `48×48`, `128×128`).

---

## 🚦 Semáforo en la barra del navegador

| Icono | Badge | Significado |
| --- | --- | --- |
| 🔴 **Rojo** (`cf-blocked`) | Nº de ISPs (rojo) | Web **bloqueada actualmente** (en tu operadora o en España si tienes «Todas») |
| 🟡 **Amarillo** (`cf-warning`) | Nº de ISPs (ámbar) | **Bloqueada actualmente en otros ISPs**, pero libre en tu operadora seleccionada |
| 🟡 **Amarillo** (`cf-warning`) | *(vacío)* | **Bloqueada históricamente** en el pasado, sin bloqueo activo en este momento |
| 🟠 **Naranja** (`cf-on`) | *(vacío)* | Web usando **Cloudflare**, sin bloqueos activos ni históricos |
| ⚪ **Gris** (`cf-off`) | *(vacío)* | Web normal sin Cloudflare ni bloqueos (o página interna del navegador) |

---

## 📥 Instalación

### Chrome / Edge / Brave / Vivaldi (Modo Desarrollador)
1. Clona o descarga este repositorio.
2. Abre `chrome://extensions/` (o `edge://extensions/`, `brave://extensions/`).
3. Activa el **Modo de desarrollador**.
4. Haz clic en **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta raíz del repositorio (o `dist/chrome/` tras ejecutar el script de build).

### Firefox (escritorio y Android)
1. Ejecuta `node scripts/build.mjs` para generar `dist/firefox/` y `dist/laligagate-firefox-v2.0.1.zip`.
2. En escritorio: abre `about:debugging#/runtime/this-firefox`, haz clic en **Cargar complemento temporal...** y selecciona `dist/firefox/manifest.json`.
3. En Android: una vez firmada/publicada en AMO (el manifiesto incluye `gecko_android`), instálala directamente en Firefox para Android. Para navegadores Android basados en Chromium con soporte de extensiones (Kiwi, Edge, Mises, Quetta), carga `dist/laligagate-chrome-v2.0.1.zip`.

---

## 🛠️ Desarrollo, empaquetado y tests

No requiere dependencias de `npm` (usa Node.js 22+ nativo y Python + Pillow solo si regeneras iconos).

```bash
# Ejecutar la suite completa de tests unitarios e integración
node --test

# Generar paquetes listos para Chrome Web Store y Firefox AMO en dist/
node scripts/build.mjs

# (Opcional) Regenerar los iconos 16/48/128px RGBA desde los originales de 128px
python3 scripts/generate-icons.py
```

### Estructura del proyecto

```text
├── manifest.json            # Manifiesto Chrome MV3
├── manifest.firefox.json    # Manifiesto Firefox MV3 (Gecko)
├── background.js            # Service Worker / Event Page MV3
├── popup.html / .css / .js  # Interfaz del popup (3 pestañas, tema claro/oscuro)
├── lib/
│   ├── api.js               # Capa de compatibilidad Chrome/Firefox WebExtensions
│   ├── blocklist.js         # Indexador compacto de hayahora.futbol y evaluador multi-IP
│   ├── constants.js         # Constantes, ISPs, iconos y errores de red
│   ├── doh.js               # Resolución DNS-over-HTTPS (A + AAAA) con fallback
│   └── ip-utils.js          # IPv4/IPv6 RFC 5952, CIDR Cloudflare y detección CDN
├── icons/                   # Iconos RGBA en 16×16, 48×48 y 128×128
├── scripts/                 # Empaquetador Chrome/Firefox y generador de iconos
├── tests/                   # Tests automatizados (node --test)
├── CHROMEWEBSTORE.md        # Ficha y checklist para publicar en Chrome Web Store
└── PRIVACY.md               # Política de privacidad
```

---

## 🔒 Privacidad

El cotejo contra la lista de bloqueos se ejecuta localmente en tu navegador. Consulta todos los detalles en [PRIVACY.md](PRIVACY.md).

---

## 📄 Créditos y Aviso Legal

Proyecto independiente desarrollado por **SusoDiz** bajo licencia **GPL-3.0** (ver [LICENSE](LICENSE)).
Los datos de estado de bloqueos proceden del proyecto abierto y comunitario **[hayahora.futbol](https://hayahora.futbol/)**.

Esta herramienta tiene fines exclusivamente informativos y de análisis técnico de red. No está afiliada a LaLiga, Cloudflare ni a ningún operador de telecomunicaciones.
