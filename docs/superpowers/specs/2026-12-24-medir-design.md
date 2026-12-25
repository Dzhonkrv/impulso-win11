# Medir: pruebas de rendimiento (aprobado el 2026-12-24)

## Intención
Comprobar con datos la diferencia entre los planes.

## Enfoques
- **Cargas propias (elegido):** automatizables, sin descargas, siempre iguales.
- 3DMark / Unigine: más representativas, pero no se pueden automatizar aquí.

## Diseño
- Gráfica: escena 3D a resolución fija (FPS medio y 1 % bajo) y copia de memoria (GB/s).
- Windows: cálculo en todos los núcleos y copia de RAM.
- Por rondas, alternando planes: aplicar, enfriar, calentar, medir. Rápido: 3 rondas. Exhaustivo: 5 rondas largas.
- Al terminar, cancelar o fallar se restauran los ajustes previos. Se detiene a 83 °C.
- Diferencia frente al punto de partida usando la mediana; dentro del margen de error es "sin diferencia".
- Historial y exportación a CSV. "Medir ahora" funciona sin administrador.
- La carga gráfica debe ejecutarse en la NVIDIA; si no, se avisa y no se compara.

## Límites
Sin vatios (la tarjeta no los informa). Es una carga sintética, no predice FPS de un juego.
HAGS no se mide porque requiere reiniciar.
