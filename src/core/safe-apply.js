'use strict';
// Aplica unos ajustes, los pone a prueba y vuelve atrás si no superan la prueba.
async function applyVerified({ snapshot, apply, test, restore }) {
  const before = await snapshot();
  let result = null;
  try {
    await apply();
    result = await test();
    return result;
  } finally {
    if (!result?.stable) await restore(before);
  }
}

module.exports = { applyVerified };
