# Plan de investigación de Impulso

Fecha: 2026-12-24. Equipo de referencia: Ryzen 5 5600GT, 32 GB a 2133 MT/s, RTX 3050 8 GB, Windows 11 Pro.

## Método (para cada idea)
1. **Hipótesis:** qué debería mejorar y cuánto.
2. **Fuente:** documentación oficial antes que foros; foros antes que anuncios.
3. **Medida:** A/B en el mismo PC, alternando el orden, al menos 10 repeticiones.
4. **Veredicto:** sirve / depende / no sirve / peligroso. Si la diferencia cabe en el ruido, es "no sirve".
5. **Reversible:** si no se puede deshacer, no entra en la app.

## Resultados medidos (`mediciones.csv`, 309 registros)
Programas de fondo creados por el propio laboratorio; `node lab/experiment.js` (reescribe el CSV), `lab/threads.js`, `lab/leaks.js`, `lab/eco-cost.js`, `node --expose-gc lab/memory.js` y, como administrador, `electron lab/gpu-lab.js`.

| Experimento | Condición | Mediana |
|---|---|---|
| RAM, releer 512 MB (n=20) | sin limpiar | 1,0 ms |
| | tras "limpiar RAM" | 106,1 ms |
| CPU, juego de 1 hilo (n=20) | sin fondo | 359 ms |
| | fondo sin técnica | 416 ms |
| | EcoQoS | 400 ms |
| | prioridad baja | 392 ms |
| | EcoQoS + prioridad | 392 ms |
| | carril reservado | 366 ms |
| CPU, juego multihilo (n=10) | fondo sin técnica | 164 ms |
| | prioridad baja | 102 ms |
| | carril reservado | 155 ms |

Conclusiones: el limpiador de RAM empeora; ninguna técnica de procesador gana en todos los casos
(carril con pocos hilos, prioridad baja con muchos). El fondo del laboratorio satura el procesador:
con un fondo real, más ligero, la mejora será mucho menor.

## Dos técnicas por componente
| Componente | Técnica | Estado |
|---|---|---|
| Procesador 1 | Concentración (prioridad baja, reversible) | medida |
| Procesador 2 | Carril reservado (afinidad del fondo) | medida |
| RAM 1 | Memoria en fila (prioridad de memoria baja para el fondo) | sin conclusión: sin efecto con 5 GB libres |
| RAM 2 | Detector de fugas (pendiente de memoria privada) | medido |
| Gráfica 1 | Punto dulce (tope de frecuencia más bajo que casi no pierde FPS) | medido: no lo hubo con la carga de prueba |
| Gráfica 2 | Termostato (tope según temperatura objetivo) | medido |

## Segunda tanda (ejecución del plan)
- **Detector de fugas, 42 casos reales:** 18 de 18 fugas marcadas (60, 120 y 600 MB/min) y 0 de 24 falsas alarmas (memoria fija, saltos puntuales, sube y baja). Por diseño no ve fugas de menos de 50 MB en el minuto de análisis.
- **Mínimo consumo, solo energía (n=10):** 1 hilo 584 → 751 ms (29 % más lento); 12 hilos 186 → 261 ms (40 %). La energía del procesador quedó idéntica al salir.
- **Memoria en fila (n=10):** presión de 8 GB con 5,2 GB libres como mínimo: juego 5 ms con y sin técnica. No se llegó a escasez sin arriesgar los programas abiertos.
- **Punto dulce (3 pasadas):** con nuestra carga, los FPS caen casi igual que la frecuencia (unos 7 % por cada 150 MHz). Entre pasadas y topes hubo saltos mayores que el 4 % que se quería distinguir: ahora la app mide ida y vuelta y avisa si las medidas bailan. Este cambio está probado solo con pruebas automáticas, no repetido en la gráfica.
- **Termostato (objetivo 58 °C):** sin él 62 °C; con él 58 °C (máximo 59), de 2092 a 2010 MHz.
- La gráfica tenía ya +100 MHz de núcleo y +400 de memoria; las pruebas se hicieron así y quedó igual.

## Errores comunes al optimizar
- Cambiar varias cosas a la vez y no medir.
- Dar por estable un overclock tras 5 minutos; la memoria puede fallar horas después.
- Probar la RAM jugando en vez de con un test de memoria.
- Probar mientras el procesador o la gráfica se frenan por calor: no se prueba lo que se cree.
- "Limpiar" RAM o registro; quitar el archivo de paginación; desactivar antivirus o actualizaciones.
- No saber cómo volver atrás antes de tocar la BIOS.

## Pendiente de investigar
| Pregunta | Cómo probarla |
|---|---|
| ¿Cuánto da XMP (2133 → velocidad de la caja)? | Medir juego antes y después |
| ¿Resizable BAR en este equipo? (hoy desactivado) | Activar en BIOS y comparar |
| ¿Hay punto dulce en juegos reales? | Tope fijo y medir FPS del juego con la pestaña Medir |
| ¿HAGS ayuda o estorba aquí? | Medir en juego, reiniciando entre pruebas |
| ¿Memoria en fila con poca RAM? | En un PC con menos RAM, o con los programas cerrados y asumiendo el riesgo |
| ¿Cuántos vatios ahorra el modo mínimo consumo? | Medidor de enchufe |

## Fuentes
- [SetProcessInformation (Microsoft)](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-setprocessinformation)
- [Guía de pruebas de estabilidad (Overclockers.com)](https://www.overclockers.com/forums/threads/guidelines-for-thorough-stability-testing.335813/)
- [Guía de estabilidad CPU/GPU/RAM (AnandTech)](https://forums.anandtech.com/threads/overclocking-cpu-gpu-memory-stability-testing-guidelines.2195063/post-36560487)
- [Mitos de rendimiento (UR Tech)](https://www.urtech.ca/2025/10/solved-7-common-pc-performance-myths-hacks-that-do-very-little/)
- [GPU-Z (TechPowerUp)](https://techpowerup.com/gpuz) y [FurMark (Geeks3D)](https://www.geeks3d.com/furmark/)

De overclock.net, hwbot.org y OCinside.de las búsquedas no devolvieron páginas concretas para estos puntos.
