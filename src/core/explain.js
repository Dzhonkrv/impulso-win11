'use strict';
// Explicación en lenguaje sencillo de cada ajuste. impact: cuánto puede notarse.
const e = (what, gain, cost, impact) => ({ what, gain, cost, impact });

const EXPLAIN = {
  'game-mode': e('Windows detecta el juego y le da preferencia.', 'Menos tirones cuando hay programas de fondo.', 'Nada relevante.', 'bajo'),
  'game-dvr': e('Impide que Windows grabe la partida por su cuenta.', 'Libera algo de GPU y disco.', 'No podrás guardar "los últimos segundos".', 'medio'),
  'windowed-games': e('Cambia la forma en que los juegos en ventana entregan la imagen.', 'Menos retraso entre tu clic y la pantalla.', 'Algún juego antiguo puede verse mal.', 'medio'),
  hags: e('La gráfica organiza su propia cola de trabajo.', 'Algo menos de retraso; necesario para Frame Generation.', 'En pocos equipos causa tirones. Requiere reiniciar.', 'medio'),
  'power-high': e('El procesador evita bajar de frecuencia.', 'Respuesta más constante en juegos.', 'Más consumo y calor.', 'medio'),
  'power-balanced': e('El plan normal de Windows.', 'Consume menos cuando no haces nada.', 'Reacciona un poco más lento.', 'bajo'),
  'mouse-accel': e('El puntero se mueve igual a cualquier velocidad de la mano.', 'Puntería más predecible.', 'Tendrás que mover más el ratón.', 'medio'),
  transparency: e('Quita los efectos translúcidos de Windows.', 'Un poco menos de trabajo gráfico.', 'Se ve más plano.', 'bajo'),
  animations: e('Quita la animación al minimizar ventanas.', 'Sensación de rapidez.', 'Menos vistoso.', 'bajo'),
  'ads-id': e('Borra el permiso para anuncios personalizados.', 'Privacidad.', 'Los anuncios seguirán, pero genéricos.', 'bajo'),
  suggestions: e('Oculta recomendaciones de Microsoft.', 'Menos distracciones.', 'No verás consejos.', 'bajo'),
  tailored: e('Microsoft no usa tus diagnósticos para recomendarte cosas.', 'Privacidad.', 'Sugerencias menos ajustadas.', 'bajo'),
  'web-search': e('El menú Inicio deja de buscar en internet.', 'Búsqueda más rápida y privada.', 'Para buscar en la web usarás el navegador.', 'bajo'),
  'background-apps': e('Las apps de la Store no trabajan cuando están cerradas.', 'Algo más de RAM libre.', 'Dejan de avisarte (correo, mensajería).', 'medio'),
  'p2p-updates': e('Tu PC no reparte actualizaciones a otros equipos.', 'Más internet libre para jugar.', 'Nada relevante.', 'bajo'),
  'startup-delay': e('Windows abre las apps de inicio sin esperar.', 'El escritorio queda listo antes.', 'Arranque más cargado si tienes muchas apps.', 'bajo'),
  'menu-delay': e('Los submenús aparecen sin pausa.', 'Interfaz más ágil.', 'Se abren con solo pasar por encima.', 'bajo'),
  'sticky-keys': e('Pulsar Mayús 5 veces ya no abre un aviso.', 'No te saca del juego.', 'Activarás las teclas especiales desde Configuración.', 'bajo'),
  'edge-background': e('Edge no se queda abierto cuando lo cierras.', 'Menos RAM usada.', 'Edge tarda un poco más en abrir.', 'medio'),
  widgets: e('Quita el panel de widgets y noticias.', 'Menos procesos y memoria.', 'No verás el tiempo en la barra de tareas.', 'bajo'),
  telemetry: e('Envía a Microsoft solo los datos obligatorios.', 'Privacidad y algo menos de actividad.', 'Algunas funciones de diagnóstico se limitan.', 'bajo'),
  'power-throttling': e('Windows deja de frenar los programas en segundo plano.', 'Útil si grabas o transmites mientras juegas.', 'Más consumo.', 'medio'),
  'usb-power': e('Los puertos USB no se duermen.', 'Evita cortes en ratón, teclado o audio.', 'Algo más de consumo.', 'bajo'),
  'pcie-power': e('La conexión de la gráfica no entra en reposo.', 'Menos tirones al despertar.', 'Más consumo en reposo.', 'bajo'),
  'core-parking': e('Mantiene despiertos todos los núcleos.', 'Respuesta más constante.', 'Más consumo y calor.', 'medio'),
  'cpu-min': e('El procesador nunca baja de su frecuencia normal.', 'Máxima respuesta.', 'Calienta y consume bastante más, incluso sin hacer nada.', 'alto'),
};

module.exports = { EXPLAIN };
