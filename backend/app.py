import uuid
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, request, send_file, send_from_directory
from werkzeug.utils import secure_filename

from database import get_connection, initialize_database
from storage import (
    BACKUP_STORAGE,
    PRIMARY_STORAGE,
    calculate_checksum,
    copy_atomically,
    initialize_storage,
)


ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
MAX_UPLOAD_SIZE = 100 * 1024 * 1024

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_SIZE
initialize_database()
initialize_storage()


def file_to_dict(row):
    result = dict(row)
    result["primary_available"] = Path(result["primary_path"]).is_file()
    result["backup_available"] = Path(result["backup_path"]).is_file()
    return result


def find_file(file_id):
    with get_connection() as connection:
        return connection.execute(
            "SELECT * FROM files WHERE id = ?", (file_id,)
        ).fetchone()


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": "File exceeds the 100 MB upload limit."}), 413


@app.get("/")
def home():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.get("/<path:asset_path>")
def frontend_asset(asset_path):
    return send_from_directory(FRONTEND_DIR, asset_path)


@app.post("/upload")
def upload_file():
    uploaded_file = request.files.get("file")
    if uploaded_file is None:
        return jsonify({"error": "Choose a file to upload."}), 400

    filename = secure_filename(uploaded_file.filename or "")
    if not filename:
        return jsonify({"error": "The filename is not valid."}), 400

    file_id = uuid.uuid4().hex
    primary_path = PRIMARY_STORAGE / file_id / filename
    backup_path = BACKUP_STORAGE / file_id / filename
    primary_path.parent.mkdir(parents=True, exist_ok=True)
    backup_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        uploaded_file.save(primary_path)
        file_size = primary_path.stat().st_size
        checksum = calculate_checksum(primary_path)
        copy_atomically(primary_path, backup_path)
        timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")

        with get_connection() as connection:
            connection.execute(
                """
                INSERT INTO files
                    (id, filename, file_size, checksum, primary_path, backup_path,
                     backup_status, upload_timestamp)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    file_id,
                    filename,
                    file_size,
                    checksum,
                    str(primary_path),
                    str(backup_path),
                    "Backed up",
                    timestamp,
                ),
            )
    except Exception:
        for path in (primary_path, backup_path):
            if path.exists():
                path.unlink()
        for directory in (primary_path.parent, backup_path.parent):
            if directory.exists() and not any(directory.iterdir()):
                directory.rmdir()
        app.logger.exception("File upload or backup failed.")
        return jsonify({"error": "Upload or backup failed. Please try again."}), 500

    return jsonify(
        {
            "message": "File uploaded and backup created successfully.",
            "file": file_to_dict(find_file(file_id)),
        }
    ), 201


@app.get("/files")
def list_files():
    with get_connection() as connection:
        rows = connection.execute(
            "SELECT * FROM files ORDER BY upload_timestamp DESC"
        ).fetchall()
    return jsonify([file_to_dict(row) for row in rows])


@app.get("/verify/<file_id>")
def verify_backup(file_id):
    row = find_file(file_id)
    if row is None:
        return jsonify({"error": "File not found."}), 404

    backup_path = Path(row["backup_path"])
    if not backup_path.is_file():
        return jsonify(
            {"file_id": file_id, "verified": False, "message": "Backup file is missing."}
        ), 404

    try:
        matches = calculate_checksum(backup_path) == row["checksum"]
    except OSError:
        app.logger.exception("Could not read backup during integrity verification.")
        return jsonify({"error": "Could not read the backup file."}), 500

    return jsonify(
        {
            "file_id": file_id,
            "verified": matches,
            "message": "Integrity Verified" if matches else "Integrity Check Failed",
        }
    )


@app.post("/recover/<file_id>")
def recover_file(file_id):
    row = find_file(file_id)
    if row is None:
        return jsonify({"error": "File not found."}), 404

    backup_path = Path(row["backup_path"])
    primary_path = Path(row["primary_path"])
    if not backup_path.is_file():
        return jsonify({"error": "Backup file is missing; recovery is unavailable."}), 404

    try:
        if calculate_checksum(backup_path) != row["checksum"]:
            return jsonify({"error": "Backup integrity check failed; recovery was stopped."}), 409
        copy_atomically(backup_path, primary_path)
    except OSError:
        app.logger.exception("File recovery failed.")
        return jsonify({"error": "Could not recover the file."}), 500

    return jsonify({"message": "File recovered successfully.", "file": file_to_dict(find_file(file_id))})


@app.get("/download/<file_id>")
def download_backup(file_id):
    row = find_file(file_id)
    if row is None:
        return jsonify({"error": "File not found."}), 404

    backup_path = Path(row["backup_path"])
    if not backup_path.is_file():
        return jsonify({"error": "Backup file is missing."}), 404
    return send_file(backup_path, as_attachment=True, download_name=row["filename"])


if __name__ == "__main__":
    app.run(host="127.0.0.1", debug=False)
