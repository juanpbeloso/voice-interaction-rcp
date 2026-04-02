# Documentación del proyecto

Guías en esta carpeta:

| Documento | Contenido |
|-----------|-----------|
| [**INSTALACION.md**](./INSTALACION.md) | Instalación completa en otra PC (Python, PyTorch, modelo, arranque). Incluye **cómo grabar el audio de referencia**, usar el **generador** y **crear / guardar escenarios**. |
| [**RASPBERRY_PI.md**](./RASPBERRY_PI.md) | Migración a **Raspberry Pi 5** en modo ligero (`QWEN_TTS_LITE`): qué copiar desde el PC, dependencias mínimas, systemd y consideraciones del navegador. |

Flujo típico:

1. **PC con GPU/TTS:** instalar según `INSTALACION.md` → generar audios y escenarios.
2. **Pi (opcional):** copiar `escenarios/`, `outputs/`, `uploads/` y seguir `RASPBERRY_PI.md` para solo servir la simulación.
