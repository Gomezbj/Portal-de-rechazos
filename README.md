# Portal de Rechazos

![Estado](https://img.shields.io/badge/estado-activo-success)
![Versión](https://img.shields.io/badge/versión-2.2.0-blue)
![Frontend](https://img.shields.io/badge/frontend-HTML5%20%2B%20TailwindCSS-orange)
![Google Apps Script](https://img.shields.io/badge/backend-Google%20Apps%20Script-yellow)
![Slack](https://img.shields.io/badge/integración-Slack%20Block%20Kit-4A154B?logo=slack)
![HCTI](https://img.shields.io/badge/render-HTML%2FCSS%20to%20Image-0EA5E9)

**Portal-de-rechazos** (*Reporte-Diario*) es una solución web para gestionar, inspeccionar y validar rechazos de QA identificados en **CVAT**. Permite revisar evidencias privadas de Google Drive, clasificar resultados, traducir criterios técnicos, consultar indicadores de progreso y enviar reportes visuales automatizados a **Slack** desde **Google Apps Script**.

> La aplicación combina una interfaz modular en Google Apps Script (`Rejected.gs`, `portal-index.html`, `css.html` y `js.html`) con un contenedor `iframe` publicado en GitHub Pages. Se integra con Google Sheets, Google Drive, Slack, HTML/CSS to Image (HCTI) y QuickChart.

---

## Tabla de contenidos

- [Objetivos](#objetivos)
- [Funcionalidades](#funcionalidades)
- [Interfaz](#interfaz)
- [Arquitectura](#arquitectura)
- [Diagrama de flujo](#diagrama-de-flujo)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Tecnologías](#tecnologías)
- [Uso](#uso)
- [Seguridad](#seguridad)
- [Configuración](#configuración)
- [Automatización y triggers](#automatización-y-triggers)
- [Desarrollo](#desarrollo)
- [Control de cambios](#control-de-cambios)
- [Licencia](#licencia)

---

## Objetivos

- Centralizar la revisión de rechazos QA sin exponer la hoja de cálculo a edición manual directa.
- Reducir errores mediante tipificación estructurada.
- Facilitar la consulta de evidencias privadas de Google Drive con herramientas de zoom y desplazamiento.
- Mejorar la trazabilidad mediante comentarios, rondas y estados.
- Presentar indicadores por anotador en el portal y en reportes automatizados de Slack.

## Funcionalidades

### Portal web (frontend)

- Selección inicial de perfil entre **Anotador** y **Admin**.
- Acceso al panel administrativo protegido por correo autorizado y clave configurada en el backend.
- Cambio rápido entre la vista de anotador y la vista administrativa.
- Consulta de rechazos pendientes (`Not fixed yet` o estado vacío) desde Google Apps Script; el periodo de caché depende de la configuración del backend.
- Filtro dinámico por anotador (`Tagger`, columna A).
- Visualización de datos de tarea, objetos, fotogramas, severidad y criterios en modo de solo lectura.
- Traducción al español bajo demanda mediante `LanguageApp`.
- Tipificación con valores de Sheets `Fixed`, `I disagree` y `Not fixed yet`. `Fixed` e `I disagree` se consideran realizados en los indicadores.
- Validación administrativa de correcciones con decisiones **Approved** y **Rejected**.
- Al rechazar una corrección desde el panel Admin, la tarea vuelve al anotador como `Not fixed yet` y se incrementa la ronda.
- Comentarios de validación y administración asociados al registro.
- Sincronización manual de datos y filtros de estado en el panel administrativo.
- Campo `Ronda` de solo lectura, con incremento gestionado por el servidor cuando corresponda.
- Registro opcional de comentarios técnicos.
- Acción **Omitir caso** para saltar temporalmente registros durante la sesión.
- Visor de imágenes privadas de Drive con zoom y desplazamiento.
- Acceso a la tarea y al fotograma correspondiente en CVAT.
- Panel de KPIs por anotador: pendientes, realizados, total gestionado, progreso y estado.
- Dashboard administrativo con KPIs globales, distribución completado/pendiente, barras por anotador y tabla filtrable.
- Temas claro y oscuro.
- Comprobación periódica de nuevas versiones y nuevos casos.
- Animación de celebración cuando se completan los rechazos pendientes de la vista actual.

### Integración con Google Sheets, HCTI y Slack (backend)

- Menú administrativo **⚙️ Acciones QA** en Google Sheets:
  - **📊 Envío de Status:** envía el reporte de KPIs a Slack.
  - **🔄 Update + envío forzado:** actualiza la base de datos y fuerza el envío.
  - **🔍 Review of update:** muestra un diagnóstico del estado de los registros y de la automatización.
  - **🔐 Configurar Clave Admin:** guarda de forma segura la clave usada por el panel administrativo.
  - **🔑 Configurar Webhook Slack:** guarda la credencial del webhook.
  - **🖼️ Configurar API Imagen (HCTI):** guarda el User ID y la API Key de HCTI.
- Autorización de administradores mediante lista blanca de correos y clave administrada desde `PropertiesService`.
- Registro de decisiones de validación QA por administrador y actualización controlada de la hoja.
- Renderizado del panel de KPIs como PNG mediante HCTI, con respaldo mediante QuickChart.
- Notificaciones a Slack con métricas, imagen del panel y acceso al portal. La mención de canal y el calendario de envío dependen de la configuración del backend.

## Interfaz

### Panel de progreso por anotador

El panel presenta los rechazos pendientes, realizados y totales gestionados por anotador, junto con el progreso y el estado. El mismo diseño puede renderizarse como imagen para los reportes de Slack.

<img src="1.png" alt="Panel de KPIs con progreso de rechazos por anotador" width="100%">

### Estado general y cola de rechazos

La interfaz principal incluye los controles del portal, el filtro por anotador, el acceso a KPIs y el estado de la cola.

<div>
  <img src="2.png" alt="Portal de Rechazo QA sin rechazos pendientes" width="59%">
  <img src="3.png" alt="Vista complementaria del Portal de Rechazo QA" width="37%">
</div>

### Acceso administrativo

La pantalla inicial permite seleccionar el perfil de acceso. Al elegir **Admin**, el usuario debe ingresar un correo autorizado y la clave de administrador configurada por el equipo.

<img src="4.png" alt="Selector de perfil y acceso al Panel de Administración" width="70%">

## Arquitectura

```text
Navegador (usuario / anotador)
   │
   ├── GitHub Pages (index.html)
   │      └── Iframe a la aplicación web de Google Apps Script
   │
   └── Google Apps Script (Rejected.gs)
          ├── portal-index.html  (interfaz y modales)
          ├── css.html           (estilos)
          ├── js.html            (estado y lógica del cliente)
          ├── admin.html         (panel administrativo)
          ├── js-admin.html      (validación QA y dashboard)
          ├── CacheService       (caché de datos e imágenes, según configuración)
          ├── LockService        (control de concurrencia en escrituras)
          ├── PropertiesService  (credenciales y configuración del servidor)
          ├── Google Sheets      (hojas de rechazos y status)
          ├── Google Drive       (lectura de evidencias privadas)
          ├── LanguageApp        (traducción EN → ES)
          ├── HCTI / QuickChart  (renderizado de imágenes PNG)
          └── Slack Webhook      (notificaciones y reportes)
```

### Flujo general

1. GitHub Pages sirve `index.html`, que carga la aplicación web de Apps Script en un `iframe`.
2. La interfaz inicializa el tema y solicita al servidor los rechazos pendientes.
3. Apps Script obtiene los datos desde Google Sheets y utiliza Google Drive cuando debe recuperar evidencias.
4. El usuario revisa el caso, puede traducir criterios y selecciona una clasificación.
5. Apps Script valida y guarda la actualización; el portal refresca el estado y los indicadores.
6. Las acciones manuales o los triggers pueden generar una imagen del panel y enviarla a Slack.

## Diagrama de flujo

```mermaid
flowchart TD
    A[Inicio: usuario abre GitHub Pages] --> B[index.html carga la Web App en un iframe]
    B --> C[Inicializar tema y versión]
    C --> D[Solicitar rechazos pendientes]
    D --> E{¿Datos obtenidos?}

    E -->|No| F[Mostrar mensaje de error]
    F --> Z[Fin]

    E -->|Sí| G[Cargar filtro de anotadores]
    G --> H{¿Hay rechazos pendientes?}

    H -->|No| I[Mostrar estado vacío]
    I --> W[Lanzar celebración]
    W --> Z

    H -->|Sí| J[Mostrar siguiente rechazo pendiente]
    J --> K[Cargar evidencia de Drive mediante Apps Script]
    K --> L{Acción del usuario}

    L -->|Omitir caso| M[Marcar como omitido durante esta sesión]
    M --> H

    L -->|Traducir| N[LanguageApp traduce los criterios]
    N --> K

    L -->|Ampliar imagen| P[Abrir visor con zoom y desplazamiento]
    P --> K

    L -->|Consultar KPIs| KP[Cargar y mostrar KPIs]
    KP --> K

    L -->|Tipificar y guardar| Q[Enviar actualización al servidor]
    Q --> R{¿Guardado exitoso?}
    R -->|No| T[Mostrar error y conservar el caso]
    T --> K
    R -->|Sí| U[Actualizar registro e invalidar caché si corresponde]
    U --> V{¿El registro sigue pendiente?}
    V -->|Sí| M
    V -->|No| H

    subgraph Automatización del servidor
        T1[Trigger programado] --> S1[Preparar reporte de KPIs]
        T2[Menú Acciones QA en Sheets] --> S1
        S1 --> S2[Obtener KPIs desde Sheets]
        S2 --> S3[Renderizar PNG con HCTI o QuickChart]
        S3 --> S4[Enviar mensaje y reporte a Slack]
    end
```

## Estructura del repositorio

```text
.
├── index.html          # Contenedor de GitHub Pages con el iframe de Apps Script
├── Rejected.gs         # Backend de Google Apps Script (en el proyecto de Apps Script)
├── portal-index.html   # Interfaz principal (plantilla de Apps Script)
├── css.html            # Estilos de la interfaz
├── js.html             # Lógica del cliente y comunicación con Apps Script
├── admin.html          # Panel administrativo y validación QA
├── js-admin.html       # Lógica del panel administrativo
├── 1.png               # Captura del panel de KPIs
├── 2.png               # Captura del estado del portal
├── 3.png               # Captura complementaria del portal
├── 4.png               # Captura del acceso administrativo
└── README.md           # Documentación del proyecto
```

> `Rejected.gs` y las plantillas HTML se mantienen en el proyecto de Apps Script. La estructura de archivos de este repositorio puede variar según el flujo de publicación.

## Tecnologías

### Frontend

- HTML5
- JavaScript (ES6+)
- Tailwind CSS
- Google Fonts: Space Grotesk, Geist y Space Mono
- Material Symbols

### Backend y datos

- Google Apps Script (runtime V8)
- Google Sheets
- Google Drive
- `CacheService`
- `LockService`
- `PropertiesService`
- `LanguageApp`

### Integraciones externas

- Slack Incoming Webhooks (Block Kit)
- HTML/CSS to Image API ([hcti.io](https://htmlcsstoimage.com/))
- [QuickChart.io](https://quickchart.io/)

### Hosting y documentación

- GitHub Pages
- Mermaid

## Uso

### Desde GitHub Pages

Abre el sitio publicado en GitHub Pages. `index.html` carga la URL de implementación de Apps Script dentro del `iframe`.

### Desde Google Apps Script

La aplicación principal debe servirse desde Apps Script como plantilla HTML. El servidor incluye los archivos de estilos y JavaScript, y expone las funciones usadas por el cliente.

## Seguridad

- No guardes webhooks, API keys, tokens ni otros secretos en archivos del repositorio. Usa `PropertiesService` o el mecanismo seguro configurado por el backend.
- Configura el acceso mínimo necesario para las hojas, carpetas de Drive y servicios externos.
- Si la aplicación debe ser accesible anónimamente desde GitHub Pages, la opción **Cualquier persona** puede ser necesaria para evitar errores de autenticación en el iframe. Esto hace que la Web App sea accesible públicamente: no despliegues datos sensibles y valida en el servidor las operaciones y los datos recibidos.
- **Cualquier usuario con cuenta de Google** no equivale a acceso anónimo; úsalo únicamente cuando el público previsto y el contexto de inserción (por ejemplo, Google Sites) admitan autenticación.
- Valida las URL externas antes de crear enlaces y limita los protocolos permitidos.
- Limita y valida comentarios y demás entradas antes de almacenarlos.
- Mantén la lista blanca de administradores (`ADMIN_WHITELIST`) restringida a correos autorizados y configura una clave segura desde el menú de Sheets.
- Considera que las imágenes privadas se leen con los permisos de la identidad configurada en el despliegue. Protege la URL de la Web App y evita exponer datos que no deban ser visibles a sus usuarios.

## Configuración

### 1. Configurar Google Apps Script

1. Crea un proyecto de Google Apps Script vinculado a la hoja de cálculo.
2. Incluye `Rejected.gs`, `css.html` y `js.html`.
3. Crea el archivo HTML principal a partir del contenido de `portal-index.html` (en Apps Script puede llamarse `index.html`).
4. En `Rejected.gs`, verifica y actualiza:
   - `SPREADSHEET_ID` con el ID de la hoja de cálculo.
   - Los nombres de las hojas: `Rechazos customers` y `Status`.
   - `PORTAL_URL` con la URL pública del portal en GitHub Pages.
   - `ADMIN_WHITELIST` con los correos autorizados para acceder al panel administrativo.
5. Confirma que las funciones del servidor usadas por el cliente estén disponibles y que el proyecto tenga los permisos de Google Sheets y Drive requeridos.

### 2. Desplegar la aplicación web

1. En Apps Script, selecciona **Implementar → Nueva implementación → Aplicación web**.
2. Configura **Ejecutar como: Yo**, propietario del proyecto. Esto permite acceder a las imágenes privadas de Drive con los permisos del propietario.
3. Selecciona el acceso adecuado para el uso previsto:
   - **Cualquier persona:** puede ser necesario para embeber en GitHub Pages sin error 401; la aplicación queda accesible públicamente.
   - **Cualquier usuario con cuenta de Google:** úsalo cuando el público debe autenticarse, por ejemplo, en una integración compatible con Google Sites.
4. Implementa y copia la URL que termina en `/exec`.
5. Pega esa URL en el atributo `src` del `<iframe>` de `index.html` en GitHub Pages.

### 3. Guardar credenciales de Slack y HCTI

1. Recarga la hoja de cálculo y abre el menú **⚙️ Acciones QA**.
2. Ejecuta **🔐 Configurar Clave Admin** y guarda una clave segura para el acceso administrativo.
3. Ejecuta **🔑 Configurar Webhook Slack** y sigue las indicaciones para guardar el Incoming Webhook.
4. Ejecuta **🖼️ Configurar API Imagen (HCTI)** y guarda el User ID y la API Key de HCTI.
5. Mantén las credenciales fuera del repositorio y verifica que estén almacenadas en las propiedades del servidor.

## Automatización y triggers

El backend puede configurarse para incluir automatizaciones como:

- Envío periódico de KPIs a Slack en días laborables.
- Comprobación programada de nuevos registros y envío condicional de reportes.
- Envío manual y actualización forzada desde el menú **⚙️ Acciones QA** de Google Sheets.

Los horarios, umbrales, zona horaria y triggers efectivos dependen de la configuración implementada en `Rejected.gs`. Revisa el código del backend antes de asumir un calendario específico.

## Desarrollo

- Prueba los cambios en escritorio y dispositivos móviles.
- Mantén separadas la presentación, los estilos y la lógica.
- No incluyas información sensible en commits, capturas ni documentación pública.
- Usa mensajes de commit descriptivos y actualiza la versión al publicar cambios relevantes.
- Verifica la configuración de los permisos y el comportamiento del iframe tras cada nuevo despliegue.

## Control de cambios

| Versión | Estado | Cambios principales |
|---|---|---|
| 2.2.0 | Activa | Selección de perfiles, acceso Admin protegido, validación QA con Approved/Rejected, dashboard administrativo y sincronización |
| 2.1.0 | Histórica | Portal QA, filtros, KPIs, traducción, visor de evidencias e integración de reportes |

## Licencia

Este repositorio no incluye actualmente un archivo de licencia. Añade una licencia antes de autorizar la reutilización, distribución o integración del proyecto por terceros.
