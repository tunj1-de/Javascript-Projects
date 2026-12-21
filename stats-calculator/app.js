(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let chart = null;

  const f = (v, d) => {
    if (!Number.isFinite(v)) return '\u2013';
    return String(+v.toFixed(d === undefined ? 4 : d));
  };
  const fp = (p) => (p < 0.0001 ? '< 0.0001' : f(p, 4));
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  function parse(text) {
    const toks = text.split(/[\s,;]+/).filter(Boolean);
    const nums = [];
    let bad = 0;
    for (const t of toks) {
      const v = Number(t);
      if (Number.isFinite(v)) nums.push(v); else bad++;
    }
    return { nums, bad };
  }

  function quantile(sorted, p) {
    const h = (sorted.length - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.min(lo + 1, sorted.length - 1);
    return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
  }

  function summarise(x) {
    const n = x.length;
    const s = x.slice().sort((a, b) => a - b);
    let total = 0;
    for (const v of x) total += v;
    const mean = total / n;
    let ss = 0, m3 = 0;
    for (const v of x) { ss += (v - mean) ** 2; }
    const variance = n > 1 ? ss / (n - 1) : NaN;
    const sd = Math.sqrt(variance);
    const se = sd / Math.sqrt(n);
    let skew = NaN;
    if (n > 2 && sd > 0) {
      for (const v of x) m3 += ((v - mean) / sd) ** 3;
      skew = (n / ((n - 1) * (n - 2))) * m3;
    }
    const counts = new Map();
    for (const v of x) counts.set(v, (counts.get(v) || 0) + 1);
    let top = 0;
    counts.forEach((c) => { if (c > top) top = c; });
    const modes = top > 1 ? [...counts.entries()].filter((e) => e[1] === top).map((e) => e[0]).sort((a, b) => a - b) : [];
    const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75);
    return {
      n, mean, median: quantile(s, 0.5), modes, sd, variance, se, min: s[0], max: s[n - 1],
      range: s[n - 1] - s[0], q1, q3, iqr: q3 - q1, skew, cv: mean !== 0 ? sd / Math.abs(mean) : NaN
    };
  }

  function summaryTable(a, b) {
    const rows = [
      ['Count (n)', (s) => String(s.n)],
      ['Mean', (s) => f(s.mean)],
      ['Median', (s) => f(s.median)],
      ['Mode', (s) => (s.modes.length ? s.modes.slice(0, 5).map((v) => f(v)).join(', ') + (s.modes.length > 5 ? ', ...' : '') : 'none')],
      ['Standard deviation', (s) => f(s.sd)],
      ['Variance', (s) => f(s.variance)],
      ['Standard error of the mean', (s) => f(s.se)],
      ['Minimum', (s) => f(s.min)],
      ['Q1', (s) => f(s.q1)],
      ['Q3', (s) => f(s.q3)],
      ['Maximum', (s) => f(s.max)],
      ['Range', (s) => f(s.range)],
      ['Interquartile range', (s) => f(s.iqr)],
      ['Skewness', (s) => f(s.skew)],
      ['Coefficient of variation', (s) => f(s.cv)]
    ];
    let html = '<thead><tr><th>Statistic</th><th class="num">Sample A</th>' + (b ? '<th class="num">Sample B</th>' : '') + '</tr></thead><tbody>';
    for (const [label, fn] of rows) {
      html += '<tr><td>' + label + '</td><td class="num">' + fn(a) + '</td>' + (b ? '<td class="num">' + fn(b) + '</td>' : '') + '</tr>';
    }
    return html + '</tbody>';
  }

  function drawHistogram(xa, xb) {
    const all = xb ? xa.concat(xb) : xa;
    let lo = Math.min(...all), hi = Math.max(...all);
    if (lo === hi) { lo -= 0.5; hi += 0.5; }
    const k = Math.min(20, Math.max(5, Math.ceil(Math.log2(Math.max(xa.length, xb ? xb.length : 0))) + 1));
    const w = (hi - lo) / k;
    const labels = Array.from({ length: k }, (_, i) => f(lo + (i + 0.5) * w, 2));
    const bin = (x) => {
      const c = new Array(k).fill(0);
      for (const v of x) c[Math.min(k - 1, Math.floor((v - lo) / w))]++;
      return c;
    };
    const datasets = [{ label: 'Sample A', data: bin(xa), backgroundColor: cssVar('--c1') }];
    if (xb) datasets.push({ label: 'Sample B', data: bin(xb), backgroundColor: cssVar('--c3') });
    Chart.defaults.color = cssVar('--muted');
    Chart.defaults.borderColor = cssVar('--border');
    if (chart) chart.destroy();
    chart = new Chart($('hist'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: {
          x: { title: { display: true, text: 'Value (bin centre)' } },
          y: { title: { display: true, text: 'Count' }, beginAtZero: true, ticks: { precision: 0 } }
        },
        plugins: { legend: { display: !!xb, position: 'bottom' } }
      }
    });
  }

  function kpi(items) {
    return items.map((i) => '<div><b>' + i[0] + '</b><span>' + i[1] + '</span></div>').join('');
  }

  function calculate() {
    $('err').textContent = '';
    const A = parse($('dataA').value), B = parse($('dataB').value);
    if (A.nums.length < 2) {
      $('err').textContent = 'Sample A needs at least 2 numbers.';
      $('out').hidden = true;
      return;
    }
    const hasB = B.nums.length > 0;
    if (hasB && B.nums.length < 2) {
      $('err').textContent = 'Sample B needs at least 2 numbers (or leave it empty).';
      $('out').hidden = true;
      return;
    }
    const conf = parseFloat($('conf').value);
    const alpha = 1 - conf;
    const sa = summarise(A.nums);
    const sb = hasB ? summarise(B.nums) : null;

    $('sumTable').innerHTML = summaryTable(sa, sb);
    const ignored = A.bad + B.bad;
    $('parseNote').textContent = ignored ? ignored + ' entr' + (ignored === 1 ? 'y was' : 'ies were') + ' not numbers and ignored.' : '';
    drawHistogram(A.nums, hasB ? B.nums : null);

    // confidence interval
    const dfA = sa.n - 1;
    const tcrit = StatLib.tQuantile(1 - alpha / 2, dfA);
    const me = tcrit * sa.se;
    $('ciOut').innerHTML = kpi([
      [f(sa.mean - me) + ' to ' + f(sa.mean + me), Math.round(conf * 100) + '% confidence interval'],
      [f(tcrit), 't critical value (df = ' + dfA + ')'],
      [f(me), 'margin of error']
    ]);
    $('ciText').textContent = 'The mean of A is ' + f(sa.mean) + '. We are ' + Math.round(conf * 100) +
      '% confident that the true population mean lies between ' + f(sa.mean - me) + ' and ' + f(sa.mean + me) +
      '. Calculation: mean \u00B1 t \u00D7 SE = ' + f(sa.mean) + ' \u00B1 ' + f(tcrit) + ' \u00D7 ' + f(sa.se) + '.';

    // one-sample test
    const mu0Raw = $('mu0').value.trim();
    $('oneCard').hidden = mu0Raw === '';
    if (mu0Raw !== '') {
      const mu0 = Number(mu0Raw);
      if (sa.se === 0) {
        $('oneOut').innerHTML = '';
        $('oneText').textContent = 'All values in A are identical, so the standard error is 0 and the t-test is not defined.';
      } else {
        const t = (sa.mean - mu0) / sa.se;
        const p = StatLib.tTwoSidedP(t, dfA);
        $('oneOut').innerHTML = kpi([[f(t), 't statistic'], [String(dfA), 'degrees of freedom'], [fp(p), 'p-value (two-sided)']]);
        $('oneText').textContent = 'Null hypothesis: the population mean is ' + f(mu0) + '. t = (' + f(sa.mean) + ' \u2212 ' + f(mu0) + ') / ' + f(sa.se) + ' = ' + f(t) + '. ' +
          (p < alpha
            ? 'The p-value is below ' + f(alpha, 2) + ', so we reject the null hypothesis: the mean is significantly different from ' + f(mu0) + '.'
            : 'The p-value is not below ' + f(alpha, 2) + ', so we do not reject the null hypothesis: there is not enough evidence that the mean differs from ' + f(mu0) + '.');
      }
    }

    // two-sample Welch test
    $('twoCard').hidden = !hasB;
    if (hasB) {
      const va = sa.variance / sa.n, vb = sb.variance / sb.n;
      const se = Math.sqrt(va + vb);
      const diff = sa.mean - sb.mean;
      if (se === 0) {
        $('twoOut').innerHTML = '';
        $('twoText').textContent = 'Both samples have zero variance, so the test is not defined.';
      } else {
        const df = (va + vb) ** 2 / (va ** 2 / (sa.n - 1) + vb ** 2 / (sb.n - 1));
        const t = diff / se;
        const p = StatLib.tTwoSidedP(t, df);
        const tc = StatLib.tQuantile(1 - alpha / 2, df);
        $('twoOut').innerHTML = kpi([
          [f(diff), 'mean A \u2212 mean B'],
          [f(t), 't statistic'],
          [f(df, 2), 'degrees of freedom (Welch)'],
          [fp(p), 'p-value (two-sided)'],
          [f(diff - tc * se) + ' to ' + f(diff + tc * se), Math.round(conf * 100) + '% CI for the difference']
        ]);
        $('twoText').textContent = 'Null hypothesis: the two population means are equal. The sample means differ by ' + f(diff) + ' (standard error ' + f(se) + '). ' +
          (p < alpha
            ? 'The p-value is below ' + f(alpha, 2) + ', so we reject the null hypothesis: the groups differ significantly.'
            : 'The p-value is not below ' + f(alpha, 2) + ', so we do not reject the null hypothesis: the difference could be due to chance.');
      }
    }
    $('out').hidden = false;
  }

  $('calc').addEventListener('click', calculate);
  $('example').addEventListener('click', () => {
    $('dataA').value = '62 58 71 65 49 80 55 68 74 59 63 70';
    $('dataB').value = '70 66 74 81 69 77 72 85 68 79';
    $('mu0').value = '60';
    calculate();
  });
  $('clear').addEventListener('click', () => {
    $('dataA').value = ''; $('dataB').value = ''; $('mu0').value = '';
    $('err').textContent = ''; $('out').hidden = true;
  });
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!$('out').hidden) calculate(); });
  }
})();
