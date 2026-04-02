import json
import os
import sys
import uuid
import traceback
from pathlib import Path

# Modo edge (p. ej. Raspberry sin TTS): no importa PyTorch al arrancar.
#   export QWEN_TTS_LITE=1
_LITE = os.environ.get("QWEN_TTS_LITE", "").strip().lower() in ("1", "true", "yes", "on")
if not _LITE:
    try:
        import torch

        TORCH_AVAILABLE = True
    except ImportError:
        TORCH_AVAILABLE = False
        torch = None  # type: ignore[assignment, misc]
else:
    TORCH_AVAILABLE = False
    torch = None  # type: ignore[assignment, misc]
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, Body
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.middleware.cors import CORSMiddleware
import gc

# Archivo de log de errores (para ver fallos aunque se cierre la consola)
LOG_DIR = Path(__file__).parent
ERROR_LOG = LOG_DIR / "error.log"


def log_error(msg: str, exc: BaseException | None = None):
    """Escribe error en stderr y en error.log."""
    lines = [msg]
    if exc:
        lines.append("".join(traceback.format_exception(type(exc), exc, exc.__traceback__)))
    text = "\n".join(lines)
    print(text, file=sys.stderr, flush=True)
    try:
        with open(ERROR_LOG, "a", encoding="utf-8") as f:
            f.write(text)
            f.write("\n---\n")
    except Exception:
        pass

if TORCH_AVAILABLE:
    # Configuracion CUDA para GPUs con memoria limitada (8GB)
    os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

app = FastAPI(title="Qwen Voice Clone", description="Aplicacion para clonar voz usando Qwen3-TTS")


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Captura excepciones no manejadas, las registra en error.log y devuelve 500."""
    if isinstance(exc, HTTPException):
        raise exc
    log_error(f"Excepcion no manejada en {request.method} {request.url}", exc)
    return HTMLResponse(
        content=f"<h1>Error interno</h1><pre>{traceback.format_exc()}</pre>",
        status_code=500,
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directorios
BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "modelo"
OUTPUT_DIR = BASE_DIR / "outputs"
UPLOAD_DIR = BASE_DIR / "uploads"
ESCENARIOS_DIR = BASE_DIR / "escenarios"

OUTPUT_DIR.mkdir(exist_ok=True)
UPLOAD_DIR.mkdir(exist_ok=True)
ESCENARIOS_DIR.mkdir(exist_ok=True)

# Variables globales
model = None
current_device = None

SUPPORTED_LANGUAGES = [
    "Spanish", "English", "Chinese", "Japanese", "Korean",
    "German", "French", "Russian", "Portuguese", "Italian"
]


def get_gpu_info():
    """Obtiene informacion detallada de la GPU"""
    if not TORCH_AVAILABLE or not torch.cuda.is_available():
        return None

    gpu_info = {
        "name": torch.cuda.get_device_name(0),
        "total_memory_gb": torch.cuda.get_device_properties(0).total_memory / (1024**3),
        "compute_capability": f"{torch.cuda.get_device_properties(0).major}.{torch.cuda.get_device_properties(0).minor}",
    }

    # Memoria disponible actual
    if torch.cuda.is_available():
        gpu_info["free_memory_gb"] = (torch.cuda.get_device_properties(0).total_memory - torch.cuda.memory_allocated(0)) / (1024**3)
        gpu_info["used_memory_gb"] = torch.cuda.memory_allocated(0) / (1024**3)

    return gpu_info


def clear_gpu_memory():
    """Limpia la memoria de la GPU"""
    if TORCH_AVAILABLE and torch.cuda.is_available():
        torch.cuda.empty_cache()
        gc.collect()


def get_model(force_cpu=False):
    """
    Carga el modelo de forma lazy.

    Args:
        force_cpu: Si es True, fuerza el uso de CPU aunque haya GPU disponible
    """
    global model, current_device

    if not TORCH_AVAILABLE:
        raise RuntimeError("PyTorch no esta disponible (modo QWEN_TTS_LITE o import fallido).")

    if model is None:
        from qwen_tts import Qwen3TTSModel

        # Determinar dispositivo
        use_gpu = torch.cuda.is_available() and not force_cpu

        if use_gpu:
            gpu_info = get_gpu_info()
            print("=" * 50)
            print(f"GPU detectada: {gpu_info['name']}")
            print(f"VRAM total: {gpu_info['total_memory_gb']:.1f} GB")
            print(f"Compute capability: {gpu_info['compute_capability']}")
            print("=" * 50)

            # Limpiar memoria antes de cargar
            clear_gpu_memory()

            device = "cuda:0"
            # float16 es mas compatible que bfloat16 en RTX series
            dtype = torch.float16

            model_kwargs = {
                "device_map": device,
                "torch_dtype": dtype,
            }

            # Intentar usar Flash Attention 2 (mas eficiente en memoria)
            try:
                import flash_attn
                model_kwargs["attn_implementation"] = "flash_attention_2"
                print("Flash Attention 2: Habilitado")
            except ImportError:
                print("Flash Attention 2: No disponible (opcional)")
                # Usar SDPA como alternativa eficiente
                model_kwargs["attn_implementation"] = "sdpa"
                print("Usando SDPA (Scaled Dot Product Attention)")
        else:
            print("=" * 50)
            print("Usando CPU (sin GPU detectada o modo forzado)")
            print("NOTA: La generacion sera mas lenta en CPU")
            print("=" * 50)

            device = "cpu"
            dtype = torch.float32

            model_kwargs = {
                "device_map": device,
                "torch_dtype": dtype,
            }

        print(f"\nCargando modelo Qwen3-TTS desde: {MODEL_PATH}")
        print("Esto puede tomar 1-2 minutos la primera vez...")

        try:
            model = Qwen3TTSModel.from_pretrained(
                str(MODEL_PATH),
                **model_kwargs
            )
            current_device = device

            if use_gpu:
                gpu_info = get_gpu_info()
                print(f"\nModelo cargado en GPU")
                print(f"VRAM utilizada: {gpu_info['used_memory_gb']:.2f} GB")
                print(f"VRAM libre: {gpu_info['free_memory_gb']:.2f} GB")
            else:
                print(f"\nModelo cargado en CPU")

        except torch.cuda.OutOfMemoryError:
            print("\nERROR: Memoria GPU insuficiente")
            print("Intentando cargar en CPU...")
            clear_gpu_memory()

            # Fallback a CPU
            model = Qwen3TTSModel.from_pretrained(
                str(MODEL_PATH),
                device_map="cpu",
                torch_dtype=torch.float32,
            )
            current_device = "cpu"
            print("Modelo cargado en CPU (fallback)")

    return model


@app.get("/", response_class=HTMLResponse)
async def home():
    """Sirve la pagina principal"""
    html_path = BASE_DIR / "index.html"
    return html_path.read_text(encoding="utf-8")


@app.get("/generador", response_class=HTMLResponse)
async def generador():
    """Simulacion clinica - Modulo 1: Generador de audios"""
    p = BASE_DIR / "generador.html"
    if not p.exists():
        raise HTTPException(status_code=404, detail="generador.html no encontrado")
    return HTMLResponse(content=p.read_text(encoding="utf-8"))


@app.get("/simulador", response_class=HTMLResponse)
async def simulador():
    """Simulacion clinica - Modulo 2: Simulador de conversacion"""
    p = BASE_DIR / "simulador.html"
    if not p.exists():
        raise HTTPException(status_code=404, detail="simulador.html no encontrado")
    return HTMLResponse(content=p.read_text(encoding="utf-8"))


@app.get("/clone", response_class=HTMLResponse)
async def clone_tool():
    """Herramienta simple de clonado de voz (original)"""
    p = BASE_DIR / "clone.html"
    if p.exists():
        return HTMLResponse(content=p.read_text(encoding="utf-8"))
    # Fallback a index si no existe clone.html
    return HTMLResponse(content=(BASE_DIR / "index.html").read_text(encoding="utf-8"))


@app.get("/api/languages")
async def get_languages():
    """Retorna los idiomas soportados"""
    return {"languages": SUPPORTED_LANGUAGES}


@app.get("/api/status")
async def get_status():
    """Verifica el estado del servidor con info detallada"""
    cuda_ok = bool(TORCH_AVAILABLE and torch.cuda.is_available())
    status = {
        "status": "online",
        "tts_available": TORCH_AVAILABLE,
        "lite_mode": _LITE,
        "model_loaded": model is not None,
        "cuda_available": cuda_ok,
        "current_device": current_device or ("cuda" if cuda_ok else "cpu"),
    }

    if cuda_ok:
        gpu_info = get_gpu_info()
        status["gpu"] = {
            "name": gpu_info["name"],
            "total_memory_gb": round(gpu_info["total_memory_gb"], 2),
            "used_memory_gb": round(gpu_info.get("used_memory_gb", 0), 2),
            "free_memory_gb": round(gpu_info.get("free_memory_gb", gpu_info["total_memory_gb"]), 2),
        }

    return status


@app.post("/api/clone")
async def clone_voice(
    ref_audio: UploadFile = File(..., description="Audio de referencia (WAV, MP3)"),
    ref_text: str = Form(..., description="Transcripcion del audio de referencia"),
    target_text: str = Form(..., description="Texto a sintetizar con la voz clonada"),
    language: str = Form("Spanish", description="Idioma del texto a sintetizar")
):
    """
    Clona una voz a partir de un audio de referencia.

    - ref_audio: Archivo de audio con la voz a clonar (3+ segundos recomendado)
    - ref_text: Transcripcion exacta de lo que se dice en el audio de referencia
    - target_text: Texto que quieres que diga la voz clonada
    - language: Idioma del texto objetivo
    """

    if not TORCH_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="Generacion de voz no disponible (servidor en modo ligero sin PyTorch).",
        )

    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Idioma no soportado. Usa uno de: {SUPPORTED_LANGUAGES}"
        )

    import soundfile as sf

    # Guardar archivo de audio temporalmente
    audio_id = str(uuid.uuid4())
    audio_ext = Path(ref_audio.filename).suffix or ".wav"
    temp_audio_path = UPLOAD_DIR / f"{audio_id}{audio_ext}"

    try:
        # Guardar audio subido
        with open(temp_audio_path, "wb") as f:
            content = await ref_audio.read()
            f.write(content)

        # Cargar modelo
        tts_model = get_model()

        print(f"\nGenerando voz clonada...")
        print(f"Texto: '{target_text[:80]}{'...' if len(target_text) > 80 else ''}'")
        print(f"Idioma: {language}")

        # Generar con manejo de memoria
        try:
            with torch.inference_mode():
                wavs, sr = tts_model.generate_voice_clone(
                    text=target_text,
                    language=language,
                    ref_audio=str(temp_audio_path),
                    ref_text=ref_text,
                )
        except torch.cuda.OutOfMemoryError:
            print("Memoria GPU insuficiente durante generacion, limpiando cache...")
            clear_gpu_memory()

            # Reintentar con texto mas corto si es muy largo
            with torch.inference_mode():
                wavs, sr = tts_model.generate_voice_clone(
                    text=target_text,
                    language=language,
                    ref_audio=str(temp_audio_path),
                    ref_text=ref_text,
                )

        # Guardar resultado
        output_filename = f"cloned_{audio_id}.wav"
        output_path = OUTPUT_DIR / output_filename
        sf.write(str(output_path), wavs[0], sr)

        # Limpiar memoria despues de generar
        clear_gpu_memory()

        print(f"Audio generado exitosamente: {output_filename}")

        if torch.cuda.is_available():
            gpu_info = get_gpu_info()
            print(f"VRAM libre despues de generar: {gpu_info['free_memory_gb']:.2f} GB")

        return {
            "success": True,
            "message": "Voz clonada exitosamente",
            "audio_url": f"/api/audio/{output_filename}",
            "filename": output_filename
        }

    except Exception as e:
        if TORCH_AVAILABLE and isinstance(e, torch.cuda.OutOfMemoryError):
            clear_gpu_memory()
            raise HTTPException(
                status_code=500,
                detail="Memoria GPU insuficiente. Intenta con un texto mas corto o reinicia el servidor.",
            ) from e
        clear_gpu_memory()
        log_error("Error en /api/clone al generar voz", e)
        raise HTTPException(status_code=500, detail=f"Error al procesar: {str(e)}")

    finally:
        # Limpiar archivo temporal
        if temp_audio_path.exists():
            temp_audio_path.unlink()


@app.get("/api/audio/{filename}")
async def get_audio(filename: str):
    """Descarga un archivo de audio generado"""
    audio_path = OUTPUT_DIR / filename

    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="Audio no encontrado")

    return FileResponse(
        path=str(audio_path),
        media_type="audio/wav",
        filename=filename
    )


@app.get("/api/uploads/{filename}")
async def get_upload(filename: str):
    """Sirve un archivo subido (ej. audio de referencia o sonidos ambientales)"""
    if ".." in filename or "/" in filename:
        raise HTTPException(status_code=400, detail="Nombre de archivo no permitido")
    path = UPLOAD_DIR / filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Archivo no encontrado")
    ext = path.suffix.lower()
    media = "audio/wav" if ext == ".wav" else "audio/webm" if ext == ".webm" else "audio/mpeg" if ext == ".mp3" else "audio/ogg" if ext == ".ogg" else "audio/wav"
    return FileResponse(path=str(path), media_type=media, filename=filename)


@app.post("/api/escenarios/ref-audio")
async def save_escenario_ref_audio(
    file: UploadFile = File(...),
    scenario_id: str = Form(...),
):
    """Guarda el audio de referencia de un escenario para poder cargarlo despues."""
    import re
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", scenario_id)[:80]
    ext = Path(file.filename or "").suffix or ".wav"
    if ext.lower() not in (".wav", ".mp3", ".ogg", ".m4a"):
        ext = ".wav"
    filename = f"ref_{safe_id}{ext}"
    path = UPLOAD_DIR / filename
    content = await file.read()
    path.write_bytes(content)
    return {"filename": filename, "url": f"/api/uploads/{filename}"}


@app.post("/api/escenarios/ambient-sound")
async def save_escenario_ambient_sound(
    file: UploadFile = File(...),
    scenario_id: str = Form(...),
    sound_type: str = Form(...),
):
    """Guarda un sonido ambiental (respiración, carraspeo) para el escenario."""
    import re
    if sound_type not in ("respiracion_profunda", "respiracion_agitada", "carraspeo"):
        raise HTTPException(status_code=400, detail="sound_type debe ser respiracion_profunda, respiracion_agitada o carraspeo")
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", scenario_id)[:80]
    ext = (Path(file.filename or "").suffix or ".webm").lower()
    if ext not in (".wav", ".webm", ".ogg", ".mp3", ".m4a"):
        ext = ".webm"
    filename = f"ambient_{safe_id}_{sound_type}{ext}"
    path = UPLOAD_DIR / filename
    content = await file.read()
    path.write_bytes(content)
    return {"filename": filename, "url": f"/api/uploads/{filename}"}


@app.get("/api/escenarios")
async def list_escenarios():
    """Lista los IDs y nombres de escenarios guardados"""
    out = []
    for f in ESCENARIOS_DIR.glob("*.json"):
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
            out.append({
                "id": data.get("id", f.stem),
                "nombre": data.get("nombre", f.stem),
                "paciente": data.get("paciente", {}),
            })
        except Exception:
            out.append({"id": f.stem, "nombre": f.stem, "paciente": {}})
    return {"escenarios": out}


@app.get("/api/escenarios/{escenario_id}")
async def get_escenario(escenario_id: str):
    """Devuelve un escenario guardado por ID"""
    import re
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", escenario_id)[:80]
    path = ESCENARIOS_DIR / f"{safe_id}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Escenario no encontrado")
    data = json.loads(path.read_text(encoding="utf-8"))
    return data


@app.post("/api/escenarios")
async def save_escenario(escenario: dict = Body(...)):
    """Guarda un escenario (JSON) en disco"""
    import re
    eid = escenario.get("id") or "escenario"
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", str(eid))[:80]
    path = ESCENARIOS_DIR / f"{safe_id}.json"
    path.write_text(json.dumps(escenario, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"id": safe_id, "saved": True}


# Archivos estaticos (CSS, JS)
static_dir = BASE_DIR / "static"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


@app.post("/api/load-model")
async def load_model_endpoint():
    """Pre-carga el modelo en memoria"""
    if not TORCH_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="Modelo TTS no disponible (servidor en modo ligero sin PyTorch).",
        )
    try:
        get_model()
        return {
            "success": True,
            "message": "Modelo cargado correctamente",
            "device": current_device
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al cargar modelo: {str(e)}")


@app.post("/api/clear-memory")
async def clear_memory():
    """Limpia la cache de memoria GPU"""
    clear_gpu_memory()

    result = {"success": True, "message": "Memoria limpiada"}

    if TORCH_AVAILABLE and torch.cuda.is_available():
        gpu_info = get_gpu_info()
        result["free_memory_gb"] = round(gpu_info["free_memory_gb"], 2)

    return result


if __name__ == "__main__":
    import uvicorn

    print("=" * 60)
    print("       Qwen Voice Clone - Servidor Web")
    print("=" * 60)
    print()
    print(f"  Si la consola se cierra al generar, revisa: {ERROR_LOG}")
    print()

    # Info del sistema
    print("CONFIGURACION DEL SISTEMA:")
    print("-" * 40)

    if not TORCH_AVAILABLE:
        print("  PyTorch: no cargado (QWEN_TTS_LITE o no instalado)")
        print("  Servidor: solo interfaz web, escenarios y audios pregenerados")
    elif torch.cuda.is_available():
        gpu_info = get_gpu_info()
        print(f"  GPU: {gpu_info['name']}")
        print(f"  VRAM: {gpu_info['total_memory_gb']:.1f} GB")
        print(f"  CUDA: {torch.version.cuda}")
        print(f"  PyTorch: {torch.__version__}")
    else:
        print("  GPU: No detectada")
        print("  Modo: CPU")
        print(f"  PyTorch: {torch.__version__}")

    print()
    print(f"  Modelo: {MODEL_PATH}")
    print()
    print("-" * 40)
    print("  Servidor: http://localhost:8000")
    print("  API Docs: http://localhost:8000/docs")
    print("-" * 40)
    print()

    try:
        uvicorn.run(app, host="0.0.0.0", port=8000)
    except Exception as e:
        log_error("Error al iniciar o durante la ejecucion del servidor", e)
        sys.exit(1)
