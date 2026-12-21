(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let chart = null;

  const n2 = (v, d) => Number(v).toLocaleString('en-NG', { maximumFractionDigits: d === undefined ? 2 : d });
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const num = (id) => parseFloat($(id).value);

  // Core calculation. p holds the assumptions (proportions as 0-1, response as 0-1).
  function calc(p) {
    const steps = [];
    let n0;
    if (p.mode === 'prop') {
      n0 = p.z * p.z * p.prop * (1 - p.prop) / (p.e * p.e);
      steps.push('Starting sample size: n\u2080 = Z\u00B2 \u00D7 p(1\u2212p) / e\u00B2 = ' + n2(p.z, 3) + '\u00B2 \u00D7 ' + n2(p.prop, 3) + ' \u00D7 ' + n2(1 - p.prop, 3) + ' / ' + n2(p.e, 4) + '\u00B2 = ' + n2(n0) + '.');
    } else if (p.mode === 'mean') {
      n0 = Math.pow(p.z * p.sd / p.E, 2);
      steps.push('Starting sample size: n\u2080 = (Z \u00D7 \u03C3 / E)\u00B2 = (' + n2(p.z, 3) + ' \u00D7 ' + n2(p.sd, 4) + ' / ' + n2(p.E, 4) + ')\u00B2 = ' + n2(n0) + '.');
    } else {
      const pbar = (p.p1 + p.p2) / 2;
      const a = p.z * Math.sqrt(2 * pbar * (1 - pbar));
      const b = p.zb * Math.sqrt(p.p1 * (1 - p.p1) + p.p2 * (1 - p.p2));
      n0 = Math.pow(a + b, 2) / Math.pow(p.p1 - p.p2, 2);
      steps.push('Pooled proportion: p\u0304 = (' + n2(p.p1, 3) + ' + ' + n2(p.p2, 3) + ') / 2 = ' + n2(pbar, 3) + '.');
      steps.push('Per group: n = [Z\u00B7\u221A(2p\u0304(1\u2212p\u0304)) + Z\u03B2\u00B7\u221A(p\u2081(1\u2212p\u2081) + p\u2082(1\u2212p\u2082))]\u00B2 / (p\u2081\u2212p\u2082)\u00B2 = [' + n2(a, 4) + ' + ' + n2(b, 4) + ']\u00B2 / ' + n2(Math.pow(p.p1 - p.p2, 2), 5) + ' = ' + n2(n0) + '.');
    }
    let n = n0;
    if (p.N > 0 && p.mode !== 'two') {
      n = n0 / (1 + (n0 - 1) / p.N);
      steps.push('Finite population correction (population ' + n2(p.N, 0) + '): n = n\u2080 / (1 + (n\u2080 \u2212 1)/N) = ' + n2(n0) + ' / (1 + ' + n2(n0 - 1) + '/' + n2(p.N, 0) + ') = ' + n2(n) + '.');
    }
    const nd = n * p.deff;
    if (p.deff !== 1) {
      steps.push('Design effect ' + n2(p.deff) + ': ' + n2(n) + ' \u00D7 ' + n2(p.deff) + ' = ' + n2(nd) + '.');
    }
    const complete = Math.ceil(nd - 1e-9);
    steps.push('Round up to whole people: ' + n2(complete, 0) + ' completed responses' + (p.mode === 'two' ? ' per group' : '') + '.');
    const invite = Math.ceil(complete / p.resp - 1e-9);
    if (p.resp < 1) {
      steps.push('Allow for non-response (' + n2(p.resp * 100) + '% respond): ' + n2(complete, 0) + ' / ' + n2(p.resp, 3) + ' = ' + n2(invite, 0) + ' people to contact' + (p.mode === 'two' ? ' per group' : '') + '.');
    }
    return { steps, n0, complete, invite };
  }

  function readParams() {
    const mode = $('mode').value;
    const conf = parseFloat($('conf').value);
    const p = {
      mode,
      z: StatLib.normalQuantile(1 - (1 - conf) / 2),
      N: parseFloat($('popN').value) || 0,
      deff: num('deff'),
      resp: num('resp') / 100
    };
    let err = '';
    if (mode === 'prop') {
      p.prop = num('prop') / 100; p.e = num('moe') / 100;
      if (!(p.prop > 0 && p.prop < 1)) err = 'The expected percentage must be between 0 and 100.';
      else if (!(p.e > 0)) err = 'The margin of error must be greater than 0.';
    } else if (mode === 'mean') {
      p.sd = num('sd'); p.E = num('moeMean');
      if (!(p.sd > 0)) err = 'The standard deviation must be greater than 0.';
      else if (!(p.E > 0)) err = 'The margin of error must be greater than 0.';
    } else {
      p.p1 = num('p1') / 100; p.p2 = num('p2') / 100;
      p.zb = StatLib.normalQuantile(parseFloat($('power').value));
      if (!(p.p1 > 0 && p.p1 < 1 && p.p2 > 0 && p.p2 < 1)) err = 'Both percentages must be between 0 and 100.';
      else if (p.p1 === p.p2) err = 'The two percentages must be different, otherwise no sample is large enough.';
    }
    if (!err && p.N && p.N < 2) err = 'The population size must be at least 2 (or leave it empty).';
    if (!err && !(p.deff > 0)) err = 'The design effect must be greater than 0.';
    if (!err && !(p.resp > 0 && p.resp <= 1)) err = 'The response rate must be between 1 and 100.';
    return { p, err };
  }

  function showModeFields() {
    const mode = $('mode').value;
    document.querySelectorAll('[data-mode]').forEach((el) => {
      el.hidden = !el.dataset.mode.split(' ').includes(mode);
    });
  }

  function drawChart(p, current) {
    // sweep the main assumption and recompute with all other settings unchanged
    const pts = [];
    let xTitle, cur = null;
    if (p.mode === 'prop') {
      xTitle = 'Margin of error (percentage points)';
      for (let x = 1; x <= 10.01; x += 0.5) pts.push({ x, y: calc(Object.assign({}, p, { e: x / 100 })).complete });
      cur = { x: p.e * 100, y: current.complete };
    } else if (p.mode === 'mean') {
      xTitle = 'Margin of error (same units as the data)';
      for (let k = 0.05; k <= 0.5001; k += 0.025) pts.push({ x: +(k * p.sd).toPrecision(4), y: calc(Object.assign({}, p, { E: k * p.sd })).complete });
      cur = { x: p.E, y: current.complete };
    } else {
      xTitle = 'Difference between the two percentages (percentage points)';
      const dir = p.p2 >= p.p1 ? 1 : -1;
      for (let d = 2; d <= 30; d += 2) {
        const p2 = p.p1 + dir * d / 100;
        if (p2 <= 0.005 || p2 >= 0.995) continue;
        pts.push({ x: d, y: calc(Object.assign({}, p, { p2 })).complete });
      }
      cur = { x: Math.abs(p.p2 - p.p1) * 100, y: current.complete };
    }
    Chart.defaults.color = cssVar('--muted');
    Chart.defaults.borderColor = cssVar('--border');
    if (chart) chart.destroy();
    chart = new Chart($('chart'), {
      type: 'line',
      data: {
        datasets: [
          { label: 'Completed responses needed' + (p.mode === 'two' ? ' (per group)' : ''), data: pts, borderColor: cssVar('--c1'), backgroundColor: cssVar('--c1'), pointRadius: 2, tension: 0.2 },
          { label: 'Your settings', data: [cur], borderColor: cssVar('--c3'), backgroundColor: cssVar('--c3'), pointRadius: 7, showLine: false }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        scales: {
          x: { type: 'linear', title: { display: true, text: xTitle } },
          y: { title: { display: true, text: 'Sample size' }, beginAtZero: true }
        },
        plugins: { legend: { position: 'bottom' } }
      }
    });
    $('chartNote').textContent = 'Halving the margin of error roughly quadruples the sample size, so very precise estimates are expensive.';
  }

  function update() {
    showModeFields();
    const { p, err } = readParams();
    $('err').textContent = err;
    if (err) {
      $('result').innerHTML = ''; $('steps').innerHTML = ''; $('resultNote').textContent = '';
      return;
    }
    const r = calc(p);
    const per = p.mode === 'two' ? ' per group' : '';
    let html = '<div><b>' + n2(r.complete, 0) + '</b><span>completed responses' + per + '</span></div>';
    if (p.resp < 1) html += '<div><b>' + n2(r.invite, 0) + '</b><span>people to contact' + per + '</span></div>';
    if (p.mode === 'two') html += '<div><b>' + n2(r.complete * 2, 0) + '</b><span>completed responses in total</span></div>';
    $('result').innerHTML = html;
    $('steps').innerHTML = r.steps.map((s) => '<li style="margin-bottom:6px">' + s + '</li>').join('');
    const totalNeeded = p.mode === 'two' ? r.complete * 2 : r.complete;
    $('resultNote').textContent = (p.N > 0 && p.mode !== 'two' && totalNeeded >= p.N)
      ? 'The sample would be as large as the whole population, so a full census is the better choice.'
      : '';
    drawChart(p, r);
  }

  document.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', update));
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', update);
  update();
})();
