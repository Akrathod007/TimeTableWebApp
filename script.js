/* =========================================================
   TIMETABLE GENERATOR — SCRIPT
   Vanilla JS · Local Storage · html2canvas · jsPDF
========================================================= */

(() => {
  'use strict';

  /* ---------------------------------------------------------
     CONSTANTS & STATE
  --------------------------------------------------------- */
  const DAYS_ORDER = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const STORAGE_KEY = 'ttg_lectures_v1';
  const THEME_KEY = 'ttg_theme_v1';

  /** @type {Array<Object>} */
  let lectures = [];
  let editingId = null;
  let currentSort = 'time';
  let currentSearch = '';

  /* ---------------------------------------------------------
     DOM REFERENCES
  --------------------------------------------------------- */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const form = $('#lectureForm');
  const batchInput = $('#batchName');
  const batchCustomInput = $('#batchNameCustom');
  const facultyInput = $('#facultyName');
  const facultyCustomInput = $('#facultyNameCustom');
  const subjectInput = $('#subjectName');
  const subjectCustomInput = $('#subjectNameCustom');
  const timeSlotPreset = $('#timeSlotPreset');
  const startTimeInput = $('#startTime');
  const endTimeInput = $('#endTime');
  const lectureTypeSelect = $('#lectureType');
  const daysGrid = $('#daysGrid');

  /** Automatic colors per lecture type (no manual color picker) */
  const TYPE_COLORS = { Regular: '#4F46E5', Practice: '#06B6D4' };

  /** Rotating gradient themes for each batch header/section */
  const BATCH_THEMES = [
    ['#4F46E5', '#7C3AED'], // indigo -> violet
    ['#06B6D4', '#0891B2'], // cyan -> teal
    ['#F59E0B', '#D97706'], // amber -> orange
    ['#F43F5E', '#E11D48'], // rose -> red
    ['#10B981', '#059669'], // emerald -> green
    ['#8B5CF6', '#6D28D9']  // purple -> deep violet
  ];

  const addBtn = $('#addLectureBtn');
  const updateBtn = $('#updateLectureBtn');
  const clearFormBtn = $('#clearFormBtn');

  const tableBody = $('#lectureTableBody');
  const emptyLectures = $('#emptyLectures');
  const searchInput = $('#searchInput');
  const sortSelect = $('#sortSelect');

  const generateBtn = $('#generateBtn');
  const downloadPdfBtn = $('#downloadPdfBtn');
  const exportDpBtn = $('#exportDpBtn');
  const resetBtn = $('#resetBtn');
  const exportBtn = $('#exportBtn');
  const importBtn = $('#importBtn');
  const importFile = $('#importFile');
  const darkModeToggle = $('#darkModeToggle');

  const batchSectionsContainer = $('#batchSectionsContainer');
  const emptyTimetable = $('#emptyTimetable');
  const ttGenDate = $('#ttGenDate');

  const loadingOverlay = $('#loadingOverlay');
  const loadingText = $('#loadingText');
  const toastContainer = $('#toastContainer');

  /* ---------------------------------------------------------
     UTILITIES
  --------------------------------------------------------- */

  const uid = () => `lec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  /** Convert "HH:MM" (24h) to minutes since midnight */
  const toMinutes = (hhmm) => {
    if (!hhmm) return null;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  /** Convert 24h "HH:MM" to "h:MM AM/PM" */
  const formatTime12 = (hhmm) => {
    if (!hhmm) return '';
    let [h, m] = hhmm.split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return `${h}:${String(m).padStart(2, '0')} ${suffix}`;
  };

  const formatRange12 = (start, end) => `${formatTime12(start)} - ${formatTime12(end)}`;

  const escapeHtml = (str = '') =>
    str.replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

  /** Lighten/darken a hex color by percent (-100 to 100) */
  const shadeColor = (hex, percent) => {
    let [r, g, b] = hexToRgb(hex);
    r = Math.min(255, Math.max(0, Math.round(r + (percent / 100) * 255)));
    g = Math.min(255, Math.max(0, Math.round(g + (percent / 100) * 255)));
    b = Math.min(255, Math.max(0, Math.round(b + (percent / 100) * 255)));
    return rgbToHex(r, g, b);
  };
  const hexToRgb = (hex) => {
    const clean = hex.replace('#', '');
    const bigint = parseInt(clean.length === 3
      ? clean.split('').map(c => c + c).join('')
      : clean, 16);
    return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255];
  };
  const rgbToHex = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

  const typeBadgeClass = (type) => ({
    Regular: 'badge-theory',
    Practice: 'badge-practical'
  }[type] || 'badge-theory');

  /* ---------------------------------------------------------
     TOASTS
  --------------------------------------------------------- */
  const ICONS = {
    success: 'fa-solid fa-circle-check',
    error: 'fa-solid fa-circle-xmark',
    warning: 'fa-solid fa-triangle-exclamation',
    info: 'fa-solid fa-circle-info'
  };

  function showToast(message, type = 'info', duration = 3200) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="${ICONS[type] || ICONS.info}"></i><span>${escapeHtml(message)}</span>`;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('hide');
      setTimeout(() => toast.remove(), 350);
    }, duration);
  }

  /* ---------------------------------------------------------
     RIPPLE EFFECT
  --------------------------------------------------------- */
  function attachRipple(el) {
    el.addEventListener('click', function (e) {
      const rect = this.getBoundingClientRect();
      const ripple = document.createElement('span');
      const size = Math.max(rect.width, rect.height);
      ripple.className = 'ripple';
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      this.appendChild(ripple);
      setTimeout(() => ripple.remove(), 650);
    });
  }
  $$('.btn, .icon-btn, .action-btn').forEach(attachRipple);

  /* ---------------------------------------------------------
     LOADING OVERLAY
  --------------------------------------------------------- */
  function showLoading(text = 'Generating your file...') {
    loadingText.textContent = text;
    loadingOverlay.classList.add('active');
  }
  function hideLoading() {
    loadingOverlay.classList.remove('active');
  }

  /* ---------------------------------------------------------
     PERSISTENCE (LOCAL STORAGE)
  --------------------------------------------------------- */
  function saveLectures() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lectures));
  }

  function loadLectures() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      lectures = raw ? JSON.parse(raw) : [];
    } catch {
      lectures = [];
    }
  }



  /* ---------------------------------------------------------
     DARK MODE
  --------------------------------------------------------- */
  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.body.setAttribute('data-theme', 'dark');
      darkModeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
    } else {
      document.documentElement.removeAttribute('data-theme');
      document.body.removeAttribute('data-theme');
      darkModeToggle.innerHTML = '<i class="fa-solid fa-moon"></i>';
    }
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(saved);
  }

  darkModeToggle.addEventListener('click', () => {
    const current = localStorage.getItem(THEME_KEY) || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    showToast(`${next === 'dark' ? 'Dark' : 'Light'} mode enabled`, 'info', 1800);
  });

  /* ---------------------------------------------------------
     FORM HELPERS
  --------------------------------------------------------- */
  function getSelectedDays() {
    return $$('#daysGrid input[type="checkbox"]:checked').map(cb => cb.value);
  }

  function setSelectedDays(days = []) {
    $$('#daysGrid input[type="checkbox"]').forEach(cb => {
      cb.checked = days.includes(cb.value);
    });
  }

  /* ---------------------------------------------------------
     DROPDOWN + "CUSTOM / OTHER" TEXT FIELD PATTERN
     Used for Batch Name, Faculty Name, Subject Name
  --------------------------------------------------------- */
  function wireCustomSelect(selectEl, customEl) {
    selectEl.addEventListener('change', () => {
      if (selectEl.value === '__custom__') {
        customEl.classList.remove('hidden');
        customEl.focus();
      } else {
        customEl.classList.add('hidden');
        customEl.value = '';
      }
    });
  }
  wireCustomSelect(batchInput, batchCustomInput);
  wireCustomSelect(facultyInput, facultyCustomInput);
  wireCustomSelect(subjectInput, subjectCustomInput);

  /** Returns the effective value of a select+custom-input pair */
  function getSelectValue(selectEl, customEl) {
    return selectEl.value === '__custom__' ? customEl.value.trim() : selectEl.value;
  }

  /** Sets a select+custom-input pair to a given value, falling back to custom entry if not a preset option */
  function setSelectValue(selectEl, customEl, value) {
    const hasPreset = Array.from(selectEl.options).some(opt => opt.value === value);
    if (hasPreset) {
      selectEl.value = value;
      customEl.classList.add('hidden');
      customEl.value = '';
    } else {
      selectEl.value = '__custom__';
      customEl.classList.remove('hidden');
      customEl.value = value;
    }
  }

  /* ---------------------------------------------------------
     QUICK TIME SLOT PRESET
  --------------------------------------------------------- */
  timeSlotPreset.addEventListener('change', () => {
    if (!timeSlotPreset.value) return;
    const [start, end] = timeSlotPreset.value.split(',');
    startTimeInput.value = start;
    endTimeInput.value = end;
  });

  function resetForm() {
    form.reset();
    batchInput.value = '';
    batchCustomInput.value = '';
    batchCustomInput.classList.add('hidden');
    facultyInput.value = '';
    facultyCustomInput.value = '';
    facultyCustomInput.classList.add('hidden');
    subjectInput.value = '';
    subjectCustomInput.value = '';
    subjectCustomInput.classList.add('hidden');
    timeSlotPreset.value = '';
    lectureTypeSelect.value = 'Regular';
    setSelectedDays([]);
    editingId = null;
    addBtn.classList.remove('hidden');
    updateBtn.classList.add('hidden');
  }

  clearFormBtn.addEventListener('click', () => {
    resetForm();
    showToast('Form cleared', 'info', 1600);
  });

  /* ---------------------------------------------------------
     VALIDATION
  --------------------------------------------------------- */
  function validateForm() {
    const batch = getSelectValue(batchInput, batchCustomInput);
    const faculty = getSelectValue(facultyInput, facultyCustomInput);
    const subject = getSelectValue(subjectInput, subjectCustomInput);

    const requiredFields = [
      [batch, 'Batch Name', batchInput.value === '__custom__' ? batchCustomInput : batchInput],
      [faculty, 'Faculty Name', facultyInput.value === '__custom__' ? facultyCustomInput : facultyInput],
      [subject, 'Subject Name', subjectInput.value === '__custom__' ? subjectCustomInput : subjectInput]
    ];

    for (const [value, label, field] of requiredFields) {
      if (!value) {
        showToast(`${label} is required`, 'error');
        field.focus();
        return null;
      }
    }

    const days = getSelectedDays();
    if (days.length === 0) {
      showToast('Please select at least one day', 'error');
      return null;
    }

    if (!startTimeInput.value || !endTimeInput.value) {
      showToast('Please select both start and end time', 'error');
      return null;
    }

    const startMin = toMinutes(startTimeInput.value);
    const endMin = toMinutes(endTimeInput.value);

    if (endMin <= startMin) {
      showToast('End time must be later than start time', 'error');
      return null;
    }

    // Overlap check (scoped to the same batch, skip the lecture currently being edited)
    for (const day of days) {
      const conflict = lectures.find(l => {
        if (l.id === editingId) return false;
        if (l.batch !== batch) return false;
        if (!l.days.includes(day)) return false;
        const lStart = toMinutes(l.startTime);
        const lEnd = toMinutes(l.endTime);
        return startMin < lEnd && endMin > lStart;
      });
      if (conflict) {
        showToast(`Time overlaps with "${conflict.subject}" on ${day} in "${batch}"`, 'error');
        return null;
      }
    }

    const type = lectureTypeSelect.value;
    return {
      id: editingId || uid(),
      batch,
      faculty,
      subject,
      type,
      color: TYPE_COLORS[type] || TYPE_COLORS.Regular,
      startTime: startTimeInput.value,
      endTime: endTimeInput.value,
      days
    };
  }

  /* ---------------------------------------------------------
     CRUD OPERATIONS
  --------------------------------------------------------- */
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (editingId) return; // update handled separately
    const lecture = validateForm();
    if (!lecture) return;
    lectures.push(lecture);
    saveLectures();
    renderAll();
    resetForm();
    showToast('Lecture added successfully', 'success');
  });

  updateBtn.addEventListener('click', () => {
    const lecture = validateForm();
    if (!lecture) return;
    const idx = lectures.findIndex(l => l.id === editingId);
    if (idx !== -1) {
      lectures[idx] = lecture;
      saveLectures();
      renderAll();
      resetForm();
      showToast('Lecture updated successfully', 'success');
    }
  });

  function editLecture(id) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture) return;
    setSelectValue(batchInput, batchCustomInput, lecture.batch);
    setSelectValue(facultyInput, facultyCustomInput, lecture.faculty);
    setSelectValue(subjectInput, subjectCustomInput, lecture.subject);
    lectureTypeSelect.value = lecture.type;
    timeSlotPreset.value = '';
    startTimeInput.value = lecture.startTime;
    endTimeInput.value = lecture.endTime;
    setSelectedDays(lecture.days);

    editingId = id;
    addBtn.classList.add('hidden');
    updateBtn.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast('Editing lecture — update fields and click "Update Lecture"', 'info', 2600);
  }

  function deleteLecture(id) {
    const lecture = lectures.find(l => l.id === id);
    lectures = lectures.filter(l => l.id !== id);
    saveLectures();
    renderAll();
    if (editingId === id) resetForm();
    showToast(`Deleted "${lecture ? lecture.subject : 'lecture'}"`, 'warning');
  }

  // Expose for inline onclick handlers
  window.editLecture = editLecture;
  window.deleteLecture = deleteLecture;

  /* ---------------------------------------------------------
     RENDER: LECTURE TABLE
  --------------------------------------------------------- */
  function getFilteredSortedLectures() {
    let list = [...lectures];

    if (currentSearch.trim()) {
      const q = currentSearch.trim().toLowerCase();
      list = list.filter(l =>
        l.subject.toLowerCase().includes(q) ||
        l.faculty.toLowerCase().includes(q) ||
        l.batch.toLowerCase().includes(q)
      );
    }

    switch (currentSort) {
      case 'faculty':
        list.sort((a, b) => a.faculty.localeCompare(b.faculty));
        break;
      case 'subject':
        list.sort((a, b) => a.subject.localeCompare(b.subject));
        break;
      case 'batch':
        list.sort((a, b) => a.batch.localeCompare(b.batch));
        break;
      case 'time':
      default:
        list.sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
        break;
    }
    return list;
  }

  function renderLectureTable() {
    const list = getFilteredSortedLectures();
    tableBody.innerHTML = '';

    if (list.length === 0) {
      emptyLectures.classList.remove('hidden');
    } else {
      emptyLectures.classList.add('hidden');
    }

    list.forEach(l => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="badge" style="background:linear-gradient(135deg,#4F46E5,#7C3AED)">${escapeHtml(l.batch)}</span></td>
        <td><strong>${escapeHtml(l.subject)}</strong></td>
        <td>${escapeHtml(l.faculty)}</td>
        <td>${l.days.map(d => d.slice(0, 3)).join(', ')}</td>
        <td>${formatRange12(l.startTime, l.endTime)}</td>
        <td><span class="badge ${typeBadgeClass(l.type)}">${l.type}</span></td>
        <td>
          <button class="action-btn action-edit" title="Edit" onclick="editLecture('${l.id}')"><i class="fa-solid fa-pen"></i></button>
          <button class="action-btn action-delete" title="Delete" onclick="deleteLecture('${l.id}')"><i class="fa-solid fa-trash"></i></button>
        </td>
      `;
      tableBody.appendChild(tr);
    });
  }

  searchInput.addEventListener('input', (e) => {
    currentSearch = e.target.value;
    renderLectureTable();
  });

  sortSelect.addEventListener('change', (e) => {
    currentSort = e.target.value;
    renderLectureTable();
  });

  /* ---------------------------------------------------------
     RENDER: STATISTICS
  --------------------------------------------------------- */
  function animateCounter(el, target) {
    const start = parseInt(el.getAttribute('data-count') || '0', 10);
    if (start === target) { el.textContent = target; return; }
    const duration = 600;
    const startTime = performance.now();
    function tick(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const value = Math.round(start + (target - start) * progress);
      el.textContent = value;
      if (progress < 1) requestAnimationFrame(tick);
      else el.setAttribute('data-count', target);
    }
    requestAnimationFrame(tick);
  }

  function renderStats() {
    const totalLectures = lectures.length;
    const faculty = new Set(lectures.map(l => l.faculty.trim().toLowerCase()));
    const subjects = new Set(lectures.map(l => l.subject.trim().toLowerCase()));
    const batches = new Set(lectures.map(l => l.batch.trim().toLowerCase()));
    const daysUsed = new Set(lectures.flatMap(l => l.days));

    let totalMinutes = 0;
    lectures.forEach(l => {
      const perOccurrence = toMinutes(l.endTime) - toMinutes(l.startTime);
      totalMinutes += perOccurrence * l.days.length;
    });
    const totalHours = Math.round((totalMinutes / 60) * 10) / 10;

    animateCounter($('#statLectures'), totalLectures);
    animateCounter($('#statFaculty'), faculty.size);
    animateCounter($('#statSubjects'), subjects.size);
    animateCounter($('#statHours'), totalHours);
    animateCounter($('#statBatches'), batches.size);
    animateCounter($('#statDays'), daysUsed.size);
  }

  /* ---------------------------------------------------------
     TIMETABLE GENERATION
  --------------------------------------------------------- */
  function getActiveDaysFor(lecList) {
    const used = new Set(lecList.flatMap(l => l.days));
    return DAYS_ORDER.filter(d => used.has(d));
  }

  /** Build sorted unique list of time boundaries -> slot ranges, scoped to a lecture subset */
  function buildTimeSlotsFor(lecList) {
    if (lecList.length === 0) return [];
    const boundaries = new Set();
    lecList.forEach(l => {
      boundaries.add(toMinutes(l.startTime));
      boundaries.add(toMinutes(l.endTime));
    });
    const sorted = Array.from(boundaries).sort((a, b) => a - b);
    const slots = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      slots.push({ start: sorted[i], end: sorted[i + 1] });
    }
    return slots;
  }

  const minutesToHHMM = (mins) => {
    const h = Math.floor(mins / 60).toString().padStart(2, '0');
    const m = (mins % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  /** Groups lectures by batch, preserving the order batches were first added */
  function groupLecturesByBatch() {
    const map = new Map();
    lectures.forEach(l => {
      const key = l.batch || 'General Batch';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(l);
    });
    return map;
  }

  function buildBatchSectionHTML(batchName, lecList, themeIndex) {
    const [c1, c2] = BATCH_THEMES[themeIndex % BATCH_THEMES.length];
    const activeDays = getActiveDaysFor(lecList);
    const slots = buildTimeSlotsFor(lecList);

    const minStart = Math.min(...lecList.map(l => toMinutes(l.startTime)));
    const maxEnd = Math.max(...lecList.map(l => toMinutes(l.endTime)));
    const rangeLabel = formatRange12(minutesToHHMM(minStart), minutesToHHMM(maxEnd));

    let rowsHTML = '';
    slots.forEach(slot => {
      let cellsHTML = '';
      activeDays.forEach(day => {
        const match = lecList.find(l =>
          l.days.includes(day) &&
          toMinutes(l.startTime) <= slot.start &&
          toMinutes(l.endTime) >= slot.end
        );

        if (match) {
          const darker = shadeColor(match.color, -25);
          cellsHTML += `
            <td class="tt-cell">
              <div class="lecture-card" style="background:linear-gradient(135deg, ${match.color}, ${darker})">
                <div class="lc-subject"><i class="fa-solid fa-book"></i> ${escapeHtml(match.subject)}</div>
                <div class="lc-meta"><i class="fa-solid fa-chalkboard-user"></i> ${escapeHtml(match.faculty)}</div>
                <span class="lc-type-badge">${match.type}</span>
              </div>
            </td>`;
        } else {
          cellsHTML += `<td class="tt-cell"><div class="empty-cell">—</div></td>`;
        }
      });

      rowsHTML += `
        <tr>
          <td class="time-cell"><i class="fa-regular fa-clock"></i> ${formatRange12(minutesToHHMM(slot.start), minutesToHHMM(slot.end))}</td>
          ${cellsHTML}
        </tr>`;
    });

    return `
      <div class="batch-section fade-up">
        <div class="batch-header" style="background:linear-gradient(135deg, ${c1}, ${c2})">
          <div class="batch-title"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(batchName)}</div>
          <div class="batch-meta">${rangeLabel} &nbsp;·&nbsp; ${activeDays.length} day${activeDays.length !== 1 ? 's' : ''} &nbsp;·&nbsp; ${lecList.length} lecture${lecList.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="table-wrapper timetable-wrapper">
          <table class="timetable">
            <thead>
              <tr><th>Time</th>${activeDays.map(d => `<th>${d}</th>`).join('')}</tr>
            </thead>
            <tbody>${rowsHTML}</tbody>
          </table>
        </div>
      </div>`;
  }

  function generateTimetable() {
    if (lectures.length === 0) {
      showToast('Add at least one lecture before generating', 'error');
      return;
    }

    const batchMap = groupLecturesByBatch();
    let html = '';
    let i = 0;
    for (const [batchName, lecList] of batchMap) {
      html += buildBatchSectionHTML(batchName, lecList, i);
      i++;
    }
    batchSectionsContainer.innerHTML = html;

    ttGenDate.textContent = `Generated: ${new Date().toLocaleDateString(undefined, { year:'numeric', month:'short', day:'numeric' })}`;

    emptyTimetable.classList.add('hidden');
    batchSectionsContainer.classList.remove('hidden');

    showToast(`Timetable generated for ${batchMap.size} batch${batchMap.size !== 1 ? 'es' : ''}`, 'success');
  }

  generateBtn.addEventListener('click', generateTimetable);

  /* ---------------------------------------------------------
     RENDER ALL
  --------------------------------------------------------- */
  function renderAll() {
    renderLectureTable();
    renderStats();
    if (lectures.length === 0) {
      batchSectionsContainer.innerHTML = '';
      emptyTimetable.classList.remove('hidden');
    }
  }

  /* ---------------------------------------------------------
     IMPORT / EXPORT JSON
  --------------------------------------------------------- */
  exportBtn.addEventListener('click', () => {
    const payload = { lectures };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timetable_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Timetable exported as JSON', 'success');
  });

  importBtn.addEventListener('click', () => importFile.click());

  importFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = JSON.parse(evt.target.result);
        if (Array.isArray(data.lectures)) {
          lectures = data.lectures;
          saveLectures();
        }
        renderAll();
        showToast('Timetable imported successfully', 'success');
      } catch {
        showToast('Invalid JSON file', 'error');
      }
      importFile.value = '';
    };
    reader.readAsText(file);
  });

  /* ---------------------------------------------------------
     RESET EVERYTHING
  --------------------------------------------------------- */
  resetBtn.addEventListener('click', () => {
    if (!confirm('This will clear all lectures. Continue?')) return;
    lectures = [];
    localStorage.removeItem(STORAGE_KEY);
    form.reset();
    resetForm();
    renderAll();
    batchSectionsContainer.innerHTML = '';
    emptyTimetable.classList.remove('hidden');
    showToast('Everything has been reset', 'warning');
  });

  /* ---------------------------------------------------------
     CLEAN EXPORT CAPTURE
     Forces light-theme colors, strips backdrop-filter (which
     html2canvas can't render — this was the cause of washed
     out / invisible-text exports when dark mode was active),
     and removes the "Weekly Timetable" / generated-date header
     so exports contain only the table itself.
  --------------------------------------------------------- */
  async function captureCleanTimetableCanvas(scale = 2) {
    const captureArea = $('#timetableCaptureArea');
    return html2canvas(captureArea, {
      scale,
      useCORS: true,
      backgroundColor: '#ffffff',
      onclone: (clonedDoc) => {
        // Force light-mode variables regardless of current theme
        clonedDoc.documentElement.removeAttribute('data-theme');
        clonedDoc.body.removeAttribute('data-theme');

        const clonedCapture = clonedDoc.getElementById('timetableCaptureArea');
        if (!clonedCapture) return;

        // Drop the "Weekly Timetable" title + generated date block
        const header = clonedCapture.querySelector('#ttHeaderInfo');
        if (header) header.remove();

        // Strip backdrop-filter / glass blur (unsupported by html2canvas,
        // it renders as a flat translucent layer instead) and force
        // solid opaque backgrounds so nothing looks washed out
        clonedCapture.style.background = '#ffffff';
        clonedCapture.querySelectorAll('*').forEach(el => {
          el.style.backdropFilter = 'none';
          el.style.webkitBackdropFilter = 'none';
          // CRITICAL FIX: elements use a "fade-up"/"rowIn" entrance
          // animation (opacity 0 -> 1). Cloning re-triggers that
          // animation from frame zero, so html2canvas was capturing
          // everything mid-fade — nearly invisible. Force it settled.
          el.style.animation = 'none';
          el.style.transition = 'none';
          el.style.opacity = '1';
          el.style.transform = 'none';
        });
        clonedCapture.querySelectorAll('.batch-section').forEach(sec => {
          sec.style.background = '#ffffff';
          sec.style.boxShadow = 'none';
        });
        clonedCapture.querySelectorAll('.glass-card').forEach(el => {
          el.style.background = '#ffffff';
        });
      }
    });
  }

  /* ---------------------------------------------------------
     PDF EXPORT (html2canvas + jsPDF)
  --------------------------------------------------------- */
  downloadPdfBtn.addEventListener('click', async () => {
    if (lectures.length === 0) {
      showToast('Generate a timetable before exporting to PDF', 'error');
      return;
    }
    showLoading('Preparing your PDF...');

    try {
      // Small delay so overlay paints before heavy canvas work
      await new Promise(r => setTimeout(r, 150));

      const canvas = await captureCleanTimetableCanvas(2.5);

      const imgData = canvas.toDataURL('image/png', 1.0);
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;

      // Solid white page background so nothing from the browser theme leaks in
      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');

      // Thin accent strip at the very top — no text
      pdf.setFillColor(79, 70, 229);
      pdf.rect(0, 0, pageWidth, 3, 'F');

      const availableWidth = pageWidth - margin * 2;
      const availableHeight = pageHeight - margin * 2;

      const imgProps = { w: canvas.width, h: canvas.height };
      const ratio = Math.min(availableWidth / imgProps.w, availableHeight / imgProps.h);
      const renderW = imgProps.w * ratio;
      const renderH = imgProps.h * ratio;
      const x = (pageWidth - renderW) / 2;
      const y = (pageHeight - renderH) / 2;

      // Rounded border frame around the table image
      pdf.setDrawColor(79, 70, 229);
      pdf.setLineWidth(0.6);
      pdf.roundedRect(x - 3, y - 3, renderW + 6, renderH + 6, 3, 3, 'S');

      pdf.addImage(imgData, 'PNG', x, y, renderW, renderH, undefined, 'FAST');

      pdf.save(`timetable_${Date.now()}.pdf`);
      showToast('PDF downloaded successfully', 'success');
    } catch (err) {
      console.error(err);
      showToast('Something went wrong generating the PDF', 'error');
    } finally {
      hideLoading();
    }
  });

  /* ---------------------------------------------------------
     WHATSAPP DP EXPORT (1080x1080 PNG)
  --------------------------------------------------------- */
  exportDpBtn.addEventListener('click', async () => {
    if (lectures.length === 0) {
      showToast('Generate a timetable before exporting a DP', 'error');
      return;
    }
    showLoading('Creating your square image...');

    try {
      await new Promise(r => setTimeout(r, 150));

      const sourceCanvas = await captureCleanTimetableCanvas(2.5);

      const SIZE = 1080;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = SIZE;
      outCanvas.height = SIZE;
      const ctx = outCanvas.getContext('2d');

      // Gradient background
      const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
      grad.addColorStop(0, '#4F46E5');
      grad.addColorStop(0.5, '#7C3AED');
      grad.addColorStop(1, '#06B6D4');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, SIZE, SIZE);

      // Rounded outer card (solid white — fully opaque so nothing looks washed out)
      const pad = 36;
      const cardX = pad, cardY = pad, cardW = SIZE - pad * 2, cardH = SIZE - pad * 2;
      roundRect(ctx, cardX, cardY, cardW, cardH, 30);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Fit the timetable image inside the full card space (no title/date header)
      const contentTop = cardY + 28;
      const contentBottom = cardY + cardH - 28;
      const contentLeft = cardX + 28;
      const contentRight = cardX + cardW - 28;
      const contentW = contentRight - contentLeft;
      const contentH = contentBottom - contentTop;

      const scaleRatio = Math.min(contentW / sourceCanvas.width, contentH / sourceCanvas.height);
      const drawW = sourceCanvas.width * scaleRatio;
      const drawH = sourceCanvas.height * scaleRatio;
      const drawX = contentLeft + (contentW - drawW) / 2;
      const drawY = contentTop + (contentH - drawH) / 2;

      ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);

      const dataUrl = outCanvas.toDataURL('image/png', 1.0);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `timetable_dp_${Date.now()}.png`;
      a.click();

      showToast('Square image ready for sharing', 'success');
    } catch (err) {
      console.error(err);
      showToast('Something went wrong creating the image', 'error');
    } finally {
      hideLoading();
    }
  });

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------------------------------------------------------
     CURRENT DATE (NAVBAR)
  --------------------------------------------------------- */
  function renderCurrentDate() {
    const now = new Date();
    $('#currentDate').textContent = now.toLocaleDateString(undefined, {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
  }

  /* ---------------------------------------------------------
     INIT
  --------------------------------------------------------- */
  function init() {
    initTheme();
    renderCurrentDate();
    loadLectures();
    renderAll();
  }

  init();
})();
