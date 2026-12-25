'use strict';
// Carga gráfica fija con WebGL2, fuera de pantalla y sin límite de FPS.
(() => {
  const WIDTH = 2560;
  const HEIGHT = 1440;
  const MEM = 4096;
  let ctx = null;

  const VERTEX = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0, 1);
  }`;
  const FRAGMENT = `#version 300 es
  precision highp float;
  uniform int steps;
  uniform float seed;
  out vec4 color;
  void main() {
    vec2 z = gl_FragCoord.xy / vec2(${WIDTH}, ${HEIGHT}) + seed;
    float acc = 0.0;
    for (int i = 0; i < steps; i++) {
      z = vec2(sin(z.x * 1.7 + z.y), cos(z.y * 1.3 - z.x));
      acc += dot(z, z);
    }
    color = vec4(fract(acc), fract(z), 1);
  }`;

  function target(gl, size) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size[0], size[1]);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return fbo;
  }

  function init() {
    const gl = new OffscreenCanvas(16, 16).getContext('webgl2', { powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 no está disponible');
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('No se pudo preparar la prueba gráfica');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    ctx = {
      gl,
      program,
      renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '',
      steps: gl.getUniformLocation(program, 'steps'),
      seed: gl.getUniformLocation(program, 'seed'),
      scene: target(gl, [WIDTH, HEIGHT]),
      memA: target(gl, [MEM, MEM]),
      memB: target(gl, [MEM, MEM]),
    };
    // Ruido: con texturas vacías la tarjeta las comprime y la cifra sale inflada.
    const noise = new Uint32Array(MEM * MEM);
    let x = 123456789;
    for (let i = 0; i < noise.length; i++) {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      noise[i] = x;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.memA);
    gl.bindTexture(gl.TEXTURE_2D, gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME));
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MEM, MEM, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(noise.buffer));
    gl.canvas.addEventListener('webglcontextlost', () => { ctx = null; });
  }

  const pixel = new Uint8Array(4);
  const sync = () => ctx.gl.readPixels(0, 0, 1, 1, ctx.gl.RGBA, ctx.gl.UNSIGNED_BYTE, pixel);
  const channel = new MessageChannel();
  const pause = () => new Promise((resolve) => { channel.port1.onmessage = resolve; channel.port2.postMessage(0); });

  function frame(steps, i) {
    const { gl } = ctx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.scene);
    gl.viewport(0, 0, WIDTH, HEIGHT);
    gl.useProgram(ctx.program);
    gl.uniform1i(ctx.steps, steps);
    gl.uniform1f(ctx.seed, (i % 16) * 0.01);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sync();
    if (gl.isContextLost()) throw new Error('El driver gráfico se reinició durante la prueba');
  }

  // Ajusta la carga a unos 20 ms por fotograma. Se hace una vez por comparación.
  function calibrate() {
    init();
    const time = (steps) => {
      frame(steps, 0);
      const start = performance.now();
      for (let i = 0; i < 8; i++) frame(steps, i);
      return (performance.now() - start) / 8;
    };
    // Dos pasadas: la primera estima y la segunda corrige.
    let steps = 100;
    for (let pass = 0; pass < 2; pass++) {
      steps = Math.max(10, Math.min(4000, Math.round((steps * 20) / time(steps))));
    }
    return { steps, renderer: ctx.renderer };
  }

  async function run({ steps, seconds, warmup }) {
    if (!ctx) init();
    const { gl } = ctx;
    const times = [];
    let i = 0;
    let last = performance.now();
    const start = last;
    while (last - start < (warmup + seconds) * 1000) {
      frame(steps, i++);
      await pause();
      const now = performance.now();
      if (now - start > warmup * 1000) times.push(now - last);
      last = now;
    }

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ctx.memA);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ctx.memB);
    let copies = 0;
    const memStart = performance.now();
    while (performance.now() - memStart < 3000) {
      for (let k = 0; k < 16; k++) gl.blitFramebuffer(0, 0, MEM, MEM, 0, 0, MEM, MEM, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.memB);
      sync();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ctx.memA);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ctx.memB);
      copies += 16;
      await pause();
    }
    const gbps = (copies * MEM * MEM * 4 * 2) / 1e9 / ((performance.now() - memStart) / 1000);
    return { times, vram: gbps };
  }

  // Dibuja siempre lo mismo y compara: un píxel distinto delata inestabilidad (artefactos).
  let reference = null;
  const SIDE = 128;
  async function stability({ steps, seconds, restart }) {
    if (!ctx) init();
    if (restart) reference = null;
    reference ||= new Map();
    const buffer = new Uint8Array(SIDE * SIDE * 4);
    let errors = 0;
    let frames = 0;
    const start = performance.now();
    while (performance.now() - start < seconds * 1000) {
      const seed = frames % 4;
      frame(steps, seed);
      ctx.gl.readPixels((WIDTH - SIDE) / 2, (HEIGHT - SIDE) / 2, SIDE, SIDE, ctx.gl.RGBA, ctx.gl.UNSIGNED_BYTE, buffer);
      const expected = reference.get(seed);
      if (!expected) reference.set(seed, buffer.slice());
      else if (buffer.some((v, i) => v !== expected[i])) errors += 1;
      frames += 1;
      await pause();
    }
    return { errors, frames };
  }

  window.gpuTest = { calibrate, run, stability };
})();
