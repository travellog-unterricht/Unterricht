/* Travel Log · Unterricht – App-Logik
   Daten liegen lokal im Gerät (IndexedDB). Abgleich zwischen Geräten über eine Sync-Datei (AirDrop / Speichern unter). */
'use strict';
const APP_VERSION = '1.30.0'
/* Ferien und freie Tage Schuljahr 2026/27 (Stand 8.12.2026) */
const HOL_2627 = [
  { name: 'Weihnachtsferien', from: '2026-12-23', to: '2027-01-09' },
  { name: 'Faschingsferien', from: '2027-02-05', to: '2027-02-12' },
  { name: 'Kommunikationsprüfung (Unterricht entfällt)', from: '2027-02-22', to: '2027-02-24' },
  { name: 'Osterferien', from: '2027-03-25', to: '2027-04-02' },
  { name: 'Christi Himmelfahrt & beweglicher Ferientag', from: '2027-05-06', to: '2027-05-07' },
  { name: 'Pfingstferien', from: '2027-05-17', to: '2027-05-28' },
  { name: 'Sommerferien', from: '2027-07-29', to: '2027-09-11' }
];;
const DB_NAME = 'tl-unterricht';
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
const DAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const CATS = ['Korrektur', 'Kopieren', 'Orga'];
const SUBJECTS = { E: 'Englisch', KL: 'Klassenlehrerstunde', WBS: 'WBS', GK: 'Gemeinschaftskunde', Rel: 'Religion', RFL: 'Ready for Life' };

/* ---------- Standarddaten (aus dem Stundenplan 2026/27) ---------- */
function defaultSettings() {
  return {
    id: 'settings', type: 'settings', updatedAt: 1,
    yearLabel: '2026/27', yearStart: '2026-09-14', yearEnd: '2027-07-28',
    classes: [
      { id: '7b', name: '7b', color: '#2f6b88', size: 28 },
      { id: '8c', name: '8c', color: '#3f7a4a', size: 28 },
      { id: '10a', name: '10a', color: '#8e2f3a', size: 28 },
      { id: '10b', name: '10b', color: '#6a4c86', size: 28 },
      { id: '10ad', name: '10ad', color: '#26406b', size: 18 }
    ],
    periods: [['7:45', '8:30'], ['8:35', '9:20'], ['9:40', '10:25'], ['10:30', '11:10'], ['11:10', '11:55'], ['12:10', '12:55'], ['13:00', '13:45']],
    slots: {
      '0-0': ['10a', 'KL'], '0-1': ['10a', 'WBS'], '0-3': ['7b', 'E'], '0-4': ['7b', 'E'],
      '1-1': ['7b', 'E'], '1-2': ['10a', 'E'], '1-3': ['8c', 'E'], '1-4': ['8c', 'E'], '1-5': ['10ad', 'Rel'], '1-6': ['10ad', 'Rel'],
      '2-3': ['10a', 'E'], '2-4': ['10a', 'E'],
      '3-2': ['8c', 'E'], '3-3': ['7b', 'E'], '3-5': ['8c', 'RFL'], '3-6': ['8c', 'RFL'],
      '4-0': ['8c', 'E'], '4-2': ['10a', 'E'], '4-3': ['10b', 'GK'], '4-4': ['10a', 'GK']
    },
    holidays: [
      { name: 'Herbstferien', from: '2026-10-26', to: '2026-10-31' },
      ...HOL_2627.map(h => ({ ...h }))
    ],
    syncWithTools: true
  };
}
const DEFAULT_TOOLS = [
  { file: 'Vokabeltest-Generator Klasse 10.html', name: 'Vokabeltest Klasse 10', desc: 'Short Tests A/B mit Lösungen', classes: ['10a', '10b'] },
  { file: 'Vokabeltest-Generator USA.html', name: 'Vokabeltest USA', desc: 'Zoom in, Units 1–5, AE/BE', classes: ['10a'] },
  { file: 'topics7_Testgenerator.html', name: 'topics 7 Testgenerator', desc: 'Short Tests aus den Track-Sätzen', classes: ['7b'] },
  { file: 'Irregular Verbs Short Test Generator.html', name: 'Irregular Verbs', desc: 'Short Test Generator', classes: ['7b', '8c'] },
  { file: 'Notenschluessel.html', name: 'Notenschlüssel', desc: 'Linear, Note 1,0–6,0', classes: [] }
];

/* ---------- Hilfsfunktionen ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const wd = (x.getDay() + 6) % 7; return addDays(x, -wd); };
const todayIso = () => iso(new Date());
const fmtShort = s => { const d = parse(s); return d.getDate() + '.' + (d.getMonth() + 1) + '.'; };
const fmtDay = s => { const d = parse(s); return DAYS_LONG[(d.getDay() + 6) % 7].slice(0, 2) + ' ' + fmtShort(s); };
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); }
const emptyStamp = t => '<p class="empty stamped"><span class="stamp big">' + t + '</span></p>';
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const extOf = n => (n.split('.').pop() || '').toUpperCase().slice(0, 4);

/* ---------- Speicher (IndexedDB) ---------- */
let db;
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('records', { keyPath: 'id' }); d.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = (store, mode, fn) => new Promise((res, rej) => { const t = db.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); });
const idbGetAll = store => new Promise((res, rej) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbGet = (store, key) => new Promise((res, rej) => { const r = db.transaction(store).objectStore(store).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbKeys = store => new Promise((res, rej) => { const r = db.transaction(store).objectStore(store).getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const R = new Map(); // alle Datensätze im Speicher
let S; // Einstellungen
function put(rec) { if (rec.virtual) return Promise.resolve(); rec.updatedAt = Date.now(); R.set(rec.id, rec); if (rec.type === 'settings') S = rec; return tx('records', 'readwrite', s => s.put(rec)); }
function del(rec) { rec.deleted = true; return put(rec); } // Grabstein, damit Löschen auch beim Abgleich ankommt
const putBlob = (id, blob) => tx('blobs', 'readwrite', s => s.put(blob, id));
const blobKey = id => { const r = R.get(id); return (r && r.blobRef) || id; };
const liveBlobUsers = key => [...R.values()].filter(x => !x.deleted && !x.purged && (x.blobRef || x.id) === key);
const getBlob = id => idbGet('blobs', blobKey(id));
const delBlob = id => { const key = blobKey(id); if (liveBlobUsers(key).some(x => x.id !== id)) return Promise.resolve(); return tx('blobs', 'readwrite', s => s.delete(key)); }; // gemeinsam genutzte Dateien erst löschen, wenn keiner sie mehr braucht
const allRaw = type => [...R.values()].filter(r => r.type === type && !r.deleted);
/* Druck-To-dos (1.24): jede Datei mit Kopien zu einer Stunde erscheint als To-do, fällig am Tag der Stunde. Erledigt = Datei verteilt. */
const printTodos = () => allRaw('file').filter(f => f.mode === 'copy' && f.lessonId && !f.purged).map(f => { const l = lessonFromId(f.lessonId) || R.get(f.lessonId) || {};
  return { id: 'pf:' + f.id, type: 'todo', virtual: true, fileId: f.id, title: f.name.replace(/\.[^.]+$/, '') + ' drucken', info: [(+f.copies || 0) + '×', f.info].filter(Boolean).join(' · '), due: l.date || '', cls: f.cls, lessonId: f.lessonId, cat: 'Kopieren', done: !!f.distributed, doneAt: f.distAt || 0 }; });
const EXAM_MAKE = /short|vokabel|klassenarbeit|test/i;
function examTodos() {
  const out = [], sy0 = iso(addDays(new Date(), -120));
  for (const r of allRaw('lesson')) { if (!r.exam || r.date < sy0) continue; const l = lessonFromId(r.id) || r; if (!l.exam || l.status === 'ausgefallen' || l.status === 'verlegt') continue;
    const bewerten = /gfs|präsentation/i.test(l.exam);
    if (EXAM_MAKE.test(l.exam) && !bewerten) { const it = schoolDaysFrom(iso(addDays(parse(l.date), -1)), -1); let d = l.date; for (let i = 0; i < 5; i++) { const v = it.next().value; if (!v) break; d = v; }
      out.push({ id: 'xp:' + r.id, type: 'todo', virtual: true, title: l.exam + ' erstellen', info: (l.topic ? l.topic + ' · ' : '') + 'am ' + fmtDay(l.date), due: d, cls: l.cls, lessonId: r.id, cat: 'Orga', done: !!r.examPrep, doneAt: r.examPrep || 0 }); }
    const nd = schoolDaysFrom(iso(addDays(parse(l.date), 1))).next().value || l.date;
    out.push({ id: 'xc:' + r.id, type: 'todo', virtual: true, title: l.exam + (bewerten ? ' bewerten' : ' korrigieren'), info: 'vom ' + fmtDay(l.date), due: nd, cls: l.cls, lessonId: r.id, cat: 'Korrektur', done: !!r.examCorr, doneAt: r.examCorr || 0 }); }
  return out;
}
const all = type => type === 'todo' ? [...allRaw('todo'), ...printTodos(), ...examTodos()] : allRaw(type);

/* ---------- Stundenplan-Logik ---------- */
const cls = id => S.classes.find(c => c.id === id) || { id, name: id, color: '#5f6b78', size: 28 };
const color = id => cls(id).color;
const subjName = s => SUBJECTS[s] || s;
/* Ferienbilder: Datensatz 'holimg' (für den Abgleich), Bild-URL im Speicher zwischengehalten */
const holImgUrl = {};
async function loadHolImgs() { for (const r of all('holimg')) if (!holImgUrl[r.id]) { const b = await getBlob(r.id); if (b) holImgUrl[r.id] = URL.createObjectURL(b); } }
// Eingebaute Ferienstempel (Bildmaterial von Steffi), passend zum Namen; eigene Bilder haben Vorrang
const HOL_BUILTIN = [[/herbst/i, 'herbst'], [/weihnacht/i, 'weihnachten'], [/oster/i, 'ostern'], [/himmelfahrt/i, 'himmelfahrt'], [/pfingstmontag/i, 'pfingstmontag'], [/pfingst/i, 'pfingsten'], [/sommer/i, 'sommer']];
const holBuiltin = name => { const m = HOL_BUILTIN.find(([re]) => re.test(name || '')); return m ? 'icons/ferien/' + m[1] + '.webp' : ''; };
const holImgOf = h => !h ? '' : (h.img && holImgUrl[h.img]) || holBuiltin(h.name) || (S.holDefaultImg && holImgUrl[S.holDefaultImg]) || 'icons/ferien/frei.webp';
async function shrinkImage(file, max = 1200) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.85));
  } catch (e) { return file; } finally { URL.revokeObjectURL(url); }
}
async function saveHolImg(file) { const id = uid(), blob = await shrinkImage(file); await putBlob(id, blob); await put({ id, type: 'holimg', name: file.name, mime: blob.type, size: blob.size, blobAt: Date.now() }); holImgUrl[id] = URL.createObjectURL(blob); return id; }
function holidayOn(dIso) { return S.holidays.find(h => dIso >= h.from && dIso <= h.to); }
function lessonId(dIso, p) { return 'L:' + dIso + ':' + p; }
function slotFor(dIso, p) { const wd = (parse(dIso).getDay() + 6) % 7; return wd < 5 ? S.slots[wd + '-' + p] : null; }
/* Stunde an Datum/Stunde: Plan-Eintrag + gespeicherte Inhalte */
function lessonAt(dIso, p) {
  const rec = R.get(lessonId(dIso, p));
  const slot = slotFor(dIso, p);
  if (rec && !rec.deleted && rec.cls) return { ...rec, cls: rec.cls, subj: rec.subj };
  if (!slot) return null;
  return { id: lessonId(dIso, p), type: 'lesson', date: dIso, p, cls: slot[0], subj: slot[1], topic: '', status: 'geplant', exam: '', virtual: true };
}
function ensureLesson(l) { let rec = R.get(l.id); if (!rec || rec.deleted) { rec = { id: l.id, type: 'lesson', date: l.date, p: l.p, cls: l.cls, subj: l.subj, topic: '', status: 'geplant', exam: '' }; } return rec; }
/* Doppelstunden: aufeinanderfolgende Stunden mit gleicher Klasse und gleichem Fach bilden eine Einheit */
const joins = (a, b) => !!(a && b && a.cls === b.cls && a.subj === b.subj && (a.status === 'verlegt') === (b.status === 'verlegt'));
function unitAt(dIso, p) {
  if (!lessonAt(dIso, p)) return null;
  let st = p; while (st > 0 && joins(lessonAt(dIso, st - 1), lessonAt(dIso, st))) st--;
  let en = st; while (en + 1 < S.periods.length && joins(lessonAt(dIso, en), lessonAt(dIso, en + 1))) en++;
  return { ...lessonAt(dIso, st), len: en - st + 1 };
}
const unitIds = l => Array.from({ length: l.len || 1 }, (_, i) => lessonId(l.date, l.p + i));
const perLabel = l => (l.len > 1 ? (l.p + 1) + '.–' + (l.p + l.len) + '.' : (l.p + 1) + '.');
const timeLabel = l => S.periods[l.p][0] + '–' + S.periods[l.p + (l.len || 1) - 1][1];
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const pauseBefore = r => r > 0 && toMin(S.periods[r][0]) - toMin(S.periods[r - 1][1]) >= 10; // Pause ab 10 Minuten Abstand
/* Pausenaufsichten: feste Aufsichten in S.duties ('Wochentag-Stunde nach der Pause' → Ort), einzelne Tage als Datensatz 'D:Datum:Stunde' */
const pauseList = () => S.periods.map((_, r) => r).filter(pauseBefore);
const pauseLabel = r => S.periods[r - 1][1] + '–' + S.periods[r][0];
const dutyId = (dIso, r) => 'D:' + dIso + ':' + r;
function dutyAt(dIso, r) {
  if (holidayOn(dIso)) return null;
  const wd = (parse(dIso).getDay() + 6) % 7, fixed = (S.duties || {})[wd + '-' + r];
  const rec = R.get(dutyId(dIso, r));
  if (rec && !rec.deleted) return rec.off ? null : { place: rec.place || '', fixed: !!fixed, rec };
  return fixed !== undefined && wd < 5 ? { place: fixed, fixed: true } : null;
}
const dutyText = du => 'Aufsicht' + (du.place ? ' · ' + du.place : '');
function editDuty(dIso, r) {
  const du = dutyAt(dIso, r), dd = parse(dIso), wd = (dd.getDay() + 6) % 7, k = wd + '-' + r;
  const fixed = (S.duties || {})[k] !== undefined;
  const d = dialog('<h2>Pausenaufsicht</h2><p style="margin-top:0">' + DAYS_LONG[wd] + ', ' + fmtShort(dIso) + ' · Pause ' + esc(pauseLabel(r)) + '</p>' +
    '<label class="f">Ort (optional)</label><input class="t" name="place" placeholder="z. B. Hof, Aula, Bushaltestelle" value="' + esc(du ? du.place : ((S.duties || {})[k] || '')) + '">' +
    '<label class="f">Gilt für</label><div class="row"><label><input type="radio" name="scope" value="day"' + (fixed ? '' : ' checked') + '> nur diesen Tag</label><label><input type="radio" name="scope" value="week"' + (fixed ? ' checked' : '') + '> jeden ' + DAYS_LONG[wd] + '</label></div>' +
    (du ? '<div class="row" style="margin-top:12px">' + (fixed ? '<button type="button" class="btn ghost small" id="duOff">Entfällt an diesem Tag</button><button type="button" class="btn danger small" id="duDelAll">Jeden ' + DAYS_LONG[wd] + ' entfernen</button>' : '<button type="button" class="btn danger small" id="duDel">Aufsicht entfernen</button>') + '</div>' : ''),
    f => {
      const place = f.place.value.trim();
      if (f.scope.value === 'week') { S.duties = { ...(S.duties || {}), [k]: place }; const rec = R.get(dutyId(dIso, r)); (rec && !rec.deleted ? del(rec) : Promise.resolve()).then(() => put(S)).then(render); }
      else put({ id: dutyId(dIso, r), type: 'duty', date: dIso, p: r, place, off: false }).then(render);
      toast('Aufsicht gespeichert');
    }, 'Speichern');
  const on = (id, fn) => { const b = d.querySelector(id); if (b) b.onclick = async () => { d.close(); await fn(); render(); }; };
  on('#duOff', async () => { await put({ id: dutyId(dIso, r), type: 'duty', date: dIso, p: r, place: '', off: true }); toast('Aufsicht entfällt am ' + fmtShort(dIso)); });
  on('#duDelAll', async () => { const S2 = { ...S.duties }; delete S2[k]; S.duties = S2; await put(S); const rec = R.get(dutyId(dIso, r)); if (rec && !rec.deleted) await del(rec); toast('Feste Aufsicht am ' + DAYS_LONG[wd] + ' entfernt'); });
  on('#duDel', async () => { const rec = R.get(dutyId(dIso, r)); if (rec) await del(rec); toast('Aufsicht entfernt'); });
}
function lessonsOfDay(dIso) { if (holidayOn(dIso)) return []; const out = []; S.periods.forEach((_, p) => { const u = unitAt(dIso, p); if (u && u.p === p) out.push(u); }); return out; }
function* schoolDaysFrom(dIso, dir = 1, max = 400) { let d = parse(dIso); for (let i = 0; i < max; i++) { const wd = (d.getDay() + 6) % 7; const s = iso(d); if (wd < 5 && !holidayOn(s)) yield s; d = addDays(d, dir); } }
function nextLessonOf(l, dir = 1) {
  for (const d of schoolDaysFrom(l.date, dir)) {
    let ls = lessonsOfDay(d); if (dir < 0) ls = ls.reverse();
    for (const x of ls) {
      if (d === l.date && (dir > 0 ? x.p <= l.p : x.p >= l.p)) continue;
      if (x.cls === l.cls && x.subj === l.subj && x.status !== 'verlegt' && x.status !== 'ausgefallen') return x;
    }
  }
  return null;
}
function hwCheckOf(l) { if (l.sub) return null; const x = nextLessonOf(l, -1); return x && x.hw ? x : null; }
const hwBox = l => { const x = hwCheckOf(l); return x ? '<div class="hwcheck"><b>HA kontrollieren</b>' + esc(x.hw) + '<small>aufgegeben ' + fmtDay(x.date) + '</small></div>' : ''; };
function lastWithTopic(l) { let x = l; for (let i = 0; i < 40; i++) { x = nextLessonOf(x, -1); if (!x) return null; if ((x.topic || x.notes) && x.status !== 'ausgefallen') return x; } return null; }
const todosOfLesson = id => all('todo').filter(t => t.lessonId === id);
const filesOfLesson = id => all('file').filter(f => f.lessonId === id);
/* Audio & Video (1.20): mode 'media', keine Kopien, ▶ Abspielen */
const MEDIA_RE = /\.(mp3|m4a|aac|wav|mp4|m4v|mov)$/i;
const isMediaFile = f => /^(audio|video)\//.test(f.type || f.mime || '') || MEDIA_RE.test(f.name || '');
const isMedia = f => f && f.mode === 'media';
const isVideo = f => /^video\//.test(f.mime || '') || /\.(mp4|m4v|mov)$/i.test(f.name || '');
let mediaUrl = null;
async function playMedia(id) {
  const f = R.get(id); if (!f) return; const blob = await getBlob(id);
  if (!blob) { toast('Datei fehlt auf diesem Gerät – bitte abgleichen'); return; }
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: f.mime || mimeOf(f.name) }));
  const d = $('#mediadlg'), v = isVideo(f);
  d.className = 'media' + (v ? ' video' : '');
  d.innerHTML = '<div class="mhead"><span class="ext">' + esc(extOf(f.name)) + '</span><b>' + esc(f.name) + '</b><button class="closebtn" id="mdClose" aria-label="Schließen" title="Schließen">✕</button></div>' +
    (v ? '<video controls playsinline autoplay src="' + mediaUrl + '"></video>' : '<audio controls autoplay src="' + mediaUrl + '"></audio>');
  const stop = () => { const m = d.querySelector('audio,video'); if (m) { m.pause(); m.removeAttribute('src'); m.load(); } d.innerHTML = ''; if (mediaUrl) { URL.revokeObjectURL(mediaUrl); mediaUrl = null; } };
  d.onclose = stop; $('#mdClose').onclick = () => d.close();
  if (d.open) d.close(); d.onclose = stop; d.showModal();
}
const fileBtns = f => f.purged ? '' : isMedia(f) ? '<button class="btn small" data-play="' + esc(f.id) + '">▶ Abspielen</button><button class="btn ghost small" data-share="' + esc(f.id) + '">Teilen ⇪</button>' : '<button class="btn ghost small" data-fopen="' + esc(f.id) + '">Öffnen</button><button class="btn ghost small" data-share="' + esc(f.id) + '">Teilen ⇪</button>';
const fileName = f => f.purged ? '<span class="nm gone" title="Beim Aufräumen entfernt">' + esc(f.name) + ' <small>· Datei entfernt</small></span>' : '<span class="nm fopen" role="button" tabindex="0" title="' + (isMedia(f) ? 'Abspielen" data-play="' : 'Öffnen" data-fopen="') + esc(f.id) + '">' + esc(f.name) + '</span>';
const planFilesOf = id => all('planfile').filter(f => f.lessonId === id);
const prevHTML = last => last ? '<div class="prev"><b>' + fmtDay(last.date) + '</b>' + (last.topic ? esc(last.topic) : '<i>ohne Thema</i>') + (last.notes ? '<span class="pnote"><b>Bemerkung</b>' + esc(last.notes) + '</span>' : '') + '</div>' : '<div class="prev"><b>–</b>noch nichts eingetragen</div>';
function upcomingLessonsOf(clsId, n = 12) { const out = []; for (const d of schoolDaysFrom(todayIso())) { for (const l of lessonsOfDay(d)) if (!clsId || l.cls === clsId) out.push(l); if (out.length >= n) break; } return out.slice(0, n); }
const unitLabel = id => { const u = lessonFromId(id); return u ? fmtDay(u.date) + ', ' + perLabel(u) : shortLabel(id); };
const shortLabel = id => { const m = /^L:(\d{4}-\d\d-\d\d):(\d+)$/.exec(id || ''); return m ? fmtDay(m[1]) + ', ' + (+m[2] + 1) + '.' : ''; };
function lessonStamp(l) {
  if (l.exam) return l.exam;
  if (l.status === 'ausgefallen') return 'Entfällt';
  if (l.status === 'verlegt') { const m = /^L:(\d{4}-\d\d-\d\d):(\d+)$/.exec(l.movedTo || ''); return m ? '→ ' + DAYS[(parse(m[1]).getDay() + 6) % 7] + ' ' + (+m[2] + 1) + '.' : 'verlegt'; }
  if (l.movedFrom) return 'verlegt';
  if (l.sub) return 'Vertr.';
  if (l.changed) return 'geändert';
  return '';
}
const lessonLabel = l => fmtDay(l.date) + ', ' + perLabel(l) + ' Std · ' + cls(l.cls).name + ' ' + l.subj;

/* ---------- Zustand & Navigation ---------- */
let view = 'woche', weekStart = monday(new Date()), selected = null;
const ui = { todoCat: 'Alle', todoCls: '', hideDone: true, fileFilter: 'offen', fileCls: '' };
function go(v) {
  if (v !== view) ui.fileQ = ''; view = v; localStorage.setItem('tl-view', v);
  document.querySelectorAll('#nav button[data-v]').forEach(b => { if (b.dataset.v === v) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  render(); $('#main').scrollTop = 0;
}
function render() {
  { const d = new Date(); $('#brandDate').textContent = DAYS_LONG[(d.getDay() + 6) % 7].slice(0, 2) + ', ' + d.getDate() + '. ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  renderBadges(); renderSyncInfo();
  ({ heute: renderToday, woche: renderWeek, todo: renderTodos, dateien: renderFiles, tools: renderTools, logbuch: renderLog, sync: renderSync, settings: renderSettings })[view]();
  if (lesRefresh && $('#lesdlg').open) lesRefresh();
}
let lesRefresh = null;
/* ---------- Logbuch (1.25): Klassenbuch, Tests, Suche ---------- */
function schoolYear() { const d = new Date(), y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; const inY = v => v && v >= y + '-08-01' && v <= (y + 1) + '-09-30'; return { y, from: inY(S.yearStart) ? S.yearStart : y + '-09-01', h2: (y + 1) + '-02-01', to: inY(S.yearEnd) ? S.yearEnd : (y + 1) + '-07-31' }; }
const hjOf = (d, sy) => d < sy.h2 ? 1 : 2;
function classBook(c, part) {
  const sy = schoolYear(), from = part === 2 ? sy.h2 : sy.from, to = part === 1 ? iso(addDays(parse(sy.h2), -1)) : sy.to, td = todayIso(), end = to < td ? to : td;
  const out = []; for (let d = parse(from); iso(d) <= end; d = addDays(d, 1)) { const di = iso(d); if (d.getDay() % 6 === 0) continue; for (const l of lessonsOfDay(di)) if (l.cls === c) out.push(l); }
  return out;
}
const lessonNote = l => [l.status === 'ausgefallen' ? 'entfällt' : '', l.status === 'verlegt' ? 'verlegt ' + (lessonStamp(l) || '') : '', l.movedFrom ? 'verlegt' : '', l.sub ? 'Vertretung' : '', l.changed ? 'geändert' : '', l.exam || ''].filter(Boolean).join(' · ');
function renderLog() {
  const el = $('#v-logbuch'); ui.logTab = ui.logTab || 'kb'; const sy = schoolYear();
  if (!ui.logCls || !cls(ui.logCls).name) ui.logCls = (S.classes[0] || {}).id || '';
  if (!ui.logPart) ui.logPart = hjOf(todayIso(), sy);
  const tabs = '<div class="seg" id="lgTabs">' + [['kb', 'Klassenbuch'], ['tests', 'Tests'], ['suche', 'Suche']].map(([k, n]) => '<button data-lt="' + k + '"' + (ui.logTab === k ? ' aria-pressed="true"' : '') + '>' + n + '</button>').join('') + '</div>';
  let body = '';
  if (ui.logTab === 'kb') {
    const ls = classBook(ui.logCls, ui.logPart), held = ls.filter(l => l.status !== 'ausgefallen' && l.status !== 'verlegt'), no = held.filter(l => !l.topic).length;
    body = '<div class="row lgbar">' + clsChips(ui.logCls, 'lgcls').replace('<button class="chip" data-lgcls=""' + (!ui.logCls ? ' aria-pressed="true"' : '') + '>Alle Klassen</button>', '') +
      '<div class="seg">' + [[1, '1. Halbjahr'], [2, '2. Halbjahr'], [0, 'Schuljahr']].map(([k, n]) => '<button data-lp="' + k + '"' + (ui.logPart === k ? ' aria-pressed="true"' : '') + '>' + n + '</button>').join('') + '</div>' +
      '<button class="btn" id="lgPdf"' + (ls.length ? '' : ' disabled') + '>PDF erstellen</button></div>' +
      '<p class="note">' + held.length + ' Stunden gehalten' + (ls.length - held.length ? ' · ' + (ls.length - held.length) + ' entfallen/verlegt' : '') + (no ? ' · <b style="color:var(--shield)">' + no + ' ohne Thema</b>' : '') + ' · bis heute</p>' +
      (ls.length ? '<table class="ftable kbtable"><tr><th>Datum</th><th>Std.</th><th>Fach</th><th>Thema</th><th>Hausaufgabe</th><th>Vermerk</th></tr>' + ls.map(l => '<tr data-lgo="' + esc(l.id) + '" class="' + (l.status === 'ausgefallen' || l.status === 'verlegt' ? 'dist' : '') + '"><td class="mono">' + fmtDay(l.date) + '</td><td class="mono">' + perLabel(l) + '</td><td>' + esc(l.subj) + '</td><td>' + (l.topic ? esc(l.topic) : '<i style="color:var(--shield)">fehlt</i>') + '</td><td>' + esc(l.hw || '') + '</td><td>' + esc(lessonNote(l)) + '</td></tr>').join('') + '</table>' : emptyStamp('Noch keine Stunden'));
  } else if (ui.logTab === 'tests') {
    const ex = all('lesson').filter(r => r.exam && r.date >= sy.from && r.date <= sy.to).map(r => lessonFromId(r.id) || r).filter(r => r.exam);
    const td = todayIso();
    body = '<div class="testgrid">' + S.classes.map(c => { const list = ex.filter(r => r.cls === c.id).sort((a, b) => a.date.localeCompare(b.date)); if (!list.length) return '';
      const cnt = hj => { const m = {}; list.filter(r => hjOf(r.date, sy) === hj && r.status !== 'ausgefallen').forEach(r => m[r.exam] = (m[r.exam] || 0) + 1); return Object.entries(m).map(([k, v]) => v + '× ' + esc(k)).join(', ') || '–'; };
      return '<div class="card tcard" style="--c:' + esc(c.color) + '"><h2><span class="pill" style="--c:' + esc(c.color) + '">' + esc(c.name) + '</span></h2><p class="tcount"><b>1. HJ</b> ' + cnt(1) + '<br><b>2. HJ</b> ' + cnt(2) + '</p>' +
        list.map(r => '<div class="trow2' + (r.date < td ? ' past' : '') + '" data-lgo="' + esc(r.id) + '"><span class="mono">' + fmtDay(r.date) + '</span><span class="stamp">' + esc(r.exam) + '</span><span class="tt">' + esc(r.topic || '') + (r.status === 'ausgefallen' ? ' <i>(entfällt)</i>' : '') + '</span></div>').join('') + '</div>'; }).join('') + '</div>';
    if (!ex.length) body = emptyStamp('Noch keine Tests markiert');
    body += '<p class="note">Tests markierst du in der Woche über ··· → „Test / Klassenarbeit markieren“ oder über eingelesene Einheiten.</p>';
  } else {
    body = '<input class="t" id="lgQ" type="search" placeholder="Suchen in Themen, Abläufen, Hausaufgaben, To-dos, Dateien …" value="' + esc(ui.logQ || '') + '" enterkeyhint="search" autocomplete="off"><div id="lgRes"></div>';
  }
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Logbuch · Schuljahr ' + esc(S.yearLabel || (sy.y + '/' + String(sy.y + 1).slice(2))) + '</span><h1>' + ({ kb: 'Klassenbuch', tests: 'Tests & Klassenarbeiten', suche: 'Suche' })[ui.logTab] + '</h1></div>' + tabs + '</div>' + body;
  el.querySelectorAll('[data-lt]').forEach(b => b.onclick = () => { ui.logTab = b.dataset.lt; render(); if (ui.logTab === 'suche') setTimeout(() => $('#lgQ') && $('#lgQ').focus(), 30); });
  el.querySelectorAll('[data-lgcls]').forEach(b => b.onclick = () => { ui.logCls = b.dataset.lgcls; render(); });
  el.querySelectorAll('[data-lp]').forEach(b => b.onclick = () => { ui.logPart = +b.dataset.lp; render(); });
  el.querySelectorAll('[data-lgo]').forEach(b => b.onclick = () => openLesson(b.dataset.lgo));
  if ($('#lgPdf')) $('#lgPdf').onclick = () => makeBookPDF(ui.logCls, ui.logPart).catch(e => toast('PDF konnte nicht erstellt werden: ' + e.message));
  if ($('#lgQ')) { let tm = null; $('#lgQ').oninput = e => { ui.logQ = e.target.value; clearTimeout(tm); tm = setTimeout(searchResults, 150); }; searchResults(); }
}
function snip(text, q) { const t = String(text || '').replace(/\*\*/g, '').replace(/\s+/g, ' '), i = t.toLowerCase().indexOf(q); if (i < 0) return ''; const a = Math.max(0, i - 40), b = Math.min(t.length, i + q.length + 60);
  return (a ? '…' : '') + esc(t.slice(a, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length, b)) + (b < t.length ? '…' : ''); }
function searchResults() {
  const box = $('#lgRes'); if (!box) return; const q = (ui.logQ || '').trim().toLowerCase();
  if (q.length < 2) { box.innerHTML = '<p class="note">Mindestens 2 Zeichen eingeben.</p>'; return; }
  const hit = (...xs) => xs.some(x => String(x || '').toLowerCase().includes(q));
  const les = all('lesson').filter(r => hit(r.topic, r.plan, r.notes, r.hw, r.exam, r.unitTitle, ...(r.links || []).map(k => k.t + ' ' + k.u))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const tds = allRaw('todo').filter(t => hit(t.title, t.info)).slice(0, 30), fs = [...allRaw('file'), ...allRaw('planfile'), ...allRaw('clsfile')].filter(f => hit(f.name)).slice(0, 30), tls = allRaw('tool').filter(t => hit(t.name, t.desc));
  const sec = (n, list) => list.length ? '<label class="f">' + n + ' (' + list.length + ')</label>' + list.join('') : '';
  box.innerHTML = (sec('Stunden', les.map(r => { const which = [['Thema', r.topic], ['Hausaufgabe', r.hw], ['Ablauf', r.plan], ['Bemerkung', r.notes], ['Einheit', r.unitTitle], ['Test', r.exam], ['Link', (r.links || []).map(k => k.t + ' ' + k.u).join(' ')]].find(([, v]) => String(v || '').toLowerCase().includes(q));
      return '<div class="sres" data-lgo="' + esc(r.id) + '" style="--c:' + esc(color(r.cls)) + '"><span class="mono">' + fmtDay(r.date) + ', ' + (r.p + 1) + '.</span><span class="pill" style="--c:' + esc(color(r.cls)) + '">' + esc(cls(r.cls).name) + '</span><span class="sx"><b>' + esc(r.topic || '–') + '</b>' + (which && which[0] !== 'Thema' ? '<small>' + which[0] + ': ' + snip(which[1], q) + '</small>' : '') + '</span></div>'; })) +
    sec('To-dos', tds.map(t => '<div class="sres" data-stodo="' + esc(t.id) + '"><span class="mono">' + (t.due ? fmtDay(t.due) : '–') + '</span>' + (t.cls ? '<span class="pill" style="--c:' + esc(color(t.cls)) + '">' + esc(cls(t.cls).name) + '</span>' : '') + '<span class="sx">' + snip(t.title + (t.info ? ' · ' + t.info : ''), q) + (t.done ? ' <small>erledigt</small>' : '') + '</span></div>')) +
    sec('Dateien', fs.map(f => '<div class="sres" ' + (f.purged ? '' : isMedia(f) || (f.type === 'clsfile' && isMediaFile(f)) ? 'data-play="' + esc(f.id) + '"' : 'data-fopen="' + esc(f.id) + '"') + '><span class="ext">' + esc(extOf(f.name)) + '</span><span class="sx">' + snip(f.name, q) + '<small>' + (f.type === 'clsfile' ? '📌 ' + (f.classes || []).map(c => cls(c).name).join(', ') : f.lessonId ? shortLabel(f.lessonId) : 'ohne Stunde') + (f.purged ? ' · Datei entfernt' : '') + '</small></span></div>')) +
    sec('Termine', allRaw('event').filter(e => hit(e.title, e.note)).sort((a, b) => b.date.localeCompare(a.date)).map(eventRow)) +
    sec('Tools', tls.map(t => '<div class="sres" data-toolwin="' + esc(t.id) + '"><span class="ext">HTML</span><span class="sx">' + snip(t.name, q) + '</span></div>'))) || emptyStamp('Nichts gefunden');
  box.querySelectorAll('[data-lgo]').forEach(b => b.onclick = () => openLesson(b.dataset.lgo));
  bindEvents(box);
  box.querySelectorAll('[data-stodo]').forEach(b => b.onclick = () => editTodo(R.get(b.dataset.stodo)));
  bindToolWin(box);
}
async function makeBookPDF(c, part) {
  const JsPDF = await loadJsPDF(); const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, mL = 20, mR = 10, mT = 12, mB = 12, INK = [31, 42, 55], RED = [168, 50, 45], BLUE = [47, 107, 136], MUTED = [95, 107, 120], LINE = [220, 223, 227];
  const ls = classBook(c, part), pn = ({ 1: '1. Halbjahr', 2: '2. Halbjahr', 0: 'Schuljahr' })[part];
  const cols = [['Datum', 22], ['Std.', 12], ['Fach', 12], ['Thema', 70], ['Hausaufgabe', 40], ['Vermerk', W - mL - mR - 156]];
  let y; const head = first => {
    doc.setFont('courier', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...RED); doc.text(pdfText('KLASSENBUCH · ' + pn + ' · SCHULJAHR ' + (S.yearLabel || '')).toUpperCase(), mL, mT + 2);
    doc.setFontSize(18); doc.setTextColor(...INK); doc.text(pdfText('Klasse ' + cls(c).name), mL, mT + 10);
    doc.setFontSize(7.5); doc.setTextColor(...RED); doc.setDrawColor(...RED); doc.setLineWidth(0.4); const st = 'TRAVEL LOG · UNTERRICHT', sw = doc.getTextWidth(st) + 4; doc.roundedRect(W - mR - sw, mT + 4, sw, 5.5, 0.8, 0.8); doc.text(st, W - mR - sw + 2, mT + 7.9);
    doc.setDrawColor(...INK); doc.setLineWidth(0.5); doc.line(mL, mT + 12.5, W - mR, mT + 12.5);
    y = mT + 19; let x = mL; doc.setFont('courier', 'bold'); doc.setFontSize(8); doc.setTextColor(...BLUE); cols.forEach(([n, w]) => { doc.text(pdfText(n.toUpperCase()), x, y); x += w; });
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.3); doc.line(mL, y + 1.5, W - mR, y + 1.5); y += 6;
  };
  head(true);
  doc.setDrawColor(...RED); doc.setLineWidth(0.2);
  for (const l of ls) {
    const cells = [fmtDay(l.date), perLabel(l), l.subj, l.topic || '', l.hw || '', lessonNote(l)].map((t, i) => doc.setFont('helvetica', i === 3 ? 'bold' : 'normal').setFontSize(9) && doc.splitTextToSize(pdfText(t), cols[i][1] - 2));
    const h = Math.max(...cells.map(x => x.length)) * 4 + 2;
    if (y + h > H - mB) { doc.addPage(); head(false); }
    let x = mL; const off = l.status === 'ausgefallen' || l.status === 'verlegt';
    cells.forEach((t, i) => { doc.setFont(i < 2 ? 'courier' : 'helvetica', i === 3 && !off ? 'bold' : 'normal'); doc.setFontSize(9); doc.setTextColor(...(off ? MUTED : i === 3 && !l.topic ? RED : INK)); doc.text(t, x, y); x += cols[i][1]; });
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(mL, y + h - 3.2, W - mR, y + h - 3.2); y += h;
  }
  doc.setDrawColor(...RED); doc.setLineWidth(0.3); doc.line(mL - 4, mT, mL - 4, H - mB);
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('courier', 'normal'); doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text(pdfText('Stand ' + fmtDay(todayIso()) + ' · Seite ' + i + '/' + n), W - mR, H - 6, { align: 'right' }); }
  const blob = doc.output('blob'), name = 'Klassenbuch_' + cls(c).name + '_' + pn.replace(/[^\wäöü]+/gi, '-') + '.pdf';
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.maxTouchPoints > 1 && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== 'AbortError') downloadFile(file); } } else downloadFile(file);
  toast('PDF erstellt: ' + name);
}
/* ---------- Termine (1.26): type 'event' {title, date, time, note} ---------- */
const eventsOn = d => allRaw('event').filter(e => e.date === d).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
const evLabel = e => (e.time ? e.time + ' ' : '') + e.title;
const eventRow = e => '<div class="evrow" data-ev="' + esc(e.id) + '" role="button" tabindex="0"><span class="evd">' + fmtDay(e.date) + (e.time ? '<b>' + esc(e.time) + '</b>' : '') + '</span><span class="evt">' + esc(e.title) + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + '</span></div>';
function editEvent(e, preset = {}) {
  const isNew = !e; e = e || { id: uid(), type: 'event', title: '', date: todayIso(), time: '', note: '', ...preset };
  dialog('<h2>' + (isNew ? 'Neuer Termin' : 'Termin bearbeiten') + '</h2><label class="f">Was?</label><input class="t" name="title" required placeholder="z. B. GLK, Elternabend 7b" value="' + esc(e.title) + '">' +
    '<div class="row" style="align-items:flex-start"><div style="flex:1"><label class="f">Datum</label><input class="t" type="date" name="date" required value="' + esc(e.date) + '"></div><div style="flex:1"><label class="f">Uhrzeit (optional)</label><input class="t" type="time" name="time" value="' + esc(e.time || '') + '"></div></div>' +
    '<label class="f">Notiz (optional)</label><input class="t" name="note" placeholder="z. B. Raum 104, Unterlagen mitbringen" value="' + esc(e.note || '') + '">' +
    (isNew ? '' : '<button type="button" class="btn danger small" id="evDel">Termin löschen</button>'),
    f => { e.title = f.title.value.trim(); if (!e.title || !f.date.value) return false; e.date = f.date.value; e.time = f.time.value; e.note = f.note.value.trim(); put(e).then(render); });
  const b = $('#evDel'); if (b) b.onclick = () => { del(e).then(render); $('#dlg').close(); toast('Termin gelöscht', () => { e.deleted = false; put(e).then(render); }); };
}
const bindEvents = root => root.querySelectorAll('[data-ev]').forEach(r => r.onclick = () => editEvent(R.get(r.dataset.ev)));

/* ---------- 11/12 Kurz-Notiz und Freitags-Check ---------- */
function weekCheckHTML() {
  const now = new Date(), wd = now.getDay(); if (!(wd === 5 || wd === 6 || wd === 0)) return '';
  const ws = monday(now), key = iso(ws); if (localStorage.getItem('tl-wcheck') === key) return '';
  const ls = []; for (let i = 0; i < 5; i++) { const d = iso(addDays(ws, i)); if (d > todayIso()) break; for (const l of lessonsOfDay(d)) if (!l.sub && l.status !== 'ausgefallen' && l.status !== 'verlegt') ls.push(l); }
  if (!ls.length) return '';
  const noT = ls.filter(l => !l.topic), noH = ls.filter(l => l.topic && !l.hw);
  const row = l => '<div class="trow2" data-goto="' + esc(l.id) + '"><span class="mono">' + fmtDay(l.date) + ', ' + perLabel(l) + '</span><span class="pill" style="--c:' + esc(color(l.cls)) + '">' + esc(cls(l.cls).name) + ' ' + esc(l.subj) + '</span><span class="tt">' + esc(l.topic || '') + '</span></div>';
  return '<div class="card wcheck"><span class="step">Wochen-Check · KW ' + isoWeek(ws) + '</span><h2>' + (noT.length ? noT.length + ' Stunde' + (noT.length > 1 ? 'n' : '') + ' ohne Thema' : 'Alle Themen eingetragen ✓') + '</h2>' +
    noT.slice(0, 4).map(row).join('') + (noT.length > 4 ? '<details class="whw"><summary>' + (noT.length - 4) + ' weitere ohne Thema</summary>' + noT.slice(4).map(row).join('') + '</details>' : '') + (noH.length ? '<details class="whw"><summary>' + noH.length + ' ohne Hausaufgabe (falls es eine gab)</summary>' + noH.map(row).join('') + '</details>' : '') +
    '<div class="row" style="margin-top:10px"><button class="btn ghost small" id="wcDone">Erledigt für diese Woche</button></div></div>';
}
function pickPlanSource(l, after) {
  const src = allRaw('lesson').filter(r => r.id !== l.id && (r.plan || planFilesOf(r.id).length)).sort((a, b) => ((b.subj === l.subj) - (a.subj === l.subj)) || b.date.localeCompare(a.date));
  if (!src.length) { toast('Noch keine Stunde mit Ablauf vorhanden'); return; }
  const rowH = r => { const ph = planPhases(r.plan, lessonFromId(r.id) || r).map(x => x.name).join(' → '); return '<label class="pline psrc" data-q="' + esc((r.topic + ' ' + cls(r.cls).name + ' ' + r.plan).toLowerCase()) + '"><input type="radio" name="src" value="' + esc(r.id) + '"><span class="nm">' + esc(r.topic || 'ohne Thema') + '<small>' + fmtDay(r.date) + ' · ' + esc(cls(r.cls).name + ' ' + r.subj) + (ph ? ' · ' + esc(ph) : '') + (planFilesOf(r.id).length ? ' · ⎘ ' + planFilesOf(r.id).length : '') + '</small></span></label>'; };
  dialog('<h2>Ablauf aus früherer Stunde übernehmen</h2><input class="t" id="psQ" type="search" placeholder="Suchen nach Thema oder Klasse …" autocomplete="off"><div class="purgelist" style="margin-top:8px">' + src.slice(0, 150).map(rowH).join('') + '</div>' +
    (l.plan ? '<div class="row" style="margin-top:8px"><label><input type="radio" name="how" value="replace" checked> Ablauf ersetzen</label><label><input type="radio" name="how" value="append"> anhängen</label></div>' : '') +
    '<p class="note">Übernommen werden Stundenablauf, Ablauf-Dateien und Links. Thema und Hausaufgabe nur, wenn hier noch nichts steht. Bemerkungen nicht.</p>', async f => {
      const sel = f.querySelector('[name=src]:checked'); if (!sel) { toast('Bitte eine Stunde wählen'); return false; }
      const r = R.get(sel.value), rec = ensureLesson(l), how = (f.querySelector('[name=how]:checked') || {}).value || 'replace';
      rec.plan = how === 'append' && rec.plan ? rec.plan.replace(/\s+$/, '') + '\n\n' + (r.plan || '') : (r.plan || rec.plan || '');
      if (!rec.topic && r.topic) rec.topic = r.topic; if (!rec.hw && r.hw) rec.hw = r.hw;
      if ((r.links || []).length) rec.links = [...(rec.links || []), ...r.links.filter(k => !(rec.links || []).some(x => x.u === k.u)).map(k => ({ ...k }))];
      await put(rec);
      for (const pf of planFilesOf(r.id)) { if (pf.purged) continue; const n = { ...pf, id: uid(), lessonId: l.id, blobRef: pf.blobRef || pf.id, addedAt: Date.now() }; delete n.updatedAt; delete n.unitBatch; await put(n); }
      toast('Ablauf übernommen aus ' + fmtDay(r.date) + ' (' + cls(r.cls).name + ')'); after();
    }, 'Übernehmen');
  $('#dlg').classList.add('wide');
  $('#psQ').oninput = e => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('#dlg .psrc').forEach(x => x.hidden = q && !x.dataset.q.includes(q)); };
}
async function makeSubPDF(day) {
  const JsPDF = await loadJsPDF(); const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, mL = 20, mR = 12, mT = 12, mB = 14, INK = [31, 42, 55], RED = [168, 50, 45], BLUE = [47, 107, 136], MUTED = [95, 107, 120], LINE = [220, 223, 227], tw = W - mL - mR;
  const dd = parse(day), title = 'Vertretung · ' + DAYS_LONG[(dd.getDay() + 6) % 7] + ', ' + dd.getDate() + '. ' + MONTHS[dd.getMonth()] + ' ' + dd.getFullYear();
  let y; const head = () => { doc.setFont('courier', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...RED); doc.text(pdfText('VERTRETUNGSBLATT · SCHULJAHR ' + (S.yearLabel || '')).toUpperCase(), mL, mT + 2);
    doc.setFontSize(17); doc.setTextColor(...INK); doc.text(pdfText(title), mL, mT + 10); doc.setDrawColor(...INK); doc.setLineWidth(0.5); doc.line(mL, mT + 12.5, W - mR, mT + 12.5); y = mT + 20; };
  const need = h => { if (y + h > H - mB) { doc.addPage(); head(); } };
  const para = (t, o = {}) => { doc.setFont(o.mono ? 'courier' : 'helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size || 9.5); doc.setTextColor(...(o.color || INK)); const ls = doc.splitTextToSize(pdfText(t), tw - (o.ind || 0)); ls.forEach(x => { need(4.6); doc.text(x, mL + (o.ind || 0), y); y += o.lh || 4.4; }); };
  head();
  const lessons = lessonsOfDay(day).filter(l => l.status !== 'ausgefallen' && l.status !== 'verlegt');
  const duties = pauseList().filter(r => dutyAt(day, r)); if (duties.length) { para('Pausenaufsicht: ' + duties.map(r => pauseLabel(r)).join(', '), { bold: true, color: RED }); y += 2; }
  for (const l of lessons) {
    need(24); doc.setDrawColor(...BLUE); doc.setLineWidth(0.4); doc.line(mL, y - 3.5, W - mR, y - 3.5);
    para(perLabel(l) + ' Std. · ' + timeLabel(l) + '   ' + cls(l.cls).name + ' · ' + (l.subj ? subjName(l.subj) : 'Vertretung') + (l.exam ? ' · ' + l.exam : ''), { mono: true, bold: true, size: 11, color: BLUE, lh: 5.5 });
    para('Thema: ' + (l.topic || '–'), { bold: true, size: 10.5, lh: 5 });
    if (l.plan) { y += 1; const ph = planPhases(l.plan, l); const blocks = String(l.plan).replace(/\r/g, '').split(/\n\s*\n/);
      blocks.forEach(b => { const ls = b.split('\n').filter(x => x.trim()); if (!ls.length) return; const m = PHASE_RE.exec(ls[0]); const pp = m ? ph.find(x => x.name && ls[0].includes(x.name)) : null;
        if (m) para((pp ? hm(pp.from) + '–' + hm(pp.to) + '  ' : '') + m[1] + ' min  ' + m[2].replace(/\*\*/g, ''), { bold: true, size: 9.5 }); else para(ls[0].replace(/\*\*/g, ''), { size: 9.5 });
        ls.slice(1).forEach(x => para(x.replace(/\*\*/g, '').replace(/^\s*[-•]\s*/, '• '), { size: 9, ind: 4, color: /^(Material|Hinweis|Tipp):/i.test(x.trim()) ? MUTED : INK, lh: 4 })); y += 1; }); }
    else para('Kein Stundenablauf eingetragen.', { size: 9, color: MUTED });
    const mats = [...filesOfLesson(l.id).filter(f => !f.purged).map(f => f.name + (f.mode === 'copy' ? ' (' + (f.copies || 0) + '× kopiert)' : f.mode === 'airdrop' ? ' (per AirDrop)' : ' (Audio/Video)')), ...planFilesOf(l.id).filter(f => !f.purged).map(f => f.name + ' (Lehrkraft)')];
    if (mats.length) para('Material: ' + mats.join('; '), { size: 9, color: MUTED });
    if ((l.links || []).length) para('Links: ' + l.links.map(k => (k.t ? k.t + ' ' : '') + k.u).join('; '), { size: 9, color: MUTED });
    const hwc = hwCheckOf(l); if (hwc) para('HA kontrollieren: ' + hwc.hw, { size: 9.5 });
    if (l.hw) para('Hausaufgabe aufgeben: ' + l.hw, { size: 9.5, bold: true });
    y += 5;
  }
  if (!lessons.length) para('An diesem Tag findet kein Unterricht statt.', { color: MUTED });
  need(12); y += 2; para('Bitte die Materialien aus meinem Fach nehmen. Vielen Dank!', { size: 9, color: MUTED });
  doc.setDrawColor(...RED); doc.setLineWidth(0.3); const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.line(mL - 4, mT, mL - 4, H - mB); doc.setFont('courier', 'normal'); doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text('Seite ' + i + '/' + n, W - mR, H - 6, { align: 'right' }); }
  const name = 'Vertretung_' + day + '.pdf', file = new File([doc.output('blob')], name, { type: 'application/pdf' });
  if (navigator.maxTouchPoints > 1 && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== 'AbortError') downloadFile(file); } } else downloadFile(file);
  toast('PDF erstellt: ' + name);
}

/* ---------- 15 Phasen-Timer für den Beamer ---------- */
let timerIv = null;
function openTimer(lessonId) {
  const d = $('#timerdlg'); let manual = null; const l = lessonId ? lessonFromId(lessonId) : null;
  const fmt = sec => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + pad(sec % 60); };
  const tick = () => {
    const now = new Date(), ns = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    let name = '', left = null, next = '', pct = 0;
    if (manual) { left = (manual.end - Date.now()) / 1000; name = manual.name; pct = 100 - left / manual.total * 100; }
    else if (l && l.date === todayIso()) { const ph = planPhases(l.plan, l), cur = ph.find(x => ns >= x.from * 60 && ns < x.to * 60); if (cur) { name = cur.name; left = cur.to * 60 - ns; pct = (ns - cur.from * 60) / ((cur.to - cur.from) * 60) * 100; const i = ph.indexOf(cur); next = ph[i + 1] ? 'danach: ' + ph[i + 1].name : ''; } }
    d.querySelector('.tmname').textContent = name || 'Timer';
    d.querySelector('.tmtime').textContent = left === null ? '–:––' : fmt(left);
    d.querySelector('.tmnext').textContent = next;
    d.querySelector('.tmbar span').style.width = Math.max(0, Math.min(100, pct)) + '%';
    d.classList.toggle('done', left !== null && left <= 0); d.classList.toggle('soon', left !== null && left > 0 && left <= 60);
  };
  d.innerHTML = '<button class="closebtn tmclose" aria-label="Timer schließen" title="Schließen">✕</button><div class="tmname"></div><div class="tmtime"></div><div class="tmbar"><span></span></div><div class="tmnext"></div>' +
    '<div class="tmctl">' + [1, 3, 5, 10, 15, 20].map(m => '<button class="btn ghost small" data-tm="' + m + '">' + m + ' min</button>').join('') + (l && l.date === todayIso() && l.plan ? '<button class="btn ghost small" data-tm="0">Ablauf</button>' : '') + '</div>';
  d.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { const m = +b.dataset.tm; manual = m ? { name: m + ' Minuten', end: Date.now() + m * 60000, total: m * 60 } : null; tick(); });
  const close = () => d.close(); d.querySelector('.tmclose').onclick = close;
  d.onclose = () => { clearInterval(timerIv); timerIv = null; if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); };
  if (!(l && l.date === todayIso() && planPhases(l.plan, l).length)) manual = null;
  d.showModal(); tick(); clearInterval(timerIv); timerIv = setInterval(tick, 1000);
  try { if (d.requestFullscreen) d.requestFullscreen().catch(() => { }); } catch (e) { }
}
function renderBadges() {
  const open = all('todo').filter(t => !t.done && t.due && t.due <= todayIso()).length;
  $('#bTodo').textContent = open || ''; $('#bTodo').hidden = !open;
  const f = all('file').filter(f => !f.distributed && !isMedia(f) && !f.purged).length;
  $('#bFiles').textContent = f || ''; $('#bFiles').hidden = !f;
}
function renderSyncInfo() {
  const last = +localStorage.getItem('tl-lastsync') || 0;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
  const el = $('#syncInfo');
  el.classList.toggle('warn', days === null || days >= 3);
  const bk = +localStorage.getItem('tl-lastbackup') || 0, bd = bk ? Math.floor((Date.now() - bk) / 864e5) : null;
  const ago = d => d === null ? 'noch nie' : d === 0 ? 'heute' : d === 1 ? 'gestern' : 'vor ' + d + ' Tagen';
  el.innerHTML = 'Letzter Abgleich:<br><b>' + ago(days) + '</b>' + (localStorage.getItem('tl-lastsync-from') ? ' · ' + esc(localStorage.getItem('tl-lastsync-from')) : '') +
    '<br><span class="' + (bd === null || bd >= 7 ? 'bkwarn' : '') + '">Sicherung: <b>' + ago(bd) + '</b></span>';
}
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button>Rückgängig</button>' : ''); t.hidden = false;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.hidden = true; };
  clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, undo ? 6000 : 2600);
}

/* ---------- Dialog ---------- */
function dialog(html, onOk, okLabel = 'Speichern') {
  const d = $('#dlg'); d.classList.remove('wide');
  d.innerHTML = '<form method="dialog">' + html + '<div class="row end"><button type="button" class="btn ghost" data-cancel>Abbrechen</button><button class="btn" value="ok">' + esc(okLabel) + '</button></div></form>';
  const f = d.querySelector('form');
  // Return/Enter auf der Tastatur löst „OK“ aus (früher wurde das als „Abbrechen“ gewertet)
  f.onsubmit = e => { const sub = e.submitter; if (!sub || sub.value === 'ok') { e.preventDefault(); if (onOk(f) !== false) d.close(); } };
  f.querySelector('[data-cancel]').onclick = () => d.close('cancel');
  d.showModal(); const first = d.querySelector('input,select,textarea'); if (first) setTimeout(() => first.focus(), 50);
  return d;
}
const clsOptions = (sel, empty = 'keine Klasse') => '<option value="">' + empty + '</option>' + S.classes.map(c => '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
const clsChips = (sel, attr) => '<div class="chips"><button class="chip" data-' + attr + '=""' + (!sel ? ' aria-pressed="true"' : '') + '>Alle Klassen</button>' + S.classes.map(c => '<button class="chip" style="--c:' + esc(c.color) + '" data-' + attr + '="' + esc(c.id) + '"' + (sel === c.id ? ' aria-pressed="true"' : '') + '>' + esc(c.name) + '</button>').join('') + '</div>';

/* ---------- To-dos ---------- */
function todoSub(t) {
  const bits = [];
  if (t.cls) bits.push('<span class="pill" style="--c:' + esc(color(t.cls)) + '">' + esc(cls(t.cls).name) + '</span>');
  if (t.cat) bits.push(esc(t.cat));
  if (t.due) { const late = !t.done && t.due < todayIso(); bits.push('<span class="' + (late || t.due === todayIso() ? 'due' : '') + '">' + (t.due === todayIso() ? 'heute' : fmtDay(t.due)) + '</span>'); }
  if (t.repeat != null && t.repeat !== '') bits.push('↻ jeden ' + DAYS_LONG[t.repeat]);
  if (t.lessonId) { const l = R.get(t.lessonId); if (l) bits.push('Stunde ' + fmtShort(l.date)); }
  return bits.join(' · ');
}
// To-do aufteilen in Aufgabe (fett) und Zusatzinfo (normal), z. B. „AB kopieren (A3, doppelseitig)“
function splitTodo(str) {
  str = String(str || '').trim(); let m;
  if ((m = /^(.{3,}?)\s*\(([^()]+)\)\s*$/.exec(str))) return { title: m[1], info: m[2] };
  if ((m = /^(.{3,}?)\s+[–—-]\s+(.+)$/.exec(str))) return { title: m[1], info: m[2] };
  if ((m = /^(.{3,60}?):\s+(.+)$/.exec(str))) return { title: m[1], info: m[2] };
  return { title: str, info: '' };
}
const todoParts = t => t.info !== undefined ? { title: t.title, info: t.info || '' } : t.unitBatch ? splitTodo(t.title) : { title: t.title, info: '' };
function todoRow(t, opts = {}) {
  const tp = todoParts(t);
  return '<div class="chk' + (t.done ? ' done' : '') + '" data-todo="' + esc(t.id) + '"><input type="checkbox"' + (t.done ? ' checked' : '') + ' aria-label="erledigt">' +
    '<div class="tx">' + (t.star ? '<span class="star">★ </span>' : '') + (t.virtual ? '<b class="ti fopen" role="button" tabindex="0" title="Datei öffnen" data-fopen="' + esc(t.fileId) + '">🖨 ' + esc(tp.title) + '</b>' : '<b class="ti">' + esc(tp.title) + '</b>') + (tp.info ? '<span class="tinfo">' + esc(tp.info) + '</span>' : '') + (opts.compact ? '' : '<div class="sub">' + todoSub(t) + '</div>') + '</div>' +
    (t.virtual ? '' : '<button class="x" data-edit-todo="' + esc(t.id) + '" aria-label="bearbeiten">✎</button>') + '</div>';
}
async function toggleTodo(id, done) {
  if (/^x[pc]:/.test(id)) { const r = R.get(id.slice(3)); if (!r) return; r[id[1] === 'p' ? 'examPrep' : 'examCorr'] = done ? Date.now() : 0; await put(r); render(); return; }
  if (String(id).startsWith('pf:')) { const f = R.get(id.slice(3)); if (!f) return; f.distributed = done; f.distAt = done ? Date.now() : 0; await put(f); render(); return; }
  const t = R.get(id); if (!t) return;
  t.done = done; t.doneAt = done ? Date.now() : null; await put(t);
  if (done && t.repeat != null && t.repeat !== '' && !t.spawned) {
    // nächste Wiederholung anlegen
    let base = t.due ? parse(t.due) : new Date(); let d = addDays(base, 1); while (((d.getDay() + 6) % 7) !== +t.repeat) d = addDays(d, 1);
    t.spawned = true; await put(t);
    await put({ id: uid(), type: 'todo', title: t.title, cls: t.cls, cat: t.cat, star: t.star, due: iso(d), repeat: t.repeat, done: false });
    toast('Erledigt. Nächste Wiederholung: ' + fmtDay(iso(d)));
  }
  render();
}
function editTodo(t, preset = {}) {
  const isNew = !t; t = t || { id: uid(), type: 'todo', title: '', done: false, ...preset };
  dialog('<h2>' + (isNew ? 'Neues To-do' : 'To-do bearbeiten') + '</h2>' +
    '<label class="f">Was?</label><input class="t" name="title" required value="' + esc(todoParts(t).title) + '">' +
    '<label class="f">Zusatzinfo (optional, nicht fett)</label><input class="t" name="info" placeholder="z. B. A3, doppelseitig, 28×" value="' + esc(todoParts(t).info) + '">' +
    '<div class="row" style="align-items:flex-start"><div style="flex:1"><label class="f">Fällig</label><input class="t" type="date" name="due" value="' + esc(t.due || '') + '"></div>' +
    '<div style="flex:1"><label class="f">Klasse</label><select class="t" name="cls">' + clsOptions(t.cls) + '</select></div></div>' +
    '<div class="row" style="align-items:flex-start"><div style="flex:1"><label class="f">Kategorie</label><select class="t" name="cat"><option value="">–</option>' + CATS.map(c => '<option' + (t.cat === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></div>' +
    '<div style="flex:1"><label class="f">Wiederholen</label><select class="t" name="repeat"><option value="">nie</option>' + DAYS_LONG.slice(0, 5).map((d, i) => '<option value="' + i + '"' + (String(t.repeat) === String(i) ? ' selected' : '') + '>jeden ' + d + '</option>').join('') + '</select></div></div>' +
    '<label class="chk" style="border:0"><input type="checkbox" name="star"' + (t.star ? ' checked' : '') + '><span class="tx">Wichtig ★</span></label>' +
    (isNew ? '' : '<button type="button" class="btn danger small" id="delTodo">To-do löschen</button>'),
    f => { t.title = f.title.value.trim(); if (!t.title) return false; t.info = f.info.value.trim(); t.due = f.due.value; t.cls = f.cls.value; t.cat = f.cat.value; t.repeat = f.repeat.value === '' ? null : +f.repeat.value; t.star = f.star.checked; put(t).then(render); });
  const db_ = $('#delTodo'); if (db_) db_.onclick = () => { del(t).then(render); $('#dlg').close(); toast('To-do gelöscht', () => { t.deleted = false; put(t).then(render); }); };
}
function bindTodoEvents(root) {
  root.querySelectorAll('[data-todo] input[type=checkbox]').forEach(cb => cb.onchange = () => toggleTodo(cb.closest('[data-todo]').dataset.todo, cb.checked));
  root.querySelectorAll('[data-edit-todo]').forEach(b => b.onclick = () => editTodo(R.get(b.dataset.editTodo)));
}
function renderTodos() {
  const el = $('#v-todo');
  let list = all('todo');
  if (ui.todoCat !== 'Alle') list = list.filter(t => t.cat === ui.todoCat);
  if (ui.todoCls) list = list.filter(t => t.cls === ui.todoCls);
  const open = list.filter(t => !t.done), done = list.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const td = todayIso(), we = iso(addDays(monday(new Date()), 6));
  const sortT = (a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || (a.due || '9999').localeCompare(b.due || '9999');
  const groups = [['Überfällig & heute', open.filter(t => t.due && t.due <= td)], ['Diese Woche', open.filter(t => t.due && t.due > td && t.due <= we)], ['Später', open.filter(t => t.due && t.due > we)], ['Ohne Datum', open.filter(t => !t.due)]];
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Packliste</span><h1>To-dos</h1></div><div class="row"><div class="seg" id="catSeg">' +
    ['Alle', ...CATS].map(c => '<button data-cat="' + c + '"' + (ui.todoCat === c ? ' aria-pressed="true"' : '') + '>' + c + '</button>').join('') + '</div><button class="btn" id="newTodo">+ Neu</button></div></div>' +
    clsChips(ui.todoCls, 'tcls') +
    '<div class="card"><div class="addline"><input class="t" id="quickTodo" placeholder="Schnell eintragen … (Enter)"><button class="btn" id="quickAdd">+</button></div>' +
    groups.map(([n, g]) => g.length ? '<span class="step" style="margin-top:14px">' + n + '</span>' + g.sort(sortT).map(t => todoRow(t)).join('') : '').join('') +
    (!open.length ? emptyStamp('Nichts offen · Gute Reise!') : '') + '</div>' +
    '<div class="row"><button class="btn ghost" id="toggleDone">' + (ui.hideDone ? 'Erledigte zeigen (' + done.length + ')' : 'Erledigte ausblenden') + '</button>' + (done.length && !ui.hideDone ? '<button class="btn danger" id="clearDone">Erledigte löschen</button>' : '') + '</div>' +
    (!ui.hideDone && done.length ? '<div class="card" style="margin-top:12px">' + done.map(t => todoRow(t)).join('') + '</div>' : '');
  el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { ui.todoCat = b.dataset.cat; render(); });
  el.querySelectorAll('[data-tcls]').forEach(b => b.onclick = () => { ui.todoCls = b.dataset.tcls; render(); });
  $('#newTodo').onclick = () => editTodo(null, { cls: ui.todoCls, cat: ui.todoCat === 'Alle' ? '' : ui.todoCat });
  const qa = () => { const v = $('#quickTodo').value.trim(); if (!v) return; put({ id: uid(), type: 'todo', title: v, done: false, cls: ui.todoCls, cat: ui.todoCat === 'Alle' ? '' : ui.todoCat }).then(() => { render(); $('#quickTodo').focus(); }); };
  $('#quickAdd').onclick = qa; $('#quickTodo').onkeydown = e => { if (e.key === 'Enter') qa(); };
  $('#toggleDone').onclick = () => { ui.hideDone = !ui.hideDone; render(); };
  if ($('#clearDone')) $('#clearDone').onclick = async () => { for (const t of done) await del(t); render(); toast(done.length + ' erledigte To-dos gelöscht'); };
  bindTodoEvents(el);
}

/* ---------- Woche ---------- */
function renderWeek() {
  const ws = weekStart, days = [0, 1, 2, 3, 4].map(i => iso(addDays(ws, i))), td = todayIso();
  const we = addDays(ws, 4);
  $('#wkEyebrow').textContent = 'KW ' + isoWeek(ws) + ' · Schuljahr ' + S.yearLabel;
  $('#wkTitle').textContent = ws.getDate() + '.' + (ws.getMonth() !== we.getMonth() ? ' ' + MONTHS[ws.getMonth()] : '') + ' – ' + we.getDate() + '. ' + MONTHS[we.getMonth()] + (ws.getFullYear() !== we.getFullYear() ? ' ' + we.getFullYear() : '');
  let h = days.map((d, i) => { const ev = eventsOn(d); return '<div class="gh' + (d === td ? ' today' : '') + '" style="grid-row:1;grid-column:' + (i + 2) + '">' + DAYS[i] + '<small>' + fmtShort(d) + '</small>' + (ev.length ? '<span class="ghev" title="' + esc(ev.map(evLabel).join(' · ')) + '">📅 ' + esc(evLabel(ev[0])) + (ev.length > 1 ? ' +' + (ev.length - 1) : '') + '</span>' : '') + '</div>'; }).join('');
  let row = 2; const rowOf = [];
  S.periods.forEach((p, r) => {
    if (pauseBefore(r)) {
      h += '<div class="pz" style="grid-row:' + row + ';grid-column:1">PAUSE</div>';
      days.forEach((d, c) => { if (holidayOn(d)) return; const du = dutyAt(d, r); h += '<button class="pcell' + (du ? ' on' : '') + '" style="grid-row:' + row + ';grid-column:' + (c + 2) + '" data-duty="' + d + ':' + r + '" aria-label="' + (du ? esc(dutyText(du)) + ' bearbeiten' : 'Aufsicht eintragen') + '">' + (du ? '<span class="stamp"><span class="lg">Aufsicht' + (du.place ? ' · ' : '') + '</span>' + esc(du.place || '') + '</span>' : '<span class="plus">+ Aufsicht</span>') + '</button>'; });
      row++;
    }
    rowOf[r] = row++;
    h += '<div class="time" style="grid-row:' + rowOf[r] + ';grid-column:1"><b>' + (r + 1) + '.</b>' + esc(p[0]) + '<br>' + esc(p[1]) + '</div>';
  });
  const last = S.periods.length - 1, nm = nowMin();
  const ti = days.indexOf(td); if (ti >= 0) h = '<div class="todaycol" style="grid-column:' + (ti + 2) + ';grid-row:1/' + (rowOf[last] + 1) + '"></div>' + h;
  days.forEach((d, c) => {
    const col = 'grid-column:' + (c + 2) + ';';
    const hol = holidayOn(d);
    if (hol) { if (c > 0 && holidayOn(days[c - 1]) === hol) return; let span = 1; while (c + span < 5 && holidayOn(days[c + span]) === hol) span++; const im = holImgOf(hol); h += '<div class="cell hol' + (im ? ' img' : '') + '" style="grid-column:' + (c + 2) + '/' + (c + 2 + span) + ';grid-row:' + rowOf[0] + '/' + (rowOf[last] + 1) + (im ? ';background-image:url(' + im + ')' : '') + '"><span>' + esc(hol.name) + '</span></div>'; return; }
    S.periods.forEach((_, r) => {
      const l = unitAt(d, r);
      if (!l) { h += '<button class="cell free" style="' + col + 'grid-row:' + rowOf[r] + '" data-free="' + d + ':' + r + '" aria-label="Vertretung eintragen"><span>+ Vertretung</span></button>'; return; }
      if (l.p !== r) return;
      const nt = todosOfLesson(l.id).filter(t => !t.done).length, nf = filesOfLesson(l.id).length;
      h += '<button class="les st-' + esc(l.status || 'geplant') + (l.sub ? ' sub' : '') + (l.len > 1 ? ' dbl' : '') + (selected === l.id ? ' sel' : '') + (d === td && nm >= toMin(S.periods[l.p][0]) && nm <= toMin(S.periods[l.p + l.len - 1][1]) ? ' now' : '') + '" data-l="' + esc(l.id) + '" style="' + col + 'grid-row:' + rowOf[r] + '/' + (rowOf[r + l.len - 1] + 1) + ';--c:' + esc(color(l.cls)) + '">' +
        '<span class="cls">' + esc(cls(l.cls).name) + ' <span>' + esc(l.subj) + '</span>' + (l.sub ? '<span class="stamp">Vertr.</span>' : '') + '</span>' +
        (l.topic ? '<span class="topic">' + esc(l.topic) + '</span>' : '') +
        '<span class="meta">' + (l.exam ? '<span class="stamp">' + esc(l.exam) + '</span>' : '') + (l.status === 'ausgefallen' || l.status === 'verlegt' || l.movedFrom || (l.changed && !l.sub) ? '<span class="stamp">' + esc(lessonStamp({ ...l, exam: '' })) + '</span>' : '') + (nt ? '<span class="todo">✓ ' + nt + ' To-do</span>' : '') + (nf ? '<span>⎘ ' + nf + '</span>' : '') + (l.plan || l.notes ? '<span title="Ablauf/Bemerkungen">▤</span>' : '') + ((l.links || []).length ? '<span title="Links">🔗</span>' : '') + (l.len > 1 ? '<span class="dbllbl">Doppelstunde</span>' : '') + '</span></button>';
    });
  });
  $('#grid').innerHTML = h;
  const selL = selected ? lessonFromId(selected) : null;
  if (selL && days.includes(selL.date)) renderDetail(selL); else { selected = null; renderWeekOverview(days); }
}
function lessonFromId(id) { const m = /^L:(\d{4}-\d\d-\d\d):(\d+)$/.exec(id || ''); return m ? unitAt(m[1], +m[2]) : null; }
function defaultSelection(days) {
  const now = new Date(), td = todayIso();
  const cur = S.periods.findIndex(p => { const [h, m] = p[1].split(':').map(Number); return now.getHours() * 60 + now.getMinutes() <= h * 60 + m; });
  for (const d of days) { if (d < td) continue; for (let p = d === td ? Math.max(cur, 0) : 0; p < S.periods.length; p++) { if (holidayOn(d)) break; const l = unitAt(d, p); if (l) return l; } }
  for (const d of days) for (const l of lessonsOfDay(d)) return l;
  return null;
}
/* Rechte Spalte ohne geöffnete Stunde: To-dos (Stop 2) und Kopieren & AirDrop (Stop 3) der Woche */
function renderWeekOverview(days) {
  const el = $('#detail'); el.style.removeProperty('--c');
  const d0 = days[0], d4 = days[4], td = todayIso();
  const lessonDate = id => (lessonFromId(id) || R.get(id) || {}).date || '';
  const todos = all('todo').filter(t => !t.done && ((t.due && t.due <= d4 && (t.due >= d0 || t.due < td || t.star)) || (t.star && !t.due))).sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || (a.due || '9').localeCompare(b.due || '9'));
  const files = all('file').filter(f => { if (f.distributed || isMedia(f) || f.purged) return false; const ld = lessonDate(f.lessonId); return !f.lessonId ? true : (ld >= d0 && ld <= d4) || ld < td; }).sort((a, b) => lessonDate(a.lessonId).localeCompare(lessonDate(b.lessonId)));
  el.innerHTML = '<span class="step">Woche im Überblick</span><p class="note" style="margin:2px 0 10px;border:0;padding:0">Tippe auf eine Stunde, um sie zu öffnen.</p>' +
    (() => { const ev = allRaw('event').filter(e => e.date >= d0 && e.date <= d4).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99')); return '<span class="step">Kalender</span><h2>Termine</h2>' + ev.map(eventRow).join('') + '<button class="btn ghost small" id="wEvAdd" style="margin:6px 0 14px">+ Termin</button>'; })() +
    '<span class="step">Stop 2</span><h2>Wichtige To-dos</h2>' + (todos.map(t => todoRow(t)).join('') || emptyStamp('Nichts offen ✓')) +
    '<div class="addline"><input class="t" id="wTodo" placeholder="To-do für diese Woche …" enterkeyhint="done"><button class="btn" id="wTodoAdd">+</button></div>' +
    '<span class="step" style="margin-top:16px">Stop 3</span><h2>Kopieren & AirDrop</h2>' + (files.map(f => { const ld = lessonDate(f.lessonId); return '<div class="copyrow"><input type="checkbox" data-dist="' + esc(f.id) + '" aria-label="erledigt" style="width:21px;height:21px;accent-color:var(--bus)">' + (f.cls ? '<span class="pill" style="--c:' + esc(color(f.cls)) + '">' + esc(cls(f.cls).name) + '</span>' : '') + '<span class="nm fopen" role="button" tabindex="0" title="Öffnen" data-fopen="' + esc(f.id) + '">' + esc(f.name) + (ld ? ' <small style="color:var(--muted)">' + fmtDay(ld) + '</small>' : '') + '</span><span class="n">' + (f.mode === 'airdrop' ? 'AirDrop' : (f.copies || 0) + '×') + '</span><button class="btn ghost small" data-fopen="' + esc(f.id) + '" aria-label="Öffnen" title="Öffnen">↗</button><button class="btn ghost small" data-share="' + esc(f.id) + '" aria-label="Teilen" title="Teilen">⇪</button></div>'; }).join('') || emptyStamp('Alles verteilt ✓'));
  bindTodoEvents(el);
  el.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareFile(R.get(b.dataset.share)));
  el.querySelectorAll('[data-dist]').forEach(cb => cb.onchange = () => { const f = R.get(cb.dataset.dist); f.distributed = true; f.distAt = Date.now(); put(f).then(renderWeek); toast('Als verteilt markiert', () => { f.distributed = false; put(f).then(renderWeek); }); });
  const wa = () => { const v = $('#wTodo').value.trim(); if (!v) return; const due = days.includes(td) ? td : d0; put({ id: uid(), type: 'todo', title: v, done: false, due }).then(() => { renderWeek(); renderBadges(); $('#wTodo').focus(); }); };
  $('#wTodoAdd').onclick = wa; $('#wTodo').onkeydown = e => { if (e.key === 'Enter') wa(); };
  bindEvents(el); $('#wEvAdd').onclick = () => editEvent(null, { date: days.includes(td) ? td : d0 });
}
function closeDetail() { selected = null; document.querySelectorAll('.les.sel').forEach(x => x.classList.remove('sel')); renderWeekOverview([0, 1, 2, 3, 4].map(i => iso(addDays(weekStart, i)))); }
function renderDetail(l) {
  const el = $('#detail'); el.style.setProperty('--c', color(l.cls));
  const todos = todosOfLesson(l.id), files = filesOfLesson(l.id), last = lastWithTopic(l), nxt = nextLessonOf(l);
  const tools = l.sub ? [] : all('tool').filter(t => (t.classes || []).includes(l.cls));
  const menu = [
    l.sub ? '<button id="dSubEdit">Vertretung bearbeiten</button><button id="dSubDel" class="danger">Vertretung entfernen</button>' : '',
    l.status === 'verlegt' ? '<button id="dGoMoved">Zur neuen Stunde</button><button id="dUnmove" class="danger">Verlegung zurücknehmen</button>' : l.movedFrom ? '<button id="dUnmove" class="danger">Verlegung zurücknehmen</button>' : '<button id="dRelocate">⇄ ' + (l.len > 1 ? 'Doppelstunde' : 'Stunde') + ' verlegen …</button>',
    l.sub || l.status === 'verlegt' ? '' : '<button id="dClsSubj">✎ Klasse/Fach ändern …</button>',
    nxt && !l.sub && l.status !== 'verlegt' ? '<button id="dMove">→ Inhalt in nächste Stunde (' + fmtDay(nxt.date) + ')</button>' : '',
    l.sub || l.status === 'verlegt' ? '' : pickLabel('menuitem', '⇣ Einheit ab hier einlesen …', 'unit'),
    l.unitBatch ? '<button id="dUnitEdit">✎ Einheit „' + esc(l.unitTitle || '') + '“ bearbeiten …</button>' : '',
    l.unitBatch ? '<button id="dUnitCopy">⧉ Einheit auch in anderer Klasse einplanen …</button>' : '',
    l.unitBatch ? '<button id="dUnitDel" class="danger">Einheit „' + esc(l.unitTitle || '') + '“ entfernen …</button>' : '',
    l.status === 'verlegt' ? '' : '<button id="dExam">' + (l.exam ? '✕ ' + esc(l.exam) + ' entfernen' : '✎ Test / Klassenarbeit markieren') + '</button>'
  ].join('');
  el.innerHTML = '<div class="dtop"><details class="menu" id="dMenu"><summary aria-label="Weitere Aktionen" title="Weitere Aktionen">⋯</summary><div class="menulist">' + menu + '</div></details><button class="closebtn" id="dClose" aria-label="Stunde schließen" title="Schließen">✕</button></div>' +
    '<span class="step">' + fmtDay(l.date) + ' · ' + perLabel(l) + ' Std · ' + esc(timeLabel(l)) + '</span>' +
    '<div class="clsbig">' + esc(cls(l.cls).name) + ' · ' + esc(l.subj ? subjName(l.subj) : 'Vertretung') + (l.len > 1 ? ' <small>Doppelstunde</small>' : '') + '</div>' +
    '<div class="row" style="margin-top:6px">' + (l.status === 'verlegt' ? '' : '<div class="seg" id="dStatus">' + [['geplant', 'geplant'], ['gehalten', 'gehalten'], ['ausgefallen', 'entfällt']].map(([s, n]) => '<button data-s="' + s + '"' + ((l.status || 'geplant') === s ? ' aria-pressed="true"' : '') + '>' + n + '</button>').join('') + '</div>') +
    (l.exam ? '<span class="stamp">' + esc(l.exam) + '</span>' : '') + (l.sub ? '<span class="stamp">Vertretung</span>' + (l.forWhom ? ' <span style="font-size:13px;color:var(--muted)">für ' + esc(l.forWhom) + '</span>' : '') : '') + '</div>' +
    (l.status === 'verlegt' ? '<div class="prev" style="margin-top:8px"><b>Verlegt</b>Diese Stunde findet am ' + esc(unitLabel(l.movedTo)) + ' Stunde statt.</div>' : '') +
    (l.movedFrom ? '<div class="prev" style="margin-top:8px"><b>Verlegte Stunde</b>Ursprünglich am ' + esc(unitLabel(l.movedFrom)) + ' Stunde.</div>' : '') +
    '<button class="btn ghost openles" id="dOpen">▤ Ablauf & Bemerkungen' + (l.plan || l.notes || planFilesOf(l.id).length ? ' <span class="stamp">notiert</span>' : '') + '</button>' +
    hwBox(l) + '<label class="f" for="dTopic">Grobthema</label><input class="t" id="dTopic" value="' + esc(l.topic) + '" placeholder="z. B. Unit 3: Simple past" enterkeyhint="done">' +
    '<label class="f" for="dHw">Hausaufgabe</label><input class="t" id="dHw" value="' + esc(l.hw || '') + '" placeholder="z. B. WB S. 30/1" enterkeyhint="done">' +
    '<label class="f">Wichtige To-dos</label><div id="dTodos">' + todos.map(t => todoRow(t, { compact: true })).join('') + '</div>' +
    '<div class="addline"><input class="t" id="dTodoIn" placeholder="To-do für diese Stunde …" enterkeyhint="done"><button class="btn" id="dTodoAdd" aria-label="To-do hinzufügen">+</button></div>' +
    '<label class="f">Dateien</label>' + files.map(f => '<div class="fileline"><span class="ext">' + esc(extOf(f.name)) + '</span>' + fileName(f) + fileBtns(f) + '</div>').join('') +
    pickLabel('btn ghost small', '+ Datei', 'lfile', ' style="margin-top:6px"') +
    '<label class="f">Links</label>' + linksHTML(l) + '<button class="btn ghost small" id="dLinkAdd" style="margin-top:6px">+ Link</button>' +
    (tools.length || clsFilesOf(l.cls).length ? '<label class="f">Tools & Dateien</label><div class="row">' + tools.map(t => '<button class="btn ghost small" data-tool="' + esc(t.id) + '">✎ ' + esc(t.name) + '</button>').join('') + '</div>' + (l.sub ? '' : clsFileBtns(clsFilesOf(l.cls), true)) : '') +
    (l.sub ? '' : pickLabel('btn ghost small', '+ 📌 Datei für ' + esc(cls(l.cls).name), 'dclsf', ' style="margin-top:6px"')) +
    (l.sub ? '' : '<label class="f">Letzte Stunde ' + esc(cls(l.cls).name) + ' ' + esc(l.subj) + '</label>' +
    prevHTML(last));
  el.querySelectorAll('.menulist button').forEach(b => b.addEventListener('click', () => { $('#dMenu').open = false; }));
  $('#dClose').onclick = closeDetail;
  $('#dOpen').onclick = () => openLesson(l.id);
  const save = async (fn) => { const rec = ensureLesson(l); fn(rec); await put(rec); };
  const ti = $('#dTopic');
  ti.onchange = () => save(r => r.topic = ti.value.trim()).then(() => renderWeekGridOnly());
  ti.onkeydown = e => { if (e.key === 'Enter') ti.blur(); };
  const hwi = $('#dHw'); hwi.onchange = () => save(r => r.hw = hwi.value.trim()); hwi.onkeydown = e => { if (e.key === 'Enter') hwi.blur(); };
  const addT = () => { const v = $('#dTodoIn').value.trim(); if (!v) return; save(() => { }).then(() => put({ id: uid(), type: 'todo', title: v, done: false, cls: l.cls, due: l.date, lessonId: l.id })).then(() => { renderWeek(); $('#dTodoIn').focus(); }); };
  $('#dTodoAdd').onclick = addT; $('#dTodoIn').onkeydown = e => { if (e.key === 'Enter') addT(); };
  bindTodoEvents(el);
  el.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareFile(R.get(b.dataset.share)));
  bindPickers(el, { dclsf: fs => clsFileDialog(null, fs, [l.cls]), lfile: fs => addFiles(fs, { cls: l.cls, lessonId: l.id, lesson: l }), unit: fs => { $('#dMenu').open = false; importUnit(fs[0], l); } });
  $('#dLinkAdd').onclick = () => addLink(l, renderWeek); bindLinks(el, l, renderWeek);
  if ($('#dUnitEdit')) $('#dUnitEdit').onclick = () => editUnit(l.unitBatch);
  if ($('#dUnitCopy')) $('#dUnitCopy').onclick = () => copyUnit(l.unitBatch, l.unitTitle || 'Einheit');
  if ($('#dUnitDel')) $('#dUnitDel').onclick = () => { if (confirmText('Einheit „' + (l.unitTitle || '') + '“ aus allen Stunden entfernen? Themen, Stundenverlauf, To-dos und Dateien der Einheit werden gelöscht.')) removeUnit(l.unitBatch); };
  el.querySelectorAll('#dStatus [data-s]').forEach(b => b.onclick = () => {
    if (b.dataset.s === 'ausgefallen' && l.unitBatch && l.status !== 'ausgefallen') {
      dialog('<h2>Stunde entfällt</h2><p style="margin-top:0">Diese Stunde gehört zur Einheit „' + esc(l.unitTitle || '') + '“. Sollen ihr Inhalt und alle folgenden Stunden der Einheit samt To-dos und Dateien eine Stunde nach hinten rücken?</p><label class="chk" style="border:0"><input type="checkbox" name="shift" checked><span class="tx">Ja, Einheit nachrücken lassen</span></label>',
        f => { if (f.shift.checked) cancelUnitLesson(l); else save(r => r.status = 'ausgefallen').then(renderWeek); }, 'Stunde entfällt');
      return;
    }
    save(r => r.status = b.dataset.s).then(renderWeek);
  });
  if ($('#dMove')) $('#dMove').onclick = () => moveToNext(l, nxt);
  if ($('#dExam')) $('#dExam').onclick = () => {
    if (l.exam) return save(r => r.exam = '').then(renderWeek);
    dialog('<h2>Test markieren</h2><label class="f">Art</label><select class="t" name="k"><option>Short Test</option><option>Klassenarbeit</option><option>Vokabeltest</option><option>GFS</option><option>Präsentation</option></select>',
      f => { save(r => r.exam = f.k.value).then(renderWeek); }, 'Markieren');
  };
  el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => openToolWindow(R.get(b.dataset.tool)));
  if ($('#dRelocate')) $('#dRelocate').onclick = () => relocate(l);
  if ($('#dClsSubj')) $('#dClsSubj').onclick = () => editClsSubj(l, () => { renderWeek(); renderBadges(); });
  if ($('#dUnmove')) $('#dUnmove').onclick = () => unmove(l.movedFrom ? R.get(l.id) : R.get(l.movedTo));
  if ($('#dGoMoved')) $('#dGoMoved').onclick = () => { selected = l.movedTo; weekStart = monday(parse(l.movedTo.slice(2, 12))); renderWeek(); };
  if (l.sub) {
    $('#dSubEdit').onclick = () => editSub(l.date, l.p, R.get(l.id), l.len);
    $('#dSubDel').onclick = async () => { const recs = unitIds(l).map(id => R.get(id)).filter(Boolean); for (const r of recs) await del(r); selected = null; renderWeek(); toast('Vertretung entfernt', async () => { for (const r of recs) { r.deleted = false; await put(r); } selected = l.id; renderWeek(); }); };
  }
}
/* Stunde verlegen: auf einen freien Platz an einem anderen Tag / in einer anderen Stunde */
function relocate(l) {
  dialog('<h2>' + (l.len > 1 ? 'Doppelstunde' : 'Stunde') + ' verlegen</h2><span class="step">' + esc(cls(l.cls).name + ' ' + l.subj) + ' · bisher ' + esc(fmtDay(l.date) + ', ' + perLabel(l)) + ' Stunde</span>' +
    '<label class="f">Neuer Tag</label><input class="t" type="date" name="d" id="rlD" value="' + esc(l.date) + '">' +
    '<label class="f">Neue Stunde</label><select class="t" name="p" id="rlP"></select><p class="note" id="rlNote" style="border:0;padding:0"></p>' +
    '<p class="note">Thema, To-dos und Dateien wandern mit. Am alten Platz bleibt ein Hinweis stehen.</p>',
    f => {
      const d = f.d.value; if (!d || f.p.selectedIndex < 0 || f.p.selectedOptions[0].disabled) return false;
      doRelocate(l, d, +f.p.value);
    }, 'Verlegen');
  const fill = () => {
    const d = $('#rlD').value; const wd = d ? (parse(d).getDay() + 6) % 7 : 0; const hol = d && holidayOn(d);
    $('#rlNote').textContent = !d ? '' : wd > 4 ? 'Das ist ein Wochenende.' : hol ? 'An diesem Tag ist ' + hol.name + '.' : '';
    let firstFree = null;
    const n = l.len || 1, ownIds = unitIds(l);
    $('#rlP').innerHTML = S.periods.map((pp, i) => {
      if (i + n > S.periods.length) return '';
      let busyBy = null, own = d === l.date && i === l.p;
      for (let k = 0; k < n; k++) { const x = d ? lessonAt(d, i + k) : null; if (x && !ownIds.includes(x.id)) { busyBy = x; break; } }
      const busy = !d || wd > 4 || hol || busyBy; if (!busy && !own && firstFree === null) firstFree = i;
      return '<option value="' + i + '"' + (busy || own ? ' disabled' : '') + '>' + (n > 1 ? (i + 1) + '.–' + (i + n) + '. Stunde' : (i + 1) + '. Stunde') + ' (' + esc(pp[0]) + ')' + (own ? ' – bisher' : busyBy ? ' – belegt: ' + esc(cls(busyBy.cls).name + ' ' + busyBy.subj) : '') + '</option>'; }).join('');
    if (firstFree !== null) $('#rlP').value = firstFree; else $('#rlP').selectedIndex = -1;
  };
  $('#rlD').onchange = fill; fill();
}
async function doRelocate(l, d, p) {
  const n = l.len || 1; const srcs = [], dsts = [];
  for (let i = 0; i < n; i++) { const x = lessonAt(l.date, l.p + i); srcs.push(ensureLesson(x)); }
  for (let i = 0; i < n; i++) {
    const src = srcs[i], tid = lessonId(d, p + i);
    const dst = { id: tid, type: 'lesson', date: d, p: p + i, cls: src.cls, subj: src.subj, topic: i === 0 ? src.topic : '', exam: i === 0 ? (src.exam || '') : '', sub: !!src.sub, forWhom: src.forWhom || '', status: 'geplant', movedFrom: src.id, deleted: false };
    await put(dst); dsts.push(dst);
  }
  for (const t of todosOfLesson(l.id)) { t.lessonId = dsts[0].id; if (!t.done) t.due = d; await put(t); }
  for (const f of filesOfLesson(l.id)) { f.lessonId = dsts[0].id; await put(f); }
  for (let i = 0; i < n; i++) { srcs[i].status = 'verlegt'; srcs[i].movedTo = dsts[i].id; srcs[i].exam = ''; await put(srcs[i]); }
  selected = dsts[0].id; weekStart = monday(parse(d)); renderWeek(); renderBadges();
  toast('Verlegt auf ' + fmtDay(d) + ', ' + perLabel({ p, len: n }) + ' Stunde', () => unmove(R.get(dsts[0].id)));
}
async function unmove(dst) {
  if (!dst) return; const u = unitAt(dst.date, dst.p); if (!u) return;
  const firstSrc = R.get(R.get(u.id)?.movedFrom);
  for (const t of todosOfLesson(u.id)) { if (firstSrc) { t.lessonId = firstSrc.id; if (!t.done) t.due = firstSrc.date; await put(t); } }
  for (const f of filesOfLesson(u.id)) { if (firstSrc) { f.lessonId = firstSrc.id; await put(f); } }
  for (const id of unitIds(u)) {
    const dr = R.get(id); if (!dr || !dr.movedFrom) continue; const sr = R.get(dr.movedFrom);
    if (sr) { sr.status = 'geplant'; delete sr.movedTo; if (sr === firstSrc) { sr.topic = dr.topic; sr.exam = dr.exam; } await put(sr); }
    await del(dr);
  }
  selected = firstSrc ? firstSrc.id : null; if (firstSrc) weekStart = monday(parse(firstSrc.date)); renderWeek(); toast('Verlegung zurückgenommen');
}

/* Vertretungsstunde in einer freien Stunde */
function editSub(dIso, p, rec, len = 1) {
  const isNew = !rec;
  dialog('<h2>' + (isNew ? 'Vertretung eintragen' : 'Vertretung bearbeiten') + '</h2><span class="step">' + fmtDay(dIso) + ' · ' + (p + 1) + '. Stunde · ' + esc(S.periods[p][0]) + '–' + esc(S.periods[p][1]) + '</span>' +
    '<div class="row" style="align-items:flex-start"><div style="flex:1"><label class="f">Klasse</label><input class="t" name="cls" required list="subCls" value="' + esc(rec ? rec.cls : '') + '" placeholder="z. B. 9a"><datalist id="subCls">' + S.classes.map(c => '<option value="' + esc(c.name) + '">').join('') + '</datalist></div>' +
    '<div style="flex:1"><label class="f">Fach</label><input class="t" name="subj" value="' + esc(rec ? rec.subj : '') + '" placeholder="z. B. M"></div></div>' +
    '<label class="f">Für wen (optional)</label><input class="t" name="forWhom" value="' + esc(rec ? rec.forWhom || '' : '') + '" placeholder="Kürzel der Lehrkraft">' +
    '<label class="f">Grobthema / Auftrag</label><input class="t" name="topic" value="' + esc(rec ? rec.topic : '') + '" placeholder="z. B. Arbeitsblatt S. 34">',
    f => {
      const name = f.cls.value.trim(); if (!name) return false;
      const own = S.classes.find(c => c.name.toLowerCase() === name.toLowerCase());
      const r = rec || { id: lessonId(dIso, p), type: 'lesson', date: dIso, p, status: 'geplant', exam: '' };
      const upd = { cls: own ? own.id : name, subj: f.subj.value.trim(), forWhom: f.forWhom.value.trim(), sub: true, deleted: false };
      Object.assign(r, upd, { topic: f.topic.value.trim() });
      (async () => { await put(r); for (let i = 1; i < len; i++) { const x = R.get(lessonId(dIso, p + i)); if (x) { Object.assign(x, upd); await put(x); } } selected = r.id; renderWeek(); })();
    }, isNew ? 'Eintragen' : 'Speichern');
}
function renderWeekGridOnly() { const keep = document.activeElement && document.activeElement.id; renderWeek(); if (keep && $('#' + keep)) $('#' + keep).focus(); }
/* Links zu Stunden: rec.links = [{ t: Titel, u: Adresse }] */
const normUrl = u => { u = String(u || '').trim(); return !u ? '' : /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u; };
const linkLabel = k => k.t || (() => { try { return new URL(k.u).hostname.replace(/^www\./, ''); } catch (e) { return k.u; } })();
const linksHTML = l => (l.links || []).map((k, i) => '<div class="linkline"><a href="' + esc(k.u) + '" target="_blank" rel="noopener">🔗 ' + esc(linkLabel(k)) + '</a><button type="button" class="btn ghost small danger" data-ldel="' + i + '" aria-label="Link entfernen">✕</button></div>').join('');
function addLink(l, after) {
  dialog('<h2>Link hinzufügen</h2><label class="f">Adresse</label><input class="t" name="u" type="text" inputmode="url" autocorrect="off" spellcheck="false" autocapitalize="off" placeholder="https://…" required>' +
    '<label class="f">Titel (optional)</label><input class="t" name="t" placeholder="z. B. YouTube: Simple past song">',
    f => { const u = normUrl(f.u.value); if (!u) return false; const rec = ensureLesson(l); rec.links = [...(rec.links || []), { t: f.t.value.trim(), u }]; put(rec).then(() => { l.links = rec.links; after(); }); });
}
function bindLinks(root, l, after) {
  root.querySelectorAll('[data-ldel]').forEach(b => b.onclick = async () => { const rec = ensureLesson(l), i = +b.dataset.ldel, gone = (rec.links || [])[i]; rec.links = (rec.links || []).filter((_, j) => j !== i); await put(rec); l.links = rec.links; after(); toast('Link entfernt', async () => { rec.links = [...rec.links.slice(0, i), gone, ...rec.links.slice(i)]; await put(rec); l.links = rec.links; after(); }); });
}
/* Klasse/Fach einer einzelnen Stunde ändern (1.19) */
function editClsSubj(l, after) {
  const subs = [...new Set([...Object.keys(SUBJECTS), ...Object.values(S.slots || {}).map(x => x && x[1]).filter(Boolean)])];
  const slot = slotFor(l.date, l.p);
  dialog('<h2>Klasse und Fach ändern</h2><p style="margin-top:0">' + fmtDay(l.date) + ' · ' + perLabel(l) + ' Std' + (l.len > 1 ? ' (Doppelstunde, gilt für beide Stunden)' : '') + '</p>' +
    '<label class="f">Klasse</label><select class="t" name="cls">' + S.classes.map(c => '<option value="' + esc(c.id) + '"' + (c.id === l.cls ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>' +
    '<label class="f">Fach</label><select class="t" name="subj">' + subs.map(k => '<option value="' + esc(k) + '"' + (k === l.subj ? ' selected' : '') + '>' + esc(subjName(k)) + '</option>').join('') + '</select>' +
    '<p class="note">Gilt nur für diese Stunde. Den Stundenplan änderst du unter Klassen. Thema, Ablauf, Links, To-dos und Dateien bleiben bei der Stunde.' + (l.unitBatch ? ' Die Stunde wird aus der Einheit „' + esc(l.unitTitle || '') + '“ herausgenommen.' : '') + '</p>' +
    (l.changed && slot ? '<button type="button" class="btn ghost small" id="ccReset">Wie im Stundenplan (' + esc(cls(slot[0]).name + ' ' + subjName(slot[1])) + ')</button>' : ''),
    f => { applyClsSubj(l, f.cls.value, f.subj.value, true).then(after); });
  const rb = $('#ccReset'); if (rb) rb.onclick = () => { $('#dlg').close(); applyClsSubj(l, slot[0], slot[1], false).then(after); };
}
async function applyClsSubj(l, c, subj, changed) {
  const ids = unitIds(l);
  if (!changed) { const s0 = slotFor(l.date, l.p); if (!s0) return; }
  for (let i = 0; i < ids.length; i++) {
    const h = lessonAt(l.date, l.p + i) || l, rec = ensureLesson({ ...h, id: ids[i], date: l.date, p: l.p + i });
    rec.cls = c; rec.subj = subj; if (changed) rec.changed = true; else delete rec.changed;
    if (rec.unitBatch && changed) { delete rec.unitBatch; delete rec.unitTitle; }
    await put(rec);
  }
  for (const x of [...allRaw('todo'), ...allRaw('file'), ...allRaw('planfile')]) if (ids.includes(x.lessonId) && x.cls !== c && 'cls' in x) { x.cls = c; await put(x); }
  toast(changed ? 'Stunde geändert: ' + cls(c).name + ' ' + subjName(subj) : 'Wie im Stundenplan');
}
/* Aufräumen (1.21): verbrauchte Dateien = Stunde liegt mehr als 2 Wochen zurück */
const CLEAN_DAYS = 14;
const fmtSize = b => b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const lessonDateOf = id => (lessonFromId(id) || R.get(id) || {}).date || '';
function usedUpFiles() {
  const lim = new Date(); lim.setDate(lim.getDate() - CLEAN_DAYS); const li = iso(lim);
  return [...all('file'), ...all('planfile')].filter(f => !f.purged && f.lessonId && (() => { const d = lessonDateOf(f.lessonId); return d && d < li; })())
    .sort((a, b) => lessonDateOf(a.lessonId).localeCompare(lessonDateOf(b.lessonId)) || a.name.localeCompare(b.name));
}
async function sizeOf(r) { if (r.size) return r.size; const b = await getBlob(r.id); return b ? b.size : 0; }
async function fillCleanup() {
  const el = $('#fClean'); if (!el) return;
  const recs = [...R.values()].filter(r => !r.deleted && !r.purged && ['file', 'planfile', 'clsfile', 'tool', 'holimg'].includes(r.type));
  const cats = [['Kopieren & AirDrop', r => r.type === 'file' && !isMedia(r)], ['Audio & Video', r => r.type === 'file' && isMedia(r)], ['Ablauf-Dateien', r => r.type === 'planfile'], ['Klassen-Dateien', r => r.type === 'clsfile'], ['Tools', r => r.type === 'tool'], ['Ferienbilder', r => r.type === 'holimg']];
  const sz = {}, seen = new Set(); for (const r of recs) { const k = r.blobRef || r.id; sz[r.id] = seen.has(k) ? 0 : await sizeOf(r); seen.add(k); }
  if (!$('#fClean')) return;
  const total = Object.values(sz).reduce((a, b) => a + b, 0);
  const big = recs.filter(r => r.type === 'file' || r.type === 'planfile').sort((a, b) => sz[b.id] - sz[a.id]).slice(0, 5);
  const used = usedUpFiles(), usedB = used.reduce((a, f) => a + (sz[f.id] || f.size || 0), 0);
  el.innerHTML = '<span class="step">Aufräumen</span><h2>Speicherplatz · ' + fmtSize(total) + '</h2>' +
    '<div class="usage">' + cats.map(([n, fn]) => { const b = recs.filter(fn).reduce((a, r) => a + sz[r.id], 0); return b ? '<div><span>' + n + '</span><b>' + fmtSize(b) + '</b></div>' : ''; }).join('') + '</div>' +
    (big.length ? '<label class="f">Größte Dateien</label>' + big.map(f => { const d = lessonDateOf(f.lessonId); return '<div class="fileline"><span class="ext">' + esc(extOf(f.name)) + '</span><span class="nm">' + esc(f.name) + (d ? ' <small style="color:var(--muted)">' + fmtDay(d) + '</small>' : '') + '</span><span class="n">' + fmtSize(sz[f.id]) + '</span><button class="btn ghost small danger" data-cdel="' + esc(f.id) + '" aria-label="Datei löschen">✕</button></div>'; }).join('') : '') +
    '<div class="row" style="margin-top:12px;align-items:center"><button class="btn" id="cPurge"' + (used.length ? '' : ' disabled') + '>Verbrauchte Dateien entfernen</button><span class="note" style="margin:0">' + (used.length ? used.length + ' Datei' + (used.length > 1 ? 'en' : '') + ' aus Stunden vor mehr als 2 Wochen · ' + fmtSize(usedB) : 'Keine Dateien aus Stunden vor mehr als 2 Wochen.') + '</span></div>' +
    '<p class="note">Tools und Dateien ohne Stunde bleiben immer erhalten. In der Stunde bleibt der Dateiname stehen.</p>';
  el.querySelectorAll('[data-cdel]').forEach(b => b.onclick = () => { const f = R.get(b.dataset.cdel); del(f).then(render); toast('Datei gelöscht', () => { f.deleted = false; put(f).then(render); }); setTimeout(() => { if (R.get(f.id)?.deleted) delBlob(f.id); }, 7000); });
  if (used.length) $('#cPurge').onclick = () => purgeDialog(used, sz);
}
function purgeDialog(used, sz) {
  const lb = +localStorage.getItem('tl-lastbackup') || 0, days = lb ? Math.floor((Date.now() - lb) / 864e5) : null;
  dialog('<h2>Verbrauchte Dateien entfernen</h2><p style="margin-top:0">Abgehakte Dateien werden gelöscht. Nimm den Haken weg bei allem, was bleiben soll.</p>' +
    '<div class="purgelist">' + used.map(f => { const d = lessonDateOf(f.lessonId), l = lessonFromId(f.lessonId); return '<label class="pline"><input type="checkbox" name="pf" value="' + esc(f.id) + '"' + (f.keep ? '' : ' checked') + '><span class="ext">' + esc(extOf(f.name)) + '</span><span class="nm">' + esc(f.name) + '<small>' + fmtDay(d) + (l ? ' · ' + esc(cls(l.cls).name) : '') + (f.type === 'planfile' ? ' · Ablauf' : '') + '</small></span><span class="n">' + fmtSize(sz[f.id] || f.size || 0) + '</span></label>'; }).join('') + '</div>' +
    '<p class="note" id="pSum"></p>' +
    '<div class="bkhint"><span>' + (days === null ? 'Du hast noch keine vollständige Sicherung gespeichert.' : 'Letzte vollständige Sicherung vor ' + days + ' Tag' + (days === 1 ? '' : 'en') + '.') + ' Das Entfernen lässt sich nicht rückgängig machen.</span><button type="button" class="btn ghost small" id="pBackup">Erst Sicherung speichern</button></div>',
    async f => {
      const ids = new Set([...f.querySelectorAll('[name=pf]')].filter(c => c.checked).map(c => c.value)); let n = 0, b = 0;
      for (const x of used) {
        if (ids.has(x.id)) { b += sz[x.id] || x.size || 0; await delBlob(x.id); x.purged = true; x.purgedAt = Date.now(); delete x.keep; if (x.type === 'file') x.distributed = true; await put(x); n++; }
        else if (!x.keep) { x.keep = true; await put(x); }
      }
      render(); toast(n ? n + ' Datei' + (n > 1 ? 'en' : '') + ' entfernt · ' + fmtSize(b) + ' frei' : 'Nichts entfernt');
    }, 'Entfernen');
  const upd = () => { const c = [...document.querySelectorAll('#dlg [name=pf]')].filter(x => x.checked); $('#pSum').textContent = c.length + ' von ' + used.length + ' ausgewählt · ' + fmtSize(c.reduce((a, x) => a + (sz[x.value] || 0), 0)) + ' werden frei.'; };
  document.querySelectorAll('#dlg [name=pf]').forEach(c => c.onchange = upd); upd();
  $('#pBackup').onclick = async () => { $('#dlg').close(); await exportSaveAs('alles'); setTimeout(() => { if (!$('#dlg').open) purgeDialog(usedUpFiles(), sz); }, 300); };
}
async function moveToNext(l, nxt) {
  const src = ensureLesson(l), dst = ensureLesson(nxt);
  const before = { src: { ...src }, dst: { ...dst } };
  const movedTodos = todosOfLesson(l.id).filter(t => !t.done), movedFiles = filesOfLesson(l.id);
  dst.topic = [src.topic, dst.topic].filter(Boolean).join(' · ');
  if ((src.links || []).length) { dst.links = [...(dst.links || []), ...src.links]; src.links = []; }
  if (src.hw) { dst.hw = [src.hw, dst.hw].filter(Boolean).join(' · '); src.hw = ''; }
  src.topic = ''; await put(src); await put(dst);
  for (const t of movedTodos) { t.lessonId = dst.id; t.due = dst.date; await put(t); }
  for (const f of movedFiles) { f.lessonId = dst.id; await put(f); }
  selected = dst.id; weekStart = monday(parse(dst.date)); renderWeek();
  toast('In die Stunde am ' + fmtDay(dst.date) + ' verschoben', async () => {
    Object.assign(src, before.src); Object.assign(dst, before.dst); await put(src); await put(dst);
    for (const t of movedTodos) { t.lessonId = l.id; t.due = l.date; await put(t); }
    for (const f of movedFiles) { f.lessonId = l.id; await put(f); }
    selected = l.id; weekStart = monday(parse(l.date)); renderWeek();
  });
}
function shiftWeek(n) { weekStart = addDays(weekStart, 7 * n); selected = null; renderWeek(); }

/* Druck / PDF der Wochenübersicht */
/* PDF der Wochenübersicht direkt erzeugen (jsPDF, offline mitgeliefert) */
function loadJsPDF() {
  if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
  return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/jspdf.umd.min.js'; sc.onload = () => res(window.jspdf.jsPDF); sc.onerror = () => rej(new Error('PDF-Modul nicht geladen')); document.head.appendChild(sc); });
}
/* Stundenablauf: Phasen „5' **Einstieg** …“ mit Uhrzeiten anzeigen */
function planToText(a) {
  if (!Array.isArray(a)) return String(a);
  return a.map(ph => {
    if (typeof ph === 'string') return ph;
    const head = (ph.minuten ? ph.minuten + "' " : '') + '**' + (ph.phase || '') + '**' + (ph.sozialform ? ' · ' + ph.sozialform : '');
    const body = [].concat(ph.inhalt || []).map(String);
    return [head, ...body, ph.material ? 'Material: ' + ph.material : '', ph.hinweis ? 'Hinweis: ' + ph.hinweis : ''].filter(Boolean).join('\n');
  }).join('\n\n');
}
const PHASE_RE = /^\s*(\d{1,3})\s*(?:'|’|′|min\.?|Min\.?)\s*[-–:]?\s*(.*)$/;
/* Phasen mit Uhrzeiten (Minuten seit Mitternacht) – für den Live-Ablauf */
function planPhases(text, l) {
  const pers = S.periods.slice(l.p, l.p + (l.len || 1)).map(p => [toMin(p[0]), toMin(p[1])]); if (!pers.length) return [];
  let cur = pers[0][0], pi = 0; const out = [];
  const advance = mins => { let rest = mins; while (rest > 0) { const end = pers[pi] ? pers[pi][1] : Infinity; if (cur + rest <= end) { cur += rest; rest = 0; } else { rest -= end - cur; pi++; if (!pers[pi]) { cur = end + rest; rest = 0; } else cur = pers[pi][0]; } } };
  for (const ln of String(text || '').replace(/\r/g, '').split('\n')) { const m = PHASE_RE.exec(ln); if (!m) continue; if (pers[pi] && cur >= pers[pi][1] && pers[pi + 1]) { pi++; cur = pers[pi][0]; } const from = cur; advance(+m[1]);
    const bm = /\*\*(.+?)\*\*/.exec(m[2]); out.push({ from, to: cur, mins: +m[1], name: (bm ? bm[1] : m[2].replace(/\*\*/g, '')).trim().slice(0, 40) || 'Phase' }); }
  return out;
}
function liveHTML(l) {
  const nm = nowMin(), st = toMin(S.periods[l.p][0]), en = toMin(S.periods[l.p + (l.len || 1) - 1][1]); if (nm < st || nm > en) return '';
  const pct = Math.max(0, Math.min(100, Math.round((nm - st) / (en - st) * 100))), ph = planPhases(l.plan, l), i = ph.findIndex(x => nm >= x.from && nm < x.to);
  const left = m => m <= 1 ? 'noch 1 Min.' : 'noch ' + m + ' Min.';
  const head = i >= 0 ? '▶ <b>' + esc(ph[i].name) + '</b> · ' + left(ph[i].to - nm) + (ph[i + 1] ? '<span class="lvnext">danach: ' + esc(ph[i + 1].name) + '</span>' : '<span class="lvnext">letzte Phase</span>')
    : (ph.length && nm >= ph[ph.length - 1].to ? 'Ablauf geschafft · ' + left(en - nm) + ' bis Stundenende' : left(en - nm) + ' bis Stundenende');
  return '<div class="live"><span class="lvph">' + head + '</span><div class="lvbar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' + ph.map(x => '<i style="left:' + ((x.from - st) / (en - st) * 100).toFixed(1) + '%"></i>').join('') + '<span style="width:' + pct + '%"></span></div></div>';
}
const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const hm = m => Math.floor(m / 60) + ':' + pad(m % 60);
function planHTML(text, l) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const pers = S.periods.slice(l.p, l.p + (l.len || 1)).map(p => [toMin(p[0]), toMin(p[1])]);
  const total = pers.reduce((a, p) => a + p[1] - p[0], 0);
  let cur = pers.length ? pers[0][0] : 0, pi = 0, sum = 0;
  const advance = mins => { let rest = mins; while (rest > 0) { const end = pers[pi] ? pers[pi][1] : Infinity; if (cur + rest <= end) { cur += rest; rest = 0; } else { rest -= end - cur; pi++; if (!pers[pi]) { cur = end + rest; rest = 0; } else cur = pers[pi][0]; } } };
  const blocks = []; let b = null;
  for (const ln of lines) {
    const m = PHASE_RE.exec(ln);
    if (m) { const mins = +m[1]; if (pers[pi] && cur >= pers[pi][1] && pers[pi + 1]) { pi++; cur = pers[pi][0]; } const from = cur; advance(mins); sum += mins; b = { time: hm(from) + '–' + hm(cur), mins, lines: [m[2]], f: from, t: cur }; blocks.push(b); }
    else { if (!b) { b = { time: '', lines: [] }; blocks.push(b); } b.lines.push(ln); }
  }
  const body = ls => { const out = []; let para = []; const flush = () => { if (para.length) out.push('<p>' + para.join('<br>') + '</p>'); para = []; };
    ls.forEach((x, i) => { if (!x.trim()) { flush(); return; } if (/^(Material|Hinweis|Tipp|HA|Hausaufgabe):/i.test(x.trim())) { flush(); out.push('<p class="pmeta">' + inl(x.trim()) + '</p>'); return; } para.push(i === 0 && x ? inl(x) : inl(x.replace(/^\s*[-•]\s*/, '• '))); }); flush(); return out.join(''); };
  const live = l.date === todayIso() ? nowMin() : -1;
  return '<div class="plan">' + blocks.map(bl => '<div class="ph' + (bl.time ? '' : ' intro') + (bl.time && live >= bl.f && live < bl.t ? ' cur' : bl.time && live >= bl.t ? ' past' : '') + '">' + (bl.time ? '<div class="pt">' + bl.time + '<small>' + bl.mins + ' min</small></div>' : '') + '<div class="pb">' + body(bl.lines) + '</div></div>').join('') +
    (sum ? '<div class="psum' + (sum !== total ? ' off' : '') + '">Geplant ' + sum + ' min · Stunde ' + total + ' min</div>' : '') + '</div>';
}
/* ---------- Unterrichtseinheit einlesen (ZIP mit einheit.json, Format: Einheiten-Format.md) ---------- */
function loadFflate() {
  if (window.fflate) return Promise.resolve(window.fflate);
  return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/fflate.umd.min.js'; sc.onload = () => res(window.fflate); sc.onerror = () => rej(new Error('ZIP-Modul nicht geladen')); document.head.appendChild(sc); });
}
const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime' };
const mimeOf = n => MIME[(n.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
const subjectsOf = c => [...new Set(Object.values(S.slots).filter(x => x[0] === c).map(x => x[1]))];
function unitTargets(clsId, subj, from, n, skipFilled, startLesson) {
  const out = [];
  for (const d of schoolDaysFrom(from)) {
    for (const x of lessonsOfDay(d)) {
      if (x.cls !== clsId || x.subj !== subj || x.status === 'verlegt' || x.status === 'ausgefallen' || x.sub) continue;
      if (startLesson && d === startLesson.date && x.p < startLesson.p) continue;
      if (skipFilled && x.topic) continue;
      out.push(x); if (out.length >= n) return out;
    }
  }
  return out;
}
async function importUnit(file, startLesson) {
  let ff, entries;
  try { ff = await loadFflate(); entries = ff.unzipSync(new Uint8Array(await file.arrayBuffer())); } catch (e) { toast('Die ZIP-Datei konnte nicht gelesen werden'); return; }
  const keys = Object.keys(entries).filter(k => !/^__MACOSX\//.test(k));
  const mk = keys.find(k => /(^|\/)einheit\.json$/i.test(k));
  if (!mk) { toast('In der ZIP-Datei fehlt einheit.json'); return; }
  const base = mk.slice(0, mk.length - 'einheit.json'.length);
  let m; try { m = JSON.parse(ff.strFromU8(entries[mk]).replace(/^\uFEFF/, '')); } catch (e) { toast('einheit.json ist fehlerhaft: ' + e.message); return; }
  if (m.format !== 'tl-einheit' || !Array.isArray(m.stunden) || !m.stunden.length) { toast('einheit.json hat nicht das Einheiten-Format'); return; }
  const getFile = pfad => { const k = (base + String(pfad || '').replace(/^\.?\//, '')).normalize('NFC'); const hit = keys.find(x => x.normalize('NFC') === k); return hit ? entries[hit] : null; };
  const allFiles = m.stunden.flatMap(st => st.dateien || []), missing = allFiles.filter(d => !getFile(d.pfad)).map(d => d.pfad);
  const cls0 = startLesson ? startLesson.cls : ((S.classes.find(c => c.name.toLowerCase() === String(m.klasse || '').toLowerCase()) || {}).id || '');
  const d = dialog('<h2>Einheit einlesen</h2><p style="margin-top:0"><b>' + esc(m.titel || file.name) + '</b><br><span style="color:var(--muted);font-size:14px">' + m.stunden.length + ' Stunden · ' + allFiles.length + ' Dateien</span></p>' +
    (missing.length ? '<p class="err" style="color:var(--shield);font-size:13px">Fehlt in der ZIP und wird übersprungen: ' + missing.map(esc).join(', ') + '</p>' : '') +
    '<div id="uHost"></div>', f => {
      const plans = get().filter(x => x.r.cls); if (!plans.length) { toast('Bitte Klasse wählen'); return false; }
      if (plans.some(x => !x.t.length)) { toast('Keine passenden Stunden gefunden' + (plans.length > 1 ? ' (' + plans.filter(x => !x.t.length).map(x => cls(x.r.cls).name).join(', ') + ')' : '')); return false; }
      (async () => { const shared = {}, batches = []; for (const x of plans) batches.push(await applyUnit(m, x.t, getFile, shared)); unitDone(m.titel || 'Einheit', plans, batches); })();
      return true;
    }, 'Einlesen');
  d.classList.add('wide');
  const get = unitPlanner($('#uHost'), m.stunden.map(st => ({ thema: st.thema, nf: (st.dateien || []).length })), [{ cls: cls0, subj: startLesson && startLesson.cls === cls0 ? startLesson.subj : '', from: startLesson ? startLesson.date : todayIso() }], true, startLesson, m.fach);
}
async function applyUnit(m, targets, getFile, shared = {}) {
  const batch = uid(), title = m.titel || 'Einheit'; let nf = 0;
  for (let i = 0; i < targets.length; i++) {
    const l = targets[i], st = m.stunden[i];
    const rec = ensureLesson(l); rec.topic = String(st.thema || '').trim(); if (st.ablauf) rec.plan = planToText(st.ablauf); if (st.test) rec.exam = String(st.test); if (st.hausaufgabe) rec.hw = String(st.hausaufgabe).trim(); if (Array.isArray(st.links)) rec.links = st.links.map(k => typeof k === 'string' ? { t: '', u: normUrl(k) } : { t: String(k.titel || k.title || ''), u: normUrl(k.url) }).filter(k => k.u); rec.unitBatch = batch; rec.unitTitle = title; await put(rec);
    for (const t of st.todos || []) { const tp = typeof t === 'object' && t ? { title: String(t.aufgabe || t.text || ''), info: String(t.info || '') } : splitTodo(t); await put({ id: uid(), type: 'todo', title: tp.title, info: tp.info, done: false, cls: l.cls, due: l.date, lessonId: l.id, unitBatch: batch }); }
    for (const df of st.dateien || []) {
      const data = getFile(df.pfad); if (!data) continue;
      const name = String(df.pfad).split('/').pop(), mime = mimeOf(name), id = uid(), own = shared[df.pfad], ref = own ? { blobRef: own } : {};
      if (!own) { await putBlob(id, new Blob([data], { type: mime })); shared[df.pfad] = id; } nf++;
      if (df.art === 'ablauf') await put({ id, type: 'planfile', name, mime, size: data.length, lessonId: l.id, addedAt: Date.now(), unitBatch: batch, ...ref });
      else await put({ ...ref, id, type: 'file', name, mime, size: data.length, cls: l.cls, lessonId: l.id, mode: df.art === 'medien' || MEDIA_RE.test(name) ? 'media' : df.art === 'airdrop' ? 'airdrop' : 'copy', copies: df.art === 'airdrop' || df.art === 'medien' || MEDIA_RE.test(name) ? 0 : (+df.anzahl || cls(l.cls).size), info: String(df.info || ''), distributed: false, addedAt: Date.now(), unitBatch: batch });
    }
  }
  return batch;
}
function unitDone(title, plans, batches) {
  const t0 = plans[0].t[0]; selected = t0.id; weekStart = monday(parse(t0.date)); go('woche'); renderBadges();
  toast('„' + title + '“ eingeplant: ' + plans.map(x => cls(x.r.cls).name + ' (' + x.t.length + ' Std.)').join(', '), async () => { for (const b of batches) await removeUnit(b, true); });
}
/* Planungs-Zeilen: Klasse, Fach, Beginn und Vorschau – eine oder mehrere Klassen */
function unitPlanner(host, info, init, multi, startLesson, fach) {
  const rows = init.map(r => ({ ...r }));
  host.innerHTML = '<div id="upRows"></div>' + (multi ? '<button type="button" class="btn ghost small" id="upAdd" style="margin-top:8px">+ Weitere Klasse</button>' : '') +
    '<label class="chk" style="border:0;margin-top:6px"><input type="checkbox" id="uSkip" checked><span class="tx">Stunden mit Thema überspringen</span></label>';
  const subsOf = r => { const subs = subjectsOf(r.cls); if (startLesson && startLesson.cls === r.cls && !subs.includes(startLesson.subj)) subs.unshift(startLesson.subj); return subs; };
  const calc = r => { if (!r.cls || !r.subj || !r.from) return []; const sl = startLesson && startLesson.cls === r.cls && r.from === startLesson.date ? startLesson : null; return unitTargets(r.cls, r.subj, r.from, info.length, $('#uSkip').checked, sl); };
  const prevHTMLu = r => { if (!r.cls) return '<p class="note">Bitte Klasse wählen.</p>'; const t = calc(r); return info.map((st, i) => '<div class="urow"><span class="un">' + (i + 1) + '.</span><span class="ud">' + (t[i] ? esc(fmtDay(t[i].date) + ', ' + perLabel(t[i]) + (t[i].len > 1 ? ' (Doppel)' : '')) : '<i style="color:var(--shield)">kein Termin</i>') + '</span><span class="ut">' + esc(st.thema || '') + '</span><span class="uf">' + (st.nf ? '⎘ ' + st.nf : '') + '</span></div>').join(''); };
  const draw = () => {
    rows.forEach(r => { const subs = subsOf(r); if (!subs.includes(r.subj)) r.subj = (startLesson && startLesson.cls === r.cls) ? startLesson.subj : subs.includes(fach) ? fach : subs[0] || ''; });
    $('#upRows').innerHTML = rows.map((r, i) => '<div class="uplan" data-r="' + i + '">' + (rows.length > 1 ? '<div class="uphead"><span class="step">Klasse ' + (i + 1) + '</span>' + (i ? '<button type="button" class="btn ghost small danger" data-rdel="' + i + '" aria-label="Klasse entfernen">✕</button>' : '') + '</div>' : '') +
      '<div class="row" style="gap:10px;align-items:flex-end"><div style="flex:1;min-width:120px"><label class="f">Klasse</label><select class="t" data-k="cls">' + clsOptions(r.cls, 'bitte wählen') + '</select></div><div style="flex:1;min-width:120px"><label class="f">Fach</label><select class="t" data-k="subj">' + subsOf(r).map(x => '<option value="' + esc(x) + '"' + (x === r.subj ? ' selected' : '') + '>' + esc(subjName(x)) + '</option>').join('') + '</select></div><div style="flex:1;min-width:140px"><label class="f">Beginnen ab</label><input class="t" type="date" data-k="from" value="' + esc(r.from) + '"></div></div>' +
      '<label class="f">So wird verteilt</label><div class="uprev">' + prevHTMLu(r) + '</div></div>').join('');
    host.querySelectorAll('.uplan').forEach(div => { const r = rows[+div.dataset.r]; div.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => { r[inp.dataset.k] = inp.value; draw(); }); });
    host.querySelectorAll('[data-rdel]').forEach(b => b.onclick = () => { rows.splice(+b.dataset.rdel, 1); draw(); });
  };
  if ($('#upAdd')) $('#upAdd').onclick = () => { rows.push({ cls: '', subj: '', from: rows[0] ? rows[0].from : todayIso() }); draw(); setTimeout(() => { const l = host.querySelector('.uplan:last-child select'); if (l) l.focus(); }, 30); };
  $('#uSkip').onchange = draw; draw();
  return () => rows.map(r => ({ r, t: calc(r) }));
}
/* Bereits eingeplante Einheit zusätzlich in einer anderen Klasse einplanen (aktueller Stand) */
function copyUnit(batch, title) {
  const cont = unitContents(batch); if (!cont.length) return;
  const info = cont.map(c => ({ thema: c.topic, nf: c.items.filter(id => { const x = R.get(id); return x && x.type !== 'todo' && !x.purged; }).length }));
  const src = unitLessons(batch)[0];
  const d = dialog('<h2>Einheit auch in anderer Klasse einplanen</h2><p style="margin-top:0"><b>' + esc(title) + '</b><br><span style="color:var(--muted);font-size:14px">' + cont.length + ' Stunden · bisher ' + esc(cls(src.cls).name) + '</span></p><div id="cpHost"></div><p class="note">Übernommen wird der aktuelle Stand mit deinen Änderungen. Dateien werden nicht doppelt gespeichert.</p>', f => {
    const plans = get().filter(x => x.r.cls); if (!plans.length || plans.some(x => !x.t.length)) { toast('Keine passenden Stunden gefunden'); return false; }
    (async () => { const batches = [];
      for (const { r, t } of plans) { const nb = uid(); batches.push(nb);
        for (let i = 0; i < t.length && i < cont.length; i++) { const c = cont[i], l = t[i], rec = ensureLesson(l);
          Object.assign(rec, { topic: c.topic, plan: c.plan, exam: c.exam, hw: c.hw || '', links: (c.links || []).map(k => ({ ...k })), unitBatch: nb, unitTitle: title }); await put(rec);
          for (const id of c.items) { const x = R.get(id); if (!x || x.deleted || x.purged) continue;
            const n = { ...x, id: uid(), lessonId: l.id, unitBatch: nb, addedAt: Date.now() }; delete n.updatedAt;
            if (x.type === 'todo') Object.assign(n, { cls: l.cls, due: l.date, done: false });
            else { n.blobRef = x.blobRef || x.id; if (x.type === 'file') Object.assign(n, { cls: l.cls, distributed: false, copies: x.mode === 'copy' ? cls(l.cls).size : 0 }); delete n.keep; }
            await put(n); } } }
      unitDone(title, plans, batches); })();
    return true;
  }, 'Einplanen');
  d.classList.add('wide');
  const other = S.classes.find(c => c.id !== src.cls);
  const get = unitPlanner($('#cpHost'), info, [{ cls: other ? other.id : '', subj: '', from: todayIso() }], true, null, src.subj);
}

/* Einheit nachträglich ändern: Inhalte (Thema, Ablauf, Test, To-dos, Dateien) neu auf die Stunden der Klasse verteilen */
const lessonItems = id => [...R.values()].filter(r => !r.deleted && (r.type === 'todo' || r.type === 'file' || r.type === 'planfile') && r.lessonId === id);
function unitLessons(batch) { return [...R.values()].filter(r => r.type === 'lesson' && !r.deleted && r.unitBatch === batch).sort((a, b) => a.date.localeCompare(b.date) || a.p - b.p); }
function unitContents(batch) { return unitLessons(batch).map(r => ({ topic: r.topic || '', plan: r.plan || '', exam: r.exam || '', hw: r.hw || '', links: r.links || [], items: lessonItems(r.id).map(x => x.id) })); }
function unitSlots(batch, n) {
  const ls = unitLessons(batch); if (!ls.length) return [];
  const first = lessonFromId(ls[0].id) || ls[0], out = [];
  for (const d of schoolDaysFrom(first.date)) {
    for (const x of lessonsOfDay(d)) {
      if (x.cls !== first.cls || x.subj !== first.subj || x.status === 'verlegt' || x.status === 'ausgefallen' || x.sub) continue;
      if (d === first.date && x.p < first.p) continue;
      if (x.topic && x.unitBatch !== batch) continue; // fremde Inhalte nicht überschreiben
      out.push(x); if (out.length >= n) return out;
    }
  }
  return out;
}
async function relayoutUnit(batch, contents, title) {
  const old = unitLessons(batch); if (!old.length) return [];
  title = title || old[0].unitTitle || 'Einheit';
  const targets = unitSlots(batch, contents.length);
  for (const r of old) { r.topic = ''; r.plan = ''; r.exam = ''; r.hw = ''; r.links = []; delete r.unitBatch; delete r.unitTitle; await put(r); }
  for (let i = 0; i < contents.length; i++) {
    const c = contents[i], t = targets[i];
    if (!t) { for (const id of c.items) { const x = R.get(id); if (x && x.type === 'todo') { x.lessonId = ''; await put(x); } } continue; } // kein Termin mehr: To-dos bleiben ohne Stunde erhalten
    const rec = ensureLesson(t); rec.topic = c.topic; rec.plan = c.plan; rec.exam = c.exam; rec.hw = c.hw || ''; rec.links = c.links || []; rec.unitBatch = batch; rec.unitTitle = title; await put(rec);
    for (const id of c.items) { const x = R.get(id); if (!x || x.deleted) continue; x.lessonId = t.id; if (x.type === 'todo') x.due = t.date; await put(x); }
  }
  return targets;
}
async function cancelUnitLesson(l) {
  const rec = ensureLesson(l); rec.status = 'ausgefallen'; await put(rec);
  const contents = unitContents(l.unitBatch); // die ausgefallene Stunde behält ihren Platz in der Reihenfolge, wird aber nicht mehr belegt
  const t = await relayoutUnit(l.unitBatch, contents);
  renderWeek(); toast(t.length < contents.length ? 'Stunde entfällt. Die Einheit rückt nach, ' + (contents.length - t.length) + ' Stunde(n) haben keinen Termin mehr.' : 'Stunde entfällt. Die folgenden Stunden der Einheit sind nachgerückt.');
}
function editUnit(batch) {
  const ls = unitLessons(batch); if (!ls.length) return;
  let title = ls[0].unitTitle || 'Einheit';
  const st = unitContents(batch).map(c => ({ ...c, removed: false }));
  const d = dialog('<h2>Einheit bearbeiten</h2><label class="f">Titel</label><input class="t" name="title" value="' + esc(title) + '">' +
    '<label class="f">Stunden (Reihenfolge = Unterrichtsreihenfolge)</label><div id="ueList" class="uprev uedit"></div>' +
    '<button type="button" class="btn ghost small" id="ueAdd" style="margin-top:8px">+ Stunde am Ende</button>' +
    '<p class="note" style="margin:6px 0 0">Gelöschte Stunden nehmen ihre To-dos und Dateien mit. Ausgefallene Stunden und Ferien werden übersprungen.</p>',
    f => {
      const keep = st.filter(c => !c.removed), gone = st.filter(c => c.removed);
      if (gone.some(c => c.items.length) && !confirmText(gone.length + ' Stunde(n) mit To-dos oder Dateien löschen?')) return false;
      const ttl = f.title.value.trim() || title;
      (async () => {
      for (const c of gone) for (const id of c.items) { const x = R.get(id); if (x) { await del(x); if (x.type !== 'todo') await delBlob(x.id); } }
      if (!keep.length) { await removeUnit(batch); return; }
      await relayoutUnit(batch, keep, ttl);
      renderWeek(); toast('Einheit aktualisiert');
      })();
    }, 'Übernehmen');
  d.classList.add('wide');
  const draw = () => {
    const keep = st.filter(c => !c.removed), slots = unitSlots(batch, keep.length); let k = 0;
    $('#ueList').innerHTML = st.map((c, i) => {
      const t = c.removed ? null : slots[k++];
      return '<div class="urow' + (c.removed ? ' gone' : '') + '"><span class="un">' + (c.removed ? '–' : k + '.') + '</span><span class="ud">' + (c.removed ? 'wird gelöscht' : t ? esc(fmtDay(t.date) + ', ' + perLabel(t)) : '<i style="color:var(--shield)">kein Termin</i>') + '</span>' +
        '<input class="t ut" data-i="' + i + '" value="' + esc(c.topic) + '" placeholder="Thema"' + (c.removed ? ' disabled' : '') + '>' +
        '<span class="ubtns">' + (c.items.length ? '<span class="uf">⎘ ' + c.items.length + '</span>' : '') +
        (c.removed ? '<button type="button" class="btn ghost small" data-undo="' + i + '">Zurück</button>' :
        '<button type="button" class="btn ghost small" data-up="' + i + '" aria-label="nach oben"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="btn ghost small" data-down="' + i + '" aria-label="nach unten"' + (i < st.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="btn ghost small" data-ins="' + i + '" aria-label="Stunde danach einfügen" title="Stunde danach einfügen">+</button><button type="button" class="btn ghost small danger" data-rm="' + i + '" aria-label="Stunde löschen">✕</button>') + '</span></div>';
    }).join('');
    $('#ueList').querySelectorAll('[data-i]').forEach(inp => inp.oninput = () => { st[+inp.dataset.i].topic = inp.value; });
    const on = (a, fn) => $('#ueList').querySelectorAll('[data-' + a + ']').forEach(b => b.onclick = () => { fn(+b.dataset[a]); draw(); });
    on('up', i => { [st[i - 1], st[i]] = [st[i], st[i - 1]]; });
    on('down', i => { [st[i + 1], st[i]] = [st[i], st[i + 1]]; });
    on('ins', i => { st.splice(i + 1, 0, { topic: 'Übung', plan: '', exam: '', links: [], items: [], removed: false }); });
    on('rm', i => { if (!st[i].items.length && !st[i].plan && !st[i].topic && !(st[i].links || []).length) st.splice(i, 1); else st[i].removed = true; });
    on('undo', i => { st[i].removed = false; });
  };
  $('#ueAdd').onclick = () => { st.push({ topic: '', plan: '', exam: '', items: [], removed: false }); draw(); const ins = $('#ueList').querySelectorAll('input'); ins[ins.length - 1].focus(); };
  draw();
}
async function removeUnit(batch, quiet) {
  for (const r of [...R.values()]) {
    if (r.deleted || r.unitBatch !== batch) continue;
    if (r.type === 'lesson') { r.topic = ''; r.plan = ''; r.exam = ''; r.hw = ''; r.links = []; delete r.unitBatch; delete r.unitTitle; await put(r); }
    else { await del(r); await delBlob(r.id); }
  }
  render(); toast(quiet ? 'Einlesen rückgängig gemacht' : 'Einheit entfernt');
}
const rgb = hex => { const h = String(hex).replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const pdfText = t => String(t ?? '').replace(/→/g, '->').replace(/[–—]/g, '-').replace(/[„“”]/g, '"').replace(/[‚‘’]/g, "'").replace(/…/g, '...').replace(/[^\x00-\xFF€]/g, '');
async function makeWeekPDF() {
  const JsPDF = await loadJsPDF();
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297, H = 210, mL = 18, mR = 8, mT = 9, mB = 8;
  const INK = [31, 42, 55], RED = [168, 50, 45], BLUE = [47, 107, 136], MUTED = [95, 107, 120], LINE = [220, 223, 227];
  const days = [0, 1, 2, 3, 4].map(i => iso(addDays(weekStart, i)));
  // Kopf
  doc.setFont('courier', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...RED);
  doc.text(pdfText('KW ' + isoWeek(weekStart) + ' · SCHULJAHR ' + S.yearLabel).toUpperCase(), mL, mT + 2);
  doc.setFontSize(18); doc.setTextColor(...INK); doc.text(pdfText($('#wkTitle').textContent), mL, mT + 10);
  doc.setFontSize(7.5); doc.setTextColor(...RED); doc.setDrawColor(...RED); doc.setLineWidth(0.4);
  const st = 'TRAVEL LOG · UNTERRICHT'; const sw = doc.getTextWidth(pdfText(st)) + 4; doc.roundedRect(W - mR - sw, mT + 4, sw, 5.5, 0.8, 0.8); doc.text(pdfText(st), W - mR - sw + 2, mT + 7.9);
  doc.setDrawColor(...INK); doc.setLineWidth(0.5); doc.line(mL, mT + 12.5, W - mR, mT + 12.5);
  // offene To-dos ohne Stunde (unten)
  const open = [...allRaw('event').filter(e => e.date >= days[0] && e.date <= days[4]).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99')).map(e => ({ title: 'Termin ' + DAYS[(parse(e.date).getDay() + 6) % 7] + ' ' + evLabel(e), ev: true })),
    ...all('todo').filter(t => !t.done && !t.lessonId && (!t.due || t.due <= days[4])).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))];
  const todoRows = Math.ceil(Math.min(open.length, 16) / 2);
  const todoH = open.length ? 9 + todoRows * 4.4 : 0;
  // Raster
  const top = mT + 16, headH = 8, timeW = 15, gap = 1.6;
  const colW = (W - mL - mR - timeW - gap * 5) / 5;
  const gridTop = top + headH, gridBottom = H - mB - todoH;
  const n = S.periods.length, pauses = pauseList(), pg = 3.4, rowH = (gridBottom - gridTop - gap * (n - 1) - pg * pauses.length) / n;
  const colX = c => mL + timeW + gap + c * (colW + gap), rowY = r => gridTop + r * (rowH + gap) + pg * pauses.filter(q => q <= r).length;
  days.forEach((d, c) => { const x = parse(d); doc.setFont('courier', 'bold'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(pdfText(DAYS_LONG[c]), colX(c) + colW / 2, top + 3.5, { align: 'center' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text(fmtShort(d), colX(c) + colW / 2, top + 6.6, { align: 'center' }); doc.setDrawColor(...BLUE); doc.setLineWidth(0.5); doc.line(colX(c), top + 7.6, colX(c) + colW, top + 7.6); });
  S.periods.forEach((p, r) => { doc.setFont('courier', 'bold'); doc.setFontSize(11); doc.setTextColor(...INK); doc.text((r + 1) + '.', mL + timeW - 1.5, rowY(r) + 4.5, { align: 'right' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...MUTED); doc.text(pdfText(p[0] + '-' + p[1]), mL + timeW - 1.5, rowY(r) + 7.8, { align: 'right' }); });
  days.forEach((d, c) => {
    const x = colX(c), hol = holidayOn(d);
    if (hol) { doc.setDrawColor(...RED); doc.setLineWidth(0.3); doc.setLineDashPattern([1.2, 1], 0); doc.roundedRect(x, gridTop, colW, gridBottom - gridTop, 1.5, 1.5); doc.setLineDashPattern([], 0); doc.setFont('courier', 'bold'); doc.setFontSize(10); doc.setTextColor(...RED); doc.text(pdfText(hol.name), x + colW / 2, (gridTop + gridBottom) / 2, { align: 'center' }); return; }
    pauses.forEach(r => { const du = dutyAt(d, r); if (!du) return; doc.setFont('courier', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...RED); doc.text(pdfText(dutyText(du)).toUpperCase(), x + colW / 2, rowY(r) - gap - 0.9, { align: 'center', maxWidth: colW }); });
    S.periods.forEach((_, r) => {
      const l = unitAt(d, r), y = rowY(r);
      if (!l) { doc.setDrawColor(...LINE); doc.setLineWidth(0.25); doc.roundedRect(x, y, colW, rowH, 1.5, 1.5); return; }
      if (l.p !== r) return;
      const h = rowY(r + l.len - 1) + rowH - y, col = rgb(color(l.cls)), faded = l.status === 'ausgefallen' || l.status === 'verlegt';
      doc.setDrawColor(...LINE); doc.setLineWidth(0.25); doc.roundedRect(x, y, colW, h, 1.5, 1.5);
      doc.setFillColor(...(faded ? col.map(v => Math.round(v + (255 - v) * 0.55)) : col)); doc.rect(x, y + 0.3, 1.8, h - 0.6, 'F');
      let ty = y + 4.3; const tx = x + 3.6, tw = colW - 5.2;
      doc.setFont('courier', 'bold'); doc.setFontSize(10); doc.setTextColor(...col); doc.text(pdfText(cls(l.cls).name + ' ' + l.subj), tx, ty);
      const tags = [l.len > 1 ? 'Doppelstunde' : '', l.sub ? 'Vertretung' : '', l.exam || '', l.status === 'ausgefallen' ? 'entfällt' : '', l.status === 'verlegt' ? 'verlegt -> ' + unitLabel(l.movedTo) : '', l.movedFrom ? 'verlegt' : ''].filter(Boolean);
      if (tags.length) { doc.setFont('courier', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...RED); ty += 3.4; doc.text(pdfText(tags.join(' · ')).toUpperCase(), tx, ty, { maxWidth: tw }); }
      if (l.topic) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK); const lines = doc.splitTextToSize(pdfText(l.topic), tw); ty += 3.8; doc.text(lines.slice(0, Math.max(1, Math.floor((y + h - ty - 1) / 3.6))), tx, ty); ty += (Math.min(lines.length, 4) - 1) * 3.6; }
      const td = todosOfLesson(l.id);
      doc.setFontSize(7.2); td.forEach(t => { ty += 3.3; if (ty > y + h - 1) return; doc.setDrawColor(...MUTED); doc.setLineWidth(0.2); doc.rect(tx, ty - 2.2, 2.2, 2.2); if (t.done) { doc.line(tx + 0.4, ty - 1.1, tx + 0.9, ty - 0.4); doc.line(tx + 0.9, ty - 0.4, tx + 1.9, ty - 2); } doc.setTextColor(...(t.done ? MUTED : INK)); doc.text(doc.splitTextToSize(pdfText(t.title), tw - 3.4)[0], tx + 3.2, ty); });
    });
  });
  if (open.length) {
    const y0 = gridBottom + 3; doc.setDrawColor(...BLUE); doc.setLineWidth(0.5); doc.line(mL, y0, W - mR, y0);
    doc.setFont('courier', 'bold'); doc.setFontSize(9); doc.setTextColor(...INK); doc.text(open.some(t => t.ev) ? 'Termine & offene To-dos' : 'Offene To-dos', mL, y0 + 4.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); const half = (W - mL - mR) / 2;
    open.slice(0, 16).forEach((t, i) => { const cx = mL + (i % 2) * half, cy = y0 + 9 + Math.floor(i / 2) * 4.4; doc.setDrawColor(...(t.ev ? RED : MUTED)); doc.setLineWidth(0.2); if (t.ev) doc.circle(cx + 1.15, cy - 1.15, 1.1); else doc.rect(cx, cy - 2.3, 2.3, 2.3); doc.setTextColor(...INK); doc.text(doc.splitTextToSize(pdfText(t.title + (t.due ? ' (' + fmtShort(t.due) + ')' : '')), half - 6)[0], cx + 3.4, cy); });
  }
  return doc;
}
async function exportWeekPDF() {
  const btn = $('#wkPrint'); btn.disabled = true; const old = btn.textContent; btn.textContent = 'PDF wird erstellt …';
  try {
    const doc = await makeWeekPDF();
    const name = 'Wochenplan_KW' + pad(isoWeek(weekStart)) + '_' + iso(weekStart) + '.pdf';
    const file = new File([doc.output('blob')], name, { type: 'application/pdf' });
    const touch = navigator.maxTouchPoints > 1;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== 'AbortError') downloadFile(file); } }
    else downloadFile(file);
    toast('PDF erstellt: ' + name);
  } catch (e) { toast('PDF konnte nicht erstellt werden: ' + e.message); }
  finally { btn.disabled = false; btn.textContent = old; }
}
function printWeek() {
  const days = [0, 1, 2, 3, 4].map(i => iso(addDays(weekStart, i)));
  let h = '<div class="pr-head"><div><span class="eyebrow">KW ' + isoWeek(weekStart) + ' · Schuljahr ' + esc(S.yearLabel) + '</span><h1>' + esc($('#wkTitle').textContent) + '</h1></div><span class="stamp">Travel Log · Unterricht</span></div>';
  h += '<div class="pr-grid">' + days.map((d, i) => '<div class="gh" style="grid-row:1;grid-column:' + (i + 2) + '">' + DAYS_LONG[i] + ' <small>' + fmtShort(d) + '</small></div>').join('');
  S.periods.forEach((p, r) => { h += '<div class="time" style="grid-row:' + (r + 2) + ';grid-column:1"><b>' + (r + 1) + '.</b>' + esc(p[0]) + '–' + esc(p[1]) + '</div>'; });
  days.forEach((d, c) => {
    const col = 'grid-column:' + (c + 2) + ';';
    const hol = holidayOn(d); if (hol) { h += '<div class="pr-c hol" style="' + col + 'grid-row:2/' + (S.periods.length + 2) + '">' + esc(hol.name) + '</div>'; return; }
    S.periods.forEach((_, r) => {
      const l = unitAt(d, r); if (!l) { h += '<div class="pr-c" style="' + col + 'grid-row:' + (r + 2) + '"></div>'; return; }
      if (l.p !== r) return;
      const td = todosOfLesson(l.id);
      h += '<div class="pr-c l" style="' + col + 'grid-row:' + (r + 2) + '/' + (r + 2 + l.len) + ';--c:' + esc(color(l.cls)) + '"><div class="cls">' + esc(cls(l.cls).name) + ' ' + esc(l.subj) + (l.sub ? ' · Vertretung' : '') + (l.exam ? ' · ' + esc(l.exam) : '') + (l.status === 'ausgefallen' ? ' · entfällt' : '') + (l.status === 'verlegt' ? ' · verlegt → ' + esc(shortLabel(l.movedTo)) : '') + (l.movedFrom ? ' · verlegt' : '') + '</div>' + esc(l.topic) +
        (td.length ? '<ul>' + td.map(t => '<li>' + (t.done ? '☑ ' : '☐ ') + esc(t.title) + '</li>').join('') + '</ul>' : '') + '</div>';
    });
  });
  h += '</div>';
  const open = all('todo').filter(t => !t.done && !t.lessonId && (!t.due || t.due <= days[4]));
  if (open.length) h += '<div class="pr-todos"><h3>Offene To-dos</h3>' + open.map(t => '<div>☐ ' + esc(t.title) + (t.due ? ' <small>(' + fmtShort(t.due) + ')</small>' : '') + '</div>').join('') + '</div>';
  const pa = $('#printarea'); pa.innerHTML = h;
  window.print();
}

/* ---------- Heute ---------- */
/* „Heute“ als Zeitleiste: Stunden mit Uhrzeiten, freie Stunden und Pausen */
function timelineHTML(day, lessons, isToday) {
  const duties = pauseList().filter(r => dutyAt(day, r));
  if (!lessons.length && !duties.length) return emptyStamp(holidayOn(day) ? holidayOn(day).name : 'Unterrichtsfrei');
  let firstP = lessons.length ? lessons[0].p : 99, lastP = lessons.length ? lessons[lessons.length - 1].p + lessons[lessons.length - 1].len - 1 : -1; const nm = nowMin();
  duties.forEach(r => { firstP = Math.min(firstP, r - 1); lastP = Math.max(lastP, r); });
  let h = '<div class="timeline">';
  for (let r = firstP; r <= lastP; r++) {
    if (r > firstP && pauseBefore(r)) { const du = dutyAt(day, r); const pNow = isToday && du && nm >= toMin(S.periods[r - 1][1]) && nm < toMin(S.periods[r][0]); h += '<div class="tpause' + (du ? ' duty' : '') + (pNow ? ' now' : '') + '" data-duty="' + day + ':' + r + '">Pause · ' + esc(pauseLabel(r)) + (du ? ' <span class="stamp">' + esc(dutyText(du)) + '</span>' : '') + (pNow ? ' <span class="stamp nowtag">jetzt</span>' : '') + '</div>'; }
    const l = lessons.find(x => x.p === r);
    if (!l) { if (!lessons.some(x => r > x.p && r < x.p + x.len)) h += '<div class="trow free"><div class="tm"><b>' + (r + 1) + '.</b>' + esc(S.periods[r][0]) + '</div><div>frei</div><div></div></div>'; continue; }
    const nt = todosOfLesson(l.id).filter(t => !t.done).length;
    const isNow = isToday && nm >= toMin(S.periods[l.p][0]) && nm <= toMin(S.periods[l.p + l.len - 1][1]);
    h += '<div class="trow' + (isNow ? ' now' : '') + (l.len > 1 ? ' dbl' : '') + '" data-goto="' + esc(l.id) + '" style="--c:' + esc(color(l.cls)) + '"><div class="tm"><b>' + perLabel(l) + '</b>' + esc(timeLabel(l)) + '</div><div><span class="pill" style="--c:' + esc(color(l.cls)) + '">' + esc(cls(l.cls).name) + ' ' + esc(l.subj) + '</span> ' + (lessonStamp(l) ? '<span class="stamp">' + esc(lessonStamp(l)) + '</span> ' : '') + (isNow ? '<span class="stamp nowtag">jetzt</span> ' : '') + (l.topic ? esc(l.topic) : '<i style="color:var(--muted)">noch kein Thema</i>') + (hwCheckOf(l) ? '<span class="hwtag">HA: ' + esc(hwCheckOf(l).hw) + '</span>' : '') + (isNow ? liveHTML(l) + '<button class="btn ghost small tmrbtn" data-timer="' + esc(l.id) + '">⛶ Timer</button>' : '') + (isToday && !isNow && !l.notes && !l.sub && l.status !== 'ausgefallen' && l.status !== 'verlegt' && nm > toMin(S.periods[l.p + l.len - 1][1]) ? '<button class="notebtn" data-note="' + esc(l.id) + '">✎ Wie lief die ' + esc(cls(l.cls).name) + '? Bemerkung eintragen</button>' : '') + '</div><div class="td">' + ((l.links || []).length ? '🔗 ' : '') + (l.plan || l.notes ? '▤ ' : '') + (nt ? '✓ ' + nt : '') + '</div></div>';
  }
  return h + '</div>';
}
/* Stundenfenster: Thema, Stundenablauf (Text + Datei), Bemerkungen, To-dos, Dateien */
function openLesson(id) {
  const l = lessonFromId(id); if (!l) return;
  const d = $('#lesdlg'); d.style.setProperty('--c', color(l.cls));
  const todos = todosOfLesson(l.id), files = filesOfLesson(l.id), plans = planFilesOf(l.id), last = l.sub ? null : lastWithTopic(l);
  const fl = (f, plan) => '<div class="fileline"><span class="ext">' + esc(extOf(f.name)) + '</span>' + (plan && !f.purged ? '<span class="nm fopen" role="button" tabindex="0" title="Öffnen" data-fopen="' + esc(f.id) + '">' + esc(f.name) + '</span>' : fileName(f)) + (f.purged ? '' : plan ? '<button class="btn ghost small" data-fopen="' + esc(f.id) + '">Öffnen</button><button class="btn ghost small danger" data-pdel="' + esc(f.id) + '" aria-label="Datei entfernen">✕</button>' : fileBtns(f)) + '</div>';
  const keep = d.open ? d.querySelector('.sheetbody').scrollTop : 0;
  d.innerHTML = '<div class="sheethead"><div><span class="step">' + fmtDay(l.date) + ' · ' + perLabel(l) + ' Std · ' + esc(timeLabel(l)) + '</span><h2 class="clsbig">' + esc(cls(l.cls).name) + ' · ' + esc(l.subj ? subjName(l.subj) : 'Vertretung') + (l.len > 1 ? ' <small>Doppelstunde</small>' : '') + (l.sub || l.status === 'verlegt' ? '' : ' <button type="button" class="pen" id="lsClsSubj" aria-label="Klasse/Fach ändern" title="Klasse/Fach ändern">✎</button>') + ' ' + (lessonStamp(l) ? '<span class="stamp">' + esc(lessonStamp(l)) + '</span>' : '') + '</h2></div><button class="closebtn" id="lsClose" aria-label="Schließen" title="Schließen">✕</button></div>' +
    '<div class="sheetbody"><div class="sheetcol">' +
    '<label class="f" for="lsTopic">Grobthema</label><input class="t" id="lsTopic" value="' + esc(l.topic || '') + '" placeholder="z. B. Unit 3: Simple past" enterkeyhint="done">' +
    '<div class="lhead"><label class="f" for="lsPlan">Stundenablauf</label><span class="row" style="gap:6px"><button type="button" class="btn ghost small" id="lsPlanCopy">⧉ Aus früherer Stunde</button>' + (l.plan ? '<button type="button" class="btn ghost small" id="lsPlanTimer">⛶ Timer</button><button type="button" class="btn ghost small" id="lsPlanEdit">✎ Bearbeiten</button>' : '') + '</span></div>' +
    (l.plan ? '<div id="lsPlanView">' + planHTML(l.plan, l) + '</div>' : '') +
    '<textarea class="t" id="lsPlan" rows="11"' + (l.plan ? ' hidden' : '') + ' placeholder="5\' **Einstieg** Bildimpuls&#10;&#10;15\' **Erarbeitung** Text S. 42&#10;Material: Buch&#10;&#10;Mit Minuten am Zeilenanfang rechnet die App die Uhrzeiten aus.">' + esc(l.plan || '') + '</textarea>' +
    plans.map(f => fl(f, true)).join('') + pickLabel('btn ghost small', '+ Datei zum Ablauf', 'lsplan', ' style="margin-top:6px"') +
    '<label class="f" for="lsHw">Hausaufgabe</label><input class="t" id="lsHw" value="' + esc(l.hw || '') + '" placeholder="z. B. WB S. 30/1" enterkeyhint="done">' +
    '<label class="f">Links</label><div id="lsLinks">' + linksHTML(l) + '</div><button type="button" class="btn ghost small" id="lsLinkAdd" style="margin-top:6px">+ Link</button>' +
    '</div><div class="sheetcol">' +
    hwBox(l) + '<label class="f" for="lsNotes">Bemerkungen nach der Stunde</label><textarea class="t" id="lsNotes" rows="5" placeholder="z. B. Klasse unruhig nach Sport, Übung 3 nicht geschafft …">' + esc(l.notes || '') + '</textarea><p class="note" style="margin:4px 0 0">Bitte keine Schülernamen eintragen.</p>' +
    '<label class="f">Wichtige To-dos</label><div>' + todos.map(t => todoRow(t, { compact: true })).join('') + '</div>' +
    '<div class="addline"><input class="t" id="lsTodoIn" placeholder="To-do für diese Stunde …" enterkeyhint="done"><button class="btn" id="lsTodoAdd" aria-label="To-do hinzufügen">+</button></div>' +
    (!l.sub ? '<label class="f">Tools & Dateien ' + esc(cls(l.cls).name) + ' <small style="text-transform:none;letter-spacing:0">(neues Fenster)</small></label>' + kitHTML(l.cls) + pickLabel('btn ghost small', '+ 📌 Datei für ' + esc(cls(l.cls).name), 'lsclsf', ' style="margin-top:6px"') : '') +
    '<label class="f">' + (files.some(isMedia) ? 'Dateien, Audio & Video' : 'Kopieren & AirDrop') + '</label>' + files.map(f => fl(f, false)).join('') + pickLabel('btn ghost small', '+ Datei', 'lsfile', ' style="margin-top:6px"') +
    (l.sub ? '' : '<label class="f">Letzte Stunde ' + esc(cls(l.cls).name) + ' ' + esc(l.subj) + '</label>' + prevHTML(last)) +
    '</div></div>' +
    '<div class="sheetfoot"><button class="btn ghost" id="lsWeek">In der Woche zeigen</button><button class="btn" id="lsDone">Fertig</button></div>';
  let dirty = false, timer = null;
  const flush = async () => { clearTimeout(timer); if (!dirty) return; dirty = false; const rec = ensureLesson(l); rec.topic = $('#lsTopic').value.trim(); rec.plan = $('#lsPlan').value; rec.notes = $('#lsNotes').value; rec.hw = $('#lsHw').value.trim(); await put(rec); Object.assign(l, { topic: rec.topic, plan: rec.plan, notes: rec.notes, hw: rec.hw }); };
  const mark = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 700); };
  ['#lsTopic', '#lsPlan', '#lsNotes', '#lsHw'].forEach(s => d.querySelector(s).addEventListener('input', mark));
  $('#lsHw').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('#lsTopic').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  const grow = t => { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight + 2, t.id === 'lsPlan' ? 240 : 120) + 'px'; };
  d.querySelectorAll('textarea').forEach(t => { t.addEventListener('input', () => grow(t)); });
  if ($('#lsPlanEdit')) $('#lsPlanEdit').onclick = () => { const ta = $('#lsPlan'), v = $('#lsPlanView'); if (ta.hidden) { ta.hidden = false; v.hidden = true; grow(ta); ta.focus(); $('#lsPlanEdit').textContent = '✓ Fertig'; } else { flush().then(() => { v.innerHTML = planHTML(ta.value, l); ta.hidden = true; v.hidden = false; $('#lsPlanEdit').textContent = '✎ Bearbeiten'; }); } };
  const reopen = () => flush().then(() => openLesson(id));
  lesRefresh = reopen;
  const addT = () => { const v = $('#lsTodoIn').value.trim(); if (!v) return; flush().then(() => put(ensureLesson(l))).then(() => put({ id: uid(), type: 'todo', title: v, done: false, cls: l.cls, due: l.date, lessonId: l.id })).then(() => { openLesson(id); setTimeout(() => $('#lsTodoIn').focus(), 30); }); };
  $('#lsTodoAdd').onclick = addT; $('#lsTodoIn').onkeydown = e => { if (e.key === 'Enter') addT(); };
  bindTodoEvents(d); bindToolWin(d);
  $('#lsPlanCopy').onclick = () => flush().then(() => pickPlanSource(l, () => openLesson(id)));
  if ($('#lsPlanTimer')) $('#lsPlanTimer').onclick = () => flush().then(() => openTimer(l.id));
  if ($('#lsClsSubj')) $('#lsClsSubj').onclick = () => flush().then(() => editClsSubj(l, () => { openLesson(id); render(); }));
  $('#lsLinkAdd').onclick = () => flush().then(() => addLink(l, () => openLesson(id))); bindLinks(d, l, () => flush().then(() => openLesson(id)));
  d.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareFile(R.get(b.dataset.share)));
  d.querySelectorAll('[data-pdel]').forEach(b => b.onclick = async () => { const f = R.get(b.dataset.pdel); await del(f); reopen(); toast('Datei entfernt', async () => { f.deleted = false; await put(f); openLesson(id); }); });
  bindPickers(d, {
    lsplan: async fs => { await flush(); await put(ensureLesson(l)); for (const file of fs) { const fid = uid(); await putBlob(fid, file); await put({ id: fid, type: 'planfile', name: file.name, mime: file.type || '', size: file.size, lessonId: l.id, addedAt: Date.now() }); } toast(fs.length === 1 ? 'Datei zum Ablauf gespeichert' : fs.length + ' Dateien gespeichert'); openLesson(id); },
    lsfile: fs => flush().then(() => addFiles(fs, { cls: l.cls, lessonId: l.id, lesson: l })),
    lsclsf: fs => flush().then(() => clsFileDialog(null, fs, [l.cls]))
  });
  const close = () => { flush().then(() => { if (d.open) d.close(); }); };
  $('#lsClose').onclick = close; $('#lsDone').onclick = close;
  $('#lsWeek').onclick = () => flush().then(() => { d.close(); selected = l.id; weekStart = monday(parse(l.date)); go('woche'); });
  d.onclose = () => { lesRefresh = null; flush().then(() => { if (view === 'heute' || view === 'woche') render(); }); };
  d.oncancel = () => { flush(); };
  if (!d.open) d.showModal();
  d.querySelectorAll('textarea').forEach(grow);
  d.querySelector('.sheetbody').scrollTop = keep;
}
/* Ferienkarte in „Heute“: während der Ferien mit Restdauer, kurz davor mit Countdown in Schultagen */
/* Wöchentliche Erinnerung an eine vollständige Sicherung */
function backupBanner() {
  const bk = +localStorage.getItem('tl-lastbackup') || 0, sn = +localStorage.getItem('tl-bksnooze') || 0;
  if (Date.now() - bk < 7 * 864e5 || Date.now() < sn) return '';
  if (![...R.values()].some(r => r.type !== 'settings' && !r.deleted) && !bk) return '';
  const d = bk ? Math.floor((Date.now() - bk) / 864e5) : null;
  return '<div class="bkcard"><div><span class="step">Datensicherung</span><h2>Zeit für eine Sicherung</h2><p>' + (d === null ? 'Du hast noch keine vollständige Sicherung gespeichert.' : 'Letzte vollständige Sicherung vor ' + d + ' Tagen.') + ' Die Datei landet auf dem iPad in „Dateien → Downloads“, am Mac im Download-Ordner.</p></div><div class="row"><button class="btn" id="bkNow">Jetzt sichern</button><button class="btn ghost" id="bkLater">Morgen erinnern</button></div></div>';
}
function holidayBanner(td) {
  const card = (h, line) => { const im = holImgOf(h); return '<div class="holcard' + (im ? '' : ' noimg') + '">' + (im ? '<div class="holpic" style="background-image:url(' + im + ')"></div>' : '') + '<div class="holtx"><span class="step">' + line[0] + '</span><h2>' + esc(h.name) + '</h2><p>' + line[1] + '</p></div></div>'; };
  const now = holidayOn(td);
  if (now) { const left = Math.round((parse(now.to) - parse(td)) / 864e5) + 1; return card(now, ['Gute Reise', (now.from === now.to ? 'Heute ist frei.' : 'Bis ' + fmtDay(now.to) + ' · noch ' + left + (left === 1 ? ' Tag' : ' Tage') + ' frei')]); }
  const next = S.holidays.filter(h => h.from > td).sort((a, b) => a.from.localeCompare(b.from))[0]; if (!next) return '';
  let n = 0; for (const d of schoolDaysFrom(td)) { if (d >= next.from) break; if (++n > 5) return ''; }
  return card(next, ['Bald frei', n <= 1 ? 'Heute ist der letzte Schultag davor.' : 'Noch ' + n + ' Schultage, ab ' + fmtDay(next.from)]);
}
function dayHasStuff(d) { return all('todo').some(t => !t.done && t.due === d) || all('file').some(f => !f.distributed && !isMedia(f) && !f.purged && ((lessonFromId(f.lessonId) || {}).date === d)); }
function renderToday() {
  const el = $('#v-heute'); const td = todayIso();
  // Standard: heute, sonst der nächste Schultag. Mit ‹ › oder den Tagesknöpfen lässt sich jeder Schultag ansehen.
  let first = td; if (!lessonsOfDay(td).length) { for (const d of schoolDaysFrom(iso(addDays(new Date(), 1)))) { if (lessonsOfDay(d).length) { first = d; break; } } }
  const day = ui.day || first, lessons = lessonsOfDay(day), isToday = day === td;
  const label = isToday ? 'Heute' : day === first ? 'Nächster Schultag' : 'Tagesansicht';
  const hol = holidayOn(td); const dd = parse(day);
  const dueTodos = all('todo').filter(t => !t.done && (isToday || day === first ? (t.star || (t.due && t.due <= day)) : t.due === day)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 12);
  const nextDays = isToday || day === first ? [...function* () { let i = 0; for (const d of schoolDaysFrom(td)) { if (i++ >= 2) return; yield d; } }()] : [day];
  const files = all('file').filter(f => { if (f.distributed || isMedia(f) || f.purged) return false; const ld = (lessonFromId(f.lessonId) || R.get(f.lessonId) || {}).date || ''; return (isToday || day === first) ? (!f.lessonId || nextDays.includes(ld) || ld < td) : ld === day; });
  const exams = []; let n = 0; for (const d of schoolDaysFrom(day)) { if (n++ > 15) break; for (const l of lessonsOfDay(d)) if (l.exam) exams.push(l); }
  const prevD = (() => { const it = schoolDaysFrom(iso(addDays(dd, -1)), -1); const v = it.next().value; return v && v >= td ? v : (day > td ? td : null); })();
  const nextD = schoolDaysFrom(iso(addDays(dd, 1))).next().value;
  const chips = []; const limit = iso(addDays(parse(first), 6)); for (const d of schoolDaysFrom(first)) { if (d > limit || chips.length >= 5) break; chips.push(d); } // eine Woche im Voraus
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Check-in · ' + label + (hol && isToday ? ' · heute: ' + esc(hol.name) : '') + '</span><h1>' + DAYS_LONG[(dd.getDay() + 6) % 7] + ', ' + dd.getDate() + '. ' + MONTHS[dd.getMonth()] + '</h1></div>' +
    '<div class="row"><button class="btn ghost" id="dPrev"' + (prevD ? '' : ' disabled') + ' aria-label="Vorheriger Schultag">‹</button><button class="btn ghost" id="dToday"' + (day === first ? ' disabled' : '') + '>Heute</button><button class="btn ghost" id="dNext"' + (nextD ? '' : ' disabled') + ' aria-label="Nächster Schultag">›</button><span class="stamp">' + lessons.filter(l => l.status !== 'ausgefallen' && l.status !== 'verlegt').reduce((a, l) => a + (l.len || 1), 0) + ' Stunden</span></div></div>' +
    '<div class="chips daychips">' + chips.map(d => { const x = parse(d); const wk = isoWeek(x) !== isoWeek(parse(td)); return '<button class="chip" data-day="' + d + '"' + (d === day ? ' aria-pressed="true"' : '') + (wk ? ' style="--c:var(--bus)"' : '') + '>' + DAYS[(x.getDay() + 6) % 7] + ' ' + fmtShort(d) + (dayHasStuff(d) ? '<i class="dot" aria-label="To-dos oder Kopien"></i>' : '') + '</button>'; }).join('') + '</div>' +
    backupBanner() + holidayBanner(td) +
    weekCheckHTML() +
    '<div class="cols"><div><div class="card"><span class="step">Stop 1</span><h2>Stunden</h2>' +
    timelineHTML(day, lessons, isToday) + (lessons.length ? '<div class="row" style="margin-top:10px"><button class="btn ghost small" id="hSubPdf">Vertretungsblatt (PDF)</button></div>' : '') + '</div>' +
    (() => { const ev = [], lim = iso(addDays(parse(day), 13)); for (const e of allRaw('event')) if (e.date >= day && e.date <= lim) ev.push(e); ev.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
      return '<div class="card"><span class="step">Kalender</span><h2>Termine</h2>' + (ev.length ? ev.map(eventRow).join('') : '<p class="note" style="border:0;margin:0">Keine Termine in den nächsten 2 Wochen.</p>') + '<button class="btn ghost small" id="hEvAdd" style="margin-top:8px">+ Termin</button></div>'; })() +
    (() => { const cs = [...new Set(lessons.filter(l => !l.sub && l.status !== 'ausgefallen' && l.status !== 'verlegt').map(l => l.cls))].filter(kitOf); return cs.length ? '<div class="card"><span class="step">Werkzeug</span><h2>Tools & Dateien für ' + (isToday ? 'heute' : DAYS_LONG[(dd.getDay() + 6) % 7]) + '</h2>' + cs.map(c => '<div class="toolcls"><span class="pill" style="--c:' + esc(color(c)) + '">' + esc(cls(c).name) + '</span>' + kitHTML(c, true) + '</div>').join('') + '<p class="note" style="margin:6px 0 0">Öffnet sich in einem neuen Fenster.</p></div>' : ''; })() +
    (exams.length ? '<div class="card"><span class="step">Vorausschau</span><h2>Tests & Klassenarbeiten</h2>' + exams.map(l => '<div class="trow" data-goto="' + esc(l.id) + '"><div class="tm"><b>' + fmtShort(l.date) + '</b>' + DAYS[(parse(l.date).getDay() + 6) % 7] + '</div><div><span class="pill" style="--c:' + esc(color(l.cls)) + '">' + esc(cls(l.cls).name) + '</span> ' + esc(l.exam) + (l.topic ? ' · ' + esc(l.topic) : '') + '</div><div></div></div>').join('') + '</div>' : '') +
    '</div><div><div class="card"><span class="step">Stop 2</span><h2>Wichtige To-dos</h2>' + (dueTodos.map(t => todoRow(t)).join('') || emptyStamp('Nichts Dringendes ✓')) +
    '<div class="addline"><input class="t" id="hTodo" placeholder="' + (isToday ? 'To-do für heute …' : 'To-do für ' + DAYS_LONG[(dd.getDay() + 6) % 7] + ' …') + '"><button class="btn" id="hTodoAdd">+</button></div></div>' +
    '<div class="card"><span class="step">Stop 3</span><h2>Kopieren & AirDrop</h2>' + (files.map(f => '<div class="copyrow"><input type="checkbox" data-dist="' + esc(f.id) + '" aria-label="erledigt" style="width:21px;height:21px;accent-color:var(--bus)">' + (f.cls ? '<span class="pill" style="--c:' + esc(color(f.cls)) + '">' + esc(cls(f.cls).name) + '</span>' : '') + '<span class="nm fopen" role="button" tabindex="0" title="Öffnen" data-fopen="' + esc(f.id) + '">' + esc(f.name) + '</span><span class="n">' + (f.mode === 'airdrop' ? 'AirDrop' : (f.copies || 0) + '×') + '</span><button class="btn ghost small" data-fopen="' + esc(f.id) + '" aria-label="Öffnen" title="Öffnen">↗</button><button class="btn ghost small" data-share="' + esc(f.id) + '" aria-label="Teilen" title="Teilen">⇪</button></div>').join('') || emptyStamp('Alles verteilt ✓')) + '</div></div></div>';
  el.querySelectorAll('[data-goto]').forEach(r => r.onclick = () => openLesson(r.dataset.goto));
  bindToolWin(el);
  if ($('#bkNow')) $('#bkNow').onclick = () => exportSaveAs('alles');
  if ($('#bkLater')) $('#bkLater').onclick = () => { localStorage.setItem('tl-bksnooze', Date.now() + 864e5); render(); };
  el.querySelectorAll('.tpause[data-duty]').forEach(r => r.onclick = () => { const [d, p] = r.dataset.duty.split(':'); editDuty(d, +p); });
  bindTodoEvents(el);
  el.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareFile(R.get(b.dataset.share)));
  el.querySelectorAll('[data-dist]').forEach(cb => cb.onchange = () => { const f = R.get(cb.dataset.dist); f.distributed = true; f.distAt = Date.now(); put(f).then(render); toast('Als verteilt markiert', () => { f.distributed = false; put(f).then(render); }); });
  const ha = () => { const v = $('#hTodo').value.trim(); if (!v) return; put({ id: uid(), type: 'todo', title: v, done: false, due: day }).then(render); };
  const setDay = d => { ui.day = d === first ? null : d; renderToday(); $('#main').scrollTop = 0; };
  if (prevD) $('#dPrev').onclick = () => setDay(prevD);
  if (nextD) $('#dNext').onclick = () => setDay(nextD);
  $('#dToday').onclick = () => setDay(first);
  el.querySelectorAll('[data-day]').forEach(b => b.onclick = () => setDay(b.dataset.day));
  $('#hTodoAdd').onclick = ha; $('#hTodo').onkeydown = e => { if (e.key === 'Enter') ha(); };
  bindEvents(el); $('#hEvAdd').onclick = () => editEvent(null, { date: day });
  if ($('#wcDone')) $('#wcDone').onclick = () => { localStorage.setItem('tl-wcheck', iso(monday(new Date()))); render(); };
  if ($('#hSubPdf')) $('#hSubPdf').onclick = () => makeSubPDF(day).catch(e => toast('PDF konnte nicht erstellt werden: ' + e.message));
  el.querySelectorAll('[data-note]').forEach(b => b.onclick = ev => { ev.stopPropagation(); openLesson(b.dataset.note); setTimeout(() => { const n = $('#lsNotes'); if (n) { n.focus(); n.scrollIntoView({ block: 'center' }); } }, 80); });
  el.querySelectorAll('[data-timer]').forEach(b => b.onclick = ev => { ev.stopPropagation(); openTimer(b.dataset.timer); });
}

/* ---------- Dateien ---------- */
let pendingFileCtx = null;
function pickFiles(ctx = {}) { chooseFiles({}, fs => addFiles(fs, ctx)); }
/* Dateiauswahl: echte <input type=file> in einem <label> (so wie GitHub), damit Safari zuverlässig auswählen lässt */
const pickLabel = (cls, html, kind, attrs = '') => '<label class="' + cls + '"' + attrs + '>' + html + '<input type="file" class="vh" data-pick="' + kind + '"' + (kind === 'sync' || kind === 'replace' || kind === 'unit' ? '' : ' multiple') + '></label>';
function bindPickers(root, handlers) { root.querySelectorAll('input[data-pick]').forEach(i => { i.onclick = e => e.stopPropagation(); i.onchange = () => { const fs = [...i.files]; if (fs.length && handlers[i.dataset.pick]) handlers[i.dataset.pick](fs); setTimeout(() => { try { i.value = ''; } catch (e) { } }, 0); }; }); }
function chooseFiles(opts, cb) {
  document.querySelectorAll('input.tmp-pick').forEach(x => x.remove());
  const inp = document.createElement('input'); inp.type = 'file'; inp.className = 'vh tmp-pick'; inp.multiple = opts.multiple !== false;
  document.body.appendChild(inp); inp.onchange = () => { const fs = [...inp.files]; inp.remove(); if (fs.length) cb(fs); }; inp.click();
}
async function addFiles(list, ctx = {}) {
  const files = [...list].filter(f => /pdf|image/.test(f.type) || /\.(pdf|png|jpe?g|heic|gif|webp)$/i.test(f.name) || isMediaFile(f));
  if (!files.length) { toast('Nur PDF, Bilder, Audio und Video möglich'); return; }
  const onlyMedia = files.every(isMediaFile), bigMb = Math.round(files.filter(isMediaFile).reduce((a, f) => a + f.size, 0) / 1048576);
  const lessons = upcomingLessonsOf(ctx.cls || '', 14);
  if (ctx.lesson && !lessons.find(l => l.id === ctx.lesson.id)) lessons.unshift(ctx.lesson);
  dialog('<h2>' + (files.length === 1 ? esc(files[0].name) : files.length + ' Dateien') + '</h2>' +
    '<label class="f">Klasse</label><select class="t" name="cls" id="afCls">' + clsOptions(ctx.cls) + '</select>' +
    '<label class="f">Für Stunde (optional)</label><select class="t" name="lesson" id="afLes"></select>' +
    (bigMb >= 50 ? '<p class="note" style="color:var(--shield)">Audio/Video zusammen ' + bigMb + ' MB: Das macht auch die Sync-Datei so groß.</p>' : '') +
    '<label class="f"' + (onlyMedia ? ' hidden' : '') + '>Verteilen als</label><div class="row"' + (onlyMedia ? ' hidden' : '') + '><label><input type="radio" name="mode" value="copy" checked> Kopien</label><label><input type="radio" name="mode" value="airdrop"> AirDrop</label><input class="t" type="number" name="copies" id="afCopies" min="0" style="width:90px" value="' + (ctx.cls ? cls(ctx.cls).size : 28) + '"></div>',
    async f => {
      const lid = f.lesson.value;
      if (lid) { const l = lessonFromId(lid); if (l) await put(ensureLesson(l)); }
      for (const file of files) {
        const id = uid(); await putBlob(id, file);
        const med = isMediaFile(file);
        await put({ id, type: 'file', name: file.name, mime: file.type || (med ? mimeOf(file.name) : /\.pdf$/i.test(file.name) ? 'application/pdf' : 'image/*'), size: file.size, cls: f.cls.value, lessonId: lid, mode: med ? 'media' : f.mode.value, copies: med ? 0 : +f.copies.value || 0, distributed: false, addedAt: Date.now() });
      }
      toast(files.length === 1 ? 'Datei gespeichert' : files.length + ' Dateien gespeichert'); render();
    }, 'Hinzufügen');
  const fillLessons = () => { const c = $('#afCls').value; const ls = upcomingLessonsOf(c, 14); if (ctx.lesson && (!c || ctx.lesson.cls === c) && !ls.find(l => l.id === ctx.lesson.id)) ls.unshift(ctx.lesson); $('#afLes').innerHTML = '<option value="">keine Stunde</option>' + ls.map(l => '<option value="' + esc(l.id) + '"' + (ctx.lessonId === l.id ? ' selected' : '') + '>' + esc(lessonLabel(l)) + (l.topic ? ' · ' + esc(l.topic) : '') + '</option>').join(''); if (c) $('#afCopies').value = cls(c).size; };
  $('#afCls').onchange = fillLessons; fillLessons();
}
async function shareFile(f) {
  if (!f) return; const blob = await getBlob(f.id); if (!blob) { toast('Datei fehlt auf diesem Gerät – bitte abgleichen'); return; }
  const file = new File([blob], f.name, { type: f.mime || blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: f.name }); } catch (e) { if (e.name !== 'AbortError') openBlob(blob); } }
  else openBlob(blob, f.name);
}
// Datei öffnen: Fenster sofort beim Tippen öffnen (sonst blockt Safari), dann die Datei hineinladen
function openFileById(id) {
  const f = R.get(id); if (!f) return;
  const w = window.open('', '_blank');
  getBlob(id).then(blob => {
    if (!blob) { if (w) w.close(); toast('Datei fehlt auf diesem Gerät – bitte abgleichen'); return; }
    const u = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: f.mime || mimeOf(f.name) }));
    if (w) { w.location.href = u; setTimeout(() => URL.revokeObjectURL(u), 120000); } else openBlob(blob, f.name);
  });
}
function openBlob(blob, name) { const u = URL.createObjectURL(blob); const w = window.open(u, '_blank'); if (!w) { const a = document.createElement('a'); a.href = u; a.download = name || 'datei'; a.click(); } setTimeout(() => URL.revokeObjectURL(u), 60000); }
function hlq(t, q) {
  t = String(t || ''); if (!q) return esc(t);
  const lo = t.toLowerCase(); let out = '', i = 0, j;
  while ((j = lo.indexOf(q, i)) >= 0) { out += esc(t.slice(i, j)) + '<mark>' + esc(t.slice(j, j + q.length)) + '</mark>'; i = j + q.length; }
  return out + esc(t.slice(i));
}
function fileHay(f) {
  const l = f.lessonId ? (R.get(f.lessonId) || lessonFromId(f.lessonId)) : null;
  const d = l && l.date ? parse(l.date) : null;
  return [f.name, f.cls ? cls(f.cls).name : '', l ? fmtDay(l.date) : '', d ? d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() : '', d ? pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() : '', l && l.date || '', l && l.unitTitle || '', f.unitTitle || ''].join(' \u0001 ').toLowerCase();
}
function fileRowHTML(f, q) {
  const l = f.lessonId ? lessonFromId(f.lessonId) : null, lr = f.lessonId ? R.get(f.lessonId) : null, ut = (lr && lr.unitTitle) || f.unitTitle || '';
  const nm = '<td class="nm"><span class="ext">' + esc(extOf(f.name)) + '</span> ' + hlq(f.name, q) + (q && ut && ut.toLowerCase().includes(q) ? '<small class="fsunit">Einheit: ' + hlq(ut, q) + '</small>' : '') + '</td>';
  const clsTd = '<td>' + (f.cls ? '<span class="pill" style="--c:' + esc(color(f.cls)) + '">' + hlq(cls(f.cls).name, q) + '</span>' : '–') + '</td>';
  const lesTd = '<td>' + (l ? hlq(fmtDay(l.date) + ', ' + (l.p + 1) + '.', q) : '–') + '</td>';
  if (f.purged) return '<tr class="fpurged">' + nm + clsTd + lesTd + '<td colspan="3"><span class="mono">entfernt</span></td></tr>';
  return '<tr class="' + (f.distributed ? 'dist' : '') + '" data-f="' + esc(f.id) + '">' + nm + clsTd + lesTd +
    '<td>' + (isMedia(f) ? (isVideo(f) ? 'Video' : 'Audio') : f.mode === 'airdrop' ? 'AirDrop' : '<input type="number" min="0" value="' + (+f.copies || 0) + '" data-copies aria-label="Kopien">') + '</td>' +
    '<td>' + (isMedia(f) ? '' : '<input type="checkbox" data-distcb' + (f.distributed ? ' checked' : '') + ' style="width:21px;height:21px;accent-color:var(--bus)" aria-label="verteilt">') + '</td>' +
    '<td class="row" style="flex-wrap:nowrap">' + (isMedia(f) ? '<button class="btn ghost small" data-play="' + esc(f.id) + '">▶ Abspielen</button>' : '<button class="btn ghost small" data-open>Ansehen</button>') + '<button class="btn small" data-sh>Teilen ⇪</button><button class="btn danger small" data-del aria-label="löschen">✕</button></td></tr>';
}
function fillFileList() {
  const box = $('#fList'); if (!box) return;
  const q = (ui.fileQ || '').trim().toLowerCase();
  let list = all('file').sort((a, b) => { const la = R.get(a.lessonId), lb = R.get(b.lessonId); return ((la && la.date) || '9').localeCompare((lb && lb.date) || '9') || b.addedAt - a.addedAt; });
  if (q) list = list.filter(f => fileHay(f).includes(q)).sort((a, b) => (!!a.purged - !!b.purged) || (((R.get(b.lessonId) || {}).date || '').localeCompare((R.get(a.lessonId) || {}).date || '')));
  else list = list.filter(f => !f.purged).filter(f => ui.fileFilter === 'alle' || isMedia(f) || (ui.fileFilter === 'offen' ? !f.distributed : f.distributed));
  if (ui.fileCls) list = list.filter(f => f.cls === ui.fileCls);
  let cf = [];
  if (q) cf = allRaw('clsfile').filter(f => (!ui.fileCls || (f.classes || []).includes(ui.fileCls)) && [f.name, f.group, ...(f.classes || []).map(c => cls(c).name)].join(' \u0001 ').toLowerCase().includes(q)).sort(cfSort);
  const seg = $('#v-dateien .fseg'); if (seg) seg.classList.toggle('off', !!q);
  box.innerHTML = (q ? '<p class="fshint mono">' + (list.length + cf.length) + ' Treffer für „' + esc(ui.fileQ.trim()) + '“' + (ui.fileCls ? ' in ' + esc(cls(ui.fileCls).name) : '') + ' · Offen/Verteilt gilt beim Suchen nicht</p>' : '') +
    (list.length ? '<table class="ftable"><tr><th>Datei</th><th>Klasse</th><th>Stunde</th><th>Kopien</th><th>Erledigt</th><th></th></tr>' + list.map(f => fileRowHTML(f, q)).join('') + '</table>' : (q && cf.length ? '' : emptyStamp(q ? 'Nichts gefunden' : ui.fileFilter === 'offen' ? 'Alles verteilt ✓' : 'Keine Dateien'))) +
    (cf.length ? '<h3 class="fscf">📌 Klassen-Dateien (' + cf.length + ')</h3><div class="cftree">' + cf.map(f => '<div class="fileline"><span class="ext">' + esc(extOf(f.name)) + '</span><span class="nm fopen" role="button" tabindex="0" ' + (isMediaFile(f) ? 'data-play' : 'data-fopen') + '="' + esc(f.id) + '">' + hlq(f.name, q) + (f.group ? '<small class="cfmeta">📁 ' + hlq(f.group.split('/').map(x => x.trim()).filter(Boolean).join(' › '), q) + '</small>' : '') + '</span><span class="cfcls">' + (f.classes || []).map(c => '<span class="pill" style="--c:' + esc(color(c)) + '">' + hlq(cls(c).name, q) + '</span>').join(' ') + '</span></div>').join('') + '</div>' : '');
  box.querySelectorAll('tr[data-f]').forEach(tr => {
    const f = R.get(tr.dataset.f);
    const c = tr.querySelector('[data-copies]'); if (c) c.onchange = () => { f.copies = +c.value || 0; put(f); };
    const dcb = tr.querySelector('[data-distcb]'); if (dcb) dcb.onchange = e => { f.distributed = e.target.checked; f.distAt = e.target.checked ? Date.now() : 0; put(f).then(fillFileList); };
    tr.querySelector('[data-sh]').onclick = () => shareFile(f);
    const ob = tr.querySelector('[data-open]'); if (ob) ob.onclick = async () => { const b = await getBlob(f.id); b ? openBlob(b, f.name) : toast('Datei fehlt auf diesem Gerät'); };
    tr.querySelector('[data-del]').onclick = () => { del(f).then(render); toast('Datei gelöscht', () => { f.deleted = false; put(f).then(render); }); setTimeout(() => { if (R.get(f.id)?.deleted) delBlob(f.id); }, 7000); };
  });
}
function renderFiles() {
  const el = $('#v-dateien');
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Gepäck</span><h1>Dateien</h1></div>' + '<div class="row">' + pickLabel('btn ghost', '⇣ Einheit einlesen (ZIP)', 'unit') + pickLabel('btn', '+ Datei hinzufügen', 'files') + '</div></div>' +
    pickLabel('drop', 'PDF, Bild, Audio oder Video hierher ziehen oder tippen, um Dateien auszuwählen', 'files', ' id="fDrop" style="display:block"') +
    '<div class="row fbar" style="margin-bottom:10px"><div class="fsearch"><span aria-hidden="true">⌕</span><input type="search" id="fQ" placeholder="Suchen: Name, Klasse, Datum, Einheit" autocomplete="off" enterkeyhint="search" aria-label="Dateien durchsuchen" value="' + esc(ui.fileQ || '') + '"><button type="button" id="fQx" aria-label="Suche leeren"' + (ui.fileQ ? '' : ' hidden') + '>✕</button></div>' +
    '<div class="seg fseg">' + [['offen', 'Offen'], ['verteilt', 'Verteilt'], ['alle', 'Alle']].map(([k, n]) => '<button data-ff="' + k + '"' + (ui.fileFilter === k ? ' aria-pressed="true"' : '') + '>' + n + '</button>').join('') + '</div></div>' +
    clsChips(ui.fileCls, 'fcls') +
    '<div id="fList" aria-live="polite"></div>' +
    '<p class="note">„Teilen“ öffnet das Menü mit AirDrop, Drucken und „In anderer App öffnen“. Die Kopienzahl kommt aus der Klassengröße und lässt sich ändern.</p>' +
    '<div class="card cleanup" id="fClean"><span class="step">Aufräumen</span><h2>Speicherplatz</h2><p class="note">wird berechnet …</p></div>';
  fillFileList();
  fillCleanup();
  bindPickers(el, { files: fs => addFiles(fs, { cls: ui.fileCls }), unit: fs => importUnit(fs[0]) });
  el.querySelectorAll('[data-ff]').forEach(b => b.onclick = () => { ui.fileFilter = b.dataset.ff; if (ui.fileQ) { ui.fileQ = ''; } render(); });
  el.querySelectorAll('[data-fcls]').forEach(b => b.onclick = () => { ui.fileCls = b.dataset.fcls; render(); });
  const qi = $('#fQ'), qx = $('#fQx');
  qi.oninput = () => { ui.fileQ = qi.value; qx.hidden = !qi.value; fillFileList(); };
  qi.onkeydown = e => { if (e.key === 'Escape') { qx.click(); } else if (e.key === 'Enter') qi.blur(); };
  qx.onclick = () => { ui.fileQ = ''; qi.value = ''; qx.hidden = true; fillFileList(); qi.focus(); };
}

/* ---------- Tools ---------- */
function renderTools() {
  const el = $('#v-tools'); const tools = all('tool').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Werkzeugkoffer</span><h1>Tools</h1></div>' + pickLabel('btn', '+ Tool hinzufügen', 'tools') + '</div>' +
    '<div class="tiles">' + tools.map(t => '<div class="tile" role="button" tabindex="0" data-t="' + esc(t.id) + '"><button class="ed" data-ted="' + esc(t.id) + '" aria-label="bearbeiten">✎</button><span class="tt">' + esc(t.name) + '</span><span class="td">' + esc(t.desc || '') + '</span><span class="tg">' + ((t.classes || []).map(c => esc(cls(c).name)).join(' · ') || 'nur Tools-Seite') + '</span></div>').join('') +
    pickLabel('tile add', '+ Tool hinzufügen<br><small>HTML-Datei auswählen oder hierher ziehen</small>', 'tools') + '</div>' +
    pickLabel('drop', 'HTML-Dateien aus dem Finder hierher ziehen oder hier tippen (mehrere auf einmal möglich)', 'tools', ' id="tDrop" style="display:block;margin-top:14px"') +
    (!tools.length ? '<p class="note">Noch keine Tools auf diesem Gerät. Tippe auf „Tool hinzufügen“ und wähle deine HTML-Generatoren aus (mehrere auf einmal möglich). Sie werden in der App gespeichert und funktionieren dann offline. Beim Abgleich wandern sie mit auf deine anderen Geräte.</p>' : '<p class="note">Ein Tool öffnet sich bildschirmfüllend, mit „‹ Zurück“ oben links. Die Tools bleiben unverändert: Verlauf, Drucken und PDF funktionieren wie gewohnt. Ein Tool kannst du auch einer Klasse zuordnen. Dann erscheint es direkt in deren Stunden.</p>');
  const cf = allRaw('clsfile').sort(cfSort);
  el.insertAdjacentHTML('beforeend', '<div class="card" style="margin-top:18px"><span class="step">Immer dabei</span><h2>📌 Klassen-Dateien</h2><p class="note" style="border:0;margin:0 0 8px;padding:0">Dateien, die wie die Tools immer bei einer Klasse stehen, zum Beispiel Wortliste, Klassenregeln oder Jahresplan. Ohne Kopien und ohne Druck-To-do, beim Aufräumen bleiben sie erhalten.</p>' +
    '<div class="cftree cfmanage">' + cfTree(cf, 'tools', f => '<div class="fileline' + (cfShown(f) ? '' : ' cfold') + '"><span class="ext">' + esc(extOf(f.name)) + '</span><span class="nm fopen" role="button" tabindex="0" ' + (isMediaFile(f) ? 'data-play' : 'data-fopen') + '="' + esc(f.id) + '">' + esc(f.name) + '<small class="cfmeta">' + [f.star ? '★ angeheftet' : '', f.until ? (cfShown(f) ? 'bis ' + fmtDay(f.until) : 'abgelaufen seit ' + fmtDay(f.until)) : ''].filter(Boolean).join(' · ') + '</small></span><span class="cfcls">' + (f.classes || []).map(c => '<span class="pill" style="--c:' + esc(color(c)) + '">' + esc(cls(c).name) + '</span>').join(' ') + '</span><button class="btn ghost small" data-cfed="' + esc(f.id) + '" aria-label="bearbeiten">✎</button></div>') + '</div>' +
    pickLabel('btn ghost small', '+ Klassen-Datei', 'clsfiles', ' style="margin-top:8px"') + '</div>');
  el.querySelectorAll('[data-cfed]').forEach(b => b.onclick = () => clsFileDialog(R.get(b.dataset.cfed)));
  bindPickers(el, { tools: fs => addTools(fs), clsfiles: fs => clsFileDialog(null, fs) });
  el.querySelectorAll('[data-t]').forEach(t => { t.onclick = e => { if (e.target.closest('[data-ted]')) return; openToolWindow(R.get(t.dataset.t)); }; t.onkeydown = e => { if (e.key === 'Enter') t.click(); }; });
  el.querySelectorAll('[data-ted]').forEach(b => b.onclick = () => editTool(R.get(b.dataset.ted)));
}
async function addTools(list) {
  let n = 0;
  for (const file of list) {
    if (!/\.html?$/i.test(file.name) && file.type !== 'text/html') { const head = (await file.slice(0, 600).text()).toLowerCase(); if (!head.includes('<html') && !head.includes('<!doctype html')) continue; }
    const def = DEFAULT_TOOLS.find(d => d.file.toLowerCase().replace(/[\s_]/g, '') === file.name.toLowerCase().replace(/[\s_]/g, '').replace(/^[0-9a-f]{8}-/, ''));
    let name = def ? def.name : file.name.replace(/\.html?$/i, '').replace(/[_-]+/g, ' ');
    if (!def) { const txt = await file.slice(0, 4000).text(); const m = /<title>([^<]{1,80})<\/title>/i.exec(txt); if (m) name = m[1].trim(); }
    const exist = all('tool').find(t => t.name === name);
    const id = exist ? exist.id : uid();
    await putBlob(id, new Blob([await file.arrayBuffer()], { type: 'text/html' }));
    await put({ ...(exist || {}), id, type: 'tool', name, desc: exist ? exist.desc : (def ? def.desc : ''), classes: exist ? exist.classes : (def ? def.classes : []), order: exist ? exist.order : (def ? DEFAULT_TOOLS.indexOf(def) : 50), file: file.name, blobAt: Date.now() });
    n++;
  }
  toast(n ? n + (n === 1 ? ' Tool gespeichert' : ' Tools gespeichert') : 'Bitte HTML-Dateien wählen'); render();
}
function editTool(t) {
  dialog('<h2>Tool bearbeiten</h2><label class="f">Name</label><input class="t" name="name" required value="' + esc(t.name) + '">' +
    '<label class="f">Beschreibung</label><input class="t" name="desc" value="' + esc(t.desc || '') + '">' +
    '<label class="f">In den Stunden dieser Klassen anzeigen</label><div class="row">' + '<label style="font-weight:700"><input type="checkbox" name="none"' + (!(t.classes || []).length ? ' checked' : '') + '> keine Klasse (nur Tools-Seite)</label>' + S.classes.map(c => '<label style="font-family:var(--f-mono);font-weight:700;color:' + esc(c.color) + '"><input type="checkbox" name="c_' + esc(c.id) + '"' + ((t.classes || []).includes(c.id) ? ' checked' : '') + '> ' + esc(c.name) + '</label>').join('') + '</div>' +
    '<div class="row" style="margin-top:14px">' + pickLabel('btn ghost small', 'Neue Version laden …', 'replace') + '<button type="button" class="btn danger small" id="tDel">Tool entfernen</button></div>',
    f => { t.name = f.name.value.trim() || t.name; t.desc = f.desc.value.trim(); t.classes = S.classes.filter(c => f['c_' + c.id].checked).map(c => c.id); put(t).then(render); });
  const fm = $('#dlg form'), none = fm.none, cbs = S.classes.map(c => fm['c_' + c.id]);
  none.onchange = () => { if (none.checked) cbs.forEach(c => c.checked = false); };
  cbs.forEach(c => c.onchange = () => { none.checked = !cbs.some(x => x.checked); });
  $('#tDel').onclick = () => { del(t).then(() => { delBlob(t.id); render(); }); $('#dlg').close(); toast('Tool entfernt'); };
  bindPickers($('#dlg'), { replace: async fs => { const file = fs[0]; await putBlob(t.id, new Blob([await file.arrayBuffer()], { type: 'text/html' })); t.blobAt = Date.now(); await put(t); $('#dlg').close(); toast('Neue Version gespeichert'); } });
}
let toolUrl = null;
async function openTool(t) {
  if (!t) return; const blob = await getBlob(t.id); if (!blob) { toast('Tool fehlt auf diesem Gerät – bitte abgleichen'); return; }
  if (toolUrl) URL.revokeObjectURL(toolUrl);
  toolUrl = URL.createObjectURL(blob);
  $('#tfTitle').textContent = t.name; $('#tfFrame').src = toolUrl; $('#toolframe').hidden = false;
}
/* Tool in einem zweiten Browserfenster öffnen (Fenster sofort beim Tippen öffnen, sonst blockt der Browser) */
/* Leiste „← Zurück zur Übersicht“ oben im Tool-Fenster (1.18.1) */
function addBackBar(w) {
  const doc = w.document; if (!doc.body || doc.getElementById('tlBackBar')) return;
  const bar = doc.createElement('div'); bar.id = 'tlBackBar';
  bar.setAttribute('style', 'position:fixed;top:0;left:0;right:0;z-index:2147483647;height:calc(40px + env(safe-area-inset-top));padding:env(safe-area-inset-top) 10px 0;display:flex;align-items:center;gap:10px;background:#2f6b88;border-bottom:2px solid #a8322d;font:600 15px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#fff;box-sizing:border-box;-webkit-print-color-adjust:exact');
  const btn = doc.createElement('button'); btn.type = 'button'; btn.textContent = '← Zurück zur Übersicht';
  btn.setAttribute('style', 'all:unset;cursor:pointer;padding:8px 12px;margin-left:-4px;border-radius:6px;font:inherit;color:#fff');
  const nm = doc.createElement('span'); nm.textContent = doc.title || ''; nm.setAttribute('style', 'margin-left:auto;font:400 13px "Courier New",Courier,monospace;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:50%');
  btn.onclick = () => { try { if (w.opener && !w.opener.closed) w.opener.focus(); } catch (e) { } w.close(); setTimeout(() => { if (!w.closed) nm.textContent = 'Bitte oben links „Fertig“ tippen oder den Tab schließen'; }, 400); };
  bar.append(btn, nm); doc.body.prepend(bar);
  const st = doc.createElement('style'); st.textContent = 'html{scroll-padding-top:48px}body{margin-top:calc(40px + env(safe-area-inset-top))!important}@media print{#tlBackBar{display:none!important}body{margin-top:0!important}}';
  (doc.head || doc.documentElement).appendChild(st);
}
function openToolWindow(t) {
  if (!t) return; const w = window.open('', '_blank');
  if (!w) { openTool(t); return; }
  w.document.title = t.name; w.document.body.innerHTML = '<p style="font:16px system-ui;padding:20px">' + esc(t.name) + ' wird geöffnet …</p>';
  getBlob(t.id).then(async blob => {
    if (!blob) { w.close(); toast('Tool fehlt auf diesem Gerät – bitte abgleichen'); return; }
    const html = await blob.text(); w.document.open(); w.document.write(html); w.document.close();
    if (!w.document.title) w.document.title = t.name;
    addBackBar(w);
  }).catch(() => { w.close(); openTool(t); });
}
const toolsOfClass = c => all('tool').filter(t => (t.classes || []).includes(c)).sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name));
/* Klassen-Dateien (1.27): type 'clsfile' {name, mime, size, classes[]} – stehen wie Tools immer bei der Klasse */
const cfShown = f => !f.until || f.until >= todayIso();
const cfGroup = f => (f.group || '').trim() || 'Allgemein';
const cfSort = (a, b) => (cfGroup(a) === 'Allgemein') - (cfGroup(b) === 'Allgemein') || cfGroup(a).localeCompare(cfGroup(b)) || a.name.localeCompare(b.name);
const clsFilesOf = (c, withHidden) => allRaw('clsfile').filter(f => (f.classes || []).includes(c) && (withHidden || cfShown(f))).sort(cfSort);
const cfBtn = f => '<button class="btn ghost small clsf" ' + (isMediaFile(f) ? 'data-play' : 'data-fopen') + '="' + esc(f.id) + '" title="' + esc(f.name) + '">' + (f.star ? '★ ' : '📌 ') + esc(f.name.replace(/\.[^.]+$/, '')) + (isMediaFile(f) ? ' ▶' : ' ↗') + '</button>';
/* Ordneransicht (1.29): Gruppe „Unit 3/Audio“ = Ordner Unit 3 mit Unterordner Audio; offene Ordner merkt sich die App */
const cfOpen = (() => { try { return new Set(JSON.parse(localStorage.getItem('tl-cfopen') || '[]')); } catch (e) { return new Set(); } })();
const cfPath = f => String(f.group || '').split('/').map(x => x.trim()).filter(Boolean);
const cfRow = f => '<div class="cfrow" role="button" tabindex="0" ' + (isMediaFile(f) ? 'data-play' : 'data-fopen') + '="' + esc(f.id) + '"><span class="ext">' + esc(extOf(f.name)) + '</span><span class="cfn">' + (f.star ? '★ ' : '') + esc(f.name.replace(/\.[^.]+$/, '')) + '</span><span class="cfa">' + (isMediaFile(f) ? '▶' : '↗') + '</span></div>';
function cfTree(list, scope, rowFn = cfRow) {
  const root = { dirs: {}, files: [] };
  for (const f of list) { let n = root; for (const p of cfPath(f)) n = n.dirs[p] = n.dirs[p] || { dirs: {}, files: [] }; n.files.push(f); }
  const count = n => n.files.length + Object.values(n.dirs).reduce((a, d) => a + count(d), 0);
  const draw = (n, path) => Object.keys(n.dirs).sort((a, b) => a.localeCompare(b)).map(k => { const key = scope + ':' + path + k, d = n.dirs[k];
      return '<details class="cfdir" data-cfk="' + esc(key) + '"' + (cfOpen.has(key) ? ' open' : '') + '><summary><span class="cfico">📁</span>' + esc(k) + ' <small>(' + count(d) + ')</small></summary><div class="cfin">' + draw(d, path + k + '/') + '</div></details>'; }).join('') +
    n.files.sort((a, b) => a.name.localeCompare(b.name)).map(rowFn).join('');
  return draw(root, '');
}
const cfGroupsHTML = (list, scope = 'x') => '<div class="cftree">' + cfTree(list, scope) + '</div>';
document.addEventListener('toggle', e => { const d = e.target; if (!d.matches || !d.matches('details.cfdir')) return; const k = d.dataset.cfk; if (d.open) cfOpen.add(k); else cfOpen.delete(k); localStorage.setItem('tl-cfopen', JSON.stringify([...cfOpen])); }, true);
const clsFileBtns = (list, compact) => {
  if (!list.length) return '';
  const stars = list.filter(f => f.star).slice(0, 4);
  const sc = (list[0].classes || [])[0] || 'x';
  if (!compact) return '<div class="cflist">' + (stars.length ? '<div class="row toolrow">' + stars.map(cfBtn).join('') + '</div>' : '') + cfGroupsHTML(list, sc) + '</div>';
  if (list.length <= 4 && !stars.length && list.every(f => !cfPath(f).length)) return '<div class="cflist"><div class="row toolrow">' + list.map(cfBtn).join('') + '</div></div>';
  return '<div class="cflist">' + (stars.length ? '<div class="row toolrow">' + stars.map(cfBtn).join('') + '</div>' : '') + '<details class="cfall cfdir" data-cfk="' + esc(sc) + ':__all"' + (cfOpen.has(sc + ':__all') ? ' open' : '') + '><summary>Alle ' + list.length + ' Klassen-Dateien</summary>' + cfGroupsHTML(list, sc) + '</details></div>';
};
const kitOf = c => toolsOfClass(c).length || clsFilesOf(c).length;
const kitHTML = (c, compact) => toolBtns(toolsOfClass(c)) + clsFileBtns(clsFilesOf(c), compact);
async function addClsFiles(fs, classes, extra = {}) {
  for (const file of fs) { const id = uid(); await putBlob(id, file); await put({ id, type: 'clsfile', name: file.name, mime: file.type || mimeOf(file.name), size: file.size, classes: [...classes], addedAt: Date.now(), blobAt: Date.now(), ...extra }); }
  toast(fs.length === 1 ? '📌 Datei gespeichert für ' + classes.map(c => cls(c).name).join(', ') : fs.length + ' Dateien gespeichert'); render();
}
function clsFileDialog(f, files, preCls) {
  const isNew = !f, sel = isNew ? (preCls || (ui.fileCls ? [ui.fileCls] : [])) : (f.classes || []), g = isNew ? {} : f;
  const groups = [...new Set(allRaw('clsfile').map(x => (x.group || '').trim()).filter(Boolean))].sort();
  dialog('<h2>' + (isNew ? (files.length === 1 ? esc(files[0].name) : files.length + ' Klassen-Dateien') : 'Klassen-Datei bearbeiten') + '</h2>' +
    (isNew ? '' : '<label class="f">Name</label><input class="t" name="name" required value="' + esc(f.name) + '">') +
    '<label class="f">Immer anzeigen bei</label><div class="row">' + S.classes.map(c => '<label style="font-family:var(--f-mono);font-weight:700"><input type="checkbox" name="c_' + esc(c.id) + '"' + (sel.includes(c.id) ? ' checked' : '') + '> ' + esc(c.name) + '</label>').join('') + '</div>' +
    '<div class="row" style="align-items:flex-start"><div style="flex:1"><label class="f">Gruppe (optional)</label><input class="t" name="group" list="cfGroups" placeholder="z. B. Unit 3, Organisation" value="' + esc(g.group || '') + '"><datalist id="cfGroups">' + groups.map(x => '<option value="' + esc(x) + '">').join('') + '</datalist></div>' +
    '<div style="flex:1"><label class="f">Anzeigen bis (optional)</label><input class="t" type="date" name="until" value="' + esc(g.until || '') + '"></div></div>' +
    '<label class="chk" style="border:0"><input type="checkbox" name="star"' + (g.star ? ' checked' : '') + '><span class="tx">★ In Heute und Woche anheften <small style="color:var(--muted)">(höchstens 4 pro Klasse, die übrigen stehen unter „Alle …“)</small></span></label>' +
    (isNew ? '' : '<div class="row" style="margin-top:14px">' + pickLabel('btn ghost small', 'Datei ersetzen …', 'creplace') + '<button type="button" class="btn danger small" id="cfDel">Datei löschen</button></div>'),
    fm => { const cs = S.classes.filter(c => fm['c_' + c.id].checked).map(c => c.id); if (!cs.length) { toast('Bitte mindestens eine Klasse wählen'); return false; }
      const extra = { group: fm.group.value.trim(), until: fm.until.value, star: fm.star.checked };
      if (extra.star) { const full = cs.filter(c => clsFilesOf(c).filter(x => x.star && (!f || x.id !== f.id)).length >= 4); if (full.length) toast('Schon 4 angeheftet bei ' + full.map(c => cls(c).name).join(', ') + ': Diese Datei steht dort unter „Alle …“'); }
      if (isNew) addClsFiles(files, cs, extra); else { f.name = fm.name.value.trim() || f.name; f.classes = cs; Object.assign(f, extra); put(f).then(render); } }, isNew ? 'Hinzufügen' : 'Speichern');
  if (!isNew) {
    $('#cfDel').onclick = () => { del(f).then(() => { delBlob(f.id); render(); }); $('#dlg').close(); toast('Klassen-Datei gelöscht'); };
    bindPickers($('#dlg'), { creplace: async fs => { await putBlob(f.id, fs[0]); f.mime = fs[0].type || mimeOf(fs[0].name); f.size = fs[0].size; f.blobAt = Date.now(); await put(f); $('#dlg').close(); toast('Datei ersetzt'); render(); } });
  }
}
const toolBtns = list => '<div class="row toolrow">' + list.map(t => '<button class="btn ghost small" data-toolwin="' + esc(t.id) + '">✎ ' + esc(t.name) + ' ↗</button>').join('') + '</div>';
const bindToolWin = root => root.querySelectorAll('[data-toolwin]').forEach(b => b.onclick = e => { e.stopPropagation(); openToolWindow(R.get(b.dataset.toolwin)); });
function closeTool() { $('#toolframe').hidden = true; $('#tfFrame').src = 'about:blank'; }

/* ---------- Abgleich (Sync-Datei) ---------- */
const blobToDataURL = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
const dataURLToBlob = async u => (await fetch(u)).blob();
function deviceName() { return localStorage.getItem('tl-device') || (/iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document ? 'iPad' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Gerät'); }
/* Verschlüsselung der Sync-Datei: AES-GCM 256, Schlüssel per PBKDF2-SHA256 aus dem Passwort */
const KDF_ITER = 310000;
const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
async function deriveKey(pw, salt, iter) { const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
async function encryptText(text, pw) { const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)); const key = await deriveKey(pw, salt, KDF_ITER); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)); return JSON.stringify({ app: 'tl-unterricht', enc: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', iter: KDF_ITER, salt: b64(salt), iv: b64(iv), data: b64(ct) }); }
async function decryptText(env, pw) { const key = await deriveKey(pw, unb64(env.salt), env.iter || KDF_ITER); const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data)); return new TextDecoder().decode(pt); }
const savedPw = () => localStorage.getItem('tl-syncpw') || '';
function askPassword(mode) { // mode: 'export' (zweimal eingeben) oder 'import'
  return new Promise(res => {
    let done = false;
    const d = dialog('<h2>' + (mode === 'export' ? 'Sync-Datei mit Passwort schützen' : 'Passwort der Sync-Datei') + '</h2>' +
      '<p style="margin-top:0;font-size:14px">' + (mode === 'export' ? 'Die Datei wird verschlüsselt. Auf dem anderen Gerät brauchst du dasselbe Passwort. Ohne Passwort lässt sie sich nicht öffnen. Ein vergessenes Passwort kann niemand wiederherstellen.' : 'Diese Sync-Datei ist verschlüsselt.') + '</p>' +
      '<label class="f">Passwort</label><input class="t" type="password" name="pw" autocomplete="off" value="' + esc(savedPw()) + '" required minlength="6">' +
      (mode === 'export' ? '<label class="f">Passwort wiederholen</label><input class="t" type="password" name="pw2" autocomplete="off" value="' + esc(savedPw()) + '" required>' : '') +
      '<label class="chk" style="border:0;margin-top:8px"><input type="checkbox" name="keep"' + (savedPw() ? ' checked' : '') + '><span class="tx">Auf diesem Gerät merken</span></label><p class="err" style="color:var(--shield);font-size:13px;margin:4px 0 0"></p>',
      f => {
        const pw = f.pw.value;
        if (pw.length < 6) { f.querySelector('.err').textContent = 'Mindestens 6 Zeichen.'; return false; }
        if (mode === 'export' && pw !== f.pw2.value) { f.querySelector('.err').textContent = 'Die Passwörter stimmen nicht überein.'; return false; }
        if (f.keep.checked) localStorage.setItem('tl-syncpw', pw); else localStorage.removeItem('tl-syncpw');
        done = true; res(pw);
      }, mode === 'export' ? 'Verschlüsseln' : 'Öffnen');
    d.addEventListener('close', () => { if (!done) res(null); }, { once: true });
  });
}
/* Sync-Datei Version 2: ZIP (Daten + Dateien unverändert) → AES-GCM verschlüsselt, ca. so groß wie die Dateien selbst.
   „Nur Neues“ schickt nur Dateien, die seit dem letzten Senden dazugekommen sind. */
const SYNC_MAGIC = 'TLSYNC02';
const blobTime = r => r.blobAt || r.addedAt || r.updatedAt || 0;
async function syncBlobKeys(mode) {
  const since = mode === 'alles' ? 0 : (+localStorage.getItem('tl-lastexport') || 0) - 2000;
  const keys = await idbKeys('blobs');
  return keys.filter(k => { const us = liveBlobUsers(k).filter(r => !(r.type === 'tool' && !S.syncWithTools)); return us.length && Math.max(...us.map(blobTime)) > since; });
}
async function buildSyncFile(forceMode) {
  const mode = forceMode || (document.querySelector('[name=sMode]:checked') || {}).value || 'neu';
  const pw = await askPassword('export'); if (!pw) return null;
  toast('Sync-Datei wird erstellt …');
  const ff = await loadFflate();
  const keys = await syncBlobKeys(mode);
  const data = { app: 'tl-unterricht', version: APP_VERSION, format: 2, mode, exportedAt: new Date().toISOString(), device: deviceName(), records: [...R.values()], blobIds: keys };
  const z = { 'data.json': [ff.strToU8(JSON.stringify(data)), { level: 6 }] };
  for (const k of keys) { const b = await getBlob(k); if (b) z['blobs/' + k] = [new Uint8Array(await b.arrayBuffer()), { level: 0 }]; }
  const zip = ff.zipSync(z);
  toast('Sync-Datei wird verschlüsselt …');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(pw, salt, KDF_ITER), zip);
  const d = new Date(); const name = 'Unterricht-Sync_' + iso(d) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + '_' + deviceName().normalize('NFD').replace(/[^\w-]/g, '') + (mode === 'alles' ? '_komplett' : '') + '.tlsync';
  const f = new File([new TextEncoder().encode(SYNC_MAGIC), salt, iv, ct], name, { type: 'application/octet-stream' }); f.syncMode = mode; return f;
}
async function exportShare() {
  const file = await buildSyncFile(); if (!file) return;
  const markExported = () => markExportedF(file);
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Unterricht-Sync' }); markExported(); } catch (e) { if (e.name === 'NotAllowedError') shareReady(file); else if (e.name !== 'AbortError') downloadFile(file); } }
  else { downloadFile(file); markExported(); }
}
// Dauert das Verschlüsseln zu lange, verweigert Safari das Teilen ohne neuen Tipp: dann einen Knopf anbieten
function shareReady(file) { dialog('<h2>Sync-Datei ist bereit</h2><p style="margin-top:0">' + esc(file.name) + '</p>', () => { navigator.share({ files: [file], title: 'Unterricht-Sync' }).then(() => markExportedF(file)).catch(() => { }); }, 'Teilen / AirDrop ⇪'); }
async function exportSaveAs(forceMode) {
  const file = await buildSyncFile(typeof forceMode === 'string' ? forceMode : undefined); if (!file) return;
  const markExported = () => markExportedF(file);
  if (window.showSaveFilePicker) {
    try { const h = await showSaveFilePicker({ suggestedName: file.name, types: [{ description: 'Sync-Datei', accept: { 'application/octet-stream': ['.tlsync'] } }] }); const w = await h.createWritable(); await w.write(file); await w.close(); markExported(); toast('Gespeichert'); } catch (e) { if (e.name !== 'AbortError') downloadFile(file); }
  } else { downloadFile(file); markExported(); toast(navigator.maxTouchPoints > 1 ? 'Gespeichert in „Dateien“ → Downloads' : 'Gespeichert im Download-Ordner'); } // Safari kennt kein „Speichern unter“-Fenster: Download
}
function downloadFile(file) { const u = URL.createObjectURL(file); const a = document.createElement('a'); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); }
function markExported() { localStorage.setItem('tl-lastexport', Date.now()); renderSyncInfo(); }
function markExportedF(file) { markExported(); if (file && file.syncMode === 'alles') { localStorage.setItem('tl-lastbackup', Date.now()); localStorage.removeItem('tl-bksnooze'); } if (view === 'sync' || view === 'heute') render(); }
async function importSync(file) {
  const head = new TextDecoder().decode(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
  if (head === SYNC_MAGIC) return importSyncV2(file);
  let data; try { data = JSON.parse(await file.text()); } catch (e) { toast('Datei ist keine gültige Sync-Datei'); return; }
  if (data.app === 'tl-unterricht' && data.enc) {
    for (;;) {
      let pw = savedPw();
      if (!pw) pw = await askPassword('import'); if (!pw) return;
      toast('Sync-Datei wird entschlüsselt …');
      try { data = JSON.parse(await decryptText(data, pw)); break; }
      catch (e) { if (pw === savedPw()) localStorage.removeItem('tl-syncpw'); toast('Passwort falsch. Bitte noch einmal versuchen.'); }
    }
  }
  if (data.app !== 'tl-unterricht' || !Array.isArray(data.records)) { toast('Das ist keine Sync-Datei dieser App'); return; }
  toast('Wird abgeglichen …');
  try { await mergeSync(data); } catch (e) { toast('Abgleich fehlgeschlagen: ' + (e.message || e)); }
}
async function importSyncV2(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), salt = buf.subarray(8, 24), iv = buf.subarray(24, 36), ct = buf.subarray(36);
  let zip;
  for (;;) {
    let pw = savedPw();
    if (!pw) pw = await askPassword('import'); if (!pw) return;
    toast('Sync-Datei wird entschlüsselt …');
    try { zip = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await deriveKey(pw, salt, KDF_ITER), ct)); break; }
    catch (e) { if (pw === savedPw()) localStorage.removeItem('tl-syncpw'); toast('Passwort falsch. Bitte noch einmal versuchen.'); }
  }
  try {
    const ff = await loadFflate(); const files = ff.unzipSync(zip);
    const data = JSON.parse(ff.strFromU8(files['data.json']));
    data.blobs = {}; for (const k of Object.keys(files)) if (k.startsWith('blobs/')) data.blobs[k.slice(6)] = files[k];
    toast('Wird abgeglichen …'); await mergeSync(data);
  } catch (e) { toast('Abgleich fehlgeschlagen: ' + (e.message || e)); }
}
async function mergeSync(data) {
  let neu = 0, upd = 0, kept = 0; const gone = [];
  for (const r of data.records) {
    const mine = R.get(r.id);
    if (!mine) { neu++; } else if ((r.updatedAt || 0) > (mine.updatedAt || 0)) { upd++; } else { kept++; continue; }
    R.set(r.id, r); if (r.type === 'settings') S = r; await tx('records', 'readwrite', s => s.put(r));
    if (r.deleted || r.purged) gone.push(r.id);
  }
  for (const id of gone) await delBlob(id); // erst nach allen Datensätzen: gemeinsam genutzte Dateien bleiben
  for (const [k, u] of Object.entries(data.blobs || {})) { const r = R.get(k) || liveBlobUsers(k)[0]; if (!r || !liveBlobUsers(k).length) continue; const have = await getBlob(k); const theirs = data.records.find(x => x.id === k); if (!have || (theirs && theirs.blobAt && theirs.blobAt >= (r.blobAt || 0))) await putBlob(k, typeof u === 'string' ? await dataURLToBlob(u) : new Blob([u], { type: r.mime || (r.type === 'tool' ? 'text/html' : mimeOf(r.name || '')) })); }
  // doppelte Tools (gleicher Name, auf zwei Geräten getrennt hinzugefügt) zusammenfassen: neueste Version bleibt
  const byName = {}; for (const t of all('tool')) (byName[t.name] = byName[t.name] || []).push(t);
  for (const list of Object.values(byName)) if (list.length > 1) { list.sort((a, b) => (b.blobAt || 0) - (a.blobAt || 0)); for (const t of list.slice(1)) { await del(t); await delBlob(t.id); } }
  localStorage.setItem('tl-lastsync', Date.now()); localStorage.setItem('tl-lastsync-from', data.device || '');
  await loadHolImgs();
  const keys = new Set(await idbKeys('blobs'));
  const missing = [...R.values()].filter(r => !r.deleted && !r.purged && (r.type === 'file' || r.type === 'planfile' || r.type === 'clsfile' || r.type === 'holimg' || (r.type === 'tool' && S.syncWithTools)) && !keys.has(r.blobRef || r.id)).length;
  render(); toast('Abgeglichen: ' + neu + ' neu, ' + upd + ' aktualisiert' + (missing ? '. ' + missing + ' Datei(en) fehlen noch: auf dem anderen Gerät bitte „Alles“ senden.' : ''));
}
function renderSync() {
  const el = $('#v-sync'); const le = +localStorage.getItem('tl-lastexport') || 0, ls = +localStorage.getItem('tl-lastsync') || 0;
  const f = t => t ? new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'noch nie';
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Zoll & Grenze</span><h1>Abgleichen</h1></div></div>' +
    '<div class="cols"><div class="card"><span class="step">Stop 1 · Auf diesem Gerät (' + esc(deviceName()) + ')</span><h2>Sync-Datei senden</h2>' +
    '<p style="margin-top:0">Packt alle Stunden, To-dos, Dateien' + (S.syncWithTools ? ' und Tools' : '') + ' in eine Datei, geschützt mit deinem Passwort. Schick sie per AirDrop an dein anderes Gerät.</p>' +
    '<div class="seg" id="sModeSeg" style="margin-bottom:10px"><label><input type="radio" name="sMode" value="neu" checked> Nur Neues</label><label><input type="radio" name="sMode" value="alles"> Alles (Datensicherung)</label></div><p class="note" id="sSize" style="margin:0 0 10px">Größe wird berechnet …</p>' +
    '<div class="row"><button class="btn" id="sShare">Teilen / AirDrop ⇪</button><button class="btn ghost" id="sSave">Speichern unter …</button></div>' +
    (savedPw() ? '<p class="note" style="margin:8px 0 0">🔒 Passwort ist auf diesem Gerät gemerkt. <button class="linkbtn" id="sForget">Vergessen</button></p>' : '<p class="note" style="margin:8px 0 0">🔒 Du wirst beim Senden nach dem Passwort gefragt.</p>') +
    '<label class="chk" style="border:0;margin-top:10px"><input type="checkbox" id="sTools"' + (S.syncWithTools ? ' checked' : '') + '><span class="tx">Tools mitschicken (macht die Datei größer, ca. 3 MB)</span></label>' +
    '<p class="note">Zuletzt gesendet: ' + f(le) + ' · Letzte vollständige Sicherung: <b>' + f(+localStorage.getItem('tl-lastbackup') || 0) + '</b></p></div>' +
    '<div class="card"><span class="step">Stop 2 · Auf dem anderen Gerät</span><h2>Sync-Datei laden</h2>' +
    '<p style="margin-top:0">Die per AirDrop empfangene Datei liegt in „Dateien“ (iPad/iPhone) oder im Download-Ordner (Mac). Hier auswählen oder einfach ins Fenster ziehen:</p>' + pickLabel('drop', 'Sync-Datei hierher ziehen oder hier tippen', 'sync', ' style="display:block"') + '' +
    pickLabel('btn', 'Sync-Datei laden …', 'sync', ' style="display:inline-block"') +
    '<p class="note">Zuletzt geladen: ' + f(ls) + (localStorage.getItem('tl-lastsync-from') ? ' (von ' + esc(localStorage.getItem('tl-lastsync-from')) + ')' : '') + '<br>Es wird zusammengeführt, nichts überschrieben: Pro Eintrag gewinnt die neuere Änderung. Auch Gelöschtes kommt mit.</p></div></div>' +
    '<div class="card"><span class="step">Tipp</span><p style="margin:0">Sende nach dem Abgleich auch in die Gegenrichtung, wenn du auf beiden Geräten etwas geändert hast. Die Sync-Datei ist zugleich deine Datensicherung. Speichere ab und zu eine Kopie mit „Speichern unter …“.</p></div>';
  $('#sShare').onclick = exportShare; $('#sSave').onclick = exportSaveAs;
  const est = async () => { const mode = document.querySelector('[name=sMode]:checked').value; const keys = await syncBlobKeys(mode); let bytes = 0; for (const k of keys) { const b = await getBlob(k); if (b) bytes += b.size; } if ($('#sSize')) $('#sSize').textContent = (mode === 'neu' && !localStorage.getItem('tl-lastexport') ? 'Erstes Senden: alles. ' : '') + keys.length + ' Datei(en), ca. ' + Math.max(0.1, bytes / 1048576).toFixed(1) + ' MB' + (mode === 'neu' ? ' (Dateien seit dem letzten Senden)' : ''); };
  el.querySelectorAll('[name=sMode]').forEach(r => r.onchange = est); est();
  if ($('#sForget')) $('#sForget').onclick = () => { localStorage.removeItem('tl-syncpw'); toast('Passwort vergessen'); render(); };
  bindPickers(el, { sync: fs => importSync(fs[0]) });
  $('#sTools').onchange = e => { S.syncWithTools = e.target.checked; put(S).then(render); };
}

/* ---------- Einstellungen ---------- */
function renderSettings() {
  const el = $('#v-settings');
  const allSubj = [...new Set([...Object.keys(SUBJECTS), ...Object.values(S.slots).map(s => s[1])])];
  el.innerHTML = '<div class="head"><div><span class="eyebrow">Reisepass</span><h1>Einstellungen</h1></div></div>' +
    '<div class="settings"><div>' +
    '<div class="card"><span class="step">Dieses Gerät</span><h2>Gerät & Anzeige</h2><label class="f">Gerätename (für den Abgleich)</label><input class="t" id="stDev" value="' + esc(deviceName()) + '">' +
    '<label class="f">Dunkelmodus</label><div class="seg" id="stTheme">' + [['light', 'Aus'], ['dark', 'An']].map(([k, n]) => '<button data-th="' + k + '"' + ((document.documentElement.dataset.theme || 'light') === k ? ' aria-pressed="true"' : '') + '>' + n + '</button>').join('') + '</div></div>' +
    '<div class="card"><span class="step">Klassen</span><h2>Klassen, Farben & Größe</h2><table class="stbl"><tr><th>Klasse</th><th>Farbe</th><th>Schüler</th><th></th></tr>' +
    S.classes.map((c, i) => '<tr data-ci="' + i + '"><td><input data-k="name" value="' + esc(c.name) + '"></td><td><input type="color" data-k="color" value="' + esc(c.color) + '"></td><td><input type="number" min="0" data-k="size" value="' + (+c.size) + '"></td><td><button class="btn danger small" data-cdel>✕</button></td></tr>').join('') +
    '</table><button class="btn ghost small" id="stAddCls" style="margin-top:8px">+ Klasse</button></div>' +
    '<div class="card"><span class="step">Schuljahr</span><h2>Ferien & freie Tage</h2><table class="stbl"><tr><th>Name</th><th>von</th><th>bis</th><th>Bild</th><th></th></tr>' +
    S.holidays.map((h, i) => '<tr data-hi="' + i + '"><td><input data-k="name" value="' + esc(h.name) + '"></td><td><input type="date" data-k="from" value="' + esc(h.from) + '"></td><td><input type="date" data-k="to" value="' + esc(h.to) + '"></td><td class="himg">' + (h.img && holImgUrl[h.img] ? '<img src="' + holImgUrl[h.img] + '" alt=""><button class="linkbtn" data-himgdel="' + i + '">eigenes entfernen</button>' : '<img src="' + holImgOf(h) + '" alt="" title="eingebautes Bild">' + pickLabel('btn ghost small', 'Ändern', 'himg' + i)) + '</td><td><button class="btn danger small" data-hdel>✕</button></td></tr>').join('') +
    '</table><div class="row" style="margin-top:8px;align-items:center"><button class="btn ghost small" id="stAddHol">+ Ferien / freier Tag</button><span class="himg" style="margin-left:auto;display:flex;align-items:center;gap:8px"><span class="note" style="margin:0">Standardbild für freie Tage:</span>' + (S.holDefaultImg && holImgUrl[S.holDefaultImg] ? '<img src="' + holImgUrl[S.holDefaultImg] + '" alt=""><button class="linkbtn" id="stHolDefDel">eigenes entfernen</button>' : '<img src="icons/ferien/frei.webp" alt="">' + pickLabel('btn ghost small', 'Ändern', 'himgdef')) + '</span></div><p class="note">Ferien BW 2026/27 sind eingetragen. Fasching und bewegliche Ferientage legt jede Schule selbst fest: bitte ergänzen.</p></div>' +
    '</div><div>' +
    '<div class="card"><span class="step">Stundenplan</span><h2>Reguläre Stunden</h2><div class="ttgrid"><div></div>' + DAYS.map(d => '<div class="h">' + d + '</div>').join('') +
    S.periods.map((p, r) => '<div class="h" style="text-align:left">' + (r + 1) + '.</div>' + [0, 1, 2, 3, 4].map(d => { const s = S.slots[d + '-' + r] || ['', '']; return '<div class="cellsel" data-slot="' + d + '-' + r + '"><select data-k="c"><option value=""></option>' + S.classes.map(c => '<option' + (s[0] === c.id ? ' selected' : '') + ' value="' + esc(c.id) + '">' + esc(c.name) + '</option>').join('') + '</select><input data-k="s" list="subjList" value="' + esc(s[1]) + '" placeholder="Fach"></div>'; }).join('')).join('') +
    '</div><datalist id="subjList">' + allSubj.map(s => '<option value="' + esc(s) + '">').join('') + '</datalist>' +
    '<p class="note">Änderungen gelten für alle Wochen ohne eigene Einträge. Bereits befüllte Stunden behalten Klasse und Fach.</p></div>' +
    '<div class="card"><span class="step">Aufsichten</span><h2>Feste Pausenaufsichten</h2><div class="ttgrid dutygrid"><div></div>' + DAYS.map(d => '<div class="h">' + d + '</div>').join('') +
    pauseList().map(r => '<div class="h" style="text-align:left;font-size:11px">' + esc(pauseLabel(r)) + '</div>' + [0, 1, 2, 3, 4].map(d => { const v = (S.duties || {})[d + '-' + r]; return '<label class="dutycell"><input type="checkbox" data-duty-on="' + d + '-' + r + '"' + (v !== undefined ? ' checked' : '') + ' aria-label="Aufsicht ' + DAYS[d] + ' ' + esc(pauseLabel(r)) + '"><input class="t" data-duty-place="' + d + '-' + r + '" value="' + esc(v || '') + '" placeholder="Ort"' + (v !== undefined ? '' : ' disabled') + '></label>'; }).join('')).join('') +
    '</div><p class="note">Haken setzen = jede Woche Aufsicht. Einzelne Aufsichten oder Ausnahmen trägst du in der Woche direkt in der Pausenzeile ein.</p></div>' +
    '<div class="card"><span class="step">Zeiten</span><h2>Stundenzeiten</h2><table class="stbl"><tr><th>Std</th><th>Beginn</th><th>Ende</th></tr>' +
    S.periods.map((p, i) => '<tr data-pi="' + i + '"><td>' + (i + 1) + '.</td><td><input data-k="0" value="' + esc(p[0]) + '"></td><td><input data-k="1" value="' + esc(p[1]) + '"></td></tr>').join('') + '</table>' +
    '<label class="f">Schuljahr (Bezeichnung)</label><input class="t" id="stYear" value="' + esc(S.yearLabel) + '"></div>' +
    '<div class="card"><span class="step">Datensicherung</span><h2>Daten</h2><p style="margin-top:0;font-size:14px">Alle Daten liegen nur auf diesem Gerät. Speicher: <span id="stQuota">…</span></p>' +
    '<div class="persist"><div id="stPersist">Speicherschutz wird geprüft …</div><div id="stStandalone"></div></div>' +
    '<p style="font-size:14px">Letzte vollständige Sicherung: <b>' + (localStorage.getItem('tl-lastbackup') ? new Date(+localStorage.getItem('tl-lastbackup')).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'noch nie') + '</b></p><div class="row" style="margin-bottom:12px"><button class="btn small" id="stBackup">Vollständige Sicherung speichern</button></div>' +
    '<button class="btn danger small" id="stReset">Alle Daten auf diesem Gerät löschen</button></div>' +
    '<p class="note">Travel Log · Unterricht ' + APP_VERSION + '</p></div></div>';
  $('#stDev').onchange = e => { localStorage.setItem('tl-device', e.target.value.trim()); renderSyncInfo(); };
  el.querySelectorAll('[data-th]').forEach(b => b.onclick = () => setTheme(b.dataset.th));
  const saveS = () => put(S).then(() => { renderBadges(); });
  el.querySelectorAll('[data-ci]').forEach(tr => { const c = S.classes[+tr.dataset.ci]; tr.querySelectorAll('[data-k]').forEach(i => i.onchange = () => { c[i.dataset.k] = i.dataset.k === 'size' ? +i.value : i.value; saveS(); }); tr.querySelector('[data-cdel]').onclick = () => { if (confirmText('Klasse ' + c.name + ' entfernen?')) { S.classes.splice(+tr.dataset.ci, 1); saveS().then(render); } }; });
  $('#stAddCls').onclick = () => { S.classes.push({ id: uid(), name: 'neu', color: '#4a5a6a', size: 28 }); saveS().then(render); };
  el.querySelectorAll('[data-hi]').forEach(tr => { const h = S.holidays[+tr.dataset.hi]; tr.querySelectorAll('[data-k]').forEach(i => i.onchange = () => { h[i.dataset.k] = i.value; if (i.dataset.k === 'from' && (!h.to || h.to < h.from)) h.to = h.from; saveS().then(render); }); tr.querySelector('[data-hdel]').onclick = () => { S.holidays.splice(+tr.dataset.hi, 1); saveS().then(render); }; });
  const pk = {}; S.holidays.forEach((h, i) => { pk['himg' + i] = async fs => { h.img = await saveHolImg(fs[0]); await saveS(); render(); toast('Bild gespeichert'); }; });
  pk.himgdef = async fs => { S.holDefaultImg = await saveHolImg(fs[0]); await saveS(); render(); toast('Standardbild gespeichert'); };
  bindPickers(el, pk);
  el.querySelectorAll('[data-himgdel]').forEach(b => b.onclick = async () => { const h = S.holidays[+b.dataset.himgdel]; const r = R.get(h.img); delete h.img; await saveS(); if (r) { await del(r); await delBlob(r.id); } render(); });
  if ($('#stHolDefDel')) $('#stHolDefDel').onclick = async () => { const r = R.get(S.holDefaultImg); delete S.holDefaultImg; await saveS(); if (r) { await del(r); await delBlob(r.id); } render(); };
  $('#stAddHol').onclick = () => { S.holidays.push({ name: 'Frei', from: todayIso(), to: todayIso() }); saveS().then(render); };
  el.querySelectorAll('[data-slot]').forEach(cs => { const k = cs.dataset.slot; const up = () => { const c = cs.querySelector('[data-k=c]').value, s = cs.querySelector('[data-k=s]').value.trim(); if (c) S.slots[k] = [c, s || 'E']; else delete S.slots[k]; saveS(); }; cs.querySelectorAll('select,input').forEach(i => i.onchange = up); });
  el.querySelectorAll('[data-duty-on]').forEach(cb => { const k = cb.dataset.dutyOn, inp = el.querySelector('[data-duty-place="' + k + '"]'); const up = () => { const D = { ...(S.duties || {}) }; if (cb.checked) D[k] = inp.value.trim(); else delete D[k]; S.duties = D; inp.disabled = !cb.checked; saveS(); }; cb.onchange = () => { up(); if (cb.checked) inp.focus(); }; inp.onchange = up; });
  el.querySelectorAll('[data-pi]').forEach(tr => tr.querySelectorAll('[data-k]').forEach(i => i.onchange = () => { S.periods[+tr.dataset.pi][+i.dataset.k] = i.value.trim(); saveS(); }));
  $('#stYear').onchange = e => { S.yearLabel = e.target.value.trim(); saveS().then(render); };
  $('#stReset').onclick = async () => { if (!confirmText('Wirklich ALLE Daten auf diesem Gerät löschen? Vorher eine Sync-Datei speichern!')) return; db.close(); indexedDB.deleteDatabase(DB_NAME); localStorage.clear(); location.reload(); };
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { $('#stQuota').textContent = (e.usage / 1048576).toFixed(1) + ' MB belegt'; });
  $('#stBackup').onclick = () => exportSaveAs('alles');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('#stStandalone').innerHTML = standalone ? '<span class="ok">✓</span> Vom Home-Bildschirm geöffnet: Safari löscht die Daten nicht nach 7 Tagen.' : '<span class="no">!</span> Im Browser-Tab geöffnet: Safari kann die Daten nach 7 Tagen ohne Nutzung löschen. Bitte die App über das Symbol auf dem Home-Bildschirm öffnen.';
  const showP = p => { if ($('#stPersist')) $('#stPersist').innerHTML = p ? '<span class="ok">✓</span> Dauerhafter Speicher ist aktiv: Der Browser räumt die Daten nicht automatisch auf.' : '<span class="no">!</span> Dauerhafter Speicher ist nicht bestätigt. <button class="linkbtn" id="stPersistAsk">Erneut anfordern</button>'; if ($('#stPersistAsk')) $('#stPersistAsk').onclick = () => navigator.storage.persist().then(showP); };
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(showP); else showP(false);
}
const confirmText = t => window.confirm(t);
function setTheme(t) { document.documentElement.dataset.theme = t; localStorage.setItem('tl-theme', t); if (view === 'settings') render(); }

/* ---------- Start ---------- */
async function init() {
  db = await openDB();
  for (const r of await idbGetAll('records')) R.set(r.id, r);
  setTimeout(() => loadHolImgs().then(() => { if (view === 'woche' || view === 'heute' || view === 'settings') render(); }), 0);
  S = R.get('settings');
  // Korrektur 1.13.1: 7. Stunde endet um 13:45 (einmalig, nur wenn noch der alte Standardwert drinsteht)
  if (S && S.holidays && !localStorage.getItem('tl-hol-2627') && !S.hol2627) { // Ferien 2026/27 einmalig übernehmen, eigene Bilder bleiben
    const inYear = h => h.from >= '2026-12-01' && h.from <= '2027-09-30';
    const imgOf = n => { const o = S.holidays.find(h => inYear(h) && h.img && (h.name === n || HOL_BUILTIN.some(([re]) => re.test(h.name) && re.test(n)))); return o ? { img: o.img } : {}; };
    S.holidays = [...S.holidays.filter(h => !inYear(h)), ...HOL_2627.map(h => ({ ...h, ...imgOf(h.name) }))].sort((a, b) => a.from.localeCompare(b.from));
    S.hol2627 = true; localStorage.setItem('tl-hol-2627', '1'); await put(S);
  }
  if (S && S.periods && S.periods[6] && S.periods[6][0] === '13:00' && S.periods[6][1] === '13:35' && !localStorage.getItem('tl-fix-p7')) { S.periods[6][1] = '13:45'; localStorage.setItem('tl-fix-p7', '1'); await put(S); }
  if (!S) { S = defaultSettings(); await tx('records', 'readwrite', s => s.put(S)); R.set('settings', S); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  // Navigation
  document.querySelectorAll('#nav button[data-v]').forEach(b => b.onclick = () => { if (b.dataset.v === 'heute') ui.day = null; go(b.dataset.v); });
  if (localStorage.getItem('tl-navcol') === '1') document.body.classList.add('navcol');
  $('#navToggle').onclick = () => { const on = document.body.classList.toggle('navcol'); localStorage.setItem('tl-navcol', on ? '1' : '0'); };
  $('#themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#wkPrev').onclick = () => shiftWeek(-1); $('#wkNext').onclick = () => shiftWeek(1);
  $('#wkToday').onclick = () => { weekStart = monday(new Date()); selected = null; renderWeek(); };
  $('#wkPrint').onclick = exportWeekPDF;
  $('#grid').addEventListener('click', e => { const dc = e.target.closest('[data-duty]'); if (dc) { const [d, p] = dc.dataset.duty.split(':'); editDuty(d, +p); return; } const fc = e.target.closest('[data-free]'); if (fc) { const [d, p] = fc.dataset.free.split(':'); editSub(d, +p); return; } const b = e.target.closest('.les'); if (!b) return; if (selected === b.dataset.l) { closeDetail(); return; } selected = b.dataset.l; document.querySelectorAll('.les.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); renderDetail(lessonFromId(selected)); if (innerWidth <= 820) $('#detail').scrollIntoView({ behavior: 'smooth' }); });
  // Wischen
  let sx = null, sy = 0; const g = $('#grid');
  g.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  g.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftWeek(dx < 0 ? 1 : -1); }, { passive: true });
  document.addEventListener('keydown', e => { if (view === 'woche' && e.key === 'Escape' && selected && !$('#dlg').open) { closeDetail(); return; } if (view !== 'woche' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; if (e.key === 'ArrowLeft') shiftWeek(-1); if (e.key === 'ArrowRight') shiftWeek(1); });
  // Dateien / Tools / Sync
  $('#tfBack').onclick = closeTool;
  $('#tfNew').onclick = () => { if (toolUrl) window.open(toolUrl, '_blank'); };
  // Dateien überall ins Fenster ziehen: HTML → Tools, JSON → Abgleich, PDF/Bilder → Dateien
  let dragDepth = 0;
  const mark = on => document.querySelectorAll('.drop').forEach(d => d.classList.toggle('over', on));
  document.addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { dragDepth++; mark(true); } });
  document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; mark(false); } });
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('click', e => { const pb = e.target.closest('[data-play]'); if (pb) { e.preventDefault(); e.stopPropagation(); playMedia(pb.dataset.play); } }, true);
  document.addEventListener('click', e => { const b = e.target.closest('[data-fopen]'); if (b) { e.preventDefault(); e.stopPropagation(); openFileById(b.dataset.fopen); } }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-fopen]')) openFileById(e.target.dataset.fopen); });
  document.addEventListener('drop', async e => {
    e.preventDefault(); dragDepth = 0; mark(false);
    const files = [...(e.dataTransfer?.files || [])]; if (!files.length) return;
    const isHtml = f => /\.html?$/i.test(f.name) || f.type === 'text/html';
    const isJson = f => /\.(json|tlsync)$/i.test(f.name) || f.type === 'application/json';
    const zip = files.find(f => /\.zip$/i.test(f.name)); if (zip) { const l = view === 'woche' && selected ? lessonFromId(selected) : null; await importUnit(zip, l); return; }
    const html = files.filter(isHtml), json = files.filter(isJson), rest = files.filter(f => !isHtml(f) && !isJson(f));
    if (json.length) await importSync(json[0]);
    if (html.length) { if (view !== 'tools') go('tools'); await addTools(html); }
    if (rest.length) { const l = view === 'woche' && selected ? lessonFromId(selected) : null; addFiles(rest, l ? { cls: l.cls, lessonId: l.id, lesson: l } : { cls: ui.fileCls }); }
  });
  // Wochenende: nächste Woche zeigen
  const wd = (new Date().getDay() + 6) % 7; if (wd >= 5) weekStart = addDays(monday(new Date()), 7);
  go(localStorage.getItem('tl-view') || 'heute');
  setInterval(() => { if ((view === 'woche' || view === 'heute') && !$('#dlg').open && !$('#lesdlg').open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) render(); }, 60000);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const hadCtrl = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
  }
}
init().catch(e => { document.body.innerHTML = '<p style="padding:20px;font-family:monospace">Fehler beim Start: ' + esc(e.message) + '</p>'; });
