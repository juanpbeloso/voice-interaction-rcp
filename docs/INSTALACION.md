# Guía de instalación en otra PC (entorno completo con TTS)

Esta guía describe cómo instalar el proyecto en un **ordenador nuevo** con **Python**, **PyTorch** y el **modelo Qwen3-TTS**, de modo que puedas usar el **generador de audios** (clonado de voz) y el **simulador**.

---

## 1. Qué vas a necesitar

| Requisito | Notas |
|-----------|--------|
| **Sistema** | Windows 10/11, Linux o macOS (64 bits). |
| **Python** | **3.10 o superior** (el código usa sintaxis moderna). |
| **RAM** | Mínimo recomendado **16 GB** si usas GPU con el modelo; con solo CPU, la generación será muy lenta. |
| **GPU NVIDIA (opcional)** | Para generar audios con tiempos razonables. Sin GPU, PyTorch usará CPU. |
| **Espacio en disco** | Varios GB para el entorno virtual, PyTorch y la carpeta **`modelo/`** con los pesos de Qwen3-TTS. |
| **Modelo** | La carpeta **`modelo/`** en la raíz del proyecto con los archivos del modelo **Qwen3-TTS** ya descargados (misma estructura que en tu PC actual). |

Si no copias la carpeta `modelo/` desde la máquina donde ya funciona, tendrás que obtener el modelo por los mismos medios que usaste la primera vez (por ejemplo Hugging Face / documentación del proyecto).

---

## 2. Copiar el proyecto

1. Copia **toda la carpeta del proyecto** a la nueva PC (USB, red, `scp`, zip, etc.).
2. **No** copies el directorio `venv/` de la otra máquina: en la nueva PC crearás un entorno virtual nuevo.
3. **Sí** copia al menos:
   - `app.py`, `requirements.txt`, `index.html`, `generador.html`, `simulador.html`, `clone.html` (si existe)
   - `static/`, `escenarios/` (si ya tienes escenarios)
   - `outputs/` y `uploads/` (opcional, si quieres conservar audios generados)
   - **`modelo/`** (imprescindible para generar voz)

---

## 3. Instalar Python y crear el entorno virtual

### Windows

1. Instala Python desde [python.org](https://www.python.org/downloads/) marcando **“Add Python to PATH”**.
2. Abre **PowerShell** o **CMD** en la carpeta del proyecto:
   ```text
   cd ruta\al\proyecto\qwen-tts-v2
   python -m venv venv
   venv\Scripts\activate
   python -m pip install --upgrade pip
   ```

### Linux / macOS

```bash
cd /ruta/al/proyecto/qwen-tts-v2
python3 -m venv venv
source venv/bin/activate
python -m pip install --upgrade pip
```

---

## 4. Instalar PyTorch

El archivo `requirements.txt` del proyecto incluye `torch` y `torchaudio`. En **GPU NVIDIA** conviene instalar primero la build con CUDA acorde a tu driver; en **solo CPU**, instala la variante CPU para no arrastrar drivers CUDA.

### Opción A — Solo CPU (sin GPU NVIDIA)

```bash
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
```

### Opción B — Con GPU NVIDIA

Consulta la tabla oficial de PyTorch: [https://pytorch.org/get-started/locally/](https://pytorch.org/get-started/locally/) y elige el comando con la versión de **CUDA** que tengas instalada. Ejemplo (sustituye por el que te indique la web):

```bash
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
```

Luego instala el resto de dependencias del proyecto (siguiente sección).

---

## 5. Instalar dependencias del proyecto

Con el entorno virtual **activado** y desde la raíz del proyecto:

```bash
pip install -r requirements.txt
```

Si ya instalaste `torch`/`torchaudio` en el paso anterior, `pip` puede actualizarlos o dejarlos como están según versiones.

---

## 6. Comprobar que el modelo está en su sitio

En la raíz del proyecto debe existir la carpeta **`modelo/`** con la configuración y pesos del modelo (por ejemplo `config.json`, tokenizer, etc.). Si falta, `app.py` no podrá cargar el TTS al llamar a `/api/clone` o al generar desde el generador.

---

## 7. Arrancar el servidor

```bash
# Windows (venv activado)
python app.py

# Linux / macOS
python app.py
```

Por defecto el servicio queda en:

- **Interfaz:** [http://localhost:8000](http://localhost:8000)
- **Documentación API:** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Estado:** [http://localhost:8000/api/status](http://localhost:8000/api/status) — debería mostrar `tts_available: true` si PyTorch cargó correctamente.

Para parar el servidor: **Ctrl+C** en la terminal.

---

## 8. Grabar y preparar el audio de referencia (voz del paciente)

El clonado de voz necesita un **audio de referencia** y una **transcripción exacta** de lo que se dice en ese audio.

### 8.1 Cómo grabarlo

1. **Duración:** al menos **unos 3 segundos** (recomendado más, p. ej. 10–30 s de voz clara).
2. **Formato:** **WAV** o **MP3** (el generador acepta `audio/*`).
3. **Contenido:** una frase o párrafo **natural**, sin música de fondo fuerte. Puede ser la misma persona que “interpretará” al paciente o una voz de referencia coherente con el caso.
4. **Herramientas:** grabadora del móvil exportada a archivo, **Audacity**, OBS, o cualquier editor que exporte WAV/MP3.

### 8.2 Transcripción

1. Escribe **palabra por palabra** lo que se oye en el audio de referencia.
2. Debe coincidir **lo más fiel posible** con lo grabado: el modelo usa esa transcripción junto con el audio para aprender la voz.

Si cambias el audio y no actualizas la transcripción (o al revés), la calidad del clonado empeora.

---

## 9. Crear un escenario con el Módulo 1 (Generador)

Abre en el navegador: **[http://localhost:8000/generador](http://localhost:8000/generador)** (o desde el inicio **Módulo 1**).

### Paso a paso en la interfaz

1. **Nombre del escenario**  
   Ejemplo: `Dolor abdominal - caso 1`. El sistema generará un **ID interno** a partir del nombre (sin espacios raros).

2. **Audio de referencia**  
   Arrastra el archivo o haz clic en la zona punteada y elige tu **WAV/MP3**. Escucha la vista previa para confirmar.

3. **Transcripción del audio de referencia**  
   Pega o escribe el texto **exacto** de ese audio.

4. **Idioma**  
   Debe coincidir con el idioma del texto de los diálogos (p. ej. **Spanish**).

5. **Diálogos del paciente**  
   Cada bloque tiene:
   - **ID:** identificador corto (`saludo`, `descripcion_dolor`, etc.).
   - **Texto:** lo que “dirá” el paciente en esa respuesta (el TTS lo sintetizará con la voz clonada).
   - **Palabras clave:** separadas por comas. En el **simulador**, el enfermero puede hablar de forma natural: si su frase contiene alguna palabra clave, se elige esa respuesta. Usa palabras que un enfermero podría decir al preguntar (ej. `dolor`, `intensidad`, `cuándo`).
   - **Generar:** genera solo ese audio. **Generar todos** procesa todos los diálogos con texto; hace falta **al menos 4 diálogos con texto** (requisito del generador).

6. **Sonidos ambientales (opcional)**  
   En **Respiración profunda / agitada / Carraspeo**, pulsa **Grabar**, habla o produce el sonido cerca del micrófono, y vuelve a pulsar para **parar**. El navegador graba en el momento; esos clips se suben al guardar el escenario y pueden intercalarse al azar durante la conversación en el simulador.

7. **Guardar escenario**  
   Pulsa **Guardar escenario**. Se crea o actualiza un archivo JSON en **`escenarios/<id>.json`** y se suben los archivos necesarios (referencia, ambientales) al servidor.

8. **Cargar escenario**  
   **Cargar escenario** abre la lista de escenarios guardados para editarlos o regenerar audios.

---

## 10. Probar el simulador (Módulo 2)

1. Abre **[http://localhost:8000/simulador](http://localhost:8000/simulador)**.
2. Elige el escenario en el desplegable.
3. Habla o escribe como enfermero; el paciente responderá con los audios generados según las **palabras clave**.

*(El reconocimiento de voz usa el micrófono del navegador; en HTTP desde otra máquina por IP, algunos navegadores piden HTTPS o permisos específicos.)*

---

## 11. Estructura del JSON del escenario (referencia)

Tras guardar, en `escenarios/` verás un JSON similar a:

- `id`, `nombre`, `paciente`
- `audio_referencia`: `filename`, `url`, `transcripcion`
- `idioma`
- `dialogos[]`: `id`, `texto`, `audio_path`, `filename`, `keywords`
- `sonidos_ambiente` (opcional): rutas a audios de respiración/carraspeo

No es obligatorio editar el JSON a mano si usas siempre el generador.

---

## 12. Problemas frecuentes

| Problema | Qué revisar |
|----------|-------------|
| Error al cargar el modelo | Carpeta `modelo/` completa y rutas correctas; espacio en disco y RAM. |
| CUDA out of memory | Texto más corto, cerrar otras apps, o usar CPU (más lento). |
| Generador dice error al generar | Audio de referencia y transcripción presentes; servidor con TTS operativo (`/api/status`). |
| Sin sonido en el simulador | Que existan los WAV en `outputs/` y las rutas en el JSON coincidan con `/api/audio/...`. |

---

## 13. Siguiente paso: Raspberry Pi

Para ejecutar **solo** la interfaz y escenarios **sin** generar voz en el dispositivo, consulta **[RASPBERRY_PI.md](./RASPBERRY_PI.md)**.
