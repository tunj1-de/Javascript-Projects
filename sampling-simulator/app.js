(function () {
  'use strict';

  // ---- population structure: 4 zones x 25 communities x 20 households ----
  const Z = 4, C = 25, H = 20;
  const N = Z * C * H;   // 2000 households
  const M = Z * C;       // 100 communities
  const ZN = C * H;      // 500 households per zone

  const $ = (id) => document.getElementById(id);
  const fmt = (v) => Math.round(v).toLocaleString('en-NG');
  const naira = (v) => '\u20A6' + fmt(v);

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  let pop = null;                 // { y, mean, rho, clMean }
  let sel = new Uint8Array(N);    // 1 if household is in the drawn sample
  let lastDesign = null;
  let lastRun = null;
  let chart = null;

  const randSample = mulberry32((Math.random() * 4294967296) >>> 0);

  // ---- build a population ----
  function buildPopulation(zoneGap, commSD, seed) {
    const rng = mulberry32(seed);
    let spare = null;
    function randn() {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0;
      while (u === 0) u = rng();
      const v = rng();
      const r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    }
    const y = new Float64Array(N);
    for (let z = 0; z < Z; z++) {
      for (let c = 0; c < C; c++) {
        const ce = randn() * commSD;
        for (let h = 0; h < H; h++) {
          y[(z * C + c) * H + h] = Math.exp(10.5 + z * zoneGap + ce + randn() * 0.5);
        }
      }
    }
    let total = 0;
    for (let i = 0; i < N; i++) total += y[i];
    const mean = total / N;

    const clMean = new Float64Array(M);
    for (let k = 0; k < M; k++) {
      let s = 0;
      for (let h = 0; h < H; h++) s += y[k * H + h];
      clMean[k] = s / H;
    }
    // intra-community correlation (one-way ANOVA estimator)
    let ssb = 0, ssw = 0;
    for (let k = 0; k < M; k++) {
      ssb += H * (clMean[k] - mean) ** 2;
      for (let h = 0; h < H; h++) ssw += (y[k * H + h] - clMean[k]) ** 2;
    }
    const msb = ssb / (M - 1), msw = ssw / (N - M);
    const rho = Math.max(0, (msb - msw) / (msb + (H - 1) * msw));
    return { y, mean, rho, clMean };
  }

  // ---- sampling designs ----
  const permAll = Uint16Array.from({ length: N }, (_, i) => i);
  const permZone = Array.from({ length: Z }, (_, z) => Uint16Array.from({ length: ZN }, (_, i) => z * ZN + i));
  const permCl = Uint16Array.from({ length: M }, (_, i) => i);

  function partialShuffle(arr, k) {
    const len = arr.length;
    for (let i = 0; i < k; i++) {
      const j = i + Math.floor(randSample() * (len - i));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
  }

  function sampSRS(n, mark) {
    partialShuffle(permAll, n);
    let s = 0, s2 = 0;
    for (let i = 0; i < n; i++) {
      const idx = permAll[i], v = pop.y[idx];
      s += v; s2 += v * v;
      if (mark) sel[idx] = 1;
    }
    const mean = s / n;
    const varS = (s2 - n * mean * mean) / (n - 1);
    return { est: mean, v: (1 - n / N) * varS / n, n, df: null };
  }

  function sampStrat(n, mark) {
    const base = Math.floor(n / Z);
    let extra = n - base * Z;
    let est = 0, v = 0, used = 0;
    const W = ZN / N;
    for (let z = 0; z < Z; z++) {
      const nh = base + (extra > 0 ? 1 : 0);
      if (extra > 0) extra--;
      partialShuffle(permZone[z], nh);
      let s = 0, s2 = 0;
      for (let i = 0; i < nh; i++) {
        const idx = permZone[z][i], val = pop.y[idx];
        s += val; s2 += val * val;
        if (mark) sel[idx] = 1;
      }
      const mean = s / nh;
      const varS = (s2 - nh * mean * mean) / (nh - 1);
      est += W * mean;
      v += W * W * (1 - nh / ZN) * varS / nh;
      used += nh;
    }
    return { est, v, n: used, df: null };
  }

  function sampCluster(n, mark) {
    const m = Math.max(3, Math.round(n / H));
    partialShuffle(permCl, m);
    let s = 0, s2 = 0;
    for (let i = 0; i < m; i++) {
      const k = permCl[i], cm = pop.clMean[k];
      s += cm; s2 += cm * cm;
      if (mark) for (let h = 0; h < H; h++) sel[k * H + h] = 1;
    }
    const mean = s / m;
    const varS = (s2 - m * mean * mean) / (m - 1);
    return { est: mean, v: (1 - m / M) * varS / m, n: m * H, df: m - 1 };
  }

  const DESIGNS = {
    srs: { name: 'Simple random', fn: sampSRS, color: '--c1' },
    strat: { name: 'Stratified', fn: sampStrat, color: '--c2' },
    cluster: { name: 'Cluster', fn: sampCluster, color: '--c3' }
  };

  function critFor(res) {
    return res.df === null ? 1.959964 : StatLib.tQuantile(0.975, res.df);
  }

  // ---- drawing the population ----
  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  const canvas = $('popCanvas');
  function drawPopulation() {
    const wrapW = canvas.parentElement.clientWidth || 600;
    const dpr = window.devicePixelRatio || 1;
    const gapZ = 14, gapB = 4, labelH = 18;
    const panelW = (wrapW - gapZ) / 2;
    const bw = (panelW - 4 * gapB) / 5;
    const pitch = bw / 5;
    const bh = pitch * 4;
    const panelH = 5 * bh + 4 * gapB;
    const totalH = 2 * (panelH + labelH) + gapZ;
    canvas.width = Math.round(wrapW * dpr);
    canvas.height = Math.round(totalH * dpr);
    canvas.style.height = totalH + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, wrapW, totalH);

    const muted = cssVar('--muted');
    const border = cssVar('--border');
    const selColor = lastDesign ? cssVar(DESIGNS[lastDesign].color) : cssVar('--accent');
    $('legendSel').style.background = selColor;
    const r = Math.max(1.5, pitch * 0.34);

    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (let z = 0; z < Z; z++) {
      const px = (z % 2) * (panelW + gapZ);
      const py = (z >> 1) * (panelH + labelH + gapZ);
      ctx.fillStyle = muted;
      ctx.fillText('Zone ' + (z + 1), px, py + labelH / 2);
      for (let c = 0; c < C; c++) {
        const bx = px + (c % 5) * (bw + gapB);
        const by = py + labelH + Math.floor(c / 5) * (bh + gapB);
        const k = z * C + c;
        if (lastDesign === 'cluster' && sel[k * H]) {
          ctx.strokeStyle = selColor;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
        } else {
          ctx.strokeStyle = border;
          ctx.lineWidth = 1;
          ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
        }
        for (let h = 0; h < H; h++) {
          const idx = k * H + h;
          const cx = bx + (h % 5) * pitch + pitch / 2;
          const cy = by + Math.floor(h / 5) * pitch + pitch / 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          if (sel[idx]) {
            ctx.fillStyle = selColor;
            ctx.globalAlpha = 1;
          } else {
            ctx.fillStyle = muted;
            ctx.globalAlpha = 0.4;
          }
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- UI: population ----
  function showPopInfo() {
    $('popInfo').innerHTML =
      '<div><b>' + fmt(N) + '</b><span>households</span></div>' +
      '<div><b>' + naira(pop.mean) + '</b><span>true mean monthly income</span></div>' +
      '<div><b>' + pop.rho.toFixed(2) + '</b><span>similarity within communities (rho)</span></div>' +
      '<div><b>' + (1 + (H - 1) * pop.rho).toFixed(1) + '</b><span>expected cluster design effect</span></div>';
  }

  function newPopulation(seed) {
    pop = buildPopulation(parseFloat($('zoneGap').value), parseFloat($('commSD').value), seed);
    sel.fill(0);
    lastDesign = null;
    $('oneResult').innerHTML = '';
    showPopInfo();
    drawPopulation();
  }

  // ---- UI: one sample ----
  function drawOne() {
    const key = $('design').value;
    const n = parseInt($('nSize').value, 10);
    sel.fill(0);
    const res = DESIGNS[key].fn(n, true);
    lastDesign = key;
    const crit = critFor(res);
    const se = Math.sqrt(res.v);
    const lo = res.est - crit * se, hi = res.est + crit * se;
    const inside = lo <= pop.mean && pop.mean <= hi;
    $('oneResult').innerHTML =
      '<div><b>' + fmt(res.n) + '</b><span>households sampled</span></div>' +
      '<div><b>' + naira(res.est) + '</b><span>estimated mean</span></div>' +
      '<div><b>' + naira(lo) + ' to ' + naira(hi) + '</b><span>95% confidence interval</span></div>' +
      '<div><b>' + naira(pop.mean) + '</b><span>true mean</span></div>' +
      '<div><b style="color:var(' + (inside ? '--good' : '--bad') + ')">' + (inside ? 'Yes' : 'No') + '</b><span>interval contains the truth</span></div>';
    drawPopulation();
  }

  // ---- UI: many samples ----
  function runMany() {
    const n = parseInt($('nSize').value, 10);
    const reps = parseInt($('reps').value, 10);
    const out = {};
    for (const key of Object.keys(DESIGNS)) {
      const est = new Float64Array(reps);
      let nSum = 0, cover = 0, crit = null;
      for (let i = 0; i < reps; i++) {
        const r = DESIGNS[key].fn(n, false);
        if (crit === null) crit = critFor(r);
        est[i] = r.est;
        nSum += r.n;
        const se = Math.sqrt(r.v);
        if (est[i] - crit * se <= pop.mean && pop.mean <= est[i] + crit * se) cover++;
      }
      let m = 0;
      for (let i = 0; i < reps; i++) m += est[i];
      m /= reps;
      let ss = 0;
      for (let i = 0; i < reps; i++) ss += (est[i] - m) ** 2;
      out[key] = { est, bias: m - pop.mean, sd: Math.sqrt(ss / (reps - 1)), avgN: nSum / reps, coverage: cover / reps };
    }
    lastRun = { out, n, reps };
    showRun();
  }

  function showRun() {
    if (!lastRun) return;
    const { out, reps } = lastRun;
    const sdSRS = out.srs.sd;
    const tbody = $('resultsTable').querySelector('tbody');
    tbody.innerHTML = '';
    for (const key of Object.keys(DESIGNS)) {
      const o = out[key];
      const deff = (o.sd / sdSRS) ** 2;
      o.deff = deff;
      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><i class="dot" style="background:var(' + DESIGNS[key].color + ')"></i>' + DESIGNS[key].name + '</td>' +
        '<td class="num">' + fmt(o.avgN) + '</td>' +
        '<td class="num">' + (o.bias >= 0 ? '+' : '') + fmt(o.bias) + '</td>' +
        '<td class="num">' + fmt(o.sd) + '</td>' +
        '<td class="num">' + deff.toFixed(2) + '</td>' +
        '<td class="num">' + (o.coverage * 100).toFixed(1) + '%</td>';
      tbody.appendChild(tr);
    }

    // histogram
    let lo = pop.mean, hi = pop.mean;
    for (const key of Object.keys(out)) {
      for (const v of out[key].est) { if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    const bins = 40;
    const width = (hi - lo) / bins || 1;
    const labels = Array.from({ length: bins }, (_, i) => Math.round(lo + (i + 0.5) * width));
    const datasets = [];
    let maxPct = 0;
    for (const key of Object.keys(DESIGNS)) {
      const counts = new Array(bins).fill(0);
      for (const v of out[key].est) counts[Math.min(bins - 1, Math.floor((v - lo) / width))]++;
      const pct = counts.map((c) => (100 * c) / reps);
      maxPct = Math.max(maxPct, ...pct);
      const col = cssVar(DESIGNS[key].color);
      datasets.push({
        type: 'line', label: DESIGNS[key].name, data: pct, borderColor: col, backgroundColor: col + '33',
        fill: true, pointRadius: 0, tension: 0.3, borderWidth: 2, order: 2
      });
    }
    const truthBin = Math.min(bins - 1, Math.floor((pop.mean - lo) / width));
    datasets.push({
      type: 'bar', label: 'True mean', data: labels.map((_, i) => (i === truthBin ? maxPct * 1.05 : null)),
      backgroundColor: cssVar('--text'), barThickness: 3, order: 1
    });

    Chart.defaults.color = cssVar('--muted');
    Chart.defaults.borderColor = cssVar('--border');
    if (chart) chart.destroy();
    chart = new Chart($('histChart'), {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        scales: {
          x: { title: { display: true, text: 'Estimated mean monthly income (\u20A6)' }, ticks: { maxTicksLimit: 8, callback: function (v) { return fmt(this.getLabelForValue(v)); } } },
          y: { title: { display: true, text: '% of samples' }, beginAtZero: true }
        },
        plugins: { legend: { position: 'bottom' }, tooltip: { mode: 'index', intersect: false } }
      }
    });

    // plain-language summary
    const c = out.cluster, s = out.strat;
    const nUse = Math.round(c.avgN);
    let text = 'Across ' + fmt(reps) + ' samples, all three designs are centred on the true mean (' + naira(pop.mean) + '), so none is biased. They differ in precision. ';
    if (s.deff < 0.98) {
      text += 'Stratifying by zone cut the variance by about ' + Math.round((1 - s.deff) * 100) + '% (design effect ' + s.deff.toFixed(2) + ') because zones differ in income. ';
    } else {
      text += 'Stratifying by zone made almost no difference (design effect ' + s.deff.toFixed(2) + ') because the zones are similar. ';
    }
    text += 'Cluster sampling had a design effect of ' + c.deff.toFixed(2) + ': ' + fmt(nUse) + ' clustered households give about as much information as ' +
      fmt(nUse / c.deff) + ' randomly chosen ones, because households in the same community resemble each other. It is worth using only if visiting fewer places saves enough money.';
    $('insight').textContent = text;
  }

  // ---- events ----
  $('zoneGap').addEventListener('input', () => { $('zoneGapOut').textContent = $('zoneGap').value; });
  $('commSD').addEventListener('input', () => { $('commSDOut').textContent = $('commSD').value; });
  $('nSize').addEventListener('input', () => { $('nSizeOut').textContent = $('nSize').value; });
  $('newPop').addEventListener('click', () => { newPopulation((Math.random() * 4294967296) >>> 0); lastRun = null; });
  $('drawBtn').addEventListener('click', drawOne);
  $('runBtn').addEventListener('click', () => {
    const btn = $('runBtn');
    btn.disabled = true;
    $('runStatus').textContent = 'Running...';
    setTimeout(() => {
      runMany();
      btn.disabled = false;
      $('runStatus').textContent = 'Done.';
    }, 30);
  });
  window.addEventListener('resize', drawPopulation);
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { drawPopulation(); showRun(); });
  }

  $('zoneGapOut').textContent = $('zoneGap').value;
  $('commSDOut').textContent = $('commSD').value;
  $('nSizeOut').textContent = $('nSize').value;
  newPopulation(2026);
})();
