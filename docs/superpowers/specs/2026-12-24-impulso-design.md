# Impulso: diseño (aprobado el 2026-12-24)

## Intención
App de escritorio para Windows 11 que optimiza lo básico, ofrece perfiles recomendados y ajusta la
gráfica, con una interfaz intuitiva de estilo banca móvil. Repositorio público.

## Enfoques
- **Electron (elegido):** interfaz cuidada en HTML/CSS, Node ya instalado. Pesa más.
- WPF / WinUI: más ligero, pero exige instalar el SDK de .NET.
- Python + pywebview: compatibilidad dudosa con Python 3.15.

## Pantallas
- **Inicio:** CPU, RAM, GPU, temperatura y accesos rápidos.
- **Optimizar:** interruptores (energía, inicio, temporales, efectos visuales, modo juego, privacidad).
- **Perfiles:** Equilibrado, Gaming y Silencio, con enlaces a las fuentes.
- **Gráfica:** límite de potencia, offsets de núcleo y memoria, ventilador y perfiles.

## Seguridad
- Solo valores dentro de los límites del driver. Sin voltajes.
- Botón para volver a fábrica.
- Punto de restauración antes de cambiar Windows.
- Cada ajuste guarda el valor anterior para deshacerlo.

## Límites
- Ajuste de gráfica solo NVIDIA. Otras GPU se muestran sin controles.
- Recomendaciones incluidas en la app; no se actualizan solas.
- El overclock puede causar cuelgues.

## No objetivos
Desactivar Defender o el firewall, tocar voltajes, "limpiadores de registro".
