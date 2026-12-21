(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  const COUNTRIES = [
    ['NGA', 'Nigeria'], ['GHA', 'Ghana'], ['KEN', 'Kenya'], ['ZAF', 'South Africa'], ['EGY', 'Egypt']
  ];
  const UNITS = {
    'FP.CPI.TOTL.ZG': 'Percent per year',
    'PA.NUS.FCRF': 'Local currency per US$',
    'NY.GDP.MKTP.KD.ZG': 'Percent per year',
    'SL.UEM.TOTL.ZS': 'Percent of labour force'
  };
  const API = 'https://api.worldbank.org/v2/country/';
  const CACHE_MS = 24 * 3600 * 1000;

  let chart = null;
  let seriesA = null, seriesB = null, uploaded = null;
  let shown = null; // rows currently displayed, used for the CSV download
  let loadId = 0;

  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const nameOf = (code) => (COUNTRIES.find((c) => c[0] === code) || [code, code])[1];
  const f2 = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-NG') : String(+v.toFixed(2)));

  // ---- fetching with a one-day cache ----
  async function getSeries(country, indicator) {
    const key = 'wb:' + country + ':' + indicator;
    try {
      const hit = JSON.parse(localStorage.getItem(key) || 'null');
      if (hit && Date.now() - hit.t < CACHE_MS) return hit.rows;
    } catch (e) { /* ignore cache problems */ }
    const res = await fetch(API + country + '/indicator/' + indicator + '?format=json&per_page=100');
    if (!res.ok) throw new Error('The data service answered with status ' + res.status + '.');
    const json = await res.json();
    const raw = Array.isArray(json) ? json[1] : null;
    if (!Array.isArray(raw)) throw new Error('The data service returned no data for this choice.');
    const rows = raw.map((r) => ({ year: parseInt(r.date, 10), value: r.value === null ? null : Number(r.value) }))
      .sort((a, b) => a.year - b.year);
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), rows })); } catch (e) { /* ignore */ }
    return rows;
  }

  // ---- loading and drawing ----
  async function load() {
    const id = ++loadId;
    $('err').textContent = '';
    $('status').textContent = 'Loading data...';
    const ind = $('indicator').value;
    const a = $('countryA').value, b = $('countryB').value;
    try {
      const [ra, rb] = await Promise.all([getSeries(a, ind), b ? getSeries(b, ind) : Promise.resolve(null)]);
      if (id !== loadId) return; // a newer request replaced this one
      seriesA = ra; seriesB = rb;
      $('status').textContent = 'Data loaded.';
    } catch (e) {
      if (id !== loadId) return;
      seriesA = null; seriesB = null;
      $('status').textContent = '';
      $('err').textContent = 'Could not load data: ' + String(e.message).replace(/\.?\s*$/, '.') + ' Check your internet connection and try again, or upload your own CSV below.';
    }
    setYearOptions();
    draw();
  }

  function allYears() {
    const ys = [];
    [seriesA, seriesB, uploaded].forEach((s) => { if (s) s.forEach((r) => { if (r.value !== null) ys.push(r.year); }); });
    return ys;
  }

  function setYearOptions() {
    const ys = allYears();
    const from = $('fromYear'), to = $('toYear');
    if (!ys.length) { from.innerHTML = ''; to.innerHTML = ''; return; }
    const lo = Math.min(...ys), hi = Math.max(...ys);
    const keepFrom = parseInt(from.value, 10), keepTo = parseInt(to.value, 10);
    const opts = [];
    for (let y = lo; y <= hi; y++) opts.push('<option value="' + y + '">' + y + '</option>');
    from.innerHTML = opts.join('');
    to.innerHTML = opts.join('');
    from.value = keepFrom >= lo && keepFrom <= hi ? keepFrom : Math.max(lo, hi - 30);
    to.value = keepTo >= lo && keepTo <= hi ? keepTo : hi;
  }

  function draw() {
    const ys = allYears();
    if (!ys.length) {
      $('kpis').innerHTML = '';
      if (chart) { chart.destroy(); chart = null; }
      shown = null;
      return;
    }
    let from = parseInt($('fromYear').value, 10), to = parseInt($('toYear').value, 10);
    if (from > to) { const t = from; from = to; to = t; }
    const labels = [];
    for (let y = from; y <= to; y++) labels.push(y);
    const pick = (s) => labels.map((y) => { const r = s && s.find((x) => x.year === y); return r && r.value !== null ? r.value : null; });

    const defs = [];
    if (seriesA) defs.push({ name: nameOf($('countryA').value), data: pick(seriesA), color: cssVar('--c1') });
    if (seriesB) defs.push({ name: nameOf($('countryB').value), data: pick(seriesB), color: cssVar('--c2') });
    if (uploaded) defs.push({ name: 'Your data', data: pick(uploaded), color: cssVar('--c3') });

    // summary of the first series
    if (defs.length) {
      const d = defs[0];
      let latest = null, sum = 0, cnt = 0, mx = null, mn = null;
      d.data.forEach((v, i) => {
        if (v === null) return;
        latest = { v, y: labels[i] };
        sum += v; cnt++;
        if (!mx || v > mx.v) mx = { v, y: labels[i] };
        if (!mn || v < mn.v) mn = { v, y: labels[i] };
      });
      $('kpis').innerHTML = cnt
        ? '<div><b>' + f2(latest.v) + '</b><span>latest (' + latest.y + '), ' + d.name + '</span></div>' +
          '<div><b>' + f2(sum / cnt) + '</b><span>average ' + from + ' to ' + to + '</span></div>' +
          '<div><b>' + f2(mx.v) + '</b><span>highest (' + mx.y + ')</span></div>' +
          '<div><b>' + f2(mn.v) + '</b><span>lowest (' + mn.y + ')</span></div>'
        : '<div><b>\u2013</b><span>no values in this period</span></div>';
    }

    Chart.defaults.color = cssVar('--muted');
    Chart.defaults.borderColor = cssVar('--border');
    if (chart) chart.destroy();
    chart = new Chart($('chart'), {
      type: 'line',
      data: {
        labels,
        datasets: defs.map((d) => ({
          label: d.name, data: d.data, borderColor: d.color, backgroundColor: d.color,
          pointRadius: labels.length > 40 ? 0 : 3, borderWidth: 2, tension: 0.15, spanGaps: false
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { ticks: { maxTicksLimit: 12 } },
          y: { title: { display: true, text: UNITS[$('indicator').value] } }
        },
        plugins: { legend: { position: 'bottom' } }
      }
    });
    shown = { labels, defs };
  }

  // ---- CSV download and upload ----
  function download() {
    if (!shown) return;
    const head = ['year'].concat(shown.defs.map((d) => '"' + d.name + '"')).join(',');
    const lines = shown.labels.map((y, i) => [y].concat(shown.defs.map((d) => (d.data[i] === null ? '' : d.data[i]))).join(','));
    const blob = new Blob([head + '\n' + lines.join('\n') + '\n'], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'economy-data.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function parseCsv(text) {
    const rows = [];
    text.split(/\r?\n/).forEach((line) => {
      const parts = line.split(/[,;\t]/);
      if (parts.length < 2) return;
      const year = parseInt(parts[0], 10), value = parseFloat(parts[1]);
      if (Number.isFinite(year) && Number.isFinite(value) && year > 1000 && year < 3000) rows.push({ year, value });
    });
    return rows.sort((a, b) => a.year - b.year);
  }

  $('csvFile').addEventListener('change', (e) => {
    $('csvErr').textContent = '';
    const file = e.target.files[0];
    if (!file) { uploaded = null; setYearOptions(); draw(); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsv(String(reader.result));
      if (!rows.length) {
        $('csvErr').textContent = 'No usable rows found. Use two columns: year, value.';
        return;
      }
      uploaded = rows;
      setYearOptions();
      draw();
    };
    reader.onerror = () => { $('csvErr').textContent = 'The file could not be read.'; };
    reader.readAsText(file);
  });

  // ---- wiring ----
  COUNTRIES.forEach(([code, name]) => {
    $('countryA').insertAdjacentHTML('beforeend', '<option value="' + code + '">' + name + '</option>');
    $('countryB').insertAdjacentHTML('beforeend', '<option value="' + code + '">' + name + '</option>');
  });
  $('countryB').value = '';
  $('indicator').addEventListener('change', load);
  $('countryA').addEventListener('change', load);
  $('countryB').addEventListener('change', load);
  $('fromYear').addEventListener('change', draw);
  $('toYear').addEventListener('change', draw);
  $('download').addEventListener('click', download);
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
  }
  load();
})();
