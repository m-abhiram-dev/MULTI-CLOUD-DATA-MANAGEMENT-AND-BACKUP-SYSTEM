const fileInput = document.querySelector("#file-input");
const dropzone = document.querySelector("#dropzone");
const uploadButton = document.querySelector("#upload-button");
const selectedFilePanel = document.querySelector("#selected-file");
let selectedFile = null;
let cachedFiles = [];

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[index]}`;
}

function formatDate(timestamp) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? timestamp : date.toLocaleString();
}

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " error" : ""}`;
  toast.textContent = message;
  document.querySelector("#toast-region").append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error("The server returned an unexpected response.");
  }
  if (!response.ok) throw new Error(body.error || "The request failed.");
  return body;
}

function selectFile(file) {
  if (!file) return;
  if (file.size > 100 * 1024 * 1024) {
    showToast("This file exceeds the 100 MB upload limit.", true);
    return;
  }
  selectedFile = file;
  document.querySelector("#selected-name").textContent = file.name;
  document.querySelector("#selected-size").textContent = formatSize(file.size);
  selectedFilePanel.classList.remove("hidden");
  uploadButton.disabled = false;
}

document.querySelector("#browse-button").addEventListener("click", () => fileInput.click());
dropzone.addEventListener("click", (event) => {
  if (!event.target.closest("button")) fileInput.click();
});
dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener("change", () => selectFile(fileInput.files[0]));
document.querySelector("#remove-file").addEventListener("click", () => {
  selectedFile = null;
  fileInput.value = "";
  selectedFilePanel.classList.add("hidden");
  uploadButton.disabled = true;
});
["dragenter", "dragover"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
  event.preventDefault();
  dropzone.classList.add("drag-over");
}));
["dragleave", "drop"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
  event.preventDefault();
  dropzone.classList.remove("drag-over");
}));
dropzone.addEventListener("drop", (event) => selectFile(event.dataTransfer.files[0]));

uploadButton.addEventListener("click", () => {
  if (!selectedFile || uploadButton.disabled) return;
  const formData = new FormData();
  formData.append("file", selectedFile);
  const progress = document.querySelector("#upload-progress");
  const progressBar = document.querySelector("#progress-bar");
  const progressValue = document.querySelector("#progress-value");
  const progressLabel = document.querySelector("#progress-label");
  progress.classList.remove("hidden");
  uploadButton.disabled = true;

  const xhr = new XMLHttpRequest();
  xhr.open("POST", "/upload");
  xhr.upload.addEventListener("progress", (event) => {
    if (!event.lengthComputable) return;
    const percent = Math.round((event.loaded / event.total) * 100);
    progressBar.style.width = `${percent}%`;
    progressValue.textContent = `${percent}%`;
    progressLabel.textContent = percent === 100 ? "Creating secure backup…" : "Uploading file…";
  });
  xhr.addEventListener("load", async () => {
    let response;
    try {
      response = JSON.parse(xhr.responseText);
      if (xhr.status < 200 || xhr.status >= 300) throw new Error(response.error || "Upload failed.");
      showToast(response.message);
      selectedFile = null;
      fileInput.value = "";
      selectedFilePanel.classList.add("hidden");
      progress.classList.add("hidden");
      progressBar.style.width = "0";
      await refreshFiles();
    } catch (error) {
      showToast(error.message || "Upload failed.", true);
      uploadButton.disabled = !selectedFile;
      progressLabel.textContent = "Upload failed";
      progress.classList.add("hidden");
    }
  });
  xhr.addEventListener("error", () => {
    showToast("Could not connect to the server.", true);
    uploadButton.disabled = !selectedFile;
    progress.classList.add("hidden");
  });
  xhr.send(formData);
});

function renderFiles(files) {
  const body = document.querySelector("#files-table-body");
  const recoveryList = document.querySelector("#recovery-list");
  document.querySelector("#total-files").textContent = files.length;
  document.querySelector("#backed-up").textContent = files.filter((file) => file.backup_available).length;
  document.querySelector("#storage-used").textContent = formatSize(files.reduce((sum, file) => sum + file.file_size, 0));
  document.querySelector("#record-count").textContent = `${files.length} ${files.length === 1 ? "FILE" : "FILES"}`;

  if (!files.length) {
    body.innerHTML = '<tr><td class="empty-state" colspan="6">No files yet. Upload a file to get started.</td></tr>';
    recoveryList.innerHTML = '<div class="empty-recovery">No backups available yet. Upload a file to create your first backup.</div>';
    return;
  }

  body.replaceChildren(...files.map((file) => {
    const row = document.createElement("tr");
    const statusClass = file.backup_available ? "success" : "error";
    row.innerHTML = `
      <td><span class="filename-cell"><span class="mini-file">FILE</span><span></span></span></td>
      <td>${formatSize(file.file_size)}</td>
      <td>${formatDate(file.upload_timestamp)}</td>
      <td><span class="status-pill ${statusClass}">${file.backup_available ? "Backed up" : "Missing"}</span></td>
      <td><span class="status-pill neutral">Local storage</span></td>
      <td><button class="verify-button" data-verify="${file.id}" type="button">Verify backup</button></td>`;
    row.querySelector(".filename-cell span:last-child").textContent = file.filename;
    return row;
  }));
  recoveryList.replaceChildren(...files.map((file) => {
    const row = document.createElement("article");
    row.className = "recovery-row";
    row.innerHTML = `
      <span class="file-type-icon">FILE</span>
      <div class="selected-details"><strong></strong><span>${formatSize(file.file_size)} · Backup ${file.backup_available ? "available" : "missing"}</span></div>
      <div class="recovery-meta">${formatDate(file.upload_timestamp)}<small>BACKUP TIMESTAMP</small></div>
      <div class="recovery-actions">
        <button class="row-button recover-button" data-recover="${file.id}" type="button" ${file.backup_available ? "" : "disabled"}>⟳ &nbsp;Recover File</button>
        <button class="row-button download-button" data-download="${file.id}" type="button" ${file.backup_available ? "" : "disabled"}>↓ &nbsp;Download Backup</button>
      </div>`;
    row.querySelector(".selected-details strong").textContent = file.filename;
    return row;
  }));
}

async function refreshFiles() {
  try {
    cachedFiles = await requestJson("/files");
    renderFiles(cachedFiles);
  } catch (error) {
    document.querySelector("#files-table-body").innerHTML =
      '<tr><td class="empty-state" colspan="6">Could not load files. Check that the backend is running.</td></tr>';
    document.querySelector("#recovery-list").innerHTML =
      '<div class="empty-recovery">Could not load backups. Check that the backend is running.</div>';
    showToast(error.message, true);
  }
}

document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((item) => item.classList.toggle("active", item === tab));
  document.querySelectorAll(".panel").forEach((panel) => panel.classList.toggle("active", panel.id === `panel-${tab.dataset.tab}`));
}));
document.querySelectorAll(".refresh-button").forEach((button) => button.addEventListener("click", refreshFiles));

document.querySelector("#files-table-body").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-verify]");
  if (!button) return;
  button.disabled = true;
  button.textContent = "Checking…";
  try {
    const result = await requestJson(`/verify/${encodeURIComponent(button.dataset.verify)}`);
    showToast(result.message, !result.verified);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Verify backup";
  }
});

document.querySelector("#recovery-list").addEventListener("click", async (event) => {
  const recoverButton = event.target.closest("[data-recover]");
  const downloadButton = event.target.closest("[data-download]");
  if (recoverButton) {
    recoverButton.disabled = true;
    try {
      const result = await requestJson(`/recover/${encodeURIComponent(recoverButton.dataset.recover)}`, { method: "POST" });
      showToast(result.message);
      await refreshFiles();
    } catch (error) {
      showToast(error.message, true);
      recoverButton.disabled = false;
    }
  } else if (downloadButton) {
    const file = cachedFiles.find((item) => item.id === downloadButton.dataset.download);
    if (!file) return;
    const link = document.createElement("a");
    link.href = `/download/${encodeURIComponent(file.id)}`;
    link.download = file.filename;
    document.body.append(link);
    link.click();
    link.remove();
    showToast("Backup download started.");
  }
});

refreshFiles();
