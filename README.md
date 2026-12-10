# Portal de Rechazos

![Estado](https://img.shields.io/badge/estado-activo-success)
![Versión](https://img.shields.io/badge/versión-2.1.0-blue)
![HTML](https://img.shields.io/badge/lenguaje-HTML-orange)
![Google Apps Script](https://img.shields.io/badge/plataforma-Google%20Apps%20Script-yellow)

**Reporte-Diario** es una interfaz web para la gestión y validación diaria de rechazos identificados en CVAT. Permite revisar evidencias, clasificar resultados, registrar comentarios, consultar indicadores de progreso y sincronizar información desde Google Apps Script.

> Este proyecto utiliza una arquitectura basada en HTML embebido dentro de Google Apps Script, con integración a hojas de cálculo y Google Drive.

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
- [Desarrollo](#desarrollo)
- [Control de cambios](#control-de-cambios)
- [Licencia](#licencia)

## Objetivos

- Centralizar la revisión de rechazos QA.
- Reducir errores mediante tipificación estructurada.
- Facilitar la consulta de evidencias visuales asociadas a cada registro.
- Mejorar la trazabilidad mediante comentarios, rondas y estados.
- Presentar indicadores claros de avance por anotador.

## Funcionalidades

- Consulta de rechazos pendientes desde Google Apps Script.
- Filtrado por anotador.
- Visualización de datos de la tarea y severidad.
- Traducción de criterios técnicos al español.
- Tipificación mediante estados: `Fixed`, `I disagree` y `Not fixed yet`.
- Registro de comentarios técnicos opcionales.
- Opción para omitir temporalmente casos dentro de la sesión.
- Visualización y ampliación de imágenes de evidencia.
- Apertura directa de tareas en CVAT.
- Panel de KPIs por anotador.
- Cambio entre tema claro y oscuro.
- Sincronización manual y comprobación periódica de nuevas versiones y casos.
- Efecto visual de celebración al completar los rechazos disponibles.

## Interfaz

### Panel de progreso por anotador

El panel presenta los rechazos pendientes, realizados y el total gestionado por cada anotador. También incluye el porcentaje de progreso y el estado actual de cada responsable.

<img src="1.png" alt="Panel de KPIs con progreso de rechazos por anotador" width="100%">

### Estado general y cola de rechazos

La interfaz principal muestra la identidad del portal, los controles de sincronización, el filtro por anotador y el estado de la cola de rechazos.

<div>
   <img src="2.png" alt="Portal de Rechazo QA sin rechazos pendientes" width="59%">   <img src="3.png" alt="Portal de Rechazo QA sin rechazos pendientes" width="37%">
</div>


## Arquitectura

```text
Navegador
   │
   ├── index.html
   │      └── Iframe embebido
   │
   └── Google Apps Script Web App
          ├── portal-index.html
          ├── css.html
          ├── js.html
          ├── Google Sheets
          └── Google Drive
```

### Flujo general

1. `index.html` carga la aplicación desplecida en Google Apps Script dentro de un iframe.
2. `portal-index.html` contiene la estructura visual de la interfaz.
3. `css.html` define los estilos personalizados.
4. `js.html` administra el estado, comunicación con Apps Script, filtros, imágenes y acciones del usuario.
5. Google Apps Script obtiene los datos desde las fuentes configuradas y devuelve respuestas al cliente.

## Diagrama de flujo

```mermaid
flowchart TD
    A[Inicio] --> B[Cargar la aplicación]
    B --> C[Inicializar tema]
    C --> D[Solicitar rechazos pendientes]
    D --> E{¿Datos obtenidos?}

    E -->|No| F[Mostrar mensaje de error]
    F --> Z[Fin]

    E -->|Sí| G[Mostrar lista de anotadores]
    G --> H{¿Existe un rechazo pendiente?}

    H -->|No| I[Mostrar estado vacío]
    I --> Z

    H -->|Sí| J[Seleccionar primer rechazo pendiente]
    J --> K[Mostrar información y evidencia]

    K --> L{Acción del usuario}

    L -->|Omitir| M[Agregar caso a omitidos]
    M --> H

    L -->|Traducir| N[Solicitar traducción]
    N --> O[Mostrar texto traducido]
    O --> K

    L -->|Ver imagen| P[Abrir visor con zoom]
    P --> K

    L -->|Tipificar y guardar| Q[Validar selección]
    Q --> R[Enviar actualización a Apps Script]
    R --> S{¿Guardado exitoso?}

    S -->|No| T[Mostrar error]
    T --> K

    S -->|Sí| U[Actualizar registro local]
    U --> V{¿El caso continúa pendiente?}

    V -->|Sí| M
    V -->|No| H

    H -->|Todos resueltos| W[Mostrar felicitación]
    W --> Z
```

## Estructura del repositorio

```text
├── index.html          # Punto de entrada; incrusta la aplicación desplegada
├── portal-index.html   # Interfaz principal del portal
├── css.html            # Estilos personalizados
├── js.html             # Lógica de cliente y comunicación con Apps Script
├── Imagen 1.png        # Captura del panel de KPIs
├── Imagen 2.png        # Captura del estado general del portal
└── README.md           # Documentación del proyecto
```

## Tecnologías

- HTML5
- JavaScript
- Tailwind CSS
- Google Apps Script
- Google Sheets
- Google Drive
- Google Fonts
- Material Symbols
- Mermaid

## Uso

### Uso desde GitHub Pages

Acceda a la versión publicada mediante GitHub Pages del repositorio. La aplicación cargará el servicio web definido en `index.html` dentro de un iframe.

### Uso dentro de Google Apps Script

Los archivos `portal-index.html`, `css.html` y `js.html` deben estar incluidos como plantillas HTML en el proyecto de Apps Script correspondiente. El archivo principal deberá utilizar las directivas `include('css')` e `include('js')`.

## Seguridad

- Las URL externas deben utilizar HTTPS siempre que sea posible.
- Las rutas de navegación deben validarse antes de asignarse a enlaces.
- Los identificadores de archivos de Google Drive deben extraerse mediante patrones controlados.
- No se deben publicar claves privadas, tokens o credenciales.
- El servicio de Apps Script debe configurarse con el nivel mínimo de permisos requerido.
- Las operaciones de escritura deben validar la identidad y los datos recibidos en el servidor.
- Los comentarios de usuario deben limitarse y sanitizarse antes de almacenarse.

## Configuración

Antes de desplegar el portal, configure:

1. Un proyecto de Google Apps Script asociado a la hoja de datos.
2. Permisos de lectura y escritura sobre Google Sheets.
3. Permisos de lectura sobre Google Drive, si se utilizan imágenes.
4. Las funciones requeridas por el cliente:
   - `getRejectsData`
   - `syncDatabase`
   - `checkForUpdates`
   - `translateTextsToSpanish`
   - `getDriveImageBase64`
   - `getStatusKpis`
   - `saveRejectionUpdate`
5. Un despliegue como aplicación web.
6. La URL de despliegue dentro del atributo `src` del iframe en `index.html`.

## Desarrollo

### Requisitos

- Navegador moderno.
- Cuenta de Google.
- Proyecto de Google Apps Script.
- Acceso a las fuentes de datos configuradas.

### Recomendaciones

- Mantener una separación clara entre presentación, estilos y lógica.
- Evitar incluir información sensible en el repositorio.
- Registrar cambios funcionales mediante commits descriptivos.
- Probar los cambios en escritorio y dispositivos móviles.
- Validar el acceso a enlaces externos y recursos de Google Drive.
- Incrementar la versión de cliente al publicar cambios importantes.

## Control de cambios

| Versión | Estado | Cambios principales |
|---|---|---|
| 2.1.0 | Activa | Portal QA, filtros, KPIs, traducción, visor de imágenes y sincronización |

## Licencia

Este repositorio no incluye actualmente un archivo de licencia. Defina una licencia antes de permitir uso comercial, distribución o integración por terceros.
