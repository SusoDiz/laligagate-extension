# Política de Privacidad — #LaLigaGate: Detector de bloqueos

**Última actualización:** 30 de diciembre de 2026

Esta política de privacidad describe cómo la extensión de navegador **#LaLigaGate: Detector de bloqueos** trata la información técnica necesaria para su funcionamiento.

---

## 1. Resumen rápido

- **No recopilamos datos personales**, cuentas, analíticas, telemetría ni historial de navegación.
- **No leemos el contenido de las páginas web** (la extensión no inyecta scripts en las páginas que visitas).
- **Todo el análisis de bloqueos se realiza localmente** en tu navegador comparando la dirección IP con la lista pública de [hayahora.futbol](https://hayahora.futbol/).
- **No vendemos ni compartimos datos** con terceros ni con fines publicitarios.

---

## 2. Qué información se procesa y cómo se almacena

### Almacenamiento local del navegador (`storage.local` y `storage.session`)
- **Caché compacta de la lista de bloqueos (`storage.local`):** Se guarda una versión resumida de la lista pública de `hayahora.futbol/estado/data.json` y su cabecera `ETag` para evitar descargas innecesarias y funcionar al instante.
- **Estado temporal de pestañas y últimas búsquedas manuales (`storage.session`):** Almacena temporalmente durante la sesión del navegador la IP, cabeceras CDN (`Server`, `CF-Ray`, `CF-Cache-Status`) y estado de bloqueo de las pestañas abiertas, así como las últimas 6 consultas del buscador manual. Esta información se borra automáticamente al cerrar la pestaña o cerrar el navegador.

### Preferencias sincronizadas (`storage.sync`)
- Solo se guardan tus ajustes de configuración:
  - Operadora habitual seleccionada (o «Todas las operadoras»).
  - Preferencia de tema visual (`Automático`, `Claro` u `Oscuro`).
  - Activación o desactivación de notificaciones de escritorio.
- Si tienes activada la sincronización de perfil en Chrome o Firefox, el navegador sincroniza únicamente estas preferencias entre tus dispositivos. **Nunca se sincronizan URLs, dominios visitados ni direcciones IP.**

---

## 3. Conexiones externas realizadas por la extensión

La extensión únicamente realiza peticiones de red a los siguientes servicios externos:

1. **Lista pública de bloqueos (`https://hayahora.futbol/estado/data.json`):**
   - Descarga periódicamente (cada 5 minutos mediante petición condicional `If-None-Match` / `ETag`, o cuando pulsas actualizar) el archivo JSON público con el estado de IPs bloqueadas en España.
   - **No envía** ningún dominio que visites, ni tu operadora seleccionada ni identificadores personales.
2. **Resolución DNS-over-HTTPS (DoH) pública (solo cuando es necesario):**
   - Cuando una web carga con normalidad, la extensión obtiene la IP directamente del navegador (`webRequest`) sin realizar consultas DNS externas.
   - Únicamente cuando el navegador no proporciona la IP (por ejemplo, si la conexión ha sido bloqueada o cortada por tu operadora), cuando pulsas «Resolver DNS (IPv4/IPv6)» o cuando realizas una consulta en el buscador manual «Comprobar», la extensión consulta los registros DNS `A` y `AAAA` del dominio mediante resolutores DoH públicos (en orden de respaldo: **Google Public DNS** `dns.google`, **Cloudflare DNS** `1.1.1.1` y **Quad9** `dns.quad9.net`).
   - Estas consultas solo contienen el nombre de dominio a resolver, nunca la ruta URL completa, cookies ni contenido de la página. Puedes consultar las políticas de privacidad de cada proveedor:
     - [Google Public DNS Privacy](https://developers.google.com/speed/public-dns/privacy)
     - [Cloudflare 1.1.1.1 Privacy](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/)
     - [Quad9 Privacy Policy](https://www.quad9.net/service/privacy/)

---

## 4. Permisos del navegador

La extensión solicita únicamente los permisos mínimos necesarios:
- **`webRequest` y acceso a `http://*/*` y `https://*/*`:** Lectura pasiva de cabeceras de respuesta, IP del servidor y códigos de error de conexión en el documento principal para detectar bloqueos e infraestructura CDN. Nunca modifica ni intercepta el contenido de las páginas.
- **`tabs`:** Identificar la URL de la pestaña activa para mostrar el icono, contador y estado correspondiente.
- **`storage`:** Persistir la caché local de bloqueos y tus preferencias.
- **`alarms`:** Programar la actualización periódica cada 5 minutos.
- **`notifications`:** Mostrar avisos de escritorio opcionales que puedes activar o desactivar en cualquier momento desde la pestaña «España y ajustes».

---

## 5. Retención y eliminación de datos

- Los datos de sesión por pestaña se eliminan al cerrar cada pestaña o el navegador.
- Puedes eliminar toda la caché y preferencias en cualquier momento desinstalando la extensión o borrando sus datos desde la configuración del navegador.

---

## 6. Cambios en esta política

Si en futuras versiones cambiara el tratamiento de datos, esta política se actualizará junto con la versión correspondiente en el repositorio público de GitHub.

---

## 7. Contacto

Para dudas o consultas sobre privacidad, abre una incidencia en el repositorio oficial del proyecto:
- **GitHub:** [https://github.com/SusoDiz/laligagate-extension/issues](https://github.com/SusoDiz/laligagate-extension/issues)

---

## English Summary

**#LaLigaGate: Detector de bloqueos** does not collect, store, sell, or share personal data, analytics, or browsing history. All IP blocklist matching happens locally in your browser using the public JSON feed from `hayahora.futbol`. Your settings (preferred ISP, theme, notification toggles) are stored locally and optionally synced via browser profile sync (`storage.sync`). External DNS-over-HTTPS queries (Google DNS, Cloudflare 1.1.1.1, Quad9) are only sent for a domain's hostname when the browser cannot provide the server IP locally (e.g., on a blocked connection) or when you explicitly trigger a DNS / manual lookup.
