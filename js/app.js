/* TestRecall — MCQ practice app. Plain JS, no build step.
 * Sets and attempts are stored in localStorage; there is no server. */
(function () {
  'use strict';

  var LS_KEY = 'testrecall.v1';
  /* Shown in Settings → About, so Cjay can tell which version his phone
     is running. Keep in step with the service worker CACHE_NAME. */
  var APP_VERSION = '42';

  /* ---------- What's New ----------
     RULE FOR EVERY PUSH: add an entry at the TOP of CHANGELOG with the
     new version number, the date, and short bullets for every fix or
     feature in that push, and bump APP_VERSION + the service worker
     CACHE_NAME to match. On the first home screen after an update the
     app shows every entry newer than the last version the user saw,
     once; dismissing stores the current version. First-ever installs
     are seeded silently, with no popup. */
  var CHANGELOG = [
    {
      version: 42,
      date: '2 Jan 2027',
      changes: [
        'More keyboard shortcuts in a practice attempt: P goes to the previous question and N goes to the next, alongside A-D to select and Enter/Space to lock in.',
      ],
    },
    {
      version: 41,
      date: '2 Jan 2027',
      changes: [
        'Keyboard shortcuts during a practice attempt: press A, B, C or D to select an option, then Enter or Space to lock it in. Press Enter or Space again to move to the next question. In Exam simulation, Enter moves you on, and on the last question it asks before submitting.',
      ],
    },
    {
      version: 40,
      date: '2 Jan 2027',
      changes: [
        'New sidebar toggle on the desktop quiz screen: hide the left sidebar while you practise for a wider question area, and bring it back with the same button. Your choice is remembered for the next attempt.',
        'The question grid on the right no longer shows a scrollbar. It still scrolls with the mouse wheel or touch.',
      ],
    },
    {
      version: 39,
      date: '2 Jan 2027',
      changes: [
        'Fixed the Instant marking and Exam simulation icons sitting off-centre in their boxes on desktop. Both glyphs are properly centred now.',
      ],
    },
    {
      version: 38,
      date: '29 Dec 2026',
      changes: [
        'Desktop polish: course folder cards are compact with no dead space, Add course now sits in the Course folders header beside See all, and the cloud card status pill sits beside the Cloud sync title instead of floating mid-card.',
        'Dark mode cards stand out from the background properly now, with clearer borders and shadows in both themes.',
      ],
    },
    {
      version: 37,
      date: '28 Dec 2026',
      changes: [
        'Desktop layout, properly this time: the laptop view now matches the approved preview screen for screen — real sidebar with your streak, wide dashboard with folders and recent sets side by side, a real Folders screen, stats with a weekly chart and accuracy by course, two-column settings with the navy cloud card, and the question grid beside the question during a quiz.',
        'Start screen refreshed: Instant marking is the new default (change it any time in Settings → Default mode), with No timer / 5 / 10 / 20 minute presets plus custom minutes.',
        'Phones keep the same layout and behaviour, with the new Folders screen behind the Folders tab.',
      ],
    },
    {
      version: 36,
      date: '28 Dec 2026',
      changes: [
        'Desktop layout: on a laptop or large screen TestRecall now uses the full width — sidebar navigation, wide dashboard, and the question grid beside the question during a quiz. Phones are unchanged.',
      ],
    },
    {
      version: 35,
      date: '28 Dec 2026',
      changes: [
        'Fixed cloud sync showing 0 sets: the app was serving a cached empty list instead of asking the cloud. Sync now always checks live, so sets sent to your account land in their course folders straight away.',
      ],
    },
    {
      version: 34,
      date: '28 Dec 2026',
      changes: [
        'My Cloud Sets in Settings: connect with your PIN and sets sent to your personal account sync straight into their course folders, marked with a CLOUD badge. Works on any device you log in on.',
        'Everyone else is unaffected — without the PIN the cloud section stays locked and the app works exactly as before.',
      ],
    },
    {
      version: 33,
      date: '20 Dec 2026',
      changes: [
        'Auto-advance in Instant marking: a correct answer flashes green, then moves you to the next question after 0.4 seconds. A wrong answer stays put so you can see the correction, then you tap Next yourself.',
        'New Settings toggle to turn Auto-advance on or off. It is on by default, and Exam simulation is unchanged.',
        'This What\'s New popup, so every update tells you what changed the first time you open the app.',
      ],
    },
  ];
  var WHATS_NEW_KEY = 'testrecall.lastSeenVersion';
  /* Captured before init writes anything (the theme is saved on every
     open): true only if this device already had TestRecall data, which
     is how an upgrade is told apart from a first-ever install. */
  var HAD_EXISTING_DATA = false;
  try {
    HAD_EXISTING_DATA = !!(localStorage.getItem(LS_KEY) ||
      localStorage.getItem('testrecall.theme') ||
      localStorage.getItem('testrecall.autoMove') ||
      localStorage.getItem('testrecall.inProgress'));
  } catch (e) {}
  var PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';

  var BUILTIN = [
    {
      id: 'naming-classification',
      title: 'Naming and Classification of Bacteria',
      file: 'data/naming-classification-bacteria.json',
      desc: '122 questions · Dr Mrs Oboh lecture, 27 Oct 2026',
      course: 'PHM 201',
    },
    {
      id: 'systematic-classification',
      title: 'Systematic Classification of Bacteria',
      file: 'data/systematic-classification-bacteria.json',
      desc: '60 questions · PHM 201',
      course: 'PHM 201',
    },
  ];

  /* Courses mirror the PRACTICE QUESTIONS folder in Drive. A set's course
     is stored on the set; sets uploaded before courses existed default
     to PHM 201. */
  var COURSES = ['PHM 201', 'PCG', 'PCH 201', 'PCT', 'PIO'];
  /* Full names shown as the subtitle on course cards ("7 sets · Microbiology").
     Custom courses keep the full name entered in the + course modal. */
  var COURSE_NAMES = {
    'PHM 201': 'Pharmaceutical Microbiology',
    'PCG': 'Pharmacognosy',
    'PCH 201': 'Pharmaceutical Chemistry',
    'PCT': 'Pharmaceutics',
    'PIO': 'Physiology',
  };
  function courseFullName(code) {
    if (state.courseNames && state.courseNames[code]) return state.courseNames[code];
    return COURSE_NAMES[code] || '';
  }

  /* ---------- storage ---------- */
  function loadState() {
    try {
      var s = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (s && typeof s === 'object') return { sets: s.sets || {}, attempts: s.attempts || {}, uploads: s.uploads || [], hiddenStarters: s.hiddenStarters || [], courseNames: s.courseNames || {} };
    } catch (e) { /* corrupted storage: start fresh */ }
    return { sets: {}, attempts: {}, uploads: [], hiddenStarters: [], courseNames: {} };
  }
  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* storage full/blocked */ }
  }
  var state = loadState();

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  /* Wire a listener only if the element exists, so an older cached page
     running newer code degrades instead of dying in init. */
  function on(id, ev, fn) {
    var n = $(id);
    if (n) n.addEventListener(ev, fn);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtDate(ts) {
    return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  /* ---------- screens ----------
     The phone back button only knows browser history, and the app used
     to never touch it — every screen was just a hidden div on one page,
     so Back exited the app. show() now records each real screen change
     in history: push for course/quiz/settings, replace for home (so the
     stack never grows on the way home) and for results (so Back from
     results goes to the course, never back into a submitted quiz).
     popstate (in init) walks the stack back. v28. */
  var screens = ['home', 'folders', 'course', 'quiz', 'results', 'settings', 'stats'];
  var currentCourse = null; // course open on the course screen, if any
  var homeQuery = '';
  var courseQuery = '';
  var addCourse = null; // course preselected when the add modal was opened
  var currentScreen = ''; // '' until the first show(), so it records home
  var SIDEBAR_KEY = 'testrecall.sidebarCollapsed';
  var sidebarCollapsed = false;
  try { sidebarCollapsed = localStorage.getItem(SIDEBAR_KEY) === '1'; } catch (e) {}
  function applySidebar() {
    /* The collapse only applies during a practice attempt; other
       screens always get their sidebar back. */
    var collapsed = sidebarCollapsed && currentScreen === 'quiz';
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    var btn = $('sidebar-toggle');
    if (btn) {
      btn.setAttribute('aria-expanded', String(!collapsed));
      btn.setAttribute('aria-label', collapsed ? 'Show sidebar' : 'Hide sidebar');
      btn.title = collapsed ? 'Show sidebar' : 'Hide sidebar';
    }
  }
  function show(name, nav) {
    if (name !== 'quiz' && currentScreen === 'quiz' && quiz && !quiz.submitted) {
      // Leaving a quiz: stop its timer and autosave, so it cannot time
      // out while on another screen. Returning restarts the timer from
      // startedAt, so a timed quiz keeps its real deadline.
      clearInterval(quiz.timerId);
      quiz.timerId = null;
      saveInProgress();
    }
    if (nav !== false && name !== currentScreen) {
      var state = { screen: name, course: name === 'course' ? currentCourse : null };
      try {
        if (name === 'home' || name === 'results') history.replaceState(state, '');
        else history.pushState(state, '');
      } catch (e) { /* history unavailable: screens still work, Back exits */ }
    }
    currentScreen = name;
    screens.forEach(function (s) { $('screen-' + s).classList.toggle('hidden', s !== name); });
    var fab = $('btn-add-fab');
    if (fab) fab.classList.toggle('hidden', name !== 'home');
    var nav = $('bottom-nav');
    if (nav) {
      /* On desktop the nav is the sidebar and stays during a quiz
         (CSS overrides .hidden there); on phones it hides as before. */
      nav.classList.toggle('hidden', name === 'quiz');
      var activeNav = name === 'course' ? 'folders'
        : (name === 'quiz' || name === 'results') ? 'home' : name;
      nav.querySelectorAll('.bottom-nav-item').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-nav') === activeNav);
      });
    }
    applySidebar();
    window.scrollTo(0, 0);
    if (name === 'quiz' && quiz && !quiz.submitted) startTimer();
  }

  /* ---------- sets ---------- */
  var builtinData = {}; // id -> questions array (fetched from data/*.json)

  async function loadBuiltin() {
    for (var i = 0; i < BUILTIN.length; i++) {
      var meta = BUILTIN[i];
      try {
        var res = await fetch(meta.file);
        var data = await res.json();
        builtinData[meta.id] = data.map(function (q) {
          return { n: q.n, q: q.q, options: q.options.slice(), answer: q.answer };
        });
      } catch (e) {
        console.warn('Could not load ' + meta.file, e);
      }
    }
  }

  function allSets() {
    var hidden = state.hiddenStarters || [];
    var list = BUILTIN.filter(function (meta) { return hidden.indexOf(meta.id) === -1; }).map(function (meta) {
      var ov = state.sets[meta.id];
      if (ov) {
        // An edited starter set: the stored copy overrides the baked-in
        // title and questions (the files in the repo stay untouched).
        return {
          id: meta.id, title: ov.title, desc: meta.desc, course: ov.course || meta.course,
          questions: ov.questions, builtin: true,
        };
      }
      return {
        id: meta.id, title: meta.title, desc: meta.desc, course: meta.course,
        questions: builtinData[meta.id] || null, builtin: true,
      };
    });
    Object.keys(state.sets).forEach(function (id) {
      if (BUILTIN.some(function (m) { return m.id === id; })) return; // builtin override, listed above
      var s = state.sets[id];
      list.push({ id: id, title: s.title, desc: s.questions.length + ' questions · added ' + fmtDate(s.createdAt), course: s.course || 'PHM 201', questions: s.questions, builtin: false, cloud: !!s.cloud });
    });
    return list;
  }
  function allCourses() {
    var list = COURSES.slice();
    Object.keys(state.courseNames || {}).forEach(function (c) {
      if (list.indexOf(c) === -1) list.push(c);
    });
    allSets().forEach(function (s) {
      if (s.course && list.indexOf(s.course) === -1) list.push(s.course);
    });
    return list;
  }
  /* Only courses with at least one set appear on home — empty folders
     stay hidden until a set is added to them. */
  function visibleCourses() {
    return allCourses().filter(function (c) { return courseSetCount(c) > 0; });
  }
  function courseSetCount(course) {
    return allSets().filter(function (s) { return s.course === course; }).length;
  }
  function courseStats(course) {
    var sets = allSets().filter(function (s) { return s.course === course && s.questions; });
    var qs = 0;
    sets.forEach(function (s) { qs += s.questions.length; });
    return { sets: sets.length, questions: qs };
  }
  function getSet(id) {
    var found = null;
    allSets().forEach(function (s) { if (s.id === id) found = s; });
    return found;
  }
  function attemptsFor(setId) { return state.attempts[setId] || []; }
  function lastAttempt(setId) {
    var atts = attemptsFor(setId);
    return atts.length ? atts[atts.length - 1] : null;
  }
  function bestScore(setId) {
    var best = null;
    attemptsFor(setId).forEach(function (a) {
      var pct = a.total ? Math.round((a.score / a.total) * 100) : 0;
      if (best === null || pct > best) best = pct;
    });
    return best;
  }

  /* ---------- day streak: submitting a quiz on a day counts ---------- */
  var STREAK_KEY = 'testrecall.streak';
  function loadStreak() {
    try {
      var s = JSON.parse(localStorage.getItem(STREAK_KEY) || 'null');
      if (s && typeof s.count === 'number') return s;
    } catch (e) {}
    return { lastDate: null, count: 0 };
  }
  function localDayString(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function recordStreak() {
    var s = loadStreak();
    var today = localDayString(new Date());
    if (s.lastDate === today) return s;
    var y = new Date(); y.setDate(y.getDate() - 1);
    s.count = (s.lastDate === localDayString(y)) ? s.count + 1 : 1;
    s.best = Math.max(s.best || 0, s.count);
    s.lastDate = today;
    try { localStorage.setItem(STREAK_KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }
  function renderStreak() {
    var s = loadStreak();
    var chip = $('streak-chip');
    if (chip) {
      if (s.count >= 1) {
        chip.classList.remove('hidden');
        $('streak-text').textContent = s.count + '-day streak';
      } else {
        chip.classList.add('hidden');
      }
    }
    /* Desktop sidebar streak card: real count, week dots lit for the
       days (Mon–Sun of this week) with a submitted attempt. */
    var num = $('sidebar-streak-num');
    if (num) num.textContent = s.count + (s.count === 1 ? ' day' : ' days');
    var dots = $('sidebar-week-dots');
    if (dots) {
      var daysWithAttempts = {};
      allAttempts().forEach(function (a) {
        if (a.date) daysWithAttempts[localDayString(new Date(a.date))] = true;
      });
      var monday = new Date();
      monday.setHours(0, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      Array.prototype.forEach.call(dots.children, function (dot, i) {
        var d = new Date(monday);
        d.setDate(monday.getDate() + i);
        dot.classList.toggle('on', !!daysWithAttempts[localDayString(d)]);
      });
    }
  }

  /* ---------- dashboard stats, from stored attempts ----------
     Attempts carry {date, score, total, seconds}. Anything with no
     data behind it renders as an empty state, never a made-up number. */
  function allAttempts() {
    var out = [];
    Object.keys(state.attempts || {}).forEach(function (setId) {
      (state.attempts[setId] || []).forEach(function (a) {
        out.push({ setId: setId, date: a.date || 0, score: a.score || 0, total: a.total || 0, seconds: a.seconds || 0 });
      });
    });
    out.sort(function (a, b) { return b.date - a.date; });
    return out;
  }
  function computeStats() {
    var atts = allAttempts();
    var weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    var wkScore = 0, wkTotal = 0, seconds = 0, seconds7d = 0, answered = 0;
    var scoreAll = 0, totalAll = 0;
    atts.forEach(function (a) {
      seconds += a.seconds;
      answered += a.total;
      scoreAll += a.score; totalAll += a.total;
      if (a.date >= weekAgo) { wkScore += a.score; wkTotal += a.total; seconds7d += a.seconds; }
    });
    var streakData = loadStreak();
    return {
      attempts: atts.length,
      last: atts.length ? atts[0] : null,
      accuracy7d: wkTotal ? Math.round((wkScore / wkTotal) * 100) : null,
      accuracyAll: totalAll ? Math.round((scoreAll / totalAll) * 100) : null,
      seconds: seconds,
      seconds7d: seconds7d,
      answered: answered,
      streak: streakData.count || 0,
      streakBest: Math.max(streakData.best || 0, streakData.count || 0),
    };
  }
  /* Minutes practised each day Mon–Sun of the current week, from the
     seconds stored on each attempt. */
  function weekPractice() {
    var monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    var days = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(monday);
      d.setDate(monday.getDate() + i);
      days.push({ label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i], key: localDayString(d), seconds: 0, today: localDayString(d) === localDayString(new Date()) });
    }
    allAttempts().forEach(function (a) {
      if (!a.date) return;
      var key = localDayString(new Date(a.date));
      days.forEach(function (d) { if (d.key === key) d.seconds += a.seconds; });
    });
    return days;
  }
  /* Overall accuracy per course, from every stored attempt whose set
     still exists (deleted sets have no course to file under). */
  function courseAccuracy() {
    var byCourse = {};
    allAttempts().forEach(function (a) {
      var set = getSet(a.setId);
      if (!set || !a.total) return;
      if (!byCourse[set.course]) byCourse[set.course] = { score: 0, total: 0 };
      byCourse[set.course].score += a.score;
      byCourse[set.course].total += a.total;
    });
    return Object.keys(byCourse).map(function (course) {
      return { course: course, pct: Math.round((byCourse[course].score / byCourse[course].total) * 100) };
    }).sort(function (a, b) { return b.pct - a.pct; });
  }
  function fmtPracticeTimeLong(sec) {
    if (!sec) return '0m';
    var h = Math.floor(sec / 3600);
    var m = Math.round((sec % 3600) / 60);
    if (m === 60) { h++; m = 0; }
    return h ? h + 'h ' + m + 'm' : m + 'm';
  }
  function relativeWhen(ts) {
    if (!ts) return 'Not attempted';
    var startOf = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diff = Math.round((startOf(new Date()) - startOf(new Date(ts))) / 86400000);
    if (diff <= 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return diff + ' days ago';
    if (diff < 14) return 'Last week';
    if (diff < 30) return Math.floor(diff / 7) + ' weeks ago';
    return fmtDate(ts);
  }
  function fmtPracticeTime(sec) {
    if (!sec) return '—';
    if (sec < 3600) return Math.max(1, Math.round(sec / 60)) + 'm';
    return (Math.round((sec / 3600) * 10) / 10) + 'h';
  }
  function miniRing(pct, label) {
    var r = 26, c = 2 * Math.PI * r;
    var off = pct == null ? c : c * (1 - pct / 100);
    return '<div class="mini-ring"><svg width="64" height="64" viewBox="0 0 64 64">' +
      '<circle class="ring-bg" cx="32" cy="32" r="' + r + '"></circle>' +
      '<circle class="ring-fg" cx="32" cy="32" r="' + r + '" style="stroke-dasharray:' + c + ';stroke-dashoffset:' + off + '"></circle>' +
      '</svg><div class="mini-ring-label">' + label + '</div></div>';
  }
  function bentoTile(cls, inner) {
    var t = el('div', 'bento-tile ' + (cls || ''));
    t.innerHTML = inner;
    return t;
  }
  function renderDashboard() {
    var box = $('home-dashboard');
    if (!box) return;
    box.innerHTML = '';
    var st = computeStats();
    var grid = el('div', 'bento-grid');
    // Continue hero: the set of the most recent attempt; before any
    // attempt, the first available set as a starting point.
    var heroSet = null, heroLabel = 'Start here';
    if (st.last) { heroSet = getSet(st.last.setId); heroLabel = 'Continue'; }
    if (!heroSet || !heroSet.questions) {
      heroSet = null;
      allSets().forEach(function (set) { if (!heroSet && set.questions) heroSet = set; });
      heroLabel = 'Start here';
    }
    if (heroSet) {
      var hero = el('div', 'bento-tile hero-tile');
      var heroText = el('div', 'hero-text');
      heroText.appendChild(el('div', 'tile-label hero-label', heroLabel));
      heroText.appendChild(el('div', 'hero-title', heroSet.title));
      heroText.appendChild(el('div', 'hero-sub', heroSet.course + ' · ' + heroSet.questions.length + ' questions'));
      /* Desktop hero progress, from the set's real last attempt. */
      var heroLast = lastAttempt(heroSet.id);
      var heroBest = bestScore(heroSet.id);
      var answeredLast = heroLast ? Math.min(heroLast.total, heroSet.questions.length) : 0;
      var progress = el('div', 'hero-progress desktop-only');
      var bar = el('div', 'hero-bar');
      var fill = el('i');
      fill.style.width = (heroSet.questions.length ? Math.round((answeredLast / heroSet.questions.length) * 100) : 0) + '%';
      bar.appendChild(fill);
      progress.appendChild(bar);
      progress.appendChild(el('p', null, heroLast
        ? answeredLast + ' of ' + heroSet.questions.length + ' answered last session · best score ' + heroBest + '%'
        : 'Not attempted yet — your best score will land here.'));
      heroText.appendChild(progress);
      hero.appendChild(heroText);
      var heroActions = el('div', 'hero-actions');
      var startBtn = el('button', 'hero-start');
      startBtn.innerHTML = '<svg class="desktop-only" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5l12 7-12 7z"/></svg>Start';
      startBtn.addEventListener('click', function () { askStart(heroSet.id, null); });
      heroActions.appendChild(startBtn);
      var browseBtn = el('button', 'hero-browse desktop-only', 'Browse all sets');
      browseBtn.addEventListener('click', function () { renderFolders(); show('folders'); });
      heroActions.appendChild(browseBtn);
      hero.appendChild(heroActions);
      grid.appendChild(hero);
    }
    grid.appendChild(bentoTile('', '<div class="tile-icon flame"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg></div>' +
      '<div class="tile-num">' + st.streak + '</div><div class="tile-label">Day streak</div>' +
      '<div class="tile-sub desktop-only">' + (st.streak ? 'Keep it burning' : 'Finish a set to start') + '</div>'));
    var lastPct = st.last && st.last.total ? Math.round((st.last.score / st.last.total) * 100) : null;
    var lastSet = st.last ? getSet(st.last.setId) : null;
    grid.appendChild(bentoTile('tile-row', miniRing(lastPct, lastPct == null ? '—' : lastPct + '%') +
      '<div><div class="tile-label">Last score</div><div class="tile-sub">' +
      (st.last ? esc(lastSet ? lastSet.title : 'Set') + '<span class="mobile-only"><br>' + st.last.score + ' / ' + st.last.total + '</span>' : 'No attempts yet') +
      '</div></div>'));
    grid.appendChild(bentoTile('', '<div class="tile-icon target desktop-only"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg></div>' +
      '<div class="tile-num">' + (st.accuracy7d == null ? '—' : st.accuracy7d + '%') +
      '</div><div class="tile-label">Accuracy</div><div class="tile-sub"><span class="mobile-only">last 7 days</span><span class="desktop-only">Last 7 days</span></div>'));
    grid.appendChild(bentoTile('', '<div class="tile-icon clock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>' +
      '<div class="tile-num"><span class="mobile-only">' + fmtPracticeTime(st.seconds) + '</span><span class="desktop-only">' + fmtPracticeTimeLong(st.seconds7d) + '</span></div><div class="tile-label">Practice time</div>' +
      '<div class="tile-sub desktop-only">This week</div>'));
    box.appendChild(grid);
  }
  /* One set row, shared by Recent sets (home) and All sets (folders):
     book thumb, title, course · questions · when, score pill, chevron.
     On phones the Start button stays; on desktop the row itself is
     the button, like the preview. */
  function setRowEl(set) {
    var last = lastAttempt(set.id);
    var pct = last && last.total ? Math.round((last.score / last.total) * 100) : null;
    var row = el('div', 'recent-card set-row');
    var thumb = el('div', 'set-thumb desktop-only');
    thumb.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4a2 2 0 0 1 2-2h12v18H7a2 2 0 0 0-2 2z"/><path d="M5 20a2 2 0 0 1 2-2h12"/></svg>';
    row.appendChild(thumb);
    var text = el('div', 'recent-text');
    text.appendChild(el('div', 'recent-title', set.title));
    var meta = el('div', 'tile-sub set-row-meta');
    meta.innerHTML = esc(set.course) + ' · ' + set.questions.length + ' questions' +
      '<span class="desktop-only"> · ' + esc(relativeWhen(last && last.date)) + '</span>';
    text.appendChild(meta);
    row.appendChild(text);
    var pill = el('span', 'pill score-pill ' + (pct == null ? 'score-none' : pct >= 80 ? 'score-good' : 'score-mid'));
    pill.innerHTML = pct == null
      ? '<span class="mobile-only">Not started</span><span class="desktop-only">New</span>'
      : pct + '%';
    row.appendChild(pill);
    var btn = el('button', 'recent-start', 'Start');
    btn.setAttribute('aria-label', 'Start ' + set.title);
    btn.addEventListener('click', function (ev) { ev.stopPropagation(); askStart(set.id, null); });
    row.appendChild(btn);
    var chev = el('span', 'set-row-chev desktop-only');
    chev.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
    row.appendChild(chev);
    row.addEventListener('click', function () { askStart(set.id, null); });
    return row;
  }
  function renderRecentSets() {
    var box = $('recent-sets');
    if (!box) return;
    box.innerHTML = '';
    var sets = allSets().filter(function (set) { return set.questions; });
    sets.sort(function (a, b) {
      var la = lastAttempt(a.id), lb = lastAttempt(b.id);
      return ((lb && lb.date) || 0) - ((la && la.date) || 0);
    });
    /* Five rows like the preview; phones show the first three. */
    sets.slice(0, 5).forEach(function (set) { box.appendChild(setRowEl(set)); });
    if (!sets.length) box.appendChild(el('p', 'sub', 'No sets yet — add one with the + button.'));
  }
  /* Folders screen: course cards in a wide grid + every set as a row,
     filtered by its own search box. */
  var foldersQuery = '';
  function renderFolders() {
    var gridBox = $('folders-grid');
    var listBox = $('all-sets-list');
    if (!gridBox || !listBox) return;
    var q = (foldersQuery || '').trim().toLowerCase();
    gridBox.innerHTML = '';
    var grid = el('div', 'bento-grid course-grid folders-wide');
    visibleCourses().filter(function (c) {
      return !q || c.toLowerCase().indexOf(q) !== -1 ||
        courseFullName(c).toLowerCase().indexOf(q) !== -1;
    }).forEach(function (c) { grid.appendChild(courseCard(c)); });
    gridBox.appendChild(grid);
    listBox.innerHTML = '';
    var sets = allSets().filter(function (set) {
      return set.questions && (!q || set.title.toLowerCase().indexOf(q) !== -1 ||
        set.course.toLowerCase().indexOf(q) !== -1);
    });
    sets.sort(function (a, b) {
      var la = lastAttempt(a.id), lb = lastAttempt(b.id);
      return ((lb && lb.date) || 0) - ((la && la.date) || 0);
    });
    if (!sets.length) {
      listBox.appendChild(el('p', 'sub empty-note', q
        ? 'No sets match "' + foldersQuery.trim() + '" yet.'
        : 'No sets yet — add one with the + button.'));
      return;
    }
    var card = el('div', 'all-sets-card');
    sets.forEach(function (set) { card.appendChild(setRowEl(set)); });
    listBox.appendChild(card);
  }
  function renderStats() {
    var box = $('stats-content');
    if (!box) return;
    box.innerHTML = '';
    var st = computeStats();
    var mobile = el('div', 'stats-mobile');
    var grid = el('div', 'bento-grid');
    grid.appendChild(bentoTile('', '<div class="tile-num">' + st.streak + '</div><div class="tile-label">DAY STREAK</div>'));
    grid.appendChild(bentoTile('', '<div class="tile-num">' + (st.accuracy7d == null ? '—' : st.accuracy7d + '%') + '</div><div class="tile-label">ACCURACY</div><div class="tile-sub">last 7 days</div>'));
    grid.appendChild(bentoTile('', '<div class="tile-num">' + st.attempts + '</div><div class="tile-label">SETS SUBMITTED</div>'));
    grid.appendChild(bentoTile('', '<div class="tile-num">' + st.answered + '</div><div class="tile-label">QUESTIONS ANSWERED</div>'));
    grid.appendChild(bentoTile('', '<div class="tile-num">' + fmtPracticeTime(st.seconds) + '</div><div class="tile-label">PRACTICE TIME</div>'));
    var lastPct = st.last && st.last.total ? Math.round((st.last.score / st.last.total) * 100) : null;
    grid.appendChild(bentoTile('', '<div class="tile-num">' + (lastPct == null ? '—' : lastPct + '%') + '</div><div class="tile-label">LAST SCORE</div>'));
    mobile.appendChild(grid);
    if (!st.attempts) {
      mobile.appendChild(el('p', 'sub stats-empty', 'No attempts yet — finish a set and your stats will gather here.'));
    }
    box.appendChild(mobile);
    box.appendChild(renderStatsDesktop(st));
  }
  /* Desktop stats, exactly as the preview: four tiles, weekly bar
     chart, accuracy by course, recent attempts — all from stored
     attempts, with honest empty states. */
  function renderStatsDesktop(st) {
    var wrap = el('div', 'stats-desktop desktop-only');
    var setsAttempted = Object.keys(state.attempts || {}).filter(function (id) {
      return (state.attempts[id] || []).length;
    }).length;
    var tiles = el('div', 'stats-tiles');
    tiles.appendChild(bentoTile('', '<div class="tile-num">' + st.answered.toLocaleString() + '</div><div class="tile-label">Questions answered</div><div class="tile-sub">Across ' + setsAttempted + (setsAttempted === 1 ? ' set' : ' sets') + '</div>'));
    tiles.appendChild(bentoTile('', '<div class="tile-num">' + (st.accuracyAll == null ? '—' : st.accuracyAll + '%') + '</div><div class="tile-label">Overall accuracy</div><div class="tile-sub">' + (st.accuracy7d == null ? 'No attempts this week' : st.accuracy7d + '% in the last 7 days') + '</div>'));
    tiles.appendChild(bentoTile('', '<div class="tile-num">' + st.streak + (st.streak === 1 ? ' day' : ' days') + '</div><div class="tile-label">Current streak</div><div class="tile-sub">Best: ' + st.streakBest + (st.streakBest === 1 ? ' day' : ' days') + '</div>'));
    tiles.appendChild(bentoTile('', '<div class="tile-num">' + fmtPracticeTimeLong(st.seconds) + '</div><div class="tile-label">Total practice</div><div class="tile-sub">All time</div>'));
    wrap.appendChild(tiles);

    var grid = el('div', 'stats-grid');
    var weekPanel = el('div', 'stats-panel');
    weekPanel.appendChild(el('h3', null, 'Practice this week'));
    weekPanel.appendChild(el('p', 'panel-sub', 'Minutes per day · today highlighted'));
    var days = weekPractice();
    var maxSec = Math.max.apply(null, days.map(function (d) { return d.seconds; }).concat([60]));
    var chart = el('div', 'week-chart');
    days.forEach(function (d) {
      var mins = Math.round(d.seconds / 60);
      var col = el('div', 'week-col');
      col.appendChild(el('div', 'week-min', mins + 'm'));
      var barEl = el('div', 'week-bar' + (d.today ? ' today' : ''));
      barEl.style.height = Math.max(8, Math.round((d.seconds / maxSec) * 118)) + 'px';
      barEl.title = d.label + ': ' + mins + ' minutes';
      col.appendChild(barEl);
      col.appendChild(el('div', 'week-day', d.label));
      chart.appendChild(col);
    });
    weekPanel.appendChild(chart);
    grid.appendChild(weekPanel);

    var coursePanel = el('div', 'stats-panel');
    coursePanel.appendChild(el('h3', null, 'Accuracy by course'));
    coursePanel.appendChild(el('p', 'panel-sub', "Where you're strongest — and where to push"));
    var acc = courseAccuracy();
    if (!acc.length) {
      coursePanel.appendChild(el('p', 'sub panel-empty', 'Finish a set and your course accuracy will show here.'));
    }
    acc.forEach(function (c) {
      var row = el('div', 'course-acc-row');
      var top = el('div', 'course-acc-top');
      var full = courseFullName(c.course);
      top.appendChild(el('span', null, c.course + (full ? ' · ' + full : '')));
      top.appendChild(el('span', 'course-acc-pct', c.pct + '%'));
      row.appendChild(top);
      var barWrap = el('div', 'acc-bar');
      var fill = el('i');
      fill.style.width = c.pct + '%';
      barWrap.appendChild(fill);
      row.appendChild(barWrap);
      coursePanel.appendChild(row);
    });
    grid.appendChild(coursePanel);
    wrap.appendChild(grid);

    var title = el('h2', 'section-title-desktop', 'Recent attempts');
    wrap.appendChild(title);
    var attemptsCard = el('div', 'all-sets-card attempts-card');
    var recent = allAttempts().slice(0, 4);
    if (!recent.length) {
      attemptsCard.appendChild(el('p', 'sub empty-note', 'No attempts yet — finish a set and it will land here.'));
    }
    recent.forEach(function (a) {
      var set = getSet(a.setId);
      var pct = a.total ? Math.round((a.score / a.total) * 100) : 0;
      var row = el('div', 'recent-card set-row attempt-row');
      var thumb = el('div', 'set-thumb');
      thumb.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4a2 2 0 0 1 2-2h12v18H7a2 2 0 0 0-2 2z"/><path d="M5 20a2 2 0 0 1 2-2h12"/></svg>';
      row.appendChild(thumb);
      var text = el('div', 'recent-text');
      text.appendChild(el('div', 'recent-title', set ? set.title : 'Deleted set'));
      text.appendChild(el('div', 'tile-sub set-row-meta',
        (set ? set.course + ' · ' : '') + a.total + ' questions · ' + relativeWhen(a.date)));
      row.appendChild(text);
      row.appendChild(el('span', 'pill score-pill ' + (pct >= 80 ? 'score-good' : 'score-mid'), pct + '%'));
      attemptsCard.appendChild(row);
    });
    wrap.appendChild(attemptsCard);
    return wrap;
  }

  /* ---------- missed questions, across a whole course ----------
     The pool is the missed questions of the most recent attempt of each
     set in scope — the same definition "Practise missed only" uses for
     one set (wrong or unanswered). Attempts recorded before this was
     added carry no per-question data, so they contribute nothing. */
  function missedPool(courseName) {
    var pool = [];
    allSets().forEach(function (set) {
      if (!set.questions) return;
      if (courseName && set.course !== courseName) return;
      var atts = attemptsFor(set.id);
      if (!atts.length) return;
      var last = atts[atts.length - 1];
      if (!last.missed || !last.missed.length) return;
      var byN = {};
      set.questions.forEach(function (q) { byN[q.n] = q; });
      last.missed.forEach(function (n) {
        var q = byN[n];
        if (q) pool.push({ n: q.n, q: q.q, options: q.options.slice(), answer: q.answer, setId: set.id });
      });
    });
    return pool;
  }
  function missedCount(courseName) { return missedPool(courseName).length; }

  /* ---------- theme: light-first, toggle saved in localStorage ---------- */
  var THEME_KEY = 'testrecall.theme';
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'dark' ? '#0D1526' : '#EAF1F9');
    var sl = $('settings-theme-label');
    if (sl) sl.textContent = t === 'dark' ? 'Light' : 'Dark';
    document.querySelectorAll('#appearance-seg button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-appearance') === t);
    });
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
  }
  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }

  /* ---------- auto-move: Instant marking only, on by default ---------- */
  var AUTO_MOVE_KEY = 'testrecall.autoMove';
  function autoMoveEnabled() {
    try { return localStorage.getItem(AUTO_MOVE_KEY) !== '0'; } catch (e) { return true; }
  }
  function applyAutoMoveToggle() {
    var btn = $('settings-automove');
    var label = $('settings-automove-label');
    var onState = autoMoveEnabled();
    if (label) label.textContent = onState ? 'On' : 'Off';
    if (btn) btn.setAttribute('aria-pressed', String(onState));
    var sw = $('settings-automove-switch');
    if (sw) sw.checked = onState;
  }
  /* Default quiz mode, pre-selected in the start modal. Instant
     marking is the default (approved desktop preview); the choice
     persists and applies on phone and desktop alike. */
  var DEFAULT_MODE_KEY = 'testrecall.defaultMode';
  function defaultMode() {
    try { return localStorage.getItem(DEFAULT_MODE_KEY) === 'exam' ? 'exam' : 'instant'; }
    catch (e) { return 'instant'; }
  }
  function applyDefaultModeSeg() {
    var mode = defaultMode();
    document.querySelectorAll('#default-mode-seg button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-default-mode') === mode);
    });
  }
  function toggleAutoMove() {
    try { localStorage.setItem(AUTO_MOVE_KEY, autoMoveEnabled() ? '0' : '1'); } catch (e) {}
    applyAutoMoveToggle();
  }

  /* ---------- What's New popup ---------- */
  var whatsNewDefersResume = false;
  function renderWhatsNew(entries) {
    var box = $('whatsnew-list');
    if (!box) return;
    box.innerHTML = '';
    entries.forEach(function (entry) {
      var block = el('div', 'whatsnew-entry');
      var head = el('div', 'whatsnew-head');
      head.appendChild(el('span', 'whatsnew-version', 'Version ' + entry.version));
      head.appendChild(el('span', 'whatsnew-date', entry.date));
      block.appendChild(head);
      var list = el('ul', 'whatsnew-changes');
      entry.changes.forEach(function (change) {
        list.appendChild(el('li', null, change));
      });
      block.appendChild(list);
      box.appendChild(block);
    });
  }
  function openWhatsNew(entries) {
    renderWhatsNew(entries);
    var modal = $('whatsnew-modal');
    if (!modal) return false;
    modal.classList.remove('hidden');
    var btn = $('whatsnew-gotit');
    if (btn) btn.focus();
    return true;
  }
  function closeWhatsNew() {
    var modal = $('whatsnew-modal');
    if (modal) modal.classList.add('hidden');
    try { localStorage.setItem(WHATS_NEW_KEY, APP_VERSION); } catch (e) {}
    if (whatsNewDefersResume) {
      whatsNewDefersResume = false;
      maybeShowResume();
    }
  }
  /* Returns true when the popup was shown, so the caller can hold the
     resume-quiz prompt until it is dismissed. Home screen only: this is
     called once from init, never during a quiz. */
  function maybeShowWhatsNew() {
    var lastSeen = null;
    try { lastSeen = localStorage.getItem(WHATS_NEW_KEY); } catch (e) {}
    if (lastSeen == null && !HAD_EXISTING_DATA) {
      /* First-ever install: seed silently, no popup. */
      try { localStorage.setItem(WHATS_NEW_KEY, APP_VERSION); } catch (e) {}
      return false;
    }
    var seen = parseInt(lastSeen, 10);
    if (isNaN(seen)) seen = 0; /* existing user from before this popup */
    var fresh = CHANGELOG.filter(function (entry) { return entry.version > seen; });
    if (!fresh.length) return false;
    whatsNewDefersResume = true;
    if (!openWhatsNew(fresh)) { whatsNewDefersResume = false; return false; }
    return true;
  }
  /* Settings → What's new reopens the latest entry any time. */
  function showLatestWhatsNew() {
    if (CHANGELOG.length) openWhatsNew([CHANGELOG[0]]);
  }

  /* ---------- offline toast ---------- */
  var toastTimer = null;
  function showToast(msg, sticky) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (!sticky) toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 3500);
  }

  /* ---------- generic confirm (submit, delete, leave) ---------- */
  var confirmCallback = null;
  function askConfirm(opts) {
    $('confirm-title').textContent = opts.title || 'Are you sure?';
    $('confirm-text').textContent = opts.text || '';
    $('confirm-cancel').textContent = opts.cancelLabel || 'Cancel';
    $('confirm-submit').textContent = opts.confirmLabel || 'Confirm';
    confirmCallback = opts.onConfirm || null;
    $('confirm-modal').classList.remove('hidden');
  }
  function closeConfirm() {
    $('confirm-modal').classList.add('hidden');
    confirmCallback = null;
  }

  /* ---------- install prompt ---------- */
  var INSTALL_KEY = 'testrecall.installDismissed';
  var deferredPrompt = null;
  var isInstalled = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  function installDismissed() {
    try { return localStorage.getItem(INSTALL_KEY) === '1'; } catch (e) { return false; }
  }
  function showInstallBanner() {
    if (isInstalled || installDismissed() || !deferredPrompt) return;
    var banner = $('install-banner');
    if (banner) banner.classList.remove('hidden');
    var fab = $('btn-add-fab');
    if (fab) fab.classList.add('fab-raised');
  }
  function hideInstallBanner() {
    var banner = $('install-banner');
    if (banner) banner.classList.add('hidden');
    var fab = $('btn-add-fab');
    if (fab) fab.classList.remove('fab-raised');
  }
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    deferredPrompt = ev;
    showInstallBanner();
  });
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    isInstalled = true;
    hideInstallBanner();
  });
  function promptInstall() {
    if (!deferredPrompt) return false;
    var p = deferredPrompt;
    deferredPrompt = null;
    hideInstallBanner();
    p.prompt();
    return true;
  }

  /* ---------- settings: uploaded PDFs, grouped by day ---------- */
  function dayLabel(ts) {
    var d = new Date(ts);
    var now = new Date();
    var startOf = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diff = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtClock(ts) {
    return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  /* ---------- My Cloud Sets (personal backend) ----------
     Visible but locked: everyone sees the section in Settings, only the
     PIN holder connects. Synced sets land in state.sets with cloud:true
     and their course field, so they file into course folders like any
     other set. Session token lives in localStorage (30 days). */
  var CLOUD_API = 'https://testrecall-api.monaplayzsbackup.workers.dev';
  var CLOUD_TOKEN_KEY = 'testrecall.cloudToken';
  function cloudToken() { try { return localStorage.getItem(CLOUD_TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setCloudStatus(msg) { var s = $('cloud-status'); if (s) s.textContent = msg; }
  function renderCloud() {
    var connected = !!cloudToken();
    var badge = $('cloud-badge');
    if (badge) badge.textContent = connected ? 'CONNECTED' : 'LOCKED';
    var cr = $('cloud-connect-row'); if (cr) cr.classList.toggle('hidden', connected);
    var sr = $('cloud-sync-row'); if (sr) sr.classList.toggle('hidden', !connected);
    if (connected) {
      var n = Object.keys(state.sets).filter(function (id) { return state.sets[id] && state.sets[id].cloud; }).length;
      setCloudStatus('Connected. ' + n + ' cloud set' + (n === 1 ? '' : 's') + ' synced into your course folders.');
    } else {
      setCloudStatus('Locked. Connect with your PIN to sync sets sent to your account into their course folders.');
    }
  }
  function cloudFetch(path) {
    return fetch(CLOUD_API + path, { headers: { 'Authorization': 'Bearer ' + cloudToken() } })
      .then(function (r) {
        if (r.status === 401) { try { localStorage.removeItem(CLOUD_TOKEN_KEY); } catch (e) {} renderCloud(); throw new Error('Session expired — connect with your PIN again.'); }
        if (!r.ok) throw new Error('Sync failed (' + r.status + ').');
        return r.json();
      });
  }
  function syncCloudSets() {
    if (!cloudToken()) return Promise.resolve(0);
    setCloudStatus('Syncing your cloud sets…');
    return cloudFetch('/sets').then(function (data) {
      var metas = data.sets || [];
      return Promise.all(metas.map(function (m) { return cloudFetch('/sets/' + encodeURIComponent(m.id)); }))
        .then(function (full) {
          full.forEach(function (s) {
            state.sets[s.id] = { title: s.title, course: s.course || 'PHM 201', questions: s.questions, createdAt: s.createdAt, cloud: true };
          });
          saveState(); renderCloud(); renderHome();
          if (currentCourse) renderCourse(currentCourse);
          return full.length;
        });
    }).catch(function (err) { setCloudStatus(err.message || 'Sync failed — check your connection.'); return 0; });
  }
  function connectCloud() {
    var input = $('cloud-pin');
    var pin = input ? input.value.trim() : '';
    if (!pin) { setCloudStatus('Enter your PIN first.'); return; }
    setCloudStatus('Connecting…');
    fetch(CLOUD_API + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pin }),
    }).then(function (r) {
      if (r.status === 401) throw new Error('Wrong PIN — try again.');
      if (!r.ok) throw new Error('Connect failed (' + r.status + ').');
      return r.json();
    }).then(function (data) {
      try { localStorage.setItem(CLOUD_TOKEN_KEY, data.token); } catch (e) {}
      if (input) input.value = '';
      renderCloud();
      return syncCloudSets();
    }).then(function (n) {
      if (n) showToast(n + ' cloud set' + (n === 1 ? '' : 's') + ' synced', false);
    }).catch(function (err) { setCloudStatus(err.message || 'Connect failed — check your connection.'); });
  }
  function disconnectCloud() {
    try { localStorage.removeItem(CLOUD_TOKEN_KEY); } catch (e) {}
    renderCloud();
  }

  function renderSettings() {
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
    applyAutoMoveToggle();
    applyDefaultModeSeg();
    renderCloud();
    /* Desktop inline What's new: the latest changelog entry as
       preview-style news items (the modal still opens from the row). */
    var inline = $('whatsnew-inline');
    if (inline && CHANGELOG.length) {
      var latest = CHANGELOG[0];
      var sub = $('whatsnew-inline-sub');
      if (sub) sub.textContent = 'Version ' + latest.version + ' · ' + latest.date;
      inline.innerHTML = '';
      latest.changes.forEach(function (change) {
        var item = el('div', 'news-item');
        var dot = el('div', 'news-dot');
        dot.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M9 21h6M12 17v4"/></svg>';
        item.appendChild(dot);
        var text = el('div');
        text.appendChild(el('div', 'settings-desc news-text', change));
        item.appendChild(text);
        inline.appendChild(item);
      });
    }
    var restore = $('restore-starters-card');
    if (restore) restore.classList.toggle('hidden', !(state.hiddenStarters && state.hiddenStarters.length));
    var list = $('uploads-list');
    if (!list) return;
    list.innerHTML = '';
    var uploads = state.uploads || [];
    if (!uploads.length) {
      list.appendChild(el('p', 'uploads-empty', 'No PDFs uploaded yet — files you upload will appear here, grouped by day.'));
      return;
    }
    var lastDay = null;
    uploads.forEach(function (u) {
      var day = dayLabel(u.at);
      if (day !== lastDay) {
        list.appendChild(el('div', 'upload-day', day));
        lastDay = day;
      }
      var row = el('div', 'upload-item');
      var name = el('div', 'upload-name', u.name);
      var stem = (u.name || '').replace(/\.pdf$/i, '');
      if (u.title && u.title !== stem) name.appendChild(el('span', 'upload-set', '→ ' + u.title));
      row.appendChild(name);
      row.appendChild(el('div', 'upload-time', fmtClock(u.at)));
      list.appendChild(row);
    });
  }

  /* ---------- home: course folders, search, missed review ---------- */
  function missedCardEl(courseName) {
    var count = missedCount(courseName);
    var dismissed = loadMissedDismissed();
    var key = courseName || 'all';
    // Dismissed at this exact count: stay hidden until a quiz changes it.
    if (dismissed[key] != null && dismissed[key] === count) return el('div');
    var card = el('div', 'missed-hero');
    var head = el('div', 'missed-hero-head');
    head.appendChild(el('div', 'set-title', 'Review everything I missed'));
    var x = el('button', 'missed-dismiss', '✕');
    x.setAttribute('aria-label', 'Dismiss');
    x.title = 'Dismiss';
    x.addEventListener('click', function () {
      dismissMissedCard(courseName);
      refreshMissedCards();
    });
    head.appendChild(x);
    card.appendChild(head);
    if (count > 0) {
      card.appendChild(el('div', 'missed-hero-sub', count + ' missed question' + (count === 1 ? '' : 's') +
        (courseName ? ' in ' + courseName : ' across your courses') + ', shuffled into one session.'));
      var btn = el('button', 'missed-hero-btn', 'Start missed review');
      btn.addEventListener('click', function () { askStartMissed(courseName); });
      card.appendChild(btn);
    } else {
      card.appendChild(el('div', 'missed-hero-sub', 'No missed questions yet — finish a quiz and the ones you miss will gather here.'));
    }
    return card;
  }

  function setCard(set, showCourse) {
    var card = el('div', 'set-card');
    var head = el('div', 'set-head');
    head.appendChild(el('div', 'set-title', set.title));
    var actions = el('div', 'set-actions');
    var edit = el('button', 'set-icon-btn set-edit');
    edit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>';
    edit.title = 'Edit this set';
    edit.setAttribute('aria-label', 'Edit ' + set.title);
    edit.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openEditModal(set);
    });
    actions.appendChild(edit);
    var del = el('button', 'set-icon-btn set-del');
    del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
    del.title = 'Delete this set';
    del.setAttribute('aria-label', 'Delete ' + set.title);
    del.addEventListener('click', function (ev) {
      ev.stopPropagation();
      askConfirm({
        title: 'Delete this set?',
        text: 'Delete "' + set.title + '"? Your scores for it go too.',
        cancelLabel: 'Keep it',
        confirmLabel: 'Delete',
        onConfirm: function () { deleteSet(set.id); },
      });
    });
    actions.appendChild(del);
    head.appendChild(actions);
    card.appendChild(head);
    // Subtitle: just the question count, like the preview.
    card.appendChild(el('div', 'set-desc', set.questions ? set.questions.length + ' questions' : set.desc));
    var stats = el('div', 'set-stats');
    if (showCourse) stats.appendChild(el('span', 'pill', set.course));
    if (set.builtin) stats.appendChild(el('span', 'pill starter', 'STARTER SET'));
    if (set.cloud) stats.appendChild(el('span', 'pill cloud', 'CLOUD'));
    if (stats.children.length) card.appendChild(stats);
    if (set.questions) {
      // Progress bar filled to the last score, like the preview —
      // empty when the set has not been attempted yet.
      var last = lastAttempt(set.id);
      var lastPct = last && last.total ? Math.round((last.score / last.total) * 100) : 0;
      var bar = el('div', 'set-progress');
      var fill = el('div', 'set-progress-fill');
      fill.style.width = lastPct + '%';
      bar.appendChild(fill);
      card.appendChild(bar);
      var scoreRow = el('div', 'set-stats set-score');
      if (last) {
        scoreRow.appendChild(el('span', 'pill', 'LAST SCORE ' + lastPct + '%'));
        scoreRow.appendChild(el('span', 'pill', last.score + '/' + last.total));
      } else {
        scoreRow.appendChild(el('span', 'pill', 'NOT ATTEMPTED YET'));
      }
      card.appendChild(scoreRow);
    } else {
      var warnRow = el('div', 'set-stats');
      warnRow.appendChild(el('span', 'pill warn', 'Could not load — check connection, then reopen'));
      card.appendChild(warnRow);
    }
    var btn = el('button', 'btn primary', set.questions ? 'Start practice' : 'Retry loading');
    btn.addEventListener('click', function () {
      if (!set.questions) {
        loadBuiltin().then(function () { renderHome(); if (currentCourse) renderCourse(currentCourse); });
        return;
      }
      askStart(set.id, null);
    });
    card.appendChild(btn);
    return card;
  }

  /* Coverage = questions in the last attempt of each set in the
     course, over the course's total questions. */
  function courseCoverage(course) {
    var total = 0, covered = 0;
    allSets().forEach(function (set) {
      if (set.course !== course || !set.questions) return;
      total += set.questions.length;
      var last = lastAttempt(set.id);
      if (last) covered += Math.min(last.total, set.questions.length);
    });
    return total ? Math.round((covered / total) * 100) : 0;
  }
  function courseCard(course) {
    var st = courseStats(course);
    var full = courseFullName(course);
    var card = el('div', 'set-card course-card bento-course');
    var top = el('div', 'course-card-top');
    var icon = el('div', 'course-icon');
    icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    top.appendChild(icon);
    top.appendChild(el('span', 'set-count desktop-only', st.sets + (st.sets === 1 ? ' set' : ' sets')));
    card.appendChild(top);
    var text = el('div', 'course-text');
    text.appendChild(el('div', 'set-title', course));
    var desc = el('div', 'set-desc');
    desc.innerHTML = '<span class="mobile-only">' + esc(st.sets + (st.sets === 1 ? ' set' : ' sets') + (full ? ' · ' + full : '')) + '</span>' +
      '<span class="desktop-only">' + esc(full || course) + '</span>';
    text.appendChild(desc);
    card.appendChild(text);
    var coverage = courseCoverage(course);
    var barWrap = el('div', 'course-bar desktop-only');
    var fill = el('i');
    fill.style.width = coverage + '%';
    barWrap.appendChild(fill);
    card.appendChild(barWrap);
    card.appendChild(el('div', 'course-meta desktop-only',
      st.questions + ' questions · ' + coverage + '% covered'));
    card.appendChild(el('span', 'course-chev', '›'));
    card.addEventListener('click', function () { openCourse(course); });
    return card;
  }

  function deleteSet(id) {
    var set = getSet(id);
    if (!set) return;
    if (set.builtin) {
      // Baked-in sets only hide on this device; the files stay in the repo.
      state.hiddenStarters = state.hiddenStarters || [];
      if (state.hiddenStarters.indexOf(id) === -1) state.hiddenStarters.push(id);
    } else {
      delete state.sets[id];
    }
    delete state.attempts[id];
    saveState();
    renderHome();
    renderFolders();
    if (currentCourse) renderCourse(currentCourse);
  }

  function renderHome() {
    renderStreak();
    renderDashboard();
    renderRecentSets();
    var missedBox = $('missed-card-home');
    if (missedBox) {
      missedBox.innerHTML = '';
      missedBox.appendChild(missedCardEl(null));
    }
    renderHomeList();
  }
  function renderHomeList() {
    var list = $('set-list');
    if (!list) return;
    list.innerHTML = '';
    var label = $('courses-label');
    var q = (homeQuery || '').trim().toLowerCase();
    var homeScreen = $('screen-home');
    if (homeScreen) homeScreen.classList.toggle('searching', !!q);
    var dash = $('home-dashboard');
    if (dash) dash.classList.toggle('hidden', !!q);
    var recent = $('recent-sets-wrap');
    if (recent) recent.classList.toggle('hidden', !!q);
    if (q) {
      if (label) label.classList.add('hidden');
      var matches = allSets().filter(function (s) { return s.title.toLowerCase().indexOf(q) !== -1; });
      if (!matches.length) {
        list.appendChild(el('p', 'sub', 'No sets match "' + homeQuery.trim() + '".'));
        return;
      }
      matches.forEach(function (s) { list.appendChild(setCard(s, true)); });
    } else {
      var courses = visibleCourses();
      if (label) label.classList.toggle('hidden', courses.length === 0);
      if (!courses.length) {
        list.appendChild(el('p', 'sub', 'No courses yet — tap + above to add a course, or add a set with the + button below.'));
        return;
      }
      var grid = el('div', 'bento-grid course-grid');
      courses.forEach(function (c) { grid.appendChild(courseCard(c)); });
      list.appendChild(grid);
    }
  }

  function openCourse(course) {
    currentCourse = course;
    courseQuery = '';
    var input = $('course-search');
    if (input) input.value = '';
    renderCourse(course);
    show('course');
  }
  function renderCourse(course) {
    currentCourse = course;
    var st = courseStats(course);
    var full = courseFullName(course);
    $('course-title').textContent = course;
    $('course-sub').textContent = (full ? full + ' · ' : '') + st.sets + (st.sets === 1 ? ' set' : ' sets');
    var missedBox = $('missed-card-course');
    if (missedBox) {
      missedBox.innerHTML = '';
      missedBox.appendChild(missedCardEl(course));
    }
    renderCourseList();
  }
  function renderCourseList() {
    var list = $('course-set-list');
    if (!list || !currentCourse) return;
    list.innerHTML = '';
    var q = (courseQuery || '').trim().toLowerCase();
    var sets = allSets().filter(function (s) { return s.course === currentCourse; });
    if (q) sets = sets.filter(function (s) { return s.title.toLowerCase().indexOf(q) !== -1; });
    if (!sets.length) {
      list.appendChild(el('p', 'sub', q ? 'No sets in ' + currentCourse + ' match "' + courseQuery.trim() + '".' : 'No sets in this course yet — upload one below.'));
      return;
    }
    sets.forEach(function (s) { list.appendChild(setCard(s, false)); });
  }

  /* ---------- add a course: + button, top right of home ---------- */
  function openCourseModal() {
    $('course-code').value = '';
    $('course-name').value = '';
    $('course-error').classList.add('hidden');
    $('course-modal').classList.remove('hidden');
  }
  function closeCourseModal() {
    $('course-modal').classList.add('hidden');
  }
  function saveCourse() {
    var code = $('course-code').value.trim();
    if (!code) {
      $('course-error').classList.remove('hidden');
      return;
    }
    var name = $('course-name').value.trim();
    state.courseNames = state.courseNames || {};
    state.courseNames[code] = name;
    saveState();
    closeCourseModal();
    renderHome();
    showToast('Course added — upload a set to see it on home.', false);
  }

  /* ---------- missed-review card dismissal ----------
     A dismiss is "not now", not permanent: the card is hidden only while
     the missed count for that scope (home = all courses, or one course)
     is unchanged. A quiz that changes the count brings it back. */
  var MISSED_DISMISS_KEY = 'testrecall.missedDismissed';
  function loadMissedDismissed() {
    try {
      var d = JSON.parse(localStorage.getItem(MISSED_DISMISS_KEY) || 'null');
      if (d && typeof d === 'object') return d;
    } catch (e) {}
    return {};
  }
  function dismissMissedCard(courseName) {
    var d = loadMissedDismissed();
    d[courseName || 'all'] = missedCount(courseName);
    try { localStorage.setItem(MISSED_DISMISS_KEY, JSON.stringify(d)); } catch (e) {}
  }
  function refreshMissedCards() {
    renderHome();
    if (currentCourse) renderCourse(currentCourse);
  }

  /* ---------- quiz ---------- */
  var quiz = null; // {setId, title, items, pos, picked{}, flagged:Set, startedAt, timerId, mode, isMissedReview, saveAttempt}

  function startQuiz(opts) {
    cancelAutoMove();
    // opts: {setId, subset, timeLimit, mode, isMissedReview, title}
    var set = opts.isMissedReview ? null : getSet(opts.setId);
    if (!opts.isMissedReview && (!set || !set.questions)) return;
    var pool = opts.subset || (set && set.questions);
    if (!pool || !pool.length) return;
    var items = shuffle(pool.slice()).map(function (q) {
      var opts2 = shuffle(q.options.map(function (text, i) {
        return { text: text, letter: 'ABCD'[i] };
      }));
      return { n: q.n, q: q.q, options: opts2, answer: q.answer, setId: q.setId || (set && set.id) };
    });
    quiz = {
      setId: opts.setId || null, title: opts.title || (set && set.title), items: items, pos: 0,
      picked: {}, flagged: {}, startedAt: Date.now(), elapsed: 0, timerId: null,
      timeLimit: opts.timeLimit || null, mode: opts.mode || 'exam',
      isMissedReview: !!opts.isMissedReview, saveAttempt: !opts.isMissedReview, submitted: false,
    };
    $('quiz-title').textContent = quiz.title;
    renderQuizHead();
    startTimer();
    renderQuestion();
    show('quiz');
  }
  function renderQuizHead() {
    var meta = $('quiz-head-meta');
    if (meta) {
      var set = quiz.setId ? getSet(quiz.setId) : null;
      meta.textContent = (set ? set.course + ' · ' : '') + quiz.items.length + ' questions';
    }
    var pill = $('quiz-mode-pill');
    if (pill) pill.textContent = quiz.mode === 'instant' ? 'Instant marking' : 'Exam simulation';
  }

  /* One timer for a fresh quiz and a resumed one: elapsed is always
     recomputed from startedAt, so a resumed session keeps its real
     elapsed time and a timed one keeps its original deadline. */
  function paintTimer() {
    var timerEl = $('quiz-timer');
    var desktopEl = $('quiz-timer-desktop');
    var chip = $('quiz-timer-chip');
    var text, low = false;
    if (quiz.timeLimit) {
      var left = quiz.timeLimit - quiz.elapsed;
      text = fmtTime(Math.max(0, left));
      low = left <= 60;
    } else {
      text = fmtTime(quiz.elapsed);
    }
    if (timerEl) { timerEl.textContent = text; timerEl.classList.toggle('timer-low', low); }
    if (desktopEl) desktopEl.textContent = text;
    if (chip) chip.classList.toggle('timer-low', low);
  }
  function startTimer() {
    quiz.elapsed = Math.floor((Date.now() - quiz.startedAt) / 1000);
    paintTimer();
    if (quiz.timerId) clearInterval(quiz.timerId);
    quiz.timerId = setInterval(function () {
      quiz.elapsed = Math.floor((Date.now() - quiz.startedAt) / 1000);
      paintTimer();
      if (quiz.timeLimit && quiz.timeLimit - quiz.elapsed <= 0) endOnTimeout();
    }, 1000);
  }

  function endOnTimeout() {
    if (!quiz) return;
    cancelAutoMove();
    clearInterval(quiz.timerId);
    $('grid-backdrop').classList.add('hidden');
    $('confirm-modal').classList.add('hidden');
    submitQuiz();
    showToast("Time's up — your answers were submitted.", false);
  }

  /* ---------- resume an interrupted quiz ----------
     The quiz used to live only in the page's memory, so when Android
     reloaded the page mid-quiz the session was gone. The in-progress
     quiz is now autosaved to localStorage on every change (and on
     pagehide), including the shuffled question/option order, so a
     resume rebuilds the exact same session. */
  var IN_PROGRESS_KEY = 'testrecall.inProgress';
  var pendingResume = null; // saved session shown in the resume modal
  function saveInProgress() {
    if (!quiz || quiz.submitted) return;
    try {
      localStorage.setItem(IN_PROGRESS_KEY, JSON.stringify({
        setId: quiz.setId, title: quiz.title, items: quiz.items, pos: quiz.pos,
        picked: quiz.picked, flagged: quiz.flagged, startedAt: quiz.startedAt,
        timeLimit: quiz.timeLimit,
        deadline: quiz.timeLimit ? quiz.startedAt + quiz.timeLimit * 1000 : null,
        mode: quiz.mode, isMissedReview: quiz.isMissedReview, saveAttempt: quiz.saveAttempt,
      }));
    } catch (e) { /* storage full/blocked: resume just won't be offered */ }
  }
  function clearInProgress() {
    try { localStorage.removeItem(IN_PROGRESS_KEY); } catch (e) {}
  }
  function loadInProgress() {
    try {
      var s = JSON.parse(localStorage.getItem(IN_PROGRESS_KEY) || 'null');
      if (s && s.items && s.items.length) return s;
    } catch (e) {}
    return null;
  }
  function buildQuizFromSaved(saved) {
    cancelAutoMove();
    if (quiz && quiz.timerId) clearInterval(quiz.timerId);
    quiz = {
      setId: saved.setId, title: saved.title, items: saved.items, pos: saved.pos,
      picked: saved.picked || {}, flagged: saved.flagged || {},
      startedAt: saved.startedAt, elapsed: 0, timerId: null,
      timeLimit: saved.timeLimit || null, mode: saved.mode || 'exam',
      isMissedReview: !!saved.isMissedReview,
      saveAttempt: saved.saveAttempt !== false, submitted: false,
    };
    $('quiz-title').textContent = quiz.title;
    renderQuizHead();
  }
  function resumeQuiz(saved) {
    // Guard against the deadline passing between the modal and the tap.
    if (saved.timeLimit && saved.deadline && Date.now() >= saved.deadline) {
      buildQuizFromSaved(saved);
      endOnTimeout();
      return;
    }
    buildQuizFromSaved(saved);
    startTimer();
    renderQuestion();
    show('quiz');
  }
  function showResumeModal(saved) {
    $('resume-set').textContent = saved.title;
    var bits = ['Question ' + (saved.pos + 1) + ' of ' + saved.items.length,
      saved.mode === 'instant' ? 'Instant marking' : 'Exam simulation'];
    if (saved.timeLimit && saved.deadline) {
      var left = Math.max(0, Math.round((saved.deadline - Date.now()) / 1000));
      bits.push(fmtTime(left) + ' remaining');
    }
    $('resume-detail').textContent = bits.join(' · ');
    pendingResume = saved;
    $('resume-modal').classList.remove('hidden');
  }
  function closeResumeModal() {
    $('resume-modal').classList.add('hidden');
    pendingResume = null;
  }
  function maybeShowResume() {
    var saved = loadInProgress();
    if (!saved) return;
    if (!saved.isMissedReview && !getSet(saved.setId)) {
      // The set was deleted meanwhile: drop the session quietly.
      clearInProgress();
      return;
    }
    if (saved.timeLimit && saved.deadline && Date.now() >= saved.deadline) {
      // Ran out of time while away: submit through the timeout path.
      buildQuizFromSaved(saved);
      endOnTimeout();
      return;
    }
    showResumeModal(saved);
  }

  /* ---------- start choice: mode + timer, one popup before each session ---------- */
  var pendingQuiz = null; // {setId, subset, title, meta, isMissedReview} waiting for the start choice
  var pendingMode = 'instant';
  function askStart(setId, subset) {
    var set = getSet(setId);
    if (!set) return;
    var count = subset ? subset.length : (set.questions ? set.questions.length : 0);
    pendingQuiz = {
      setId: setId, subset: subset || null, title: set.title, isMissedReview: false,
      meta: set.course + ' · ' + count + ' questions',
    };
    openStartModal();
  }
  function askStartMissed(courseName) {
    var pool = missedPool(courseName);
    if (!pool.length) return;
    pendingQuiz = {
      setId: null, subset: pool,
      title: courseName ? 'Missed questions — ' + courseName : 'Missed questions — all courses',
      meta: pool.length + ' missed questions, shuffled',
      isMissedReview: true,
    };
    openStartModal();
  }
  function setMode(mode) {
    pendingMode = mode;
    $('mode-exam').classList.toggle('selected', mode === 'exam');
    $('mode-instant').classList.toggle('selected', mode === 'instant');
    $('mode-exam').setAttribute('aria-pressed', String(mode === 'exam'));
    $('mode-instant').setAttribute('aria-pressed', String(mode === 'instant'));
  }
  function setUntimed(active) {
    var chip = $('start-untimed');
    if (chip) chip.classList.toggle('active', !!active);
    if (active) markTimerChip(null);
  }
  function markTimerChip(mins) {
    document.querySelectorAll('#timer-chips .timer-chip').forEach(function (c) {
      c.classList.toggle('active', mins != null && c.getAttribute('data-mins') === String(mins));
    });
  }
  function openStartModal() {
    /* Title is the set name, meta underneath — like the preview.
       On phones the same reads fine in place of the old heading. */
    $('start-modal-title').textContent = pendingQuiz.title;
    $('start-modal-set').textContent = pendingQuiz.meta || '';
    $('start-minutes').value = '';
    $('start-error').classList.add('hidden');
    setMode(defaultMode());
    setUntimed(true);
    $('start-modal').classList.remove('hidden');
  }
  function closeStartModal() {
    $('start-modal').classList.add('hidden');
    pendingQuiz = null;
  }

  /* ---------- how to use guide ---------- */
  function openGuideModal() { $('guide-modal').classList.remove('hidden'); }
  function closeGuideModal() { $('guide-modal').classList.add('hidden'); }
  function copyGuidePrompt() {
    var text = $('guide-prompt').textContent;
    function done() { showToast('Prompt copied', false); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  function answeredCount() { return Object.keys(quiz.picked).length; }

  /* Auto-move timer lives on the quiz object so a new/resumed session
     never inherits a pending move. Any manual navigation, flagging,
     exit or submit cancels it; the callback also re-checks that the
     same quiz is still on the same question before moving. */
  function cancelAutoMove() {
    if (quiz && quiz.autoMoveTimer) {
      clearTimeout(quiz.autoMoveTimer);
      quiz.autoMoveTimer = null;
    }
  }
  function scheduleAutoMove(fromPos) {
    cancelAutoMove();
    var ref = quiz;
    ref.autoMoveTimer = setTimeout(function () {
      ref.autoMoveTimer = null;
      if (quiz !== ref || ref.submitted || ref.pos !== fromPos) return;
      if (ref.pos < ref.items.length - 1) {
        ref.pos++;
        renderQuestion();
      } else {
        submitQuiz();
      }
    }, 400);
  }

  /* Keyboard flow: A-D stages a provisional pick (pendingPick) without
     marking it; Enter/Space locks it in. Mouse/touch taps keep the
     old behaviour and mark immediately in Instant marking. */
  var pendingPick = null;
  function quizNext() {
    cancelAutoMove();
    pendingPick = null;
    if (quiz.pos < quiz.items.length - 1) { quiz.pos++; renderQuestion(); }
    else askSubmit();
  }
  function lockInPending() {
    var item = quiz.items[quiz.pos];
    var pickedIdx = quiz.picked[quiz.pos];
    var marked = quiz.mode === 'instant' && pickedIdx != null;
    if (marked) { quizNext(); return; }
    if (quiz.mode === 'exam') { quizNext(); return; }
    if (pendingPick == null) {
      showToast('Pick an option first — A, B, C or D.', false);
      return;
    }
    var i = pendingPick;
    pendingPick = null;
    quiz.picked[quiz.pos] = i;
    renderQuestion();
    if (autoMoveEnabled() && item.options[i].letter === item.answer) {
      scheduleAutoMove(quiz.pos);
    }
  }
  function renderQuestion() {
    var item = quiz.items[quiz.pos];
    $('quiz-qnum').textContent = 'Question ' + (quiz.pos + 1) + ' of ' + quiz.items.length;
    var gl = $('quiz-grid-label');
    if (gl) gl.textContent = (quiz.pos + 1) + '/' + quiz.items.length;
    var flaggedCount = Object.keys(quiz.flagged).filter(function (k) { return quiz.flagged[k]; }).length;
    var an = $('quiz-answered');
    if (an) an.textContent = answeredCount() + ' answered · ' + flaggedCount + ' flagged';
    var ringFg = $('quiz-progress');
    if (ringFg) {
      var CIRC = 2 * Math.PI * 26;
      ringFg.style.strokeDasharray = CIRC;
      ringFg.style.strokeDashoffset = CIRC * (1 - answeredCount() / quiz.items.length);
    }
    var ringLabel = $('quiz-ring-label');
    if (ringLabel) ringLabel.textContent = quiz.pos + 1;
    var ringLabelDesktop = $('quiz-ring-label-desktop');
    if (ringLabelDesktop) ringLabelDesktop.textContent = answeredCount() + '/' + quiz.items.length;
    var eyebrow = $('quiz-eyebrow');
    if (eyebrow) {
      eyebrow.textContent = 'Question ' + (quiz.pos + 1) + ' of ' + quiz.items.length +
        (quiz.flagged[quiz.pos] ? ' · Flagged' : '');
    }
    var ringTitle = $('quiz-ring-title');
    if (ringTitle) ringTitle.textContent = quiz.title;
    var ringSub = $('quiz-ring-sub');
    if (ringSub) ringSub.innerHTML = '<span class="mobile-only">Question ' + (quiz.pos + 1) + ' of ' + quiz.items.length + '</span>' +
      '<span class="desktop-only">' + answeredCount() + ' answered · ' + flaggedCount + ' flagged</span>';
    $('quiz-qtext').textContent = item.q;
    var flagBtn = $('quiz-flag');
    var isFlagged = !!quiz.flagged[quiz.pos];
    flagBtn.classList.toggle('active', isFlagged);
    flagBtn.setAttribute('aria-label', isFlagged ? 'Flagged — tap to unflag' : 'Flag for later');
    flagBtn.setAttribute('title', isFlagged ? 'Flagged — tap to unflag' : 'Flag for later');
    var flagDesktop = $('quiz-flag-desktop');
    if (flagDesktop) {
      flagDesktop.classList.toggle('flagged', isFlagged);
      flagDesktop.setAttribute('aria-pressed', String(isFlagged));
      var flagLabel = $('quiz-flag-desktop-label');
      if (flagLabel) flagLabel.textContent = isFlagged ? 'Flagged — tap to unflag' : 'Flag this question';
    }

    var box = $('quiz-options');
    box.innerHTML = '';
    var pickedIdx = quiz.picked[quiz.pos];
    var marked = quiz.mode === 'instant' && pickedIdx != null;
    item.options.forEach(function (opt, i) {
      var b = el('button', 'option');
      var isPicked = pickedIdx === i;
      var isCorrectOpt = opt.letter === item.answer;
      if (marked) {
        if (isCorrectOpt) b.classList.add('correct');
        else if (isPicked) b.classList.add('wrong');
      } else if (isPicked || pendingPick === i) {
        b.classList.add('selected');
      }
      b.appendChild(el('span', 'opt-letter', 'ABCD'[i]));
      b.appendChild(el('span', 'opt-text', opt.text));
      if (marked && isCorrectOpt) b.appendChild(el('span', 'opt-check', '✓'));
      if (marked && isPicked && !isCorrectOpt) b.appendChild(el('span', 'opt-cross desktop-only', '✕'));
      b.addEventListener('click', function () {
        if (marked) return; // instant marking locks the question once answered
        if (quiz.autoMoveTimer) return; // a move is already pending
        pendingPick = null;
        quiz.picked[quiz.pos] = i;
        renderQuestion();
        /* Correct in Instant marking: brief green flash, then move on.
           Wrong: stay put so the correction can be read; Next is manual.
           Only scheduled from this tap, so revisiting an answered
           question never auto-moves. */
        if (quiz.mode === 'instant' && autoMoveEnabled() && opt.letter === item.answer) {
          scheduleAutoMove(quiz.pos);
        }
      });
      box.appendChild(b);
    });

    /* Desktop feedback strip (Instant marking): the correction in
       words. Sets carry no explanations, so none is invented. */
    var feedback = $('quiz-feedback');
    if (feedback) {
      if (marked) {
        var correctOpt = null;
        item.options.forEach(function (o, i) { if (o.letter === item.answer) correctOpt = { opt: o, idx: i }; });
        var pickedCorrect = item.options[pickedIdx].letter === item.answer;
        feedback.className = 'quiz-feedback desktop-only show ' + (pickedCorrect ? 'good' : 'bad');
        feedback.innerHTML = '<span class="feedback-mark">' + (pickedCorrect ? '✓' : '✕') + '</span><span>' +
          (pickedCorrect
            ? '<b>Correct.</b> ' + esc(correctOpt.opt.text) + ' is the answer.'
            : '<b>Not quite — the answer is ' + 'ABCD'[correctOpt.idx] + '.</b> ' + esc(correctOpt.opt.text) + '.') +
          '</span>';
      } else {
        feedback.className = 'quiz-feedback desktop-only';
        feedback.innerHTML = '';
      }
    }
    $('quiz-prev').disabled = quiz.pos === 0;
    $('quiz-next').innerHTML = quiz.pos === quiz.items.length - 1
      ? 'Finish'
      : '<span class="mobile-only">Next</span><span class="desktop-only">Next <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></span>';
    renderGrid();
    saveInProgress();
  }

  function renderGrid() {
    var grid = $('quiz-grid');
    if (!grid) return;
    var st = grid.scrollTop;
    grid.innerHTML = '';
    quiz.items.forEach(function (_, i) {
      var b = el('button', 'grid-num');
      b.textContent = i + 1;
      if (quiz.flagged[i]) b.appendChild(el('span', 'flag-dot desktop-only'));
      if (i === quiz.pos) b.classList.add('current');
      if (quiz.picked[i] != null) b.classList.add('answered');
      if (quiz.flagged[i]) b.classList.add('flagged');
      b.addEventListener('click', function () {
        cancelAutoMove();
        pendingPick = null;
        quiz.pos = i;
        $('grid-backdrop').classList.add('hidden');
        renderQuestion();
      });
      grid.appendChild(b);
    });
    grid.scrollTop = st;
  }

  function grade() {
    var score = 0;
    var missed = [];
    var all = [];
    quiz.items.forEach(function (item, i) {
      var pickedIdx = quiz.picked[i];
      var pickedLetter = pickedIdx != null ? item.options[pickedIdx].letter : null;
      var correct = pickedLetter === item.answer;
      if (correct) score++;
      else missed.push({ item: item, pickedLetter: pickedLetter });
      all.push({ item: item, pickedLetter: pickedLetter, correct: correct, flagged: !!quiz.flagged[i] });
    });
    return { score: score, total: quiz.items.length, missed: missed, all: all };
  }

  function submitQuiz() {
    cancelAutoMove();
    quiz.submitted = true;
    clearInProgress();
    var result = grade();
    clearInterval(quiz.timerId);
    var seconds = Math.floor((Date.now() - quiz.startedAt) / 1000);
    if (quiz.saveAttempt) {
      var attempt = { date: Date.now(), score: result.score, total: result.total, seconds: seconds, missed: result.missed.map(function (m) { return m.item.n; }) };
      if (!state.attempts[quiz.setId]) state.attempts[quiz.setId] = [];
      state.attempts[quiz.setId].push(attempt);
      saveState();
    }
    recordStreak();
    renderResults(result, seconds);
    show('results');
  }

  function askSubmit() {
    var unanswered = quiz.items.length - answeredCount();
    askConfirm({
      title: 'Submit now?',
      text: unanswered > 0
        ? 'You answered ' + answeredCount() + ' of ' + quiz.items.length + ' questions. ' + unanswered + ' still unanswered — submit anyway?'
        : 'You answered all ' + quiz.items.length + ' questions. Submit and see your score?',
      cancelLabel: 'Keep going',
      confirmLabel: 'Submit',
      onConfirm: function () { submitQuiz(); },
    });
  }

  /* ---------- results ---------- */
  var lastResult = null;
  var resultsFilter = 'all';
  var HEAT_PER_PAGE = 25;
  var REVIEW_PER_PAGE = 20;
  var heatPage = 1;
  var reviewPage = 1;
  function renderResults(result, seconds) {
    lastResult = result;
    var pct = result.total ? Math.round((result.score / result.total) * 100) : 0;
    var ring = $('score-ring-fg');
    var CIRC = 2 * Math.PI * 54;
    ring.style.strokeDasharray = CIRC;
    ring.style.strokeDashoffset = CIRC * (1 - pct / 100);
    ring.style.stroke = pct >= 80 ? '#2fa36b' : pct >= 50 ? '#e8b34b' : '#e0655f';
    $('score-pct').textContent = pct + '%';
    $('score-line').textContent = result.score + ' of ' + result.total + ' correct · ' + fmtTime(seconds);
    $('score-msg').textContent =
      pct >= 80 ? 'You know this topic. Revisit in a few days.' :
      pct >= 50 ? 'Solid. Note every question you missed and retest only those.' :
      'Go back to the notes, rebuild the topic from memory, then retake this set.';
    /* Desktop results head + hero, like the preview. */
    var resTitle = $('results-title');
    if (resTitle) {
      resTitle.innerHTML = '<span class="mobile-only">Your score</span><span class="desktop-only">' + esc(quiz.title || 'Results') + '</span>';
    }
    var resMeta = $('results-meta');
    if (resMeta) {
      var resSet = quiz.setId ? getSet(quiz.setId) : null;
      resMeta.textContent = (resSet ? resSet.course + ' · ' : '') +
        (quiz.mode === 'instant' ? 'Instant marking' : 'Exam simulation') +
        ' · ' + result.total + ' questions';
    }
    var headline = $('results-headline');
    if (headline) {
      headline.textContent =
        pct >= 80 ? 'Nice work, Cjay.' :
        pct >= 50 ? 'Solid. The review below is where it clicks.' :
        'Tough set. The review below is where it clicks.';
    }
    var heroSub = $('results-hero-sub');
    if (heroSub) {
      heroSub.textContent = 'You got ' + result.score + ' of ' + result.total + ' right in ' + fmtTime(seconds) + '. ' +
        (result.missed.length
          ? 'Every miss is explained below; flag these topics for your next session.'
          : 'Nothing missed — revisit in a few days to lock it in.');
    }

    var statsBox = $('results-stats');
    if (statsBox) {
      statsBox.innerHTML = '';
      statsBox.appendChild(bentoTile('', '<div class="tile-icon check desktop-only"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg></div>' +
        '<div class="tile-num ok-num"><span class="mobile-only">' + result.score + '</span><span class="desktop-only">' + result.score + '/' + result.total + '</span></div><div class="tile-label">Correct</div>'));
      statsBox.appendChild(bentoTile('', '<div class="tile-icon flag desktop-only"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-2.5 4L16 12H5"/></svg></div>' +
        '<div class="tile-num bad-num">' + result.missed.length + '</div><div class="tile-label">To review</div>'));
      statsBox.appendChild(bentoTile('desktop-only-tile', '<div class="tile-icon clock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></div>' +
        '<div class="tile-num">' + fmtTime(seconds) + '</div><div class="tile-label">Time taken</div>'));
      statsBox.appendChild(bentoTile('desktop-only-tile', '<div class="tile-icon target"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg></div>' +
        '<div class="tile-num">' + pct + '%</div><div class="tile-label">Accuracy</div>'));
    }
    $('missed-title').innerHTML = '<span class="mobile-only">Review</span><span class="desktop-only">Review your misses (' + result.missed.length + ')</span>';
    resultsFilter = 'all';
    heatPage = 1;
    reviewPage = 1;
    renderHeatmap(result);
    renderResultsList(result);
    updateFilterCounts(result);
    setReviewFilter('all');

    if (quiz.isMissedReview) {
      // A missed review spans several sets, so there is no single set to
      // retake or to practise missed-only from.
      $('btn-retry-missed').classList.add('hidden');
      $('btn-retake').classList.add('hidden');
      $('btn-retake-desktop').classList.add('hidden');
    } else {
      $('btn-retry-missed').classList.toggle('hidden', result.missed.length === 0);
      $('btn-retake').classList.remove('hidden');
      $('btn-retake-desktop').classList.remove('hidden');
    }
  }

  function renderHeatmap(result) {
    var heat = $('results-heatmap');
    if (!heat) return;
    heat.innerHTML = '';
    var pages = Math.max(1, Math.ceil(result.all.length / HEAT_PER_PAGE));
    if (heatPage > pages) heatPage = pages;
    var start = (heatPage - 1) * HEAT_PER_PAGE;
    var end = Math.min(start + HEAT_PER_PAGE, result.all.length);
    for (var idx = start; idx < end; idx++) {
      (function (i) {
        var entry = result.all[i];
        var b = el('button', 'heat-num');
        b.textContent = i + 1;
        b.classList.add(entry.correct ? 'correct' : 'wrong');
        if (entry.flagged) b.classList.add('flagged');
        b.setAttribute('aria-label', 'Question ' + (i + 1) +
          (entry.correct ? ' — correct' : ' — missed') +
          (entry.flagged ? ' — flagged' : ''));
        b.addEventListener('click', function () {
          setReviewFilter('all');
          goToReviewPageFor(i);
          var card = $('review-card-' + i);
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        heat.appendChild(b);
      })(idx);
    }
    updateHeatPager(result.all.length);
  }
  function updateHeatPager(total) {
    var pages = Math.max(1, Math.ceil(total / HEAT_PER_PAGE));
    var pager = $('heat-pager');
    if (pager) pager.classList.toggle('hidden', total <= HEAT_PER_PAGE);
    var label = $('heat-label');
    if (label) label.textContent = 'Page ' + heatPage + ' of ' + pages;
    var prev = $('heat-prev');
    if (prev) prev.disabled = heatPage <= 1;
    var next = $('heat-next');
    if (next) next.disabled = heatPage >= pages;
  }
  function goToReviewPageFor(idx) {
    reviewPage = Math.floor(idx / REVIEW_PER_PAGE) + 1;
    applyReviewFilter();
  }

  function renderResultsList(result) {
    var box = $('missed-list');
    if (!box) return;
    box.innerHTML = '';
    result.all.forEach(function (entry, idx) {
      var item = entry.item;
      var card = el('div', 'miss-card');
      card.id = 'review-card-' + idx;
      card.setAttribute('data-status', entry.correct ? 'correct' : 'failed');
      card.setAttribute('data-flagged', entry.flagged ? '1' : '0');
      var head = el('div', 'miss-head');
      var pills = el('div', 'miss-pills desktop-only');
      pills.appendChild(el('span', 'miss-status qnum-pill', 'Question ' + (idx + 1)));
      if (entry.flagged) pills.appendChild(el('span', 'miss-status flagged', 'Flagged'));
      head.appendChild(pills);
      head.appendChild(el('div', 'miss-q', (idx + 1) + '. ' + item.q));
      head.appendChild(el('span', 'miss-status mobile-only ' + (entry.correct ? 'ok' : 'bad'),
        entry.correct ? 'Correct' : (entry.pickedLetter === null ? 'Unanswered' : 'Missed')));
      if (entry.flagged) head.appendChild(el('span', 'miss-status flagged mobile-only', 'Flagged'));
      card.appendChild(head);
      item.options.forEach(function (opt) {
        var line = el('div', 'miss-opt');
        var tag = '';
        if (opt.letter === item.answer) { line.classList.add('correct'); tag = 'Correct answer'; }
        else if (opt.letter === entry.pickedLetter) { line.classList.add('wrong'); tag = 'Your answer'; }
        else line.classList.add('plain');
        var tagEl = el('span', 'miss-tag');
        tagEl.innerHTML = '<span class="mobile-only">' + esc(tag) + '</span>' +
          '<span class="desktop-only">' + (tag === 'Your answer' ? '✕ Your answer:' : tag === 'Correct answer' ? '✓ Correct:' : '') + '</span>';
        line.appendChild(tagEl);
        line.appendChild(el('span', '', opt.letter + '. ' + opt.text));
        card.appendChild(line);
      });
      if (entry.pickedLetter === null) {
        card.appendChild(el('div', 'miss-note', 'You left this one unanswered.'));
      }
      // Lecturer-vs-textbook note, kept from the original notes.
      if (item.setId === 'systematic-classification' && /kidney-shaped/i.test(item.q)) {
        card.appendChild(el('div', 'miss-note',
          'Note: this question is keyed to your lecturer’s answer (fusiform). Strictly, kidney-shaped is reniform — spindle-shaped is fusiform.'));
      }
      box.appendChild(card);
    });
  }

  function updateFilterCounts(result) {
    var flagged = 0;
    result.all.forEach(function (e) { if (e.flagged) flagged++; });
    setTabLabel('all', 'All', result.total);
    setTabLabel('failed', 'Failed', result.missed.length);
    setTabLabel('correct', 'Correct', result.score);
    setTabLabel('flagged', 'Flagged', flagged);
  }
  function setTabLabel(filter, label, n) {
    var b = document.querySelector('#review-filter button[data-filter="' + filter + '"]');
    if (b) b.textContent = label + ' (' + n + ')';
  }
  function setReviewFilter(f) {
    resultsFilter = f;
    reviewPage = 1;
    document.querySelectorAll('#review-filter button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-filter') === f);
    });
    applyReviewFilter();
  }
  function applyReviewFilter() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('#missed-list .miss-card'));
    var shown = cards.filter(function (card) {
      return resultsFilter === 'all' ||
        (resultsFilter === 'failed' && card.getAttribute('data-status') === 'failed') ||
        (resultsFilter === 'correct' && card.getAttribute('data-status') === 'correct') ||
        (resultsFilter === 'flagged' && card.getAttribute('data-flagged') === '1');
    });
    var pages = Math.max(1, Math.ceil(shown.length / REVIEW_PER_PAGE));
    if (reviewPage > pages) reviewPage = pages;
    if (reviewPage < 1) reviewPage = 1;
    var start = (reviewPage - 1) * REVIEW_PER_PAGE;
    var end = Math.min(start + REVIEW_PER_PAGE, shown.length);
    cards.forEach(function (card) { card.classList.add('hidden'); });
    shown.slice(start, end).forEach(function (card) { card.classList.remove('hidden'); });
    var empty = $('review-empty');
    if (empty) empty.classList.toggle('hidden', shown.length !== 0);
    updateReviewPager(shown.length);
  }
  function updateReviewPager(total) {
    var pages = Math.max(1, Math.ceil(total / REVIEW_PER_PAGE));
    var pager = $('review-pager');
    if (pager) pager.classList.toggle('hidden', total <= REVIEW_PER_PAGE);
    var label = $('review-label');
    if (label) label.textContent = 'Page ' + reviewPage + ' of ' + pages;
    var prev = $('review-prev');
    if (prev) prev.disabled = reviewPage <= 1;
    var next = $('review-next');
    if (next) next.disabled = reviewPage >= pages;
  }

  /* ---------- add a set: PDF + paste ---------- */
  var pendingImport = null; // {title, questions, warnings}

  /* ---------- import review + edit a set ----------
     Both use the same review panel: an editable title, the question
     list with per-question answer dropdowns and a remove button.
     Import mode saves a new set; edit mode writes back to the set
     being edited (title, answers, removals). */
  var editSetId = null; // set id being edited, if the panel is in edit mode

  function openAddModal(course) {
    addCourse = course || null;
    editSetId = null;
    setAddTab('pdf');
    $('modal-add-panel').classList.remove('hidden');
    $('modal-review-panel').classList.add('hidden');
    $('add-modal-title').textContent = 'Add a set';
    $('review-course-row').classList.remove('hidden');
    $('btn-review-save').textContent = 'Save set';
    $('pdf-status').textContent = '';
    $('paste-status').textContent = '';
    $('add-modal').classList.remove('hidden');
  }
  function closeAddModal() {
    $('add-modal').classList.add('hidden');
    pendingImport = null;
    editSetId = null;
    addCourse = null;
  }
  function showReviewPanel(title) {
    $('modal-add-panel').classList.add('hidden');
    $('modal-review-panel').classList.remove('hidden');
    $('add-modal-title').textContent = title || 'Check this set';
  }
  function showAddPanel() {
    pendingImport = null;
    editSetId = null;
    $('modal-review-panel').classList.add('hidden');
    $('modal-add-panel').classList.remove('hidden');
    $('add-modal-title').textContent = 'Add a set';
  }

  function setAddTab(tab) {
    $('tab-pdf').classList.toggle('active', tab === 'pdf');
    $('tab-paste').classList.toggle('active', tab === 'paste');
    $('panel-pdf').classList.toggle('hidden', tab !== 'pdf');
    $('panel-paste').classList.toggle('hidden', tab !== 'paste');
  }

  function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = PDFJS_CDN;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Could not load the PDF reader. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
  }

  async function handlePdfFile(file) {
    var status = $('pdf-status');
    status.textContent = 'Reading ' + file.name + '…';
    status.className = 'status';
    try {
      // Read the file bytes once, up front — holding a stale file reference
      // is what used to fail on some Android pickers.
      var buf = await file.arrayBuffer();
      await ensurePdfJs();
      var text = await window.TestRecallParser.extractPdfText(buf);
      var parsed = window.TestRecallParser.parseMcqText(text);
      if (parsed.questions.length === 0) {
        status.textContent = 'No questions found in this PDF. It may be a scanned/photo PDF — the app can only read text-based PDFs.';
        status.className = 'status error';
        return;
      }
      openReview(cleanSetTitle(file.name), parsed, file.name);
      status.textContent = '';
    } catch (e) {
      console.error(e);
      status.textContent = 'That PDF could not be read: ' + (e && e.message ? e.message : e) +
        ' Try saving the PDF to your phone (e.g. Downloads) and picking it from there.';
      status.className = 'status error';
    }
  }

  /* Turn a raw file name into a readable set title: underscores and
     hyphens become spaces, the .pdf extension and a trailing "Exam
     MCQs" / "MCQs" go away, and a leading course code ("PHM 201 ",
     "PCG201 ") is dropped — the course is already shown by the folder.
     E.g. "PHM_201_Fungi_and_Molds_108_Exam_MCQs" → "Fungi and Molds 108". */
  function cleanSetTitle(name) {
    var t = String(name || '').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.replace(/\s+pdf$/i, '').trim();
    t = t.replace(/\s+(exam\s+)?mcqs?$/i, '').trim();
    t = t.replace(/\s+exam$/i, '').trim();
    t = t.replace(/^[A-Z]{2,4}\s*\d{3}\s+/i, '').trim();
    t = t.replace(/^(PHM|PCH|PCT|PIO|PCG)\s+/i, '').trim();
    t = t.replace(/^\d{3}L\s+/i, '').trim();
    return t || String(name || '').replace(/\.pdf$/i, '').trim() || 'Untitled set';
  }

  function handlePasteText() {
    var text = $('paste-input').value.trim();
    var status = $('paste-status');
    if (!text) { status.textContent = 'Paste the questions first.'; status.className = 'status error'; return; }
    var parsed = window.TestRecallParser.parseMcqText(text);
    if (parsed.questions.length === 0) {
      status.textContent = 'No questions found. Questions must start with a number like "1. ...", options labelled A. B. C. D., and the answer key at the end.';
      status.className = 'status error';
      return;
    }
    openReview('Pasted set', parsed, null);
    status.textContent = '';
  }

  /* ---------- import review ---------- */
  function populateCourseSelect() {
    var sel = $('review-course');
    if (!sel) return;
    sel.innerHTML = '';
    allCourses().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      sel.appendChild(o);
    });
    var oNew = document.createElement('option');
    oNew.value = '__new'; oNew.textContent = 'New course…';
    sel.appendChild(oNew);
    var pre = addCourse || 'PHM 201';
    sel.value = allCourses().indexOf(pre) !== -1 ? pre : 'PHM 201';
    var nw = $('review-course-new');
    if (nw) { nw.classList.add('hidden'); nw.value = ''; }
  }
  function openReview(suggestedTitle, parsed, sourceFile) {
    pendingImport = {
      title: suggestedTitle,
      sourceFile: sourceFile || null,
      questions: parsed.questions.map(function (q) {
        return { n: q.n, q: q.q, options: q.options.slice(), answer: q.answer };
      }),
      warnings: parsed.warnings,
    };
    populateCourseSelect();
    $('review-title').value = suggestedTitle;
    $('review-meta').textContent = pendingImport.questions.length + ' questions found' +
      (pendingImport.warnings.length ? ' · ' + pendingImport.warnings.length + ' warning(s) — check below' : '');
    var warnBox = $('review-warnings');
    warnBox.innerHTML = '';
    pendingImport.warnings.forEach(function (w) { warnBox.appendChild(el('div', 'warn-line', w)); });

    var samples = $('review-samples');
    samples.innerHTML = '';
    pendingImport.questions.slice(0, 3).forEach(function (q) {
      var d = el('div', 'sample');
      d.appendChild(el('div', 'sample-q', q.n + '. ' + q.q));
      d.appendChild(el('div', 'sample-a', 'Options: ' + q.options.join(' | ') + '  →  Answer: ' + (q.answer || 'not set')));
      samples.appendChild(d);
    });

    renderReviewList();
    showReviewPanel();
  }

  function renderReviewList() {
    var list = $('review-list');
    list.innerHTML = '';
    pendingImport.questions.forEach(function (q, idx) {
      var row = el('div', 'review-row');
      row.appendChild(el('div', 'review-row-q', q.n + '. ' + q.q));
      var opts = el('div', 'review-row-opts', q.options.map(function (o, i) { return 'ABCD'[i] + '. ' + o; }).join('  ·  '));
      row.appendChild(opts);
      var controls = el('div', 'review-controls');
      var label = el('label', '', 'Answer: ');
      var sel = document.createElement('select');
      ['A', 'B', 'C', 'D'].forEach(function (letter) {
        var o = document.createElement('option');
        o.value = letter; o.textContent = letter;
        if (q.answer === letter) o.selected = true;
        sel.appendChild(o);
      });
      if (!q.answer) {
        var o0 = document.createElement('option');
        o0.value = ''; o0.textContent = '— pick —'; o0.selected = true;
        sel.insertBefore(o0, sel.firstChild);
      }
      sel.addEventListener('change', function () { q.answer = sel.value || null; });
      label.appendChild(sel);
      controls.appendChild(label);
      var rm = el('button', 'icon-btn', '✕');
      rm.title = 'Remove this question';
      rm.addEventListener('click', function () {
        pendingImport.questions.splice(idx, 1);
        $('review-meta').textContent = pendingImport.questions.length + ' questions';
        renderReviewList();
      });
      controls.appendChild(rm);
      row.appendChild(controls);
      list.appendChild(row);
    });
  }

  function saveImport() {
    var title = $('review-title').value.trim();
    if (!title) { alert('Give the set a title first.'); return; }
    var missing = pendingImport.questions.filter(function (q) { return !q.answer; });
    if (missing.length) {
      alert('Set an answer for every question first — ' + missing.length + ' still missing (question ' + missing[0].n + ').');
      return;
    }
    var course = $('review-course').value;
    if (course === '__new') course = $('review-course-new').value.trim();
    if (!course) course = addCourse || 'PHM 201';
    var id = 'user-' + Date.now();
    state.sets[id] = { title: title, questions: pendingImport.questions, createdAt: Date.now(), course: course };
    if (pendingImport.sourceFile) {
      state.uploads = state.uploads || [];
      state.uploads.unshift({ name: pendingImport.sourceFile, title: title, at: Date.now() });
      if (state.uploads.length > 100) state.uploads.length = 100;
    }
    saveState();
    pendingImport = null;
    closeAddModal();
    renderHome();
    openCourse(course);
  }

  /* Edit a set already in the app: the review panel opens with a deep
     copy of its questions. Saving writes the title, any answer fixes
     and any removals back to the stored set. For a baked-in starter
     set the edited copy is stored as an override in state.sets (the
     files in the repo stay untouched); deleting that starter still
     only hides it, and restoring it brings the edited copy back. */
  function openEditModal(set) {
    if (!set || !set.questions) {
      showToast('This set is still loading — try again in a moment.', false);
      return;
    }
    editSetId = set.id;
    pendingImport = {
      title: set.title,
      sourceFile: null,
      questions: set.questions.map(function (q) {
        return { n: q.n, q: q.q, options: q.options.slice(), answer: q.answer };
      }),
      warnings: [],
    };
    populateCourseSelect();
    $('review-title').value = set.title;
    $('review-meta').textContent = pendingImport.questions.length + ' questions';
    $('review-warnings').innerHTML = '';
    $('review-samples').innerHTML = '';
    $('review-course-row').classList.add('hidden');
    $('btn-review-save').textContent = 'Save changes';
    renderReviewList();
    showReviewPanel('Edit set');
    $('add-modal').classList.remove('hidden');
  }

  function saveEdit() {
    var title = $('review-title').value.trim();
    if (!title) { alert('Give the set a title first.'); return; }
    if (!pendingImport.questions.length) { alert('The set has no questions left.'); return; }
    var missing = pendingImport.questions.filter(function (q) { return !q.answer; });
    if (missing.length) {
      alert('Set an answer for every question first — ' + missing.length + ' still missing (question ' + missing[0].n + ').');
      return;
    }
    var set = getSet(editSetId);
    var entry = state.sets[editSetId] || {};
    entry.title = title;
    entry.questions = pendingImport.questions;
    entry.course = (set && set.course) || entry.course || 'PHM 201';
    entry.createdAt = entry.createdAt || Date.now();
    state.sets[editSetId] = entry;
    saveState();
    editSetId = null;
    pendingImport = null;
    closeAddModal();
    renderHome();
    if (currentCourse) renderCourse(currentCourse);
    showToast('Set updated', false);
  }

  /* ---------- wire up ---------- */
  function init() {
    /* ---------- theme ---------- */
    var savedTheme = 'light';
    try { savedTheme = localStorage.getItem(THEME_KEY) || 'light'; } catch (e) {}
    applyTheme(savedTheme);
    /* Version label in Settings → About, rendered from the constant. */
    var verEl = $('app-version');
    if (verEl) verEl.textContent = 'Version ' + APP_VERSION;
    on('theme-toggle', 'click', toggleTheme);
    on('settings-theme', 'click', toggleTheme);
    on('sidebar-theme-toggle', 'click', toggleTheme);
    on('sidebar-toggle', 'click', function () {
      sidebarCollapsed = !sidebarCollapsed;
      try { localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? '1' : '0'); } catch (e) {}
      applySidebar();
    });
    document.querySelectorAll('#appearance-seg button').forEach(function (b) {
      b.addEventListener('click', function () { applyTheme(b.getAttribute('data-appearance')); });
    });
    applyAutoMoveToggle();
    on('settings-automove', 'click', toggleAutoMove);
    on('settings-automove-switch', 'change', function (ev) {
      try { localStorage.setItem(AUTO_MOVE_KEY, ev.target.checked ? '1' : '0'); } catch (e) {}
      applyAutoMoveToggle();
    });
    applyDefaultModeSeg();
    document.querySelectorAll('#default-mode-seg button').forEach(function (b) {
      b.addEventListener('click', function () {
        try { localStorage.setItem(DEFAULT_MODE_KEY, b.getAttribute('data-default-mode')); } catch (e) {}
        applyDefaultModeSeg();
        showToast('Default mode: ' + (b.getAttribute('data-default-mode') === 'instant' ? 'Instant marking' : 'Exam simulation'), false);
      });
    });
    on('btn-whatsnew', 'click', showLatestWhatsNew);
    on('cloud-connect', 'click', connectCloud);
    on('cloud-sync', 'click', function () { syncCloudSets(); });
    on('cloud-disconnect', 'click', disconnectCloud);
    if (cloudToken()) syncCloudSets();
    on('whatsnew-gotit', 'click', closeWhatsNew);
    on('whatsnew-close', 'click', closeWhatsNew);
    on('whatsnew-modal', 'click', function (ev) { if (ev.target === $('whatsnew-modal')) closeWhatsNew(); });

    /* ---------- hamburger menu ---------- */
    var menu = $('menu-dropdown');
    var menuBtn = $('menu-btn');
    function closeMenu() {
      if (!menu) return;
      menu.classList.add('hidden');
      if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    }
    on('menu-btn', 'click', function (ev) {
      ev.stopPropagation();
      if (!menu) return;
      var open = menu.classList.toggle('hidden');
      if (menuBtn) menuBtn.setAttribute('aria-expanded', String(!open));
      if (!open) { var hint = $('menu-install-hint'); if (hint) hint.classList.add('hidden'); }
    });
    document.addEventListener('click', function (ev) {
      if (menu && !menu.classList.contains('hidden') && !menu.contains(ev.target) && ev.target !== menuBtn) closeMenu();
    });
    on('menu-settings', 'click', function () {
      closeMenu();
      renderSettings();
      show('settings');
    });
    on('menu-install', 'click', function () {
      if (promptInstall()) { closeMenu(); return; }
      $('menu-install-hint').classList.remove('hidden');
    });
    on('btn-settings-home', 'click', function () { renderHome(); show('home'); });

    /* ---------- bottom navigation ---------- */
    on('nav-home', 'click', function () { renderHome(); show('home'); });
    on('nav-folders', 'click', function () { renderFolders(); show('folders'); });
    on('btn-see-all-folders', 'click', function () { renderFolders(); show('folders'); });
    on('folders-search', 'input', function (ev) { foldersQuery = ev.target.value; renderFolders(); });
    on('nav-stats', 'click', function () { renderStats(); show('stats'); });
    on('nav-settings', 'click', function () { renderSettings(); show('settings'); });

    /* ---------- install banner ---------- */
    on('install-accept', 'click', function () { promptInstall(); });
    on('install-dismiss', 'click', function () {
      hideInstallBanner();
      try { localStorage.setItem(INSTALL_KEY, '1'); } catch (e) {}
    });
    showInstallBanner();

    /* ---------- offline / online toast ---------- */
    window.addEventListener('offline', function () { showToast("You're offline — your saved sets still work.", true); });
    window.addEventListener('online', function () { showToast('Back online.', false); });
    /* Safety net for a reload or a switch away mid-quiz: the autosave
       in renderQuestion already covers every tap, this catches a
       page that dies between renders. */
    window.addEventListener('pagehide', saveInProgress);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) saveInProgress();
    });
    if (!navigator.onLine) showToast("You're offline — your saved sets still work.", true);

    on('btn-add-fab', 'click', function () { openAddModal(null); });
    on('btn-close-add', 'click', closeAddModal);
    on('add-modal', 'click', function (ev) { if (ev.target === $('add-modal')) closeAddModal(); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (!$('whatsnew-modal').classList.contains('hidden')) closeWhatsNew();
      else if (!$('course-modal').classList.contains('hidden')) closeCourseModal();
      else if (!$('add-modal').classList.contains('hidden')) closeAddModal();
      else if (!$('guide-modal').classList.contains('hidden')) closeGuideModal();
      else if (!$('start-modal').classList.contains('hidden')) closeStartModal();
      else if (!$('resume-modal').classList.contains('hidden')) closeResumeModal();
      else if (!$('grid-backdrop').classList.contains('hidden')) $('grid-backdrop').classList.add('hidden');
      else if (!$('confirm-modal').classList.contains('hidden')) closeConfirm();
    });
    /* Quiz keyboard shortcuts: A-D select, Enter/Space lock in / next.
       Ignored while typing, with modifier keys, or when a modal is open. */
    document.addEventListener('keydown', function (ev) {
      if (currentScreen !== 'quiz' || !quiz || quiz.submitted) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return;
      var t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      var modalOpen = ['whatsnew-modal', 'course-modal', 'add-modal', 'guide-modal', 'start-modal', 'resume-modal', 'confirm-modal']
        .some(function (id) { var m = $(id); return m && !m.classList.contains('hidden'); });
      if (modalOpen) return;
      var key = (ev.key || '').toLowerCase();
      if (key === 'enter' || key === ' ') {
        ev.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        lockInPending();
        return;
      }
      if (key === 'p') {
        ev.preventDefault();
        cancelAutoMove();
        pendingPick = null;
        if (quiz.pos > 0) { quiz.pos--; renderQuestion(); }
        return;
      }
      if (key === 'n') {
        ev.preventDefault();
        quizNext();
        return;
      }
      var idx = 'abcd'.indexOf(key);
      if (idx === -1) idx = '1234'.indexOf(key);
      if (idx === -1) return;
      var item = quiz.items[quiz.pos];
      if (idx >= item.options.length) return;
      if (quiz.autoMoveTimer) return;
      if (quiz.mode === 'instant' && quiz.picked[quiz.pos] != null) return; // already locked
      ev.preventDefault();
      if (quiz.mode === 'exam') {
        quiz.picked[quiz.pos] = idx;
        pendingPick = null;
      } else {
        pendingPick = idx;
      }
      renderQuestion();
    });
    /* Phone back button: walk the history show() recorded. If a modal
       is open, Back closes that modal first and stays on the screen —
       the popped entry is restored so the next Back still goes to the
       previous screen. */
    function closeTopModal() {
      if (!$('whatsnew-modal').classList.contains('hidden')) { closeWhatsNew(); return true; }
      if (!$('course-modal').classList.contains('hidden')) { closeCourseModal(); return true; }
      if (!$('add-modal').classList.contains('hidden')) { closeAddModal(); return true; }
      if (!$('guide-modal').classList.contains('hidden')) { closeGuideModal(); return true; }
      if (!$('start-modal').classList.contains('hidden')) { closeStartModal(); return true; }
      if (!$('resume-modal').classList.contains('hidden')) { closeResumeModal(); return true; }
      if (!$('grid-backdrop').classList.contains('hidden')) { $('grid-backdrop').classList.add('hidden'); return true; }
      if (!$('confirm-modal').classList.contains('hidden')) { closeConfirm(); return true; }
      return false;
    }
    window.addEventListener('popstate', function (ev) {
      if (closeTopModal()) {
        // Stay on this screen: put back the history entry Back just popped.
        try { history.pushState({ screen: currentScreen, course: currentScreen === 'course' ? currentCourse : null }, ''); } catch (e) {}
        return;
      }
      var st = ev.state;
      if (!st || !st.screen || screens.indexOf(st.screen) === -1) return;
      if (st.screen === 'course' && st.course) renderCourse(st.course);
      else if (st.screen === 'course') { renderHome(); show('home', false); return; }
      else if (st.screen === 'home') renderHome();
      else if (st.screen === 'folders') renderFolders();
      else if (st.screen === 'stats') renderStats();
      else if (st.screen === 'settings') renderSettings();
      else if (st.screen === 'quiz' && !quiz) { renderHome(); show('home', false); return; }
      show(st.screen, false);
    });
    on('tab-pdf', 'click', function () { setAddTab('pdf'); });
    on('tab-paste', 'click', function () { setAddTab('paste'); });
    on('pdf-input', 'change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (f) handlePdfFile(f);
      ev.target.value = '';
    });
    on('btn-parse-paste', 'click', handlePasteText);
    /* ---------- add a course ---------- */
    on('btn-add-course', 'click', openCourseModal);
    on('course-close', 'click', closeCourseModal);
    on('course-cancel', 'click', closeCourseModal);
    on('course-save', 'click', saveCourse);
    on('course-code', 'input', function (ev) {
      // Prefill the full name when the code is one the app already knows.
      var nameInput = $('course-name');
      if (!nameInput || nameInput.value.trim() !== '') return;
      var code = ev.target.value.trim();
      var known = courseFullName(code);
      if (known) nameInput.value = known;
    });
    on('course-modal', 'click', function (ev) { if (ev.target === $('course-modal')) closeCourseModal(); });

    /* ---------- home search + course screen ---------- */
    on('home-search', 'input', function (ev) { homeQuery = ev.target.value; renderHomeList(); });
    on('course-search', 'input', function (ev) { courseQuery = ev.target.value; renderCourseList(); });
    on('btn-course-back', 'click', function () { currentCourse = null; renderHome(); show('home'); });
    on('course-upload', 'click', function () { openAddModal(currentCourse); });
    on('btn-restore-starters', 'click', function () {
      state.hiddenStarters = [];
      saveState();
      renderSettings();
      renderHome();
    });

    /* ---------- how to use guide ---------- */
    on('btn-howto', 'click', openGuideModal);
    on('guide-close', 'click', closeGuideModal);
    on('guide-modal', 'click', function (ev) { if (ev.target === $('guide-modal')) closeGuideModal(); });
    on('btn-copy-prompt', 'click', copyGuidePrompt);

    /* ---------- review course select ---------- */
    on('review-course', 'change', function () {
      $('review-course-new').classList.toggle('hidden', $('review-course').value !== '__new');
    });
    on('btn-review-cancel', 'click', function () { if (editSetId) closeAddModal(); else showAddPanel(); });
    on('btn-review-save', 'click', function () { if (editSetId) saveEdit(); else saveImport(); });

    function toggleFlag() {
      cancelAutoMove();
      quiz.flagged[quiz.pos] = !quiz.flagged[quiz.pos];
      renderQuestion();
    }
    on('quiz-flag', 'click', toggleFlag);
    on('quiz-flag-desktop', 'click', toggleFlag);
    var prevBtn = $('quiz-prev');
    if (prevBtn) prevBtn.innerHTML = '<span class="mobile-only">Prev</span><span class="desktop-only"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Previous</span>';
    on('quiz-prev', 'click', function () {
      cancelAutoMove();
      pendingPick = null;
      if (quiz.pos > 0) { quiz.pos--; renderQuestion(); }
    });
    on('quiz-next', 'click', quizNext);
    on('quiz-grid-btn', 'click', function () {
      renderGrid();
      var backdrop = $('grid-backdrop');
      backdrop.classList.toggle('hidden');
      if (!backdrop.classList.contains('hidden')) {
        var cur = backdrop.querySelector('.grid-num.current');
        var nums = $('quiz-grid');
        if (cur && nums && cur.offsetTop != null) {
          nums.scrollTop = Math.max(0, cur.offsetTop - nums.clientHeight / 2 + cur.offsetHeight / 2);
        }
      }
    });
    on('grid-close', 'click', function () { $('grid-backdrop').classList.add('hidden'); });
    on('grid-backdrop', 'click', function (ev) { if (ev.target === $('grid-backdrop')) $('grid-backdrop').classList.add('hidden'); });
    on('quiz-submit', 'click', function () { cancelAutoMove(); askSubmit(); });
    on('quiz-submit-desktop', 'click', function () { cancelAutoMove(); askSubmit(); });
    on('quiz-exit', 'click', function () {
      askConfirm({
        title: 'Leave this attempt?',
        text: 'Your progress is saved — you can pick up where you left off.',
        cancelLabel: 'Stay',
        confirmLabel: 'Leave',
        onConfirm: function () {
          cancelAutoMove();
          clearInterval(quiz.timerId);
          saveInProgress();
          quiz = null;
          renderHome();
          show('home');
          maybeShowResume();
        },
      });
    });
    on('confirm-cancel', 'click', closeConfirm);
    on('confirm-submit', 'click', function () {
      var cb = confirmCallback;
      closeConfirm();
      if (cb) cb();
    });

    /* ---------- start choice modal (mode + timer) ---------- */
    on('mode-exam', 'click', function () { setMode('exam'); });
    on('mode-instant', 'click', function () { setMode('instant'); });
    on('start-minutes', 'input', function (ev) {
      var v = ev.target.value.trim();
      setUntimed(v === '');
      if (v !== '') markTimerChip(v);
    });
    document.querySelectorAll('#timer-chips .timer-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $('start-minutes').value = chip.getAttribute('data-mins');
        $('start-error').classList.add('hidden');
        setUntimed(false);
        markTimerChip(chip.getAttribute('data-mins'));
      });
    });
    on('start-untimed', 'click', function () {
      $('start-minutes').value = '';
      $('start-error').classList.add('hidden');
      setUntimed(true);
    });
    on('start-begin', 'click', function () {
      if (!pendingQuiz) return;
      var minsVal = $('start-minutes').value.trim();
      var timeLimit = null;
      if (minsVal !== '') {
        var mins = parseInt(minsVal, 10);
        if (isNaN(mins) || mins < 1 || mins > 600) {
          $('start-error').classList.remove('hidden');
          return;
        }
        timeLimit = mins * 60;
      }
      var pq = pendingQuiz;
      closeStartModal();
      startQuiz({
        setId: pq.setId, subset: pq.subset, timeLimit: timeLimit,
        mode: pendingMode, isMissedReview: pq.isMissedReview, title: pq.title,
      });
    });
    on('start-close', 'click', closeStartModal);
    on('start-modal', 'click', function (ev) { if (ev.target === $('start-modal')) closeStartModal(); });

    /* ---------- resume an interrupted quiz ---------- */
    on('resume-close', 'click', closeResumeModal);
    on('resume-discard', 'click', function () {
      clearInProgress();
      closeResumeModal();
    });
    on('resume-go', 'click', function () {
      var saved = pendingResume;
      closeResumeModal();
      if (saved) resumeQuiz(saved);
    });
    on('resume-modal', 'click', function (ev) { if (ev.target === $('resume-modal')) closeResumeModal(); });

    document.querySelectorAll('#review-filter button').forEach(function (b) {
      b.addEventListener('click', function () { setReviewFilter(b.getAttribute('data-filter')); });
    });
    on('heat-prev', 'click', function () { if (lastResult && heatPage > 1) { heatPage--; renderHeatmap(lastResult); } });
    on('heat-next', 'click', function () { if (lastResult && heatPage < Math.ceil(lastResult.all.length / HEAT_PER_PAGE)) { heatPage++; renderHeatmap(lastResult); } });
    on('review-prev', 'click', function () { if (reviewPage > 1) { reviewPage--; applyReviewFilter(); } });
    on('review-next', 'click', function () { reviewPage++; applyReviewFilter(); });
    on('btn-retake', 'click', function () { askStart(quiz.setId, null); });
    on('btn-retake-desktop', 'click', function () { askStart(quiz.setId, null); });
    on('btn-results-home-desktop', 'click', function () { renderHome(); show('home'); });
    on('btn-retry-missed', 'click', function () {
      // Rebuild from the original set questions (original option order),
      // not the shuffled quiz items, so the answer letters still match.
      var set = getSet(quiz.setId);
      var missedNums = {};
      lastResult.missed.forEach(function (m) { missedNums[m.item.n] = true; });
      var missedQs = set.questions.filter(function (q) { return missedNums[q.n]; });
      askStart(quiz.setId, missedQs);
    });
    on('btn-results-home', 'click', function () { renderHome(); show('home'); });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function (e) {
        console.warn('Service worker registration failed:', e);
      });
    }

    loadBuiltin().then(function () {
      renderHome();
      /* What's New first; the resume prompt waits until it is dismissed. */
      if (!maybeShowWhatsNew()) maybeShowResume();
    });
    show('home');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
