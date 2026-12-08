import hashlib
import os
import shutil
import tempfile
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parent
PRIMARY_STORAGE = BACKEND_DIR / "primary_storage"
BACKUP_STORAGE = BACKEND_DIR / "cloud_backup_storage"


def initialize_storage():
    PRIMARY_STORAGE.mkdir(parents=True, exist_ok=True)
    BACKUP_STORAGE.mkdir(parents=True, exist_ok=True)


def calculate_checksum(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as file_handle:
        for chunk in iter(lambda: file_handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def copy_atomically(source, destination):
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_path = tempfile.mkstemp(
        prefix=".restore-", dir=str(destination.parent)
    )
    os.close(descriptor)
    try:
        shutil.copyfile(source, temporary_path)
        os.replace(temporary_path, destination)
    except Exception:
        if os.path.exists(temporary_path):
            os.remove(temporary_path)
        raise
