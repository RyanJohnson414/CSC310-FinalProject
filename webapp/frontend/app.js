// If the page is opened straight from disk, talk to the local Flask server.
const API = location.protocol === 'file:' ? 'http://127.0.0.1:5000' : '';

const form = document.getElementById('house-form');
const roomList = document.getElementById('room-list');
const roomsError = document.getElementById('rooms-error');
const roomSummary = document.getElementById('room-summary');
const guide = document.getElementById('guide');

const money = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
});

/* ---------- Room types ---------- */

// kind: how the model counts the room. Ames counts bathrooms separately
// from "total rooms", and the kitchen rating also sets kitchen quality.
const ROOM_TYPES = {
  bedroom: { label: 'Bedroom',       kind: 'bedroom', judge: 'Judge the flooring, walls, closets, windows and finishes.' },
  full:    { label: 'Full bathroom', kind: 'full',    judge: 'Judge the tile, vanity, tub or shower, and fixtures.' },
  half:    { label: 'Half bathroom', kind: 'half',    judge: 'Judge the tile, vanity and fixtures.' },
  kitchen: { label: 'Kitchen',       kind: 'room',    judge: 'Judge the counters, cabinets and appliances. This also sets the kitchen quality the model uses.' },
  living:  { label: 'Living room',   kind: 'room',    judge: 'Judge the flooring, walls, trim, lighting and finishes.' },
  dining:  { label: 'Dining room',   kind: 'room',    judge: 'Judge the flooring, walls, trim, lighting and finishes.' },
  family:  { label: 'Family room',   kind: 'room',    judge: 'Judge the flooring, walls, trim, lighting and finishes.' },
  office:  { label: 'Office',        kind: 'room',    judge: 'Judge the flooring, walls, trim, lighting and finishes.' },
  other:   { label: 'Other room',    kind: 'room',    judge: 'Judge the flooring, walls, trim, lighting and finishes.' },
};

// Limits match the range of houses in the Ames data.
const LIMITS = { bedroom: 8, full: 4, half: 2, rooms: 15 };

const STARTING_ROOMS = ['kitchen', 'living', 'dining', 'bedroom', 'bedroom', 'bedroom', 'full', 'full'];

/* ---------- Quality guides shown when a dropdown is focused ---------- */

const TEN_POINT = [
  ['10', 'Very excellent: custom, top-end materials'],
  ['9', 'Excellent'],
  ['8', 'Very good: upgraded finishes'],
  ['7', 'Good'],
  ['6', 'Above average'],
  ['5', 'Average: standard builder grade'],
  ['4', 'Below average'],
  ['3', 'Fair: dated or worn'],
  ['2', 'Poor'],
  ['1', 'Very poor: needs major work'],
];

const GUIDES = {
  condition: {
    intro: 'How well the whole house has been kept up: roof, systems, repairs and wear. Use 5 if it is in normal shape for its age.',
    levels: TEN_POINT,
  },
  exterior: {
    intro: 'Judge the outside materials: siding, trim and windows.',
    levels: [
      ['Excellent', 'Premium siding (brick, stone), top-quality windows'],
      ['Good', 'Above-standard materials, well kept'],
      ['Average', 'Standard vinyl or wood siding in normal shape'],
      ['Fair', 'Worn or dated materials'],
      ['Poor', 'Damaged, needs replacing'],
    ],
  },
  basement: {
    intro: 'In this data, basement quality is rated by ceiling height.',
    levels: [
      ['Excellent', '100+ inches (over 8 ft 4 in)'],
      ['Good', '90–99 inches'],
      ['Average', '80–89 inches'],
      ['Fair', '70–79 inches'],
      ['Poor', 'Under 70 inches'],
      ['None', 'House has no basement'],
    ],
  },
};

function guideFor(select) {
  if (select.dataset.guide !== 'room') return GUIDES[select.dataset.guide];
  const type = ROOM_TYPES[select.closest('.room').querySelector('.room-type').value];
  return {
    intro: type ? type.judge : 'Choose the room type, then judge its finishes and materials.',
    levels: TEN_POINT,
  };
}

function showGuide(select) {
  const info = guideFor(select);
  if (!info) return;

  const rows = info.levels.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  guide.innerHTML = `<p>${info.intro}</p><dl>${rows}</dl>`;
  guide.hidden = false;

  const box = select.getBoundingClientRect();
  const width = guide.offsetWidth;
  const left = Math.min(box.left, document.documentElement.clientWidth - width - 12);
  guide.style.left = `${Math.max(12, left) + window.scrollX}px`;
  guide.style.top = `${box.bottom + window.scrollY + 6}px`;
}

form.addEventListener('focusin', (e) => {
  if (e.target.matches('select[data-guide]')) showGuide(e.target);
});

form.addEventListener('focusout', (e) => {
  if (e.target.matches('select[data-guide]')) guide.hidden = true;
});

// Hide the guide once a choice is made so it doesn't cover the next field.
form.addEventListener('change', (e) => {
  if (e.target.matches('select[data-guide]')) guide.hidden = true;
});

/* ---------- Room list ---------- */

const typeOptions = Object.entries(ROOM_TYPES)
  .map(([value, t]) => `<option value="${value}">${t.label}</option>`).join('');
const qualityOptions = TEN_POINT.map(([v]) => `<option value="${v}">${v}</option>`).join('');

function addRoom(type = '') {
  const row = document.createElement('div');
  row.className = 'room';
  row.innerHTML = `
    <select class="room-type" aria-label="Room type">
      <option value="">Choose room…</option>${typeOptions}
    </select>
    <select class="room-quality" data-guide="room" aria-label="Room quality">
      <option value="">Rate…</option>${qualityOptions}
    </select>
    <button type="button" class="remove-room" aria-label="Remove room">×</button>`;
  row.querySelector('.room-type').value = type;
  roomList.appendChild(row);
  updateRooms();
  return row;
}

function readRooms() {
  return [...roomList.querySelectorAll('.room')].map((row) => ({
    row,
    type: row.querySelector('.room-type').value,
    quality: Number(row.querySelector('.room-quality').value) || 0,
  }));
}

function average(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

// Turns the room list into the numbers the model expects.
function roomStats() {
  const rooms = readRooms();
  const count = (kind) => rooms.filter((r) => ROOM_TYPES[r.type]?.kind === kind).length;
  const bedrooms = count('bedroom');
  const rated = rooms.filter((r) => r.quality > 0).map((r) => r.quality);
  const kitchens = rooms.filter((r) => r.type === 'kitchen' && r.quality > 0).map((r) => r.quality);
  const kitchenAvg = average(kitchens);

  return {
    rooms,
    bedrooms,
    full_bath: count('full'),
    half_bath: count('half'),
    // Ames "total rooms" counts every room above ground except bathrooms.
    total_rooms: bedrooms + count('room'),
    hasKitchen: rooms.some((r) => r.type === 'kitchen'),
    overall_qual: average(rated),
    // Kitchen is rated 1–10 like every room; the model uses a 1–5 scale.
    kitchen_qual: kitchenAvg === null ? null : Math.min(5, Math.max(1, Math.round(kitchenAvg / 2))),
  };
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function updateRooms() {
  const s = roomStats();
  const avg = s.overall_qual === null ? '–' : `${s.overall_qual.toFixed(1)} / 10`;
  roomSummary.innerHTML =
    `${plural(s.bedrooms, 'bedroom')} · ${plural(s.full_bath, 'full bath')} · ${plural(s.half_bath, 'half bath')}`
    + ` · ${plural(s.total_rooms, 'room')} not counting baths`
    + `<br>Average quality: <strong>${avg}</strong>`;
}

document.getElementById('add-room').addEventListener('click', () => {
  addRoom().querySelector('.room-type').focus();
});

roomList.addEventListener('click', (e) => {
  if (!e.target.matches('.remove-room')) return;
  e.target.closest('.room').remove();
  updateRooms();
});

roomList.addEventListener('change', (e) => {
  e.target.classList.toggle('invalid', !e.target.value);
  updateRooms();
});

function roomProblems(s) {
  const problems = [];
  const missingType = s.rooms.filter((r) => !r.type).length;
  const unrated = s.rooms.filter((r) => !r.quality).length;

  if (!s.rooms.length) problems.push('Add the rooms in the house.');
  if (missingType) problems.push(`${plural(missingType, 'room')} still need a room type.`);
  if (unrated) problems.push(`${plural(unrated, 'room')} still need a quality rating.`);
  if (s.rooms.length && !s.hasKitchen) problems.push('Add at least one kitchen.');
  if (s.bedrooms > LIMITS.bedroom) problems.push(`At most ${LIMITS.bedroom} bedrooms.`);
  if (s.full_bath > LIMITS.full) problems.push(`At most ${LIMITS.full} full bathrooms.`);
  if (s.half_bath > LIMITS.half) problems.push(`At most ${LIMITS.half} half bathrooms.`);
  if (s.total_rooms > LIMITS.rooms) problems.push(`At most ${LIMITS.rooms} rooms not counting bathrooms.`);
  return problems;
}

/* ---------- Validation and submit ---------- */

function setFieldError(el, message) {
  const field = el.closest('.field');
  if (!field) return;
  field.classList.toggle('invalid', Boolean(message));
  let msg = field.querySelector('.field-error');
  if (message) {
    if (!msg) {
      msg = document.createElement('span');
      msg.className = 'field-error';
      field.appendChild(msg);
    }
    msg.textContent = message;
  } else if (msg) {
    msg.remove();
  }
}

function validateForm() {
  let firstBad = null;

  form.querySelectorAll('.field input, .field select').forEach((el) => {
    let message = '';
    if (el.validity.valueMissing) message = 'Required';
    else if (!el.checkValidity()) message = `Enter a value from ${el.min} to ${el.max}`;
    setFieldError(el, message);
    if (message && !firstBad) firstBad = el;
  });

  const yearRemod = form.elements.year_remod;
  if (yearRemod.value && !yearRemod.closest('.field').classList.contains('invalid')
      && Number(yearRemod.value) < Number(form.elements.year_built.value)) {
    setFieldError(yearRemod, 'Cannot be before the year built');
    firstBad = firstBad || yearRemod;
  }

  const s = roomStats();
  const problems = roomProblems(s);
  s.rooms.forEach(({ row, type, quality }) => {
    row.querySelector('.room-type').classList.toggle('invalid', !type);
    row.querySelector('.room-quality').classList.toggle('invalid', !quality);
  });
  roomsError.hidden = problems.length === 0;
  roomsError.textContent = problems.join(' ');
  if (problems.length && !firstBad) {
    firstBad = roomList.querySelector('select.invalid') || document.getElementById('add-room');
  }

  if (firstBad) firstBad.focus();
  return !firstBad;
}

function payload() {
  const data = {};
  form.querySelectorAll('.field input, .field select').forEach((el) => {
    data[el.name] = Number(el.value);
  });
  // Empty remodel year means it was never remodeled; Ames records that as the year built.
  if (!form.elements.year_remod.value) data.year_remod = data.year_built;

  const s = roomStats();
  Object.assign(data, {
    bedrooms: s.bedrooms,
    full_bath: s.full_bath,
    half_bath: s.half_bath,
    total_rooms: s.total_rooms,
    overall_qual: s.overall_qual,
    kitchen_qual: s.kitchen_qual,
  });
  return data;
}

const priceEl = document.getElementById('price');
const rangeEl = document.getElementById('range');
const detailsEl = document.getElementById('details');
const qualUsedEl = document.getElementById('qual-used');
const kitchenUsedEl = document.getElementById('kitchen-used');
const formErrorEl = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-btn');
const KITCHEN_LABELS = ['', 'Poor', 'Fair', 'Average', 'Good', 'Excellent'];

function showFormError(message) {
  formErrorEl.textContent = message;
  formErrorEl.hidden = !message;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  showFormError('');
  if (!validateForm()) return;

  const data = payload();
  submitBtn.disabled = true;
  submitBtn.textContent = 'Estimating…';
  try {
    const res = await fetch(`${API}/api/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json();

    if (!res.ok) {
      const messages = [];
      Object.entries(body.errors || {}).forEach(([name, message]) => {
        if (form.elements[name]) setFieldError(form.elements[name], message);
        else messages.push(message);
      });
      showFormError(messages.length
        ? `Check the rooms: ${messages.join(', ')}.`
        : 'Some values need fixing. Check the highlighted fields.');
      return;
    }

    priceEl.textContent = money.format(body.price);
    rangeEl.textContent = `Likely between ${money.format(body.low)} and ${money.format(body.high)}`;
    qualUsedEl.textContent = `${body.overall_qual_used.toFixed(1)} / 10`;
    kitchenUsedEl.textContent = KITCHEN_LABELS[data.kitchen_qual];
    detailsEl.hidden = false;
  } catch {
    showFormError('Could not reach the server. Make sure app.py is running.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Estimate price';
  }
});

// Clear a field's error as soon as the user edits it.
form.addEventListener('input', (e) => {
  if (e.target.closest('.field')) setFieldError(e.target, '');
});

/* ---------- Model info ---------- */

fetch(`${API}/api/model`)
  .then((r) => r.json())
  .then((m) => {
    document.getElementById('model-note').textContent =
      `Random forest model · R² ${m.r2} on held-out sales · average error ±${money.format(m.mae)} · Ames, Iowa sales 2006–2010`;
  })
  .catch(() => {});

STARTING_ROOMS.forEach((type) => addRoom(type));
