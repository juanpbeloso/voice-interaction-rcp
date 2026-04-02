#!/usr/bin/env python3
"""
Descarga el modelo Qwen3-TTS desde Hugging Face en la carpeta 'modelo'.
Ejecutar con el entorno virtual activado: python descargar_modelo.py
"""
from pathlib import Path

def main():
    try:
        from huggingface_hub import snapshot_download
    except ImportError:
        print("Instala huggingface_hub primero: pip install huggingface_hub")
        return

    repo_id = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"
    local_dir = Path(__file__).parent / "modelo"

    print(f"Descargando {repo_id} (~4.5 GB)...")
    print(f"Destino: {local_dir}")
    print("Puede tardar varios minutos según tu conexión.\n")

    snapshot_download(
        repo_id=repo_id,
        local_dir=str(local_dir),
        local_dir_use_symlinks=False,
    )

    print(f"\nListo. Modelo guardado en: {local_dir}")

if __name__ == "__main__":
    main()
