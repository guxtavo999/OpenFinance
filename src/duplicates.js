const MAX_DAYS = 5;
const AMOUNT_TOLERANCE = 0.05;

const dayNumber = (iso) => {
  const [y, m, d] = (iso || '').slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

// Pareia cada lançamento manual com a transação real equivalente (mesma conta, mesmo sinal,
// valor ±R$ 0,05, data a até 5 dias). Cada real casa com no máximo uma manual.
function findDuplicates(manuals, reals) {
  const free = new Set(reals);
  const pairs = [];
  const sorted = [...manuals].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  for (const manual of sorted) {
    let best = null;
    let bestDiff = Infinity;
    for (const real of free) {
      if (real.account_id !== manual.account_id) continue;
      if (Math.sign(real.amount) !== Math.sign(manual.amount)) continue;
      if (Math.abs(Math.abs(real.amount) - Math.abs(manual.amount)) > AMOUNT_TOLERANCE + 1e-9) continue;
      const diff = Math.abs(dayNumber(real.date) - dayNumber(manual.date));
      if (diff <= MAX_DAYS && diff < bestDiff) {
        best = real;
        bestDiff = diff;
      }
    }
    if (best) {
      free.delete(best);
      pairs.push({ manual, real: best });
    }
  }
  return pairs;
}

module.exports = { findDuplicates };
