# Voice interaction RCP

Aplicación web de **síntesis de voz (Qwen3-TTS)** y **simulador** para escenarios clínicos (RCP / entrenamiento por voz).

## Documentación

Toda la guía detallada está en la carpeta [`docs/`](./docs/):

- [`docs/README.md`](./docs/README.md) — índice de documentos
- [`docs/INSTALACION.md`](./docs/INSTALACION.md) — instalación completa, modelo y uso del generador
- [`docs/RASPBERRY_PI.md`](./docs/RASPBERRY_PI.md) — despliegue ligero en Raspberry Pi 5

Los pesos del modelo no se versionan aquí: hay que descargarlos o copiar `modelo/` según `INSTALACION.md`.

## Requisitos rápidos

- Python 3.10+
- Dependencias: `requirements.txt` (y opcionalmente `requirements-lite.txt` para modo Pi)

## Licencia

Incluye componentes de terceros (p. ej. modelo Qwen3-TTS; ver licencias en `modelo/README.md` cuando copies el modelo).
