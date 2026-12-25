# Impulso

App para Windows 11 que optimiza ajustes básicos y controla tu gráfica NVIDIA, con una interfaz
sencilla de estilo banca móvil.

## Qué hace
- **Inicio:** estado de CPU, memoria y gráfica, limpieza de temporales y acceso a apps de inicio.
- **Optimizar:** modo de juego, grabación en segundo plano, HAGS, plan de energía, ratón,
  efectos visuales y privacidad básica. Cada ajuste se puede deshacer.
- **Perfiles:** Equilibrado, Gaming y Ligero, con enlaces a sus fuentes.
- **Gráfica:** límite de potencia, offsets de núcleo y memoria, ventilador y perfiles.
- **Medir:** pruebas de rendimiento que comparan los planes y restauran tus ajustes al terminar.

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
La lógica tiene pruebas automáticas (`npm test`) y las pantallas se han revisado en un PC con
RTX 3050. **Aplicar cambios a la gráfica y los ajustes que requieren administrador todavía no
se ha probado en hardware real.**
