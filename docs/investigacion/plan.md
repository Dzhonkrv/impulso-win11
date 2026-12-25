# Plan de investigación de Impulso

Fecha: 2026-12-24. Equipo de referencia: Ryzen 5 5600GT, 32 GB a 2133 MT/s, RTX 3050 8 GB, Windows 11 Pro.

## Método (para cada idea)
1. **Hipótesis:** qué debería mejorar y cuánto.
2. **Fuente:** documentación oficial antes que foros; foros antes que anuncios.
3. **Medida:** A/B en el mismo PC, alternando el orden, al menos 10 repeticiones.
4. **Veredicto:** sirve / depende / no sirve / peligroso. Si la diferencia cabe en el ruido, es "no sirve".
5. **Reversible:** si no se puede deshacer, no entra en la app.

## Resultados medidos (`mediciones.csv`, 190 mediciones)
Programas de fondo creados por el propio laboratorio; `node lab/experiment.js` y `node lab/threads.js`.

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
| RAM 1 | Memoria en fila (prioridad de memoria baja para el fondo) | sin medir: requiere poca RAM libre |
| RAM 2 | Detector de fugas (pendiente de memoria privada) | lógica probada |
| Gráfica 1 | Punto dulce (tope de frecuencia más bajo que casi no pierde FPS) | sin medir: requiere administrador |
| Gráfica 2 | Termostato (tope según temperatura objetivo) | solo simulado |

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
| ¿Punto dulce real de la RTX 3050? | Botón del Laboratorio, como administrador |
| ¿HAGS ayuda o estorba aquí? | Medir en juego, reiniciando entre pruebas |
| ¿Memoria en fila con poca RAM? | Llenar la RAM con el laboratorio y medir |
| ¿Cuánto ahorra el modo mínimo consumo? | Medidor de enchufe |

## Fuentes
- [SetProcessInformation (Microsoft)](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-setprocessinformation)
- [Guía de pruebas de estabilidad (Overclockers.com)](https://www.overclockers.com/forums/threads/guidelines-for-thorough-stability-testing.335813/)
- [Guía de estabilidad CPU/GPU/RAM (AnandTech)](https://forums.anandtech.com/threads/overclocking-cpu-gpu-memory-stability-testing-guidelines.2195063/post-36560487)
- [Mitos de rendimiento (UR Tech)](https://www.urtech.ca/2025/10/solved-7-common-pc-performance-myths-hacks-that-do-very-little/)
- [GPU-Z (TechPowerUp)](https://techpowerup.com/gpuz) y [FurMark (Geeks3D)](https://www.geeks3d.com/furmark/)

De overclock.net, hwbot.org y OCinside.de las búsquedas no devolvieron páginas concretas para estos puntos.
