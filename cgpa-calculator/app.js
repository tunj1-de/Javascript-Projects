(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const POINTS = { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 };
  const KEY = 'cgpa-calculator-v1';
  let chart = null;

  const newCourse = () => ({ name: '', units: '', score: '', grade: '' });
  const newSemester = (i) => ({ name: 'Semester ' + i, courses: [newCourse(), newCourse(), newCourse()] });
  const defaultState = () => ({ prevCgpa: '', prevUnits: '', semesters: [newSemester(1)] });

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.semesters) && s.semesters.length) return s;
    } catch (e) { /* storage unavailable: start fresh */ }
    return null;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  let state = load() || defaultState();

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  function gradeFromScore(score) {
    if (score >= 70) return 'A';
    if (score >= 60) return 'B';
    if (score >= 50) return 'C';
    if (score >= 45) return 'D';
    if (score >= 40) return 'E';
    return 'F';
  }

  function classify(cgpa) {
    const c = Math.round(cgpa * 100) / 100;
    if (c >= 4.5) return 'First Class Honours';
    if (c >= 3.5) return 'Second Class Honours (Upper Division)';
    if (c >= 2.4) return 'Second Class Honours (Lower Division)';
    if (c >= 1.5) return 'Third Class Honours';
    if (c >= 1.0) return 'Pass';
    return 'Below pass level';
  }

  // quality points and units for one semester
  function semesterTotals(sem) {
    let qp = 0, units = 0;
    for (const c of sem.courses) {
      const u = parseFloat(c.units);
      if (c.grade && POINTS[c.grade] !== undefined && u > 0) {
        qp += u * POINTS[c.grade];
        units += u;
      }
    }
    return { qp, units };
  }

  // ---- building the page ----
  function render() {
    $('prevCgpa').value = state.prevCgpa;
    $('prevUnits').value = state.prevUnits;
    const box = $('semesters');
    box.innerHTML = '';
    state.semesters.forEach((s, si) => {
      const card = document.createElement('div');
      card.className = 'card';
      let rows = '';
      s.courses.forEach((c, ci) => {
        const opts = ['<option value="">Grade</option>'].concat(
          Object.keys(POINTS).map((g) => '<option value="' + g + '"' + (c.grade === g ? ' selected' : '') + '>' + g + '</option>')
        ).join('');
        const at = 'data-si="' + si + '" data-ci="' + ci + '"';
        rows += '<tr>' +
          '<td><input type="text" ' + at + ' data-f="name" value="' + esc(c.name) + '" placeholder="e.g. STA 301" aria-label="Course name" style="min-width:110px"></td>' +
          '<td><input type="number" ' + at + ' data-f="units" value="' + esc(c.units) + '" min="0" step="1" inputmode="numeric" aria-label="Credit units" style="width:80px"></td>' +
          '<td><input type="number" ' + at + ' data-f="score" value="' + esc(c.score) + '" min="0" max="100" step="1" inputmode="numeric" aria-label="Score" style="width:90px"></td>' +
          '<td><select ' + at + ' data-f="grade" aria-label="Grade" style="width:90px">' + opts + '</select></td>' +
          '<td><button ' + at + ' data-act="delCourse" aria-label="Remove course">&times;</button></td>' +
          '</tr>';
      });
      card.innerHTML =
        '<div class="row" style="justify-content:space-between;margin-bottom:8px">' +
        '<input type="text" data-si="' + si + '" data-f="semName" value="' + esc(s.name) + '" aria-label="Semester name" style="max-width:240px;font-weight:600">' +
        '<span>GPA: <b data-gpa="' + si + '">\u2013</b></span></div>' +
        '<div style="overflow-x:auto"><table><thead><tr><th>Course</th><th>Units</th><th>Score (optional)</th><th>Grade</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="row" style="margin-top:10px"><button data-act="addCourse" data-si="' + si + '">Add a course</button>' +
        (state.semesters.length > 1 ? '<button data-act="delSem" data-si="' + si + '">Remove this semester</button>' : '') + '</div>';
      box.appendChild(card);
    });
    recompute();
  }

  // ---- calculations and results ----
  function recompute() {
    let qpAll = 0, unitsAll = 0;
    const prevC = parseFloat(state.prevCgpa), prevU = parseFloat(state.prevUnits);
    if (prevC >= 0 && prevU > 0) { qpAll += prevC * prevU; unitsAll += prevU; }

    const labels = [], gpas = [], cgpas = [];
    state.semesters.forEach((s, si) => {
      const t = semesterTotals(s);
      const el = document.querySelector('[data-gpa="' + si + '"]');
      if (t.units > 0) {
        const g = t.qp / t.units;
        if (el) el.textContent = g.toFixed(2);
        qpAll += t.qp; unitsAll += t.units;
        labels.push(s.name || 'Semester ' + (si + 1));
        gpas.push(+g.toFixed(2));
        cgpas.push(+(qpAll / unitsAll).toFixed(2));
      } else if (el) {
        el.textContent = '\u2013';
      }
    });

    const summary = $('summary');
    if (unitsAll > 0) {
      const cgpa = qpAll / unitsAll;
      summary.innerHTML =
        '<div><b>' + cgpa.toFixed(2) + '</b><span>CGPA</span></div>' +
        '<div><b>' + unitsAll + '</b><span>total units</span></div>' +
        '<div><b>' + qpAll.toFixed(1) + '</b><span>total quality points</span></div>';
      $('classText').textContent = 'Classification at this CGPA: ' + classify(cgpa) + '.';
    } else {
      summary.innerHTML = '';
      $('classText').textContent = 'Enter at least one course with units and a grade to see your result.';
    }

    // chart
    $('chartCard').hidden = gpas.length < 2;
    if (gpas.length >= 2) {
      const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      Chart.defaults.color = css('--muted');
      Chart.defaults.borderColor = css('--border');
      if (chart) chart.destroy();
      chart = new Chart($('gpaChart'), {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: 'Semester GPA', data: gpas, borderColor: css('--c1'), backgroundColor: css('--c1'), tension: 0.2 },
            { label: 'CGPA', data: cgpas, borderColor: css('--c3'), backgroundColor: css('--c3'), tension: 0.2 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          scales: { y: { min: 0, max: 5, title: { display: true, text: 'Grade points' } } },
          plugins: { legend: { position: 'bottom' } }
        }
      });
    }

    // planner
    const target = parseFloat($('target').value);
    const u = parseFloat($('nextUnits').value);
    const plan = $('planText');
    if (!(target >= 0) || !(u > 0)) {
      plan.textContent = 'Enter a target CGPA and the number of units.';
    } else if (unitsAll <= 0) {
      plan.textContent = 'Enter some results first so the planner knows your current standing.';
    } else {
      const need = (target * (unitsAll + u) - qpAll) / u;
      if (need > 5) {
        plan.textContent = 'A target of ' + target.toFixed(2) + ' cannot be reached in one semester of ' + u + ' units. Even straight A grades (5.00) would give a CGPA of ' +
          ((qpAll + 5 * u) / (unitsAll + u)).toFixed(2) + '. It will take more than one semester.';
      } else if (need <= 0) {
        plan.textContent = 'You are already above ' + target.toFixed(2) + ' and would stay there even with straight F grades next semester (CGPA ' + (qpAll / (unitsAll + u)).toFixed(2) + ').';
      } else {
        plan.textContent = 'You need a GPA of at least ' + need.toFixed(2) + ' next semester (over ' + u + ' units) to reach a CGPA of ' + target.toFixed(2) + '. Working: (' +
          target.toFixed(2) + ' \u00D7 ' + (unitsAll + u) + ' \u2212 ' + qpAll.toFixed(1) + ') / ' + u + ' = ' + need.toFixed(2) + '.';
      }
    }
  }

  // ---- events ----
  $('semesters').addEventListener('input', (e) => {
    const t = e.target, f = t.dataset.f;
    if (!f) return;
    const si = +t.dataset.si;
    if (f === 'semName') { state.semesters[si].name = t.value; }
    else {
      const c = state.semesters[si].courses[+t.dataset.ci];
      c[f] = t.value;
      if (f === 'score') {
        const v = parseFloat(t.value);
        if (t.value !== '' && v >= 0 && v <= 100) {
          c.grade = gradeFromScore(v);
          const sel = document.querySelector('select[data-si="' + si + '"][data-ci="' + t.dataset.ci + '"]');
          if (sel) sel.value = c.grade;
        }
      }
    }
    save();
    recompute();
  });
  $('semesters').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !b.dataset.act) return;
    const si = +b.dataset.si;
    if (b.dataset.act === 'addCourse') state.semesters[si].courses.push(newCourse());
    if (b.dataset.act === 'delCourse') state.semesters[si].courses.splice(+b.dataset.ci, 1);
    if (b.dataset.act === 'delSem') state.semesters.splice(si, 1);
    save();
    render();
  });
  $('addSem').addEventListener('click', () => {
    state.semesters.push(newSemester(state.semesters.length + 1));
    save();
    render();
  });
  $('resetAll').addEventListener('click', () => {
    if (confirm('Clear all semesters and results?')) {
      state = defaultState();
      save();
      render();
    }
  });
  $('prevCgpa').addEventListener('input', () => { state.prevCgpa = $('prevCgpa').value; save(); recompute(); });
  $('prevUnits').addEventListener('input', () => { state.prevUnits = $('prevUnits').value; save(); recompute(); });
  $('target').addEventListener('input', recompute);
  $('nextUnits').addEventListener('input', recompute);
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recompute);
  }

  render();
})();
