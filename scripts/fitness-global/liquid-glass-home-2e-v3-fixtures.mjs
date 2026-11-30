// Passed to page.evaluate on the isolated QA app. All dates and records are synthetic.
export function seedActivityScenario(scenario) {
  const qa = window.__homeQA;
  const generation = qa.store.activeProfile.recordGeneration;
  const balances = [-180, 210, -380, 420, -1360, 1240];
  const records = {};
  const key = (month, day) => '2026-' + [month, day].map(n => String(n).padStart(2, '0')).join('-');
  const row = (dateStr, values) => {
    records[dateStr] = { dateStr, date: dateStr + 'T12:00:00', generation, version: '1',
      meals: [], workouts: [], steps: 0, water: 0, ...values };
  };
  const withMeals = (dateStr, balance, activity) => {
    const workouts = activity ? [{ id: dateStr + '-sport', activity, duration: 40,
      calories: 220, time: '10:00', muscles: [] }] : [];
    // This fixture profile, with no steps or weight entries, has an estimated 1679 kcal at rest.
    const total = 1679 + balance + (activity ? 220 : 0);
    const first = Math.floor(total * .38);
    row(dateStr, { meals: [
      { id: dateStr + '-one', name: 'Yogur con fruta y avena', type: 'Desayuno', time: '08:30', calories: first },
      { id: dateStr + '-two', name: 'Arroz con verduras y pollo', type: 'Almuerzo', time: '13:00', calories: total - first },
    ], workouts, water: 1250 });
  };
  if (scenario === 'completo' || scenario === 'abundante') {
    for (let day = 1; day <= 30; day++) {
      withMeals(key(9, day), balances[(day - 1) % balances.length], day % 7 === 2 ? 'Gimnasio' : day % 7 === 5 ? 'Fútbol' : null);
    }
  }
  if (scenario === 'abundante') {
    for (const [month, count, every] of [[1, 12, 2], [2, 6, 4], [3, 30, 1], [4, 14, 2],
      [5, 8, 3], [6, 24, 1], [7, 12, 2], [8, 20, 1], [10, 28, 1]]) {
      for (let i = 1; i <= count; i++) {
        const date = key(month, i * every);
        if (i % 8 === 0) row(date, { steps: 2100, water: 500 });
        else withMeals(date, i % 11 === 0 ? 0 : balances[(month + i) % balances.length]);
      }
    }
  }
  if (scenario === 'mixto' || scenario === 'abundante') {
    withMeals(key(11, 8), -780, 'Gimnasio');
    withMeals(key(11, 9), 325, 'Fútbol');
    withMeals(key(11, 10), 0);
    row(key(11, 11), { water: 750, steps: 1900 });
    withMeals(key(11, 13), -380);
    withMeals(key(11, 17), 1240);
  }
  if (scenario === 'nuevo') {
    row(key(11, 11), { steps: 1800 });
    withMeals(key(11, 12), 210);
  }
  qa.setProfile({ records });
}
