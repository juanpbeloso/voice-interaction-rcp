/**
 * Módulo 1: Generador de audios del paciente
 */
import {
  apiClone,
  apiEscenariosList,
  apiEscenarioGet,
  apiEscenarioSave,
  apiEscenarioRefAudio,
  apiEscenarioAmbientSound,
  apiLanguages,
  slugify,
  showToast,
} from '/static/js/utils.js';

const MIN_DIALOGOS = 4;
const DEFAULT_DIALOGOS = [
  { id: 'saludo', texto: 'Ay enfermera, me siento muy mal.', keywords: ['hola', 'buenos días', 'qué tal'] },
  { id: 'descripcion_dolor', texto: 'Tengo un dolor muy fuerte en el pecho, me aprieta algo.', keywords: ['dolor', 'duele', 'qué siente', 'síntomas'] },
  { id: 'intensidad_dolor', texto: 'Del uno al diez sería un ocho, no puedo más.', keywords: ['intensidad', 'del 1 al 10', 'escala'] },
  { id: 'inicio_dolor', texto: 'Hace como media hora, de repente.', keywords: ['cuándo', 'desde cuándo', 'hace cuánto'] },
  { id: 'otros_sintomas', texto: 'Me falta el aire y tengo náuseas.', keywords: ['otros', 'náuseas', 'ahogo', 'respirar'] },
];

let refAudioFile = null;
let refAudioObjectUrl = null;
let dialogos = [];
const ambientBlobs = { respiracion_profunda: null, respiracion_agitada: null, carraspeo: null };
let mediaRecorder = null;

const $ = (id) => document.getElementById(id);
const refAudio = $('refAudio');
const dropZone = $('dropZone');
const refAudioLabel = $('refAudioLabel');
const refAudioPreviewWrap = $('refAudioPreviewWrap');
const refAudioPreview = $('refAudioPreview');
const refTranscripcion = $('refTranscripcion');
const idioma = $('idioma');
const nombreEscenario = $('nombreEscenario');
const listaDialogos = $('listaDialogos');
const btnAddDialogo = $('btnAddDialogo');
const btnGenerarTodos = $('btnGenerarTodos');
const progressWrap = $('progressWrap');
const progressBar = $('progressBar');
const progressText = $('progressText');
const progressTime = $('progressTime');
const btnGuardar = $('btnGuardar');
const btnCargar = $('btnCargar');
const listaEscenarios = $('listaEscenarios');
const modalCargar = $('modalCargar');
const modalListaEscenarios = $('modalListaEscenarios');
const modalCerrar = $('modalCerrar');
const btnAmbientProfunda = $('btnAmbientProfunda');
const btnAmbientAgitada = $('btnAmbientAgitada');
const btnAmbientCarraspeo = $('btnAmbientCarraspeo');
const statusAmbientProfunda = $('statusAmbientProfunda');
const statusAmbientAgitada = $('statusAmbientAgitada');
const statusAmbientCarraspeo = $('statusAmbientCarraspeo');
const AMBIENT_LABELS = { respiracion_profunda: 'Resp. profunda', respiracion_agitada: 'Resp. agitada', carraspeo: 'Carraspeo' };
const AMBIENT_IDS = ['respiracion_profunda', 'respiracion_agitada', 'carraspeo'];
const AMBIENT_STATUS = { respiracion_profunda: statusAmbientProfunda, respiracion_agitada: statusAmbientAgitada, carraspeo: statusAmbientCarraspeo };

function getEstadoLabel(estado) {
  const map = { pendiente: 'Pendiente', generando: 'Generando…', completado: 'Completado', error: 'Error' };
  return map[estado] || estado;
}

function renderDialogo(d, index) {
  const li = document.createElement('li');
  li.className = 'p-4 rounded-lg bg-slate-700/50 border border-slate-600';
  li.dataset.index = index;
  li.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-2 mb-2">
      <input type="text" value="${escapeHtml(d.id)}" placeholder="ID (ej: saludo)" data-field="id"
        class="w-40 px-2 py-1 rounded bg-slate-600 border border-slate-500 text-sm">
      <div class="flex items-center gap-2">
        <span class="text-xs px-2 py-0.5 rounded ${d.estado === 'completado' ? 'bg-emerald-600/50' : d.estado === 'error' ? 'bg-red-600/50' : d.estado === 'generando' ? 'bg-cyan-600/50' : 'bg-slate-600'}" data-estado-badge>${getEstadoLabel(d.estado)}</span>
        <button type="button" class="btn-generar-one px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-xs" title="Generar este audio">Generar</button>
        <button type="button" class="btn-remove px-2 py-1 rounded bg-slate-600 hover:bg-red-600 text-xs" title="Quitar">✕</button>
      </div>
    </div>
    <textarea rows="2" data-field="texto" placeholder="Texto que dirá el paciente..." class="w-full px-2 py-1 rounded bg-slate-600 border border-slate-500 text-sm mb-2">${escapeHtml(d.texto)}</textarea>
    <input type="text" value="${escapeHtml((d.keywords || []).join(', '))}" placeholder="Palabras clave (separadas por coma)" data-field="keywords"
      class="w-full px-2 py-1 rounded bg-slate-600 border border-slate-500 text-sm mb-2">
    <div class="flex items-center gap-2 flex-wrap">
      ${d.audio_path ? `<audio controls preload="metadata" class="max-h-10 flex-1 min-w-0" src="${getAudioAbsoluteUrl(d.audio_path)}"></audio>` : '<span class="text-slate-500 text-xs">Sin audio</span>'}
    </div>
  `;
  li.querySelector('.btn-generar-one').addEventListener('click', () => generarUno(index));
  li.querySelector('.btn-remove').addEventListener('click', () => { dialogos.splice(index, 1); renderLista(); });
  ['id', 'texto', 'keywords'].forEach(field => {
    const el = li.querySelector(`[data-field="${field}"]`);
    if (!el) return;
    el.addEventListener('change', () => {
      if (field === 'keywords') dialogos[index].keywords = el.value.split(',').map(s => s.trim()).filter(Boolean);
      else dialogos[index][field] = el.value.trim();
    });
  });
  return li;
}

function escapeHtml(s) {
  if (s == null) return '';
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function getAudioAbsoluteUrl(path) {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  const base = path.startsWith('/') ? path : '/' + path;
  return window.location.origin + base;
}

function syncDialogosFromDom() {
  listaDialogos.querySelectorAll('li').forEach(li => {
    const i = parseInt(li.dataset.index, 10);
    if (isNaN(i) || i >= dialogos.length) return;
    const id = li.querySelector('[data-field="id"]');
    const texto = li.querySelector('[data-field="texto"]');
    const keywords = li.querySelector('[data-field="keywords"]');
    if (id) dialogos[i].id = id.value.trim() || dialogos[i].id;
    if (texto) dialogos[i].texto = texto.value.trim();
    if (keywords) dialogos[i].keywords = keywords.value.split(',').map(s => s.trim()).filter(Boolean);
  });
}

function renderLista() {
  syncDialogosFromDom();
  listaDialogos.innerHTML = '';
  dialogos.forEach((d, i) => listaDialogos.appendChild(renderDialogo(d, i)));
}

function addDialogo() {
  dialogos.push({
    id: `dialogo_${dialogos.length + 1}`,
    texto: '',
    keywords: [],
    estado: 'pendiente',
    audio_path: null,
  });
  renderLista();
}

async function generarUno(index) {
  if (!refAudioFile || !refTranscripcion.value.trim()) {
    showToast('Sube el audio de referencia y escribe la transcripción.', 'error');
    return;
  }
  const d = dialogos[index];
  if (!d.texto.trim()) {
    showToast('Escribe el texto de este diálogo.', 'error');
    return;
  }
  d.estado = 'generando';
  renderLista();
  try {
    const res = await apiClone(refAudioFile, refTranscripcion.value.trim(), d.texto.trim(), idioma.value);
    d.audio_path = res.audio_url;
    d.estado = 'completado';
    d.filename = res.filename;
    showToast(`Audio "${d.id}" generado.`, 'success');
  } catch (e) {
    d.estado = 'error';
    d.error = e.message;
    showToast(e.message, 'error');
  }
  renderLista();
}

async function generarTodos() {
  if (!refAudioFile || !refTranscripcion.value.trim()) {
    showToast('Sube el audio de referencia y la transcripción.', 'error');
    return;
  }
  syncDialogosFromDom();
  const conTexto = dialogos.filter(d => d.texto.trim());
  if (conTexto.length < MIN_DIALOGOS) {
    showToast(`Añade al menos ${MIN_DIALOGOS} diálogos con texto.`, 'error');
    return;
  }
  progressWrap.classList.remove('hidden');
  const total = conTexto.length;
  let done = 0;
  const start = Date.now();
  for (let i = 0; i < dialogos.length; i++) {
    if (!dialogos[i].texto.trim()) continue;
    dialogos[i].estado = 'generando';
    renderLista();
    progressBar.style.width = `${(done / total) * 100}%`;
    progressText.textContent = `${done} / ${total}`;
    progressTime.textContent = done === 0 ? '' : `~${Math.round((Date.now() - start) / 1000)}s`;
    try {
      const res = await apiClone(refAudioFile, refTranscripcion.value.trim(), dialogos[i].texto.trim(), idioma.value);
      dialogos[i].audio_path = res.audio_url;
      dialogos[i].filename = res.filename;
      dialogos[i].estado = 'completado';
    } catch (e) {
      dialogos[i].estado = 'error';
      dialogos[i].error = e.message;
    }
    done++;
  }
  progressBar.style.width = '100%';
  progressText.textContent = `${total} / ${total}`;
  progressTime.textContent = `Total: ${Math.round((Date.now() - start) / 1000)}s`;
  progressWrap.classList.add('hidden');
  renderLista();
  showToast('Generación terminada.', 'success');
}

function buildEscenario() {
  syncDialogosFromDom();
  const id = slugify(nombreEscenario.value) || 'escenario';
  const escenario = {
    id,
    nombre: nombreEscenario.value.trim() || id,
    paciente: { nombre: nombreEscenario.value.trim() || 'Paciente' },
    audio_referencia: {
      path: refAudioFile ? null : undefined,
      transcripcion: refTranscripcion.value.trim(),
    },
    idioma: idioma.value,
    dialogos: dialogos.map(d => ({
      id: d.id,
      texto: d.texto,
      audio_path: d.audio_path || null,
      filename: d.filename || null,
      keywords: d.keywords || [],
    })),
    sonidos_ambiente: {},
  };
  return escenario;
}

async function guardar() {
  const nombre = nombreEscenario.value.trim();
  if (!nombre) {
    showToast('Escribe el nombre del escenario.', 'error');
    return;
  }
  syncDialogosFromDom();
  const escenario = buildEscenario();
  if (refAudioFile && escenario.id) {
    try {
      const refRes = await apiEscenarioRefAudio(refAudioFile, escenario.id);
      escenario.audio_referencia = { filename: refRes.filename, url: refRes.url, transcripcion: refTranscripcion.value.trim() };
    } catch (e) {
      showToast('Error al guardar audio de referencia: ' + e.message, 'error');
    }
  } else if (escenario.audio_referencia && escenario.audio_referencia.filename) {
    escenario.audio_referencia.transcripcion = refTranscripcion.value.trim();
  }
  for (const key of AMBIENT_IDS) {
    if (ambientBlobs[key]) {
      try {
        const res = await apiEscenarioAmbientSound(ambientBlobs[key], escenario.id, key);
        escenario.sonidos_ambiente[key] = '/api/uploads/' + res.filename;
      } catch (e) {
        showToast(`Error al guardar ${AMBIENT_LABELS[key]}: ${e.message}`, 'error');
      }
    }
  }
  try {
    await apiEscenarioSave(escenario);
    showToast('Escenario guardado.', 'success');
    listarEscenarios();
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function listarEscenarios() {
  try {
    const { escenarios } = await apiEscenariosList();
    listaEscenarios.textContent = escenarios.length ? `Guardados: ${escenarios.map(e => e.nombre).join(', ')}` : 'Ningún escenario guardado aún.';
  } catch {
    listaEscenarios.textContent = 'No se pudieron cargar los escenarios.';
  }
}

async function abrirModalCargar() {
  try {
    const { escenarios } = await apiEscenariosList();
    modalListaEscenarios.innerHTML = '';
    if (!escenarios.length) {
      modalListaEscenarios.innerHTML = '<li class="text-slate-500">No hay escenarios guardados.</li>';
    } else {
      escenarios.forEach(e => {
        const li = document.createElement('li');
        li.innerHTML = `<button type="button" class="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-600" data-id="${escapeHtml(e.id)}">${escapeHtml(e.nombre)}</button>`;
        li.querySelector('button').addEventListener('click', () => { cargarEscenario(e.id); modalCargar.classList.add('hidden'); });
        modalListaEscenarios.appendChild(li);
      });
    }
    modalCargar.classList.remove('hidden');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function cargarEscenario(id) {
  try {
    const data = await apiEscenarioGet(id);
    nombreEscenario.value = data.nombre || '';
    idioma.value = data.idioma || 'Spanish';
    refTranscripcion.value = (data.audio_referencia && data.audio_referencia.transcripcion) || '';
    refAudioFile = null;
    if (data.audio_referencia && data.audio_referencia.filename) {
      try {
        const r = await fetch(`${API_BASE}/api/uploads/${data.audio_referencia.filename}`);
        if (r.ok) {
          const blob = await r.blob();
          refAudioFile = new File([blob], data.audio_referencia.filename, { type: blob.type || 'audio/wav' });
          refAudioLabel.textContent = 'Referencia cargada desde escenario';
          refAudioObjectUrl = URL.createObjectURL(refAudioFile);
          refAudioPreview.src = refAudioObjectUrl;
          refAudioPreviewWrap.classList.remove('hidden');
        }
      } catch (_) {
        refAudioLabel.textContent = 'Sube de nuevo el audio de referencia para generar más audios';
      }
    } else {
      refAudioLabel.textContent = 'Arrastra un audio o haz clic para seleccionar';
      refAudioPreviewWrap.classList.add('hidden');
    }
    dialogos = (data.dialogos || []).map(d => ({
      id: d.id,
      texto: d.texto,
      keywords: d.keywords || [],
      estado: d.audio_path ? 'completado' : 'pendiente',
      audio_path: d.audio_path || null,
      filename: d.filename || null,
    }));
    if (dialogos.length < MIN_DIALOGOS) {
      dialogos = [...dialogos, ...DEFAULT_DIALOGOS.slice(dialogos.length, MIN_DIALOGOS).map(d => ({ ...d, estado: 'pendiente', audio_path: null }))];
    }
    if (data.sonidos_ambiente) {
      AMBIENT_IDS.forEach(k => {
        ambientBlobs[k] = null;
        AMBIENT_STATUS[k].textContent = data.sonidos_ambiente[k] ? 'Guardado en escenario' : '';
      });
    }
    renderLista();
    showToast('Escenario cargado.', 'success');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

function startAmbientRecording(type) {
  const btn = type === 'respiracion_profunda' ? btnAmbientProfunda : type === 'respiracion_agitada' ? btnAmbientAgitada : btnAmbientCarraspeo;
  const statusEl = AMBIENT_STATUS[type];
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    return;
  }
  navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
    mediaRecorder = new MediaRecorder(stream);
    const chunks = [];
    mediaRecorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mediaRecorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: 'audio/webm' });
      ambientBlobs[type] = new File([blob], `${type}.webm`, { type: 'audio/webm' });
      statusEl.textContent = 'Grabado (se guardará con el escenario)';
      btn.textContent = '🎤 Grabar de nuevo';
    };
    mediaRecorder.start();
    statusEl.textContent = 'Grabando... (pulsa de nuevo para parar)';
    btn.textContent = '⏹ Parar';
  }).catch(() => showToast('Necesitas permitir el uso del micrófono.', 'error'));
}

function setupAmbientButtons() {
  btnAmbientProfunda.addEventListener('click', () => startAmbientRecording('respiracion_profunda'));
  btnAmbientAgitada.addEventListener('click', () => startAmbientRecording('respiracion_agitada'));
  btnAmbientCarraspeo.addEventListener('click', () => startAmbientRecording('carraspeo'));
}

// Inicializar diálogos por defecto
dialogos = DEFAULT_DIALOGOS.map(d => ({ ...d, estado: 'pendiente', audio_path: null }));
renderLista();

// Ref audio
dropZone.addEventListener('click', () => refAudio.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('border-cyan-500'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('border-cyan-500'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('border-cyan-500');
  if (e.dataTransfer.files.length) refAudio.files = e.dataTransfer.files;
  refAudio.dispatchEvent(new Event('change'));
});
refAudio.addEventListener('change', () => {
  if (refAudioObjectUrl) URL.revokeObjectURL(refAudioObjectUrl);
  refAudioObjectUrl = null;
  if (refAudio.files.length) {
    refAudioFile = refAudio.files[0];
    refAudioLabel.textContent = refAudioFile.name;
    refAudioObjectUrl = URL.createObjectURL(refAudioFile);
    refAudioPreview.src = refAudioObjectUrl;
    refAudioPreviewWrap.classList.remove('hidden');
  } else {
    refAudioFile = null;
    refAudioLabel.textContent = 'Arrastra un audio o haz clic para seleccionar';
    refAudioPreviewWrap.classList.add('hidden');
  }
});

btnAddDialogo.addEventListener('click', addDialogo);
btnGenerarTodos.addEventListener('click', generarTodos);
btnGuardar.addEventListener('click', guardar);
btnCargar.addEventListener('click', abrirModalCargar);
modalCerrar.addEventListener('click', () => modalCargar.classList.add('hidden'));

// Cargar idiomas del API
apiLanguages().then(({ languages }) => {
  if (languages && languages.length) {
    idioma.innerHTML = languages.map(l => `<option value="${l}">${l}</option>`).join('');
    idioma.value = 'Spanish';
  }
}).catch(() => {});

listarEscenarios();
setupAmbientButtons();
