/**
 * Utilidades para la app de simulación clínica
 */

const API_BASE = '';

async function apiStatus() {
  const r = await fetch(`${API_BASE}/api/status`);
  if (!r.ok) throw new Error('Servidor no disponible');
  return r.json();
}

async function apiLanguages() {
  const r = await fetch(`${API_BASE}/api/languages`);
  if (!r.ok) throw new Error('No se pudieron cargar idiomas');
  return r.json();
}

async function apiClone(refAudioFile, refText, targetText, language) {
  const fd = new FormData();
  fd.append('ref_audio', refAudioFile);
  fd.append('ref_text', refText);
  fd.append('target_text', targetText);
  fd.append('language', language);
  const r = await fetch(`${API_BASE}/api/clone`, { method: 'POST', body: fd });
  const data = await r.json();
  if (!r.ok) throw new Error(data.detail || 'Error al generar audio');
  return data;
}

async function apiEscenariosList() {
  const r = await fetch(`${API_BASE}/api/escenarios`);
  if (!r.ok) throw new Error('No se pudieron listar escenarios');
  return r.json();
}

async function apiEscenarioGet(id) {
  const r = await fetch(`${API_BASE}/api/escenarios/${encodeURIComponent(id)}`);
  if (!r.ok) throw new Error('Escenario no encontrado');
  return r.json();
}

async function apiEscenarioSave(escenario) {
  const r = await fetch(`${API_BASE}/api/escenarios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(escenario),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.detail || 'Error al guardar');
  return data;
}

async function apiEscenarioRefAudio(file, scenarioId) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('scenario_id', scenarioId);
  const r = await fetch(`${API_BASE}/api/escenarios/ref-audio`, { method: 'POST', body: fd });
  const data = await r.json();
  if (!r.ok) throw new Error(data.detail || 'Error al guardar audio de referencia');
  return data;
}

async function apiEscenarioAmbientSound(file, scenarioId, soundType) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('scenario_id', scenarioId);
  fd.append('sound_type', soundType);
  const r = await fetch(`${API_BASE}/api/escenarios/ambient-sound`, { method: 'POST', body: fd });
  const data = await r.json();
  if (!r.ok) throw new Error(data.detail || 'Error al guardar sonido ambiental');
  return data;
}

function slugify(s) {
  return String(s)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.setAttribute('role', 'alert');
  toast.className = `fixed bottom-4 right-4 px-4 py-3 rounded-lg shadow-lg z-50 ${
    type === 'error' ? 'bg-red-600' : type === 'success' ? 'bg-emerald-600' : 'bg-slate-700'
  } text-white text-sm`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

export {
  apiStatus,
  apiLanguages,
  apiClone,
  apiEscenariosList,
  apiEscenarioGet,
  apiEscenarioSave,
  apiEscenarioRefAudio,
  apiEscenarioAmbientSound,
  slugify,
  showToast,
};
