'use strict';
const MAX_TEMP = 83;
const MIN_MARGIN = 2; // %

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// FPS medio y "1 % bajo" (media del 1 % de fotogramas más lentos).
function frameStats(times) {
  const total = times.reduce((a, b) => a + b, 0);
  const worst = [...times].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(times.length / 100)));
  return {
    fps: (times.length * 1000) / total,
    low: (worst.length * 1000) / worst.reduce((a, b) => a + b, 0),
  };
}

// En todas las medidas, más es mejor.
function compare(base, other) {
  const ref = median(base);
  const value = median(other);
  const change = ((value - ref) / ref) * 100;
  const spread = (v) => ((Math.max(...v) - Math.min(...v)) / median(v)) * 50;
  const margin = Math.max(MIN_MARGIN, spread(base), spread(other));
  let verdict = 'sin diferencia';
  if (change > margin) verdict = 'mejor';
  if (change < -margin) verdict = 'peor';
  return { value, change: Math.round(change * 10) / 10, margin: Math.round(margin * 10) / 10, verdict };
}

// plans[0] es el punto de partida (los ajustes que ya tenía el usuario).
async function runComparison({ plans, rounds, hooks }) {
  const samples = plans.map(() => ({ metrics: {}, temps: [] }));
  const before = await hooks.snapshot();
  let stopped = null;
  const total = plans.length * rounds;
  try {
    for (let round = 0; round < rounds && !stopped; round++) {
      for (let i = 0; i < plans.length && !stopped; i++) {
        hooks.progress({ step: round * plans.length + i + 1, total, plan: plans[i].name, round: round + 1, rounds });
        if (i === 0) await hooks.restore(before);
        else await hooks.apply(plans[i]);
        await hooks.settle();
        if (hooks.cancelled()) { stopped = 'Cancelada por ti.'; break; }
        const result = await hooks.measure(plans[i]);
        for (const [key, value] of Object.entries(result.metrics)) {
          (samples[i].metrics[key] ||= []).push(value);
        }
        if (result.maxTemp !== null) samples[i].temps.push(result.maxTemp);
        if (result.maxTemp >= MAX_TEMP) stopped = `Detenida: la gráfica llegó a ${MAX_TEMP} °C.`;
        else if (hooks.cancelled()) stopped = 'Cancelada por ti.';
      }
    }
  } finally {
    await hooks.restore(before);
  }

  return {
    date: new Date().toISOString(),
    rounds,
    stopped,
    plans: plans.map((plan, i) => ({
      id: plan.id,
      name: plan.name,
      maxTemp: samples[i].temps.length ? Math.max(...samples[i].temps) : null,
      metrics: Object.fromEntries(Object.entries(samples[i].metrics)
        .filter(([key]) => samples[0].metrics[key])
        .map(([key, values]) => [key, compare(samples[0].metrics[key], values)])),
    })),
  };
}

function toCsv(report) {
  const rows = ['plan;medida;mediana;cambio_%;veredicto'];
  for (const plan of report.plans) {
    for (const [key, m] of Object.entries(plan.metrics)) {
      const n = (v) => String(v).replace('.', ',');
      rows.push([plan.name, key, n(m.value.toFixed(2)), n(m.change), m.verdict].join(';'));
    }
  }
  return `${rows.join('\n')}\n`;
}

module.exports = { MAX_TEMP, median, frameStats, compare, runComparison, toCsv };
