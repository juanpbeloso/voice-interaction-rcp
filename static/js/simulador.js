/**
 * Módulo 2: Simulador de conversación médico-paciente
 */
import {
  apiEscenariosList,
  apiEscenarioGet,
  showToast,
} from '/static/js/utils.js';

const API_BASE = '';
let escenarioActual = null;
const historial = [];
let recognition = null;

const $ = (id) => document.getElementById(id);
const selectorEscenario = $('selectorEscenario');
const infoPaciente = $('infoPaciente');
const chatMensajes = $('chatMensajes');
const pacienteHablando = $('pacienteHablando');
const btnGrabar = $('btnGrabar');
const inputTexto = $('inputTexto');
const btnEnviar = $('btnEnviar');
const btnReiniciar = $('btnReiniciar');
const btnExportar = $('btnExportar');
const estadoEscucha = $('estadoEscucha');

/** Escucha continua: el reconocedor se reinicia solo hasta que el usuario detiene. */
let escuchaContinua = false;

/** El usuario tenía el mic activo; tras el audio del paciente se reanuda solo. */
let resumeAfterPatient = false;

/** Mientras suena el paciente (o sonido ambiental previo), no se reactiva el mic manualmente. */
let pacienteReproduciendo = false;

function escapeHtml(s) {
  if (s == null) return '';
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function buscarRespuesta(textoEnfermero) {
  if (!escenarioActual || !escenarioActual.dialogos || !escenarioActual.dialogos.length) return null;
  const texto = textoEnfermero.toLowerCase().trim();
  let best = null;
  let bestScore = 0;
  for (const d of escenarioActual.dialogos) {
    const keywords = (d.keywords || []).map(k => k.toLowerCase());
    let score = 0;
    for (const k of keywords) {
      if (texto.includes(k)) score += k.length;
    }
    if (score > bestScore && d.audio_path) {
      bestScore = score;
      best = d;
    }
  }
  if (best) return best;
  return escenarioActual.dialogos.find(d => d.audio_path) || null;
}

function getAbsoluteAudioUrl(path) {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return path.startsWith('/') ? window.location.origin + path : window.location.origin + '/' + path;
}

function appendMensaje(rol, texto, audioUrl = null) {
  const div = document.createElement('div');
  div.className = `flex ${rol === 'enfermero' ? 'justify-end' : 'justify-start'}`;
  const bubble = document.createElement('div');
  bubble.className = `max-w-[85%] px-4 py-2 rounded-2xl ${rol === 'enfermero' ? 'bg-cyan-600/80 rounded-br-md' : 'bg-slate-600 rounded-bl-md'}`;
  bubble.innerHTML = `<p class="text-sm">${escapeHtml(texto)}</p>`;
  if (audioUrl && rol === 'paciente') {
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.className = 'mt-2 w-full max-w-xs';
    audio.src = getAbsoluteAudioUrl(audioUrl);
    audio.addEventListener('play', () => pacienteHablando.classList.remove('hidden'));
    audio.addEventListener('pause', () => pacienteHablando.classList.add('hidden'));
    bubble.appendChild(audio);
    div.appendChild(bubble);
    chatMensajes.appendChild(div);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
    historial.push({ rol, texto, audioUrl });
    // Reproducción automática: a veces un sonido ambiental primero (25%), luego la respuesta
    playPatientAudioWithAmbient(audio, escenarioActual?.sonidos_ambiente);
  } else {
    div.appendChild(bubble);
    chatMensajes.appendChild(div);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
    historial.push({ rol, texto, audioUrl });
  }
}

function pauseMicForPatient() {
  if (!escuchaContinua) {
    resumeAfterPatient = false;
    return;
  }
  resumeAfterPatient = true;
  escuchaContinua = false;
  try {
    recognition.stop();
  } catch (e) {
    /* noop */
  }
}

function resumeListeningAfterPatient() {
  if (!resumeAfterPatient) return;
  resumeAfterPatient = false;
  if (!escenarioActual || !recognition) return;
  iniciarEscuchaContinua();
}

function playPatientAudioWithAmbient(mainAudio, sonidosAmbiente) {
  pauseMicForPatient();
  pacienteReproduciendo = true;
  if (btnGrabar) btnGrabar.disabled = true;

  const finalizePaciente = () => {
    pacienteReproduciendo = false;
    if (btnGrabar) btnGrabar.disabled = false;
    pacienteHablando.classList.add('hidden');
    resumeListeningAfterPatient();
  };

  mainAudio.addEventListener('ended', finalizePaciente, { once: true });
  mainAudio.addEventListener('error', finalizePaciente, { once: true });

  const ambientKeys = sonidosAmbiente && typeof sonidosAmbiente === 'object'
    ? Object.entries(sonidosAmbiente).filter(([, url]) => url).map(([k, url]) => ({ key: k, url }))
    : [];
  const playMain = () => {
    pacienteHablando.classList.remove('hidden');
    mainAudio.play().catch(() => {
      finalizePaciente();
    });
  };
  if (ambientKeys.length > 0 && Math.random() < 0.25) {
    const { url } = ambientKeys[Math.floor(Math.random() * ambientKeys.length)];
    const ambient = new Audio(getAbsoluteAudioUrl(url));
    ambient.addEventListener('ended', playMain);
    ambient.addEventListener('error', playMain);
    pacienteHablando.classList.remove('hidden');
    ambient.play().catch(playMain);
  } else {
    playMain();
  }
}

function enviarMensaje(texto) {
  if (!texto || !texto.trim()) return;
  if (!escenarioActual) {
    showToast('Selecciona un escenario primero.', 'error');
    return;
  }
  appendMensaje('enfermero', texto.trim());
  const respuesta = buscarRespuesta(texto.trim());
  if (respuesta) {
    appendMensaje('paciente', respuesta.texto, respuesta.audio_path);
  } else {
    appendMensaje('paciente', '(No hay respuesta pregenerada para esto. Prueba con palabras como: dolor, intensidad, síntomas.)', null);
  }
  inputTexto.value = '';
}

function reiniciar() {
  resumeAfterPatient = false;
  pacienteReproduciendo = false;
  if (btnGrabar) btnGrabar.disabled = false;
  chatMensajes.innerHTML = '';
  historial.length = 0;
  showToast('Conversación reiniciada.', 'info');
}

function exportarTranscript() {
  if (!historial.length) {
    showToast('No hay mensajes para exportar.', 'info');
    return;
  }
  const lines = historial.map(h => `[${h.rol.toUpperCase()}] ${h.texto}`);
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `transcript_${escenarioActual ? escenarioActual.id : 'chat'}_${Date.now()}.txt`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Transcript exportado.', 'success');
}

async function cargarEscenarios() {
  try {
    const { escenarios } = await apiEscenariosList();
    selectorEscenario.innerHTML = '<option value="">-- Selecciona un escenario --</option>' +
      escenarios.map(e => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.nombre)}</option>`).join('');
  } catch (e) {
    selectorEscenario.innerHTML = '<option value="">Error al cargar escenarios</option>';
  }
}

async function onCambioEscenario() {
  detenerEscuchaContinua();
  const id = selectorEscenario.value;
  if (!id) {
    escenarioActual = null;
    infoPaciente.classList.add('hidden');
    ocultarEstadoEscucha();
    return;
  }
  try {
    escenarioActual = await apiEscenarioGet(id);
    infoPaciente.textContent = escenarioActual.paciente && escenarioActual.paciente.nombre
      ? `Paciente: ${escenarioActual.paciente.nombre}` : `Escenario: ${escenarioActual.nombre}`;
    infoPaciente.classList.remove('hidden');
    reiniciar();
    iniciarEscuchaContinua();
  } catch (e) {
    showToast(e.message, 'error');
  }
}

function ocultarEstadoEscucha() {
  if (estadoEscucha) {
    estadoEscucha.hidden = true;
    estadoEscucha.textContent = '';
  }
}

function actualizarEstadoEscuchaUI() {
  if (!estadoEscucha || !escenarioActual) {
    ocultarEstadoEscucha();
    return;
  }
  estadoEscucha.hidden = false;
  if (!recognition) {
    estadoEscucha.textContent = 'Reconocimiento de voz no disponible en este navegador.';
    estadoEscucha.className = 'px-4 pb-3 text-xs text-amber-400/90 border-t border-slate-600/50 pt-2';
    return;
  }
  estadoEscucha.className = 'px-4 pb-3 text-xs text-slate-500 border-t border-slate-600/50 pt-2';
  if (escuchaContinua) {
    estadoEscucha.textContent = 'Escucha activa: al terminar el audio del paciente se reactiva sola para tu siguiente turno. Pulsa el micrófono rojo para pausar.';
    estadoEscucha.classList.remove('text-slate-500');
    estadoEscucha.classList.add('text-emerald-400/90');
  } else {
    estadoEscucha.textContent = 'Micrófono en pausa. Pulsa el micrófono para volver a escuchar.';
    estadoEscucha.classList.remove('text-emerald-400/90');
    estadoEscucha.classList.add('text-slate-500');
  }
}

function updateMicUI(activo) {
  if (!btnGrabar) return;
  if (activo) {
    btnGrabar.classList.add('bg-red-600');
    btnGrabar.classList.remove('bg-slate-600');
    btnGrabar.title = 'Detener escucha continua';
    btnGrabar.setAttribute('aria-label', 'Detener escucha continua');
  } else {
    btnGrabar.classList.remove('bg-red-600');
    btnGrabar.classList.add('bg-slate-600');
    btnGrabar.title = 'Iniciar escucha continua';
    btnGrabar.setAttribute('aria-label', 'Iniciar escucha continua');
  }
  actualizarEstadoEscuchaUI();
}

function iniciarEscuchaContinua() {
  if (!recognition || !escenarioActual) return;
  escuchaContinua = true;
  updateMicUI(true);
  try {
    recognition.start();
  } catch (e) {
    escuchaContinua = false;
    updateMicUI(false);
    showToast('No se pudo iniciar el micrófono. Pulsa el botón del micrófono tras permitir el acceso.', 'error');
  }
}

function detenerEscuchaContinua() {
  resumeAfterPatient = false;
  escuchaContinua = false;
  if (recognition) {
    try {
      recognition.stop();
    } catch (e) {
      /* ya detenido */
    }
  }
  updateMicUI(false);
}

function initSpeech() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    btnGrabar.title = 'Reconocimiento de voz no disponible en este navegador';
    btnGrabar.disabled = true;
    return;
  }
  recognition = new SpeechRecognition();
  recognition.lang = 'es-ES';
  recognition.continuous = true;
  recognition.interimResults = false;

  recognition.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) {
        const t = e.results[i][0].transcript.trim();
        if (t) enviarMensaje(t);
      }
    }
  };

  recognition.onerror = (ev) => {
    if (ev.error === 'aborted') return;
    if (ev.error === 'no-speech') return;
    if (ev.error === 'not-allowed') {
      showToast('Permiso de micrófono denegado.', 'error');
      detenerEscuchaContinua();
      return;
    }
    showToast(`Reconocimiento: ${ev.error}`, 'error');
  };

  recognition.onend = () => {
    if (escuchaContinua) {
      try {
        recognition.start();
      } catch (e) {
        escuchaContinua = false;
        updateMicUI(false);
      }
    } else {
      updateMicUI(false);
    }
  };
}

btnGrabar.addEventListener('click', () => {
  if (!recognition) return;
  if (pacienteReproduciendo) {
    resumeAfterPatient = false;
    showToast('Espera a que termine el audio del paciente.', 'info');
    return;
  }
  if (escuchaContinua) {
    detenerEscuchaContinua();
  } else if (escenarioActual) {
    iniciarEscuchaContinua();
  } else {
    showToast('Selecciona un escenario primero.', 'error');
  }
});

window.addEventListener('beforeunload', () => {
  escuchaContinua = false;
  if (recognition) {
    try {
      recognition.stop();
    } catch (e) {
      /* noop */
    }
  }
});

btnEnviar.addEventListener('click', () => enviarMensaje(inputTexto.value));
inputTexto.addEventListener('keydown', (e) => { if (e.key === 'Enter') enviarMensaje(inputTexto.value); });
btnReiniciar.addEventListener('click', reiniciar);
btnExportar.addEventListener('click', exportarTranscript);
selectorEscenario.addEventListener('change', onCambioEscenario);

cargarEscenarios();
initSpeech();
