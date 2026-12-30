# Chrome Web Store Listing — #LaLigaGate: Detector de bloqueos

> Last Updated: 2026-12-30

## Store Listing

**Extension Name** [REQUIRED]
#LaLigaGate: Detector de bloqueos

**Short Description** [REQUIRED]
Detecta bloqueos de LaLiga en España por operadora, analiza IPs IPv4/IPv6, Cloudflare y otros CDN en tiempo real.

**Detailed Description** [REQUIRED]
Comprueba al instante si cualquier sitio web que visitas está afectado por los bloqueos masivos de IPs aplicados por operadoras españolas durante partidos de fútbol (#LaLigaGate).

Funciones principales:
- Estado de bloqueo en tiempo real con semáforo en la barra del navegador e indicador numérico del número de operadoras bloqueando.
- Desglose por operadora española (Movistar, DIGI, Orange, Vodafone y MásMóvil), diferenciando entre bloqueos activos ahora mismo e historial real de bloqueos pasados con fecha, duración y recuento.
- Selector de tu operadora habitual para priorizar el icono, los avisos y saber al instante si el bloqueo afecta directamente a tu conexión o solo a otros operadores.
- Detección automática cuando una página falla al cargar por cortes de conexión, identificando si el error coincide con un bloqueo activo.
- Análisis completo de direcciones IPv4 e IPv6 y detección de infraestructura (Cloudflare, Cloudflare R2, Vercel, Fastly, AWS CloudFront, GitHub Pages y otros CDN), con copia rápida de IPs.
- Panel global de España para ver de un vistazo si hay bloqueos activos en este momento y cuántas IPs están afectadas por operadora.
- Buscador manual integrado para comprobar cualquier dominio, URL o dirección IP sin necesidad de visitar la página.
- Notificaciones de escritorio configurables al visitar webs bloqueadas o al iniciarse y finalizar oleadas de bloqueos.
- Diseño claro y modo oscuro automático adaptado a la apariencia de tu navegador.

Cómo usarla:
1. Instala la extensión y fíjala en la barra de herramientas para ver el icono de estado en cada pestaña.
2. Haz clic en el icono para ver el análisis detallado de la web actual, sus IPs, el proveedor CDN y las operadoras afectadas.
3. Entra en «España y ajustes» para elegir tu operadora habitual y configurar las notificaciones o el tema visual.
4. Usa la pestaña «Comprobar» siempre que quieras verificar cualquier dominio o IP manualmente.

Privacidad:
Todo el cotejo contra la lista de bloqueos se realiza localmente en tu navegador usando los datos abiertos de hayahora.futbol. No recopilamos analíticas, ni historial de navegación ni datos personales.

Soporte y código abierto:
Proyecto independiente de código abierto (licencia GPL-3.0). Puedes revisar el código, informar de fallos o enviar sugerencias en https://github.com/SusoDiz/laligagate-extension/issues.

**Category** [REQUIRED]
Developer Tools

**Single Purpose** [REQUIRED]
Analizar en tiempo real si los sitios web visitados o consultados manualmente están afectados por bloqueos de IP de operadoras en España y mostrar su infraestructura de red.

**Primary Language** [REQUIRED]
Spanish (Spain)

---

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `icons/cf-blocked-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 or 640×400 | ⬜ Not created | *(capturar popup en web bloqueada/limpia)* |
| Screenshot 2 [RECOMMENDED] | 1280×800 or 640×400 | ⬜ Not created | *(capturar pestaña Comprobar con dominio/IP)* |
| Screenshot 3 [RECOMMENDED] | 1280×800 or 640×400 | ⬜ Not created | *(capturar pestaña España y ajustes en modo oscuro)* |
| Small Promo Tile [RECOMMENDED] | 440×280 | ⬜ Not created | |
| Marquee Promo Tile | 1400×560 | ⬜ Not created | |

### Screenshot Notes
1. **Screenshot 1 (1280×800):** Navegador mostrando el popup abierto en la pestaña «Esta web» con el estado de bloqueo, operadoras afectadas, IP detectada y detalles de Cloudflare/CDN.
2. **Screenshot 2 (1280×800):** Pestaña «Comprobar» mostrando una consulta manual de un dominio con varias IPs IPv4/IPv6 e historial real por operadora.
3. **Screenshot 3 (1280×800):** Pestaña «España y ajustes» en modo oscuro mostrando el estado global en España por operadora, el selector de operadora habitual y los interruptores de notificaciones.

---

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `webRequest` | permissions | Read-only observation of top-level (`main_frame`) HTTP response headers, server IP addresses, and connection error codes to detect Cloudflare/CDN headers, obtain the actual IP connected by the browser, and detect connection failures caused by active ISP IP blocks. The extension never modifies, blocks, or redirects network requests. |
| `storage` | permissions | Store the compacted local cache of the public `hayahora.futbol` IP blocklist (`storage.local`), temporary per-tab analysis state (`storage.session`), and user preferences such as preferred ISP, theme, and notification toggles (`storage.sync`). |
| `tabs` | permissions | Read the active tab's URL and load state so the extension can analyze the visited domain, update the toolbar icon/badge/tooltip per tab, clean up state when tabs close, and open `hayahora.futbol` if the user clicks a desktop notification. |
| `alarms` | permissions | Schedule periodic background refreshes every 5 minutes (using conditional `ETag` requests) to keep the local `hayahora.futbol` blocklist up to date during live matches. |
| `notifications` | permissions | Display optional, user-configurable desktop alerts when the user visits an actively blocked website or when blocking waves begin or end in Spain / on the user's selected ISP. |
| `http://*/*`, `https://*/*` | host_permissions | Required so `webRequest` can passively inspect main-frame response headers, server IPs, and connection failures on any website the user visits, as well as fetch the public blocklist from `https://hayahora.futbol/estado/data.json` and perform fallback DNS-over-HTTPS lookups (`dns.google`, `1.1.1.1`, `dns.quad9.net`) when a blocked site fails to connect or during a manual user lookup. |

---

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No *(no personal data, analytics, or browsing history is collected by the developer; see exact technical disclosures below)*.

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | No | No | — | No |
| Health info | No | No | — | No |
| Financial info | No | No | — | No |
| Authentication info | No | No | — | No |
| Personal communications | No | No | — | No |
| Location | No | No | — | No |
| Web history | No* | Only fallback DNS hostname lookups when IP is unavailable or manually queried | Resolve IPv4/IPv6 addresses of a blocked/queried domain via public DoH (Google DNS, Cloudflare 1.1.1.1, Quad9) to check locally against the blocklist | Public DoH resolver receives standard DNS query only when invoked |
| User activity | No | No | — | No |
| Website content | No | No | — | No |

*Note on browser sync:* User preferences (selected ISP, theme choice, and notification toggles — never URLs or browsing history) are stored via `chrome.storage.sync` so they synchronize across the user's signed-in Chrome profile.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

---

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
`https://github.com/SusoDiz/laligagate-extension/blob/main/PRIVACY.md`
*(Recomendado: activar GitHub Pages o verificar que el enlace público en la rama `main` devuelve HTTP 200 tras subir `PRIVACY.md`)*

---

## Distribution

**Visibility**: Public
**Regions**: All regions (principalmente España)

## Developer Info

**Publisher Name** [REQUIRED]
SusoDiz

**Contact Email** [REQUIRED]
*(Añadir correo de contacto público del desarrollador en el Chrome Developer Dashboard)*

**Support URL / Email** [RECOMMENDED]
`https://github.com/SusoDiz/laligagate-extension/issues`

**Homepage URL** [RECOMMENDED]
`https://github.com/SusoDiz/laligagate-extension`

---

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 2.0.1 | 2026-12-30 | Interfaz responsive y controles táctiles para navegadores Android (Firefox para Android y navegadores Chromium móviles) y declaración `gecko_android` en el manifiesto de Firefox. | Draft |
| 2.0.0 | 2026-12-30 | Reescritura completa Manifest V3 con persistencia en almacenamiento, soporte multi-IP e IPv6, detección de cortes de red, estado global de España en tiempo real, selector de operadora habitual, comprobador manual de dominios/IPs, notificaciones configurables, rediseño con modo oscuro automático, caché condicional ETag cada 5 min, iconos dedicados 16/48/128px y soporte para Firefox. | Draft |
| 1.2 | 2025-12-16 | Diferenciación entre bloqueada y listada; lista de bloqueos por ISP. | — |
| 1.1 | 2025-12-13 | Resolución DNS externa y corrección de icono en páginas internas. | — |
| 1.0 | 2025-12-03 | Versión inicial con detección de Cloudflare y consulta a hayahora.futbol. | — |

---

## Review Notes

### Known Issues / Limitations
- Only IPs monitored by the community project `hayahora.futbol` are tracked (~3,900+ popular Cloudflare and CDN IPs). A clean result does not guarantee that an unmonitored IP is unaffected.
- `http://*/*` and `https://*/*` host permissions are strictly used for passive main-frame header/IP/error observation and DoH/API fetches; no content scripts are injected into webpages and page DOM/content is never read.
- To build the clean submission ZIP excluding development and documentation files, run `node scripts/build.mjs` and upload `dist/laligagate-chrome-v2.0.1.zip`.

### Rejection History
*(Ninguna registrada)*
