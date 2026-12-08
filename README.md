# Multi-Cloud Data & Backup System

This project is a small web application for uploading files, making backup copies, checking that backups have not changed, and restoring files when needed. It was built as a Cloud Computing PBL project using Flask, SQLite, and a browser-based frontend.

**Cloud providers are not connected.** For now, the application simulates primary storage and backup storage using two local folders on your computer. AWS S3, Azure Blob Storage, and Google Cloud Storage are possible future integrations, not current features.

## How it works

1. Choose a file in the web interface and upload it.
2. The application stores the original in `backend/primary_storage` and creates a second copy in `backend/cloud_backup_storage`.
3. It calculates a SHA-256 checksum and saves the file details, checksum, storage paths, backup status, and upload time in SQLite.
4. Use the File Status & Integrity page to check a backup against its saved checksum.
5. Use Data Recovery to restore a backup to primary storage or download the backup to your computer.

The maximum upload size is 100 MB. Files are stored locally and are not encrypted at rest by this demo.

## Requirements

- Python 3.9 or newer
- pip

## Start the application

From the project directory, create and activate a virtual environment, install the dependency, and start Flask:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python backend\app.py
```

Then open [http://127.0.0.1:5000](http://127.0.0.1:5000) in your browser. The database is created automatically at `backend/system_metadata.db`, and the storage folders are created when the backend starts.

To stop the server, press `Ctrl+C` in the terminal where it is running.

## Using the application

- **Upload & Backup:** select or drag in one file, then choose Upload & Backup. The page shows upload progress and reports whether the operation succeeded.
- **File Status & Integrity:** view uploaded file details and choose Verify backup to compare the backup's SHA-256 checksum with the checksum saved at upload time.
- **Data Recovery:** choose Recover File to verify and copy the backup back to primary storage, or choose Download Backup to download it.

The file list refreshes after uploads and recoveries. A successful integrity check means the backup currently matches the saved checksum; it does not prove that the local machine or database is protected from loss.

## API reference

The Flask server provides these endpoints. Uploads use `multipart/form-data` with a field named `file`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/upload` | Save an uploaded file, create its backup, and record its metadata. |
| `GET` | `/files` | Return the file list and whether each stored copy is available. |
| `GET` | `/verify/<file_id>` | Compare a backup's SHA-256 checksum with the saved checksum. |
| `POST` | `/recover/<file_id>` | Verify a backup and restore it to primary storage. |
| `GET` | `/download/<file_id>` | Download a file's backup copy. |

Successful upload requests return HTTP `201`. Other errors return a JSON response with an `error` message and an appropriate HTTP status.

## Project layout

```text
backend/
	app.py                   Flask routes and application setup
	database.py              SQLite connection and table initialization
	storage.py               Local storage folders, checksums, and file copying
	primary_storage/         Uploaded original files
	cloud_backup_storage/    Simulated backup files
frontend/
	index.html               Application layout
	styles.css               Responsive dark theme
	app.js                   Uploads and API-powered interface behavior
requirements.txt           Python package dependencies
```

The storage operations are kept in `backend/storage.py` so local storage can later be replaced or extended with cloud-provider adapters.
