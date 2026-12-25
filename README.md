# Impulso

App para Windows 11 que optimiza ajustes básicos y controla tu gráfica NVIDIA, con una interfaz
sencilla de estilo banca móvil.

**[Descargar la última versión](https://github.com/Dzhonkrv/impulso-win11/releases/latest)** (Windows 11, portable).

## Qué hace
- **Inicio:** estado de CPU, memoria y gráfica, limpieza de temporales y acceso a apps de inicio.
- **Optimizar:** modo de juego, grabación en segundo plano, HAGS, plan de energía, ratón,
  efectos visuales y privacidad básica. Cada ajuste se puede deshacer.
- **Perfiles:** Equilibrado, Gaming y Ligero, con enlaces a sus fuentes.
- **Gráfica:** límite de potencia, offsets de núcleo y memoria, ventilador y perfiles.
- **Medir:** pruebas de rendimiento que comparan los planes y restauran tus ajustes al terminar.
- **Juegos:** fuerza cada juego a usar la gráfica dedicada y activa las optimizaciones en ventana.
- **Limpiar:** temporales, caché de sombreadores, miniaturas, papelera y apps de inicio.
- **Salud:** velocidad de la RAM, errores de hardware y reinicios del driver.
- **Gráfica avanzada:** tope de frecuencia, curva de ventilador, monitor en vivo y perfiles propios.
- **Estabilidad:** prueba de carga que busca fallos gráficos.
- **Medir en tu juego:** FPS, 1 % y 0,1 % bajo y tirones con [PresentMon](https://github.com/GameTechDev/PresentMon)
  (Intel, licencia MIT). Desde el código fuente, descárgalo antes con `npm run presentmon`.
- **Curvas de ventilador** explicadas con gráfica, ajustes avanzados con lo que ganas y pierdes, y perfiles Full y Ultra.
- **Laboratorio:** Concentración, carril reservado, detector de fugas, punto dulce y termostato de gráfica.
- **Ahorro:** modo de mínimo consumo para dejar el PC encendido.
- **Herramientas:** ficha de la tarjeta y uso de tu FurMark y GPU-Z instalados (no se incluyen).
- Investigación y mediciones: [docs/investigacion/plan.md](docs/investigacion/plan.md).

## Ejecutable
`npm install` y `npm run dist` generan `dist/Impulso-<versión>.exe` (portable, sin firmar:
Windows SmartScreen puede avisar la primera vez). La ruta del proyecto debe ser corta.
GitHub también lo compila solo desde el código ([flujo](.github/workflows/build.yml)) en cada etiqueta `v*`.

## Cómo usarla
1. Instala [Node.js](https://nodejs.org) 22 o superior.
2. Descarga este repositorio (botón **Code → Download ZIP**) y descomprímelo.
3. Haz doble clic en `Iniciar.bat`.

Para cambiar la gráfica o HAGS, pulsa **Abrir como administrador** dentro de la app.

## Avisos
- El overclock puede causar cuelgues o fallos gráficos. Úsalo bajo tu responsabilidad.
- Los perfiles de gráfica son puntos de partida conservadores, no medidos en cada tarjeta.
- El control de gráfica solo funciona con NVIDIA y necesita un driver reciente.
- No desactiva Defender, el firewall ni la integridad de memoria, y no toca voltajes.

## Estado de las pruebas
La lógica tiene pruebas automáticas (`npm test`). Las pantallas y algunas mediciones se han
comprobado en un solo PC con RTX 3050; varias funciones que requieren administrador no se han
verificado a fondo. Ver [el informe](docs/investigacion/plan.md).

## Nuevo en 1.4

- **Cinco pestañas:** Inicio, Optimizar, Juegos, Gráfica y Medir.
- **Revisión del PC:** memoria, pantalla, límite de potencia, Resizable BAR y disco, con semáforo.
- **Historial:** deshace cambios de ajustes y de gráfica. La limpieza de archivos no se puede deshacer.
- **Perfil automático por juego:** requiere administrador y Impulso abierto.
- **Bandeja y arranque con Windows:** apagado de fábrica.
- **Duelo de perfiles:** tres capturas de cada uno; solo hay ganador si la diferencia supera el margen de error.
- **Diario del PC:** prueba corta para ver si rindes menos. No asegura la causa.

## Quitar Impulso

Si activaste «Abrir Impulso con Windows», apágalo antes: así se quita la tarea programada. La copia queda en `Archivos de programa\Impulso` si la estabas usando.
Es portable: no instala nada. Antes de borrar el `.exe`, deshaz lo que hayas cambiado:
1. **Optimizar** y **Perfiles:** apaga los ajustes o usa el botón de deshacer.
2. **Gráfica:** pulsa **Volver a fábrica**.
3. **Ahorro:** sal del modo mínimo consumo.

Después borra el `.exe` y, si quieres eliminar también sus datos, la carpeta `%APPDATA%\impulso-win11`.
La limpieza de archivos temporales no se puede deshacer.

## Code signing policy
Estado: **los ejecutables publicados todavía no están firmados.** La firma gratuita para código
abierto se va a solicitar; si se aprueba, se aplicará lo siguiente:

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org)

- **Autor y revisor:** [Dzhonkrv](https://github.com/Dzhonkrv). Los cambios de otras personas se revisan antes de aceptarlos.
- **Aprobador de cada firma:** [Dzhonkrv](https://github.com/Dzhonkrv).
- **Privacidad:** This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.
  (Impulso no envía datos; los enlaces a las fuentes se abren en tu navegador solo si los pulsas.)
