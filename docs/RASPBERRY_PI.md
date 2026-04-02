# Guía de migración a Raspberry Pi 5 (modo ligero)

Esta guía explica cómo desplegar la aplicación en una **Raspberry Pi 5** para usar la **interfaz web**, los **escenarios** y los **audios ya generados**, **sin** instalar PyTorch ni el modelo pesado en la Pi.

La **generación de voz** (Módulo 1, `/api/clone`) debe hacerse en un **PC con GPU** (o al menos con el entorno completo), siguiendo **[INSTALACION.md](./INSTALACION.md)**. Luego copias los archivos necesarios a la Pi.

---

## 1. Qué funcionará igual y qué no

| Funcionalidad | En la Pi (`QWEN_TTS_LITE=1`) |
|---------------|------------------------------|
| Inicio, **Módulo 2 Simulador**, escenarios JSON | Sí |
| Reproducir audios del paciente ya en `outputs/` | Sí |
| **Módulo 1 Generador** y clonado `/api/clone` | **No** (sin PyTorch; respuesta 503) |
| Reconocimiento de voz en el simulador | Sí en el **navegador** del móvil/PC (no en la Pi) |

La experiencia de **simulación** puede ser **idéntica** a la del PC si copias `escenarios/`, `outputs/` y `uploads/` coherentes con esos JSON.

---

## 2. Requisitos de la Raspberry Pi 5

- **Raspberry Pi OS (64-bit)** (recomendado, basado en Debian Bookworm o posterior).
- **Python 3.10+**.
- **4 GB RAM** mínimo para el servidor web; **8 GB** más cómodo si hay otros servicios.
- Red local: la Pi y quien abre el navegador deben poder verse (misma WiFi/LAN).

---

## 3. Flujo de trabajo recomendado

1. En el **PC con TTS**: crea y guarda escenarios con **[INSTALACION.md](./INSTALACION.md)** (grabar referencia, generar diálogos, guardar).
2. **Copia** a la Pi las carpetas y archivos del apartado 4.
3. En la Pi: instala solo **`requirements-lite.txt`**, variable **`QWEN_TTS_LITE=1`**, ejecuta **`app.py`**.

Así la Pi solo **sirve** la aplicación; no entrena ni clona voz.

---

## 4. Qué archivos copiar desde el PC a la Pi

Desde la raíz del proyecto en el PC, copia como mínimo:

| Ruta | Motivo |
|------|--------|
| `app.py` | Servidor |
| `index.html`, `simulador.html`, `generador.html`, `clone.html` | Páginas (el generador no generará audio en la Pi, pero puede abrirse vacío) |
| `static/` | CSS y JS |
| `escenarios/*.json` | Definición de casos |
| `outputs/` | WAV generados referenciados en los JSON (`/api/audio/...`) |
| `uploads/` | Audios de referencia y ambientales si el JSON apunta a `/api/uploads/...` |
| `requirements-lite.txt` | Dependencias mínimas |

**No** copies:

- `venv/` (hay que crear uno nuevo en la Pi, arquitectura ARM distinta).
- `modelo/` (no hace falta en modo ligero; ahorra mucho espacio).

Opcional: `error.log` no hace falta copiar.

---

## 5. Preparar la Raspberry Pi (sistema)

Conéctate por SSH o abre una terminal en la Pi:

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip
```

Si vas a usar `git clone` en la Pi:

```bash
sudo apt install -y git
```

---

## 6. Copiar el proyecto a la Pi

Ejemplos (ajusta usuario, IP y rutas):

**Desde tu PC (Linux/WSL/macOS):**

```bash
scp -r /ruta/qwen-tts-v2 pi@192.168.1.XXX:/home/pi/
```

O comprime el proyecto en zip en el PC, pásalo por USB y descomprime en `/home/pi/qwen-tts-v2`.

---

## 7. Entorno virtual e instalación ligera

```bash
cd ~/qwen-tts-v2
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements-lite.txt
```

`requirements-lite.txt` solo instala **FastAPI**, **Uvicorn** y **python-multipart** (lo necesario para `app.py` sin PyTorch).

---

## 8. Arrancar en modo ligero

```bash
export QWEN_TTS_LITE=1
python app.py
```

En consola debería indicarse que no se carga PyTorch. El servidor escucha en **`0.0.0.0:8000`**.

Desde otro dispositivo en la red:

```text
http://<IP_DE_LA_PI>:8000
```

Obtén la IP en la Pi:

```bash
hostname -I
```

---

## 9. Comprobar el estado

Abre o usa `curl`:

```bash
curl -s http://localhost:8000/api/status | python3 -m json.tool
```

Debes ver `"tts_available": false` y `"lite_mode": true` cuando `QWEN_TTS_LITE=1` está activo.

---

## 10. Servicio systemd (arranque automático)

Crea el archivo (ajusta `User` y rutas):

```ini
[Unit]
Description=Qwen simulación clínica (modo ligero)
After=network.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/qwen-tts-v2
Environment=QWEN_TTS_LITE=1
ExecStart=/home/pi/qwen-tts-v2/venv/bin/python /home/pi/qwen-tts-v2/app.py
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable qwen-tts-lite
sudo systemctl start qwen-tts-lite
sudo systemctl status qwen-tts-lite
```

Logs: `journalctl -u qwen-tts-lite -f`

---

## 11. Firewall

Si usas `ufw`:

```bash
sudo ufw allow 8000/tcp
sudo ufw reload
```

---

## 12. Micrófono y HTTPS en el navegador

El **simulador** usa el **micrófono del dispositivo** donde corre el navegador. Varios navegadores **restringen** el acceso al micrófono en sitios servidos solo por **HTTP** y **IP** (no `localhost`). Si no te pide permiso o no transcribe:

- Prueba **Chrome/Edge** en escritorio.
- O configura **HTTPS** delante de la Pi (proxy inverso con Caddy/nginx y certificado).
- O abre la app desde un túnel que ofrezca HTTPS.

Esto no es un fallo de la Pi, sino política de seguridad del navegador.

---

## 13. Grabar audios y crear escenarios (recordatorio)

En la Pi **no** podrás generar los WAV con el modelo. El flujo correcto es:

1. En el PC: seguir **[INSTALACION.md](./INSTALACION.md)** — grabar **audio de referencia**, escribir **transcripción exacta**, usar **Generador** para cada diálogo, **Guardar escenario**.
2. Copiar `escenarios/`, `outputs/`, `uploads/` a la Pi.
3. Reiniciar `app.py` con `QWEN_TTS_LITE=1` y probar el **simulador**.

Los **sonidos ambientales** del generador se graban desde el **navegador** en el PC al crear el escenario; también se guardan en el servidor como parte del escenario.

---

## 14. Resumen rápido

```bash
cd ~/qwen-tts-v2
source venv/bin/activate
export QWEN_TTS_LITE=1
python app.py
```

Navegador: `http://<IP-de-la-Pi>:8000`

Documentación relacionada: **[INSTALACION.md](./INSTALACION.md)** · índice **[README.md](./README.md)**
