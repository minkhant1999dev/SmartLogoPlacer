(function() {
    var csInterface = new CSInterface();
    var fs = require("fs");
    var path = require("path");
    var os = require("os");
    var exec = require("child_process").exec;

    // Globally prevent file drop from opening image in panel
    window.addEventListener("dragover", function(e) { e.preventDefault(); }, false);
    window.addEventListener("drop", function(e) { e.preventDefault(); }, false);
    document.addEventListener("dragover", function(e) { e.preventDefault(); }, false);
    document.addEventListener("drop", function(e) { e.preventDefault(); }, false);

    // SVG Icons
    var ICON_GEAR = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    var ICON_TRASH = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
    var ICON_TILED = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>';

    function ensureDir(dirPath) {
        if (fs.existsSync(dirPath)) return;
        var parent = path.dirname(dirPath);
        if (parent && parent !== dirPath && !fs.existsSync(parent)) {
            ensureDir(parent);
        }
        try { fs.mkdirSync(dirPath); } catch (e) {}
    }

    function deleteFolderRecursive(dirPath) {
        if (!fs.existsSync(dirPath)) return;
        try {
            var entries = fs.readdirSync(dirPath);
            for (var i = 0; i < entries.length; i++) {
                var cur = path.join(dirPath, entries[i]);
                if (fs.lstatSync(cur).isDirectory()) deleteFolderRecursive(cur);
                else fs.unlinkSync(cur);
            }
            fs.rmdirSync(dirPath);
        } catch (e) {}
    }

    function pad3(n) {
        var s = String(n);
        while (s.length < 3) s = "0" + s;
        return s;
    }

    function cloneLogo(obj) {
        var mode = obj.mode || "single";
        var defaultOp = (mode === "tiled") ? 50 : 100;
        var op = (obj.opacity !== undefined) ? obj.opacity : defaultOp;
        if (mode === "tiled") {
            if (op > 75) op = 75;
            if (op < 10) op = 10;
        }
        return {
            id: obj.id,
            name: obj.name,
            dataUrl: obj.dataUrl,
            mode: mode,
            category: (mode === "tiled") ? "Watermark" : (obj.category || "Studio"),
            refSize: obj.refSize || 400,
            refMargin: (obj.refMargin !== undefined) ? obj.refMargin : 100,
            corner: obj.corner || "TR",
            opacity: op,
            wmSize: obj.wmSize || 500,
            wmSpace: obj.wmSpace || 300,
            wmRot: (obj.wmRot !== undefined) ? obj.wmRot : -35
        };
    }

    function toBufferFromBase64(b64) {
        return (typeof Buffer.from === "function") ? Buffer.from(b64, "base64") : new Buffer(b64, "base64");
    }

    function getExtRoot() {
        var raw = csInterface.getSystemPath("extension") || "";
        raw = raw.replace(/^file:\/\/\//i, "");
        return path.normalize(raw);
    }

    var EXT_ROOT = getExtRoot();
    var DATA_ROOT = path.join(EXT_ROOT, "StudioData");
    var BATCH_ROOT = path.join(DATA_ROOT, "AutoBatch");
    var PRESETS_FILE = path.join(DATA_ROOT, "presets.json");
    var BATCH_STATE_FILE = path.join(DATA_ROOT, "batch_state.json");

    ensureDir(BATCH_ROOT);

    function loadLogos() {
        try {
            if (fs.existsSync(PRESETS_FILE)) {
                return JSON.parse(fs.readFileSync(PRESETS_FILE, "utf8"));
            }
            var old = localStorage.getItem("studio_smart_logos_v1");
            if (old) {
                var parsed = JSON.parse(old);
                fs.writeFileSync(PRESETS_FILE, JSON.stringify(parsed, null, 2), "utf8");
                return parsed;
            }
        } catch (e) {}
        return [];
    }

    function saveToStorage() {
        try {
            ensureDir(DATA_ROOT);
            fs.writeFileSync(PRESETS_FILE, JSON.stringify(logos, null, 2), "utf8");
        } catch (e) {}
    }

    function loadBatchStates() {
        try {
            if (fs.existsSync(BATCH_STATE_FILE)) {
                return JSON.parse(fs.readFileSync(BATCH_STATE_FILE, "utf8")) || {};
            }
        } catch (e) {}
        return {};
    }

    function saveBatchState(folderName, status) {
        try {
            var states = loadBatchStates();
            states[folderName] = status;
            ensureDir(DATA_ROOT);
            fs.writeFileSync(BATCH_STATE_FILE, JSON.stringify(states, null, 2), "utf8");
        } catch (e) {}
    }

    function removeBatchState(folderName) {
        try {
            var states = loadBatchStates();
            if (states[folderName]) {
                delete states[folderName];
                fs.writeFileSync(BATCH_STATE_FILE, JSON.stringify(states, null, 2), "utf8");
            }
        } catch (e) {}
    }

    function loadBatchesFromDisk() {
        ensureDir(BATCH_ROOT);
        var states = loadBatchStates();
        var validExt = [".jpg", ".jpeg", ".png", ".webp"];
        var loaded = [];

        try {
            var entries = fs.readdirSync(BATCH_ROOT);
            entries.sort(function(a, b) { return b.localeCompare(a); });

            for (var i = 0; i < entries.length; i++) {
                var folderName = entries[i];
                var fullDir = path.join(BATCH_ROOT, folderName);
                try {
                    if (!fs.lstatSync(fullDir).isDirectory()) continue;
                } catch (statErr) { continue; }

                var files = [];
                try {
                    var inner = fs.readdirSync(fullDir);
                    for (var j = 0; j < inner.length; j++) {
                        var fPath = path.join(fullDir, inner[j]);
                        if (fs.lstatSync(fPath).isFile() && validExt.indexOf(path.extname(inner[j]).toLowerCase()) !== -1) {
                            files.push(fPath);
                        }
                    }
                } catch (readErr) {}

                var thumbPath = "";
                if (files.length > 0) {
                    try {
                        thumbPath = encodeURI("file:///" + files[0].replace(/\\/g, "/")).replace(/#/g, "%23");
                    } catch (e) {}
                }

                var st = "ready";
                if (files.length === 0) st = "empty";
                else if (states[folderName] === "done") st = "done";

                loaded.push({
                    id: folderName,
                    name: folderName,
                    outputDir: fullDir,
                    files: files,
                    thumbPath: thumbPath,
                    status: st,
                    progress: ""
                });
            }
        } catch (e) {}

        batches = loaded;
    }

    var logos = loadLogos();
    var batches = [];
    var activeCategory = "All";
    var currentEditLogo = null;
    var previewImgObj = null;
    var pendingConfirmAction = null;
    var dragSourceId = null;

    // DOM Elements
    var mainTabBar = document.getElementById("mainTabBar");
    var tabPresets = document.getElementById("tabPresets");
    var tabBatch = document.getElementById("tabBatch");

    var viewLibrary = document.getElementById("viewLibrary");
    var viewBatch = document.getElementById("viewBatch");
    var viewBatchPickLogo = document.getElementById("viewBatchPickLogo");
    var viewConfig = document.getElementById("viewConfig");
    var viewSettings = document.getElementById("viewSettings");

    var btnOpenSettings = document.getElementById("btnOpenSettings");
    var btnCloseSettings = document.getElementById("btnCloseSettings");
    var btnExportPresets = document.getElementById("btnExportPresets");
    var btnImportPresets = document.getElementById("btnImportPresets");
    var importZipInput = document.getElementById("importZipInput");
    var btnAddLogo = document.getElementById("btnAddLogo");
    var fileInput = document.getElementById("fileInput");
    var logoList = document.getElementById("logoList");

    var dropZone = document.getElementById("dropZone");
    var batchFileInput = document.getElementById("batchFileInput");
    var batchList = document.getElementById("batchList");
    var pickLogoList = document.getElementById("pickLogoList");
    var pickLogoTitle = document.getElementById("pickLogoTitle");
    var btnClosePick = document.getElementById("btnClosePick");
    var btnCancelPick = document.getElementById("btnCancelPick");

    var btnModeSingle = document.getElementById("btnModeSingle");
    var btnModeTiled = document.getElementById("btnModeTiled");
    var singleControls = document.getElementById("singleControls");
    var tiledControls = document.getElementById("tiledControls");

    var btnOrientV = document.getElementById("btnOrientV");
    var btnOrientH = document.getElementById("btnOrientH");
    var btnBgDark = document.getElementById("btnBgDark");
    var btnBgLight = document.getElementById("btnBgLight");
    var previewCanvas = document.getElementById("previewCanvas");
    var btnDefaultVal = document.getElementById("btnDefaultVal");

    var sliderSize = document.getElementById("sliderSize");
    var sliderMargin = document.getElementById("sliderMargin");
    var valSize = document.getElementById("valSize");
    var valMargin = document.getElementById("valMargin");

    var sliderWmSize = document.getElementById("sliderWmSize");
    var sliderWmSpace = document.getElementById("sliderWmSpace");
    var sliderWmRot = document.getElementById("sliderWmRot");
    var valWmSize = document.getElementById("valWmSize");
    var valWmSpace = document.getElementById("valWmSpace");
    var valWmRot = document.getElementById("valWmRot");

    var sliderOpacity = document.getElementById("sliderOpacity");
    var valOpacity = document.getElementById("valOpacity");

    var btnSavePreset = document.getElementById("btnSavePreset");
    var btnDeleteLogo = document.getElementById("btnDeleteLogo");
    var btnCloseConfig = document.getElementById("btnCloseConfig");
    var btnCancelConfig = document.getElementById("btnCancelConfig");

    var confirmModal = document.getElementById("confirmModal");
    var confirmMsg = document.getElementById("confirmMsg");
    var btnConfirmCancel = document.getElementById("btnConfirmCancel");
    var btnConfirmOk = document.getElementById("btnConfirmOk");

    var btnCheckUpdate = document.getElementById("btnCheckUpdate");
    var updateModal = document.getElementById("updateModal");
    var updTitle = document.getElementById("updTitle");
    var updMsg = document.getElementById("updMsg");
    var btnUpdClose = document.getElementById("btnUpdClose");
    var btnUpdDownload = document.getElementById("btnUpdDownload");

    function showAlertModal(title, msg) {
        if (updateModal && updTitle && updMsg) {
            updTitle.textContent = title;
            updMsg.textContent = msg;
            if (btnUpdDownload) btnUpdDownload.classList.add("hidden");
            updateModal.classList.remove("hidden");
        } else {
            alert(title + "\n" + msg);
        }
    }

    // ==========================================
    // EXPORT & IMPORT PRESETS (.ZIP - NO PASSWORD)
    // ==========================================
    if (btnExportPresets) {
        btnExportPresets.onclick = function() {
            if (logos.length === 0) return;
            var tempStage = path.join(os.tmpdir(), "SmartLogoExport_" + new Date().getTime());
            ensureDir(tempStage);
            try {
                fs.writeFileSync(path.join(tempStage, "presets.json"), JSON.stringify(logos, null, 2), "utf8");
            } catch (e) {
                deleteFolderRecursive(tempStage);
                return;
            }

            var safeStage = tempStage.replace(/'/g, "''");
            var psScript =
                "Add-Type -AssemblyName System.Windows.Forms; " +
                "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
                "$owner = New-Object System.Windows.Forms.Form; $owner.TopMost = $true; " +
                "$dlg = New-Object System.Windows.Forms.SaveFileDialog; " +
                "$dlg.Title = 'Export Smart Logo Presets (.zip)'; " +
                "$dlg.Filter = 'ZIP Archive (*.zip)|*.zip'; " +
                "$dlg.FileName = 'SmartLogo_Presets.zip'; " +
                "if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { " +
                    "if (Test-Path -LiteralPath $dlg.FileName) { Remove-Item -LiteralPath $dlg.FileName -Force }; " +
                    "[System.IO.Compression.ZipFile]::CreateFromDirectory('" + safeStage + "', $dlg.FileName); " +
                "} " +
                "$owner.Dispose();";

            exec('powershell -NoProfile -Sta -Command "' + psScript + '"', function() {
                deleteFolderRecursive(tempStage);
            });
        };
    }

    if (btnImportPresets) {
        btnImportPresets.onclick = function() {
            if (importZipInput) importZipInput.click();
        };
    }

    if (importZipInput) {
        importZipInput.onchange = function(e) {
            var file = e.target.files[0];
            if (!file || !file.path) return;

            var zipPath = file.path;
            var tempExtract = path.join(os.tmpdir(), "SmartLogoImport_" + new Date().getTime());
            ensureDir(tempExtract);

            var safeZip = zipPath.replace(/'/g, "''");
            var safeOut = tempExtract.replace(/'/g, "''");

            var psScript =
                "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
                "[System.IO.Compression.ZipFile]::ExtractToDirectory('" + safeZip + "', '" + safeOut + "');";

            exec('powershell -NoProfile -Sta -Command "' + psScript + '"', function(err) {
                if (!err) {
                    try {
                        var jsonPath = path.join(tempExtract, "presets.json");
                        if (fs.existsSync(jsonPath)) {
                            var imported = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
                            if (Array.isArray(imported) && imported.length > 0) {
                                var existingIds = {};
                                for (var i = 0; i < logos.length; i++) existingIds[logos[i].id] = true;
                                for (var j = 0; j < imported.length; j++) {
                                    var item = imported[j];
                                    if (item && item.dataUrl && item.name) {
                                        if (!item.id || existingIds[item.id]) {
                                            item.id = String(new Date().getTime() + j);
                                        }
                                        logos.push(cloneLogo(item));
                                        existingIds[item.id] = true;
                                    }
                                }
                                saveToStorage();
                                renderLogoList();
                            }
                        }
                    } catch (parseErr) {}
                }
                deleteFolderRecursive(tempExtract);
            });

            importZipInput.value = "";
        };
    }

    function askConfirm(message, onYes) {
        if (!confirmModal || !confirmMsg) return;
        confirmMsg.textContent = message;
        pendingConfirmAction = onYes;
        confirmModal.classList.remove("hidden");
    }

    if (btnConfirmCancel) {
        btnConfirmCancel.onclick = function() {
            confirmModal.classList.add("hidden");
            pendingConfirmAction = null;
        };
    }

    if (btnConfirmOk) {
        btnConfirmOk.onclick = function() {
            confirmModal.classList.add("hidden");
            if (typeof pendingConfirmAction === "function") {
                var fn = pendingConfirmAction;
                pendingConfirmAction = null;
                fn();
            }
        };
    }

    function showView(viewEl, showTabs) {
        if (viewLibrary) viewLibrary.classList.add("hidden");
        if (viewBatch) viewBatch.classList.add("hidden");
        if (viewBatchPickLogo) viewBatchPickLogo.classList.add("hidden");
        if (viewConfig) viewConfig.classList.add("hidden");
        if (viewSettings) viewSettings.classList.add("hidden");
        if (viewEl) viewEl.classList.remove("hidden");
        if (mainTabBar) mainTabBar.style.display = showTabs ? "flex" : "none";
    }

    if (btnOpenSettings) {
        btnOpenSettings.onclick = function() {
            showView(viewSettings, false);
        };
    }

    if (btnCloseSettings) {
        btnCloseSettings.onclick = function() {
            if (tabPresets) tabPresets.click();
        };
    }

    if (tabPresets) {
        tabPresets.onclick = function() {
            tabPresets.classList.add("active");
            if (tabBatch) tabBatch.classList.remove("active");
            showView(viewLibrary, true);
        };
    }

    if (tabBatch) {
        tabBatch.onclick = function() {
            tabBatch.classList.add("active");
            if (tabPresets) tabPresets.classList.remove("active");
            var isBusy = false;
            for (var i = 0; i < batches.length; i++) {
                if (batches[i].status === "copying" || batches[i].status === "running") {
                    isBusy = true;
                    break;
                }
            }
            if (!isBusy) loadBatchesFromDisk();
            showView(viewBatch, true);
            renderBatchList();
        };
    }

    var catPills = document.querySelectorAll(".cat-pill");
    for (var cp = 0; cp < catPills.length; cp++) {
        (function(btn) {
            btn.onclick = function() {
                activeCategory = btn.getAttribute("data-cat");
                for (var k = 0; k < catPills.length; k++) catPills[k].classList.remove("active");
                btn.classList.add("active");
                renderLogoList();
            };
        })(catPills[cp]);
    }

    function buildBadgeHtml(logo) {
        if (logo.mode === "tiled") {
            return '<div class="wm-badge" title="Watermark Pattern">' + ICON_TILED + '</div>';
        }
        var c = logo.corner || "TR";
        return '<div class="corner-badge" title="Position: ' + c + '">' +
            '<span class="' + (c === 'TL' ? 'active' : '') + '"></span>' +
            '<span class="' + (c === 'TR' ? 'active' : '') + '"></span>' +
            '<span class="' + (c === 'BL' ? 'active' : '') + '"></span>' +
            '<span class="' + (c === 'BR' ? 'active' : '') + '"></span>' +
            '</div>';
    }

    function deleteLogoById(id) {
        var next = [];
        for (var i = 0; i < logos.length; i++) {
            if (logos[i].id !== id) next.push(logos[i]);
        }
        logos = next;
        saveToStorage();
        renderLogoList();
    }

    function reorderLogos(fromId, toId) {
        if (!fromId || !toId || fromId === toId) return;
        var fromIdx = -1, toIdx = -1;
        for (var i = 0; i < logos.length; i++) {
            if (logos[i].id === fromId) fromIdx = i;
            if (logos[i].id === toId) toIdx = i;
        }
        if (fromIdx === -1 || toIdx === -1) return;
        var moved = logos.splice(fromIdx, 1)[0];
        logos.splice(toIdx, 0, moved);
        saveToStorage();
        renderLogoList();
    }

    function renderLogoList() {
        if (!logoList) return;
        logoList.innerHTML = "";
        var filtered = [];
        for (var f = 0; f < logos.length; f++) {
            var item = logos[f];
            var cat = item.category || "Studio";
            var isWm = (item.mode === "tiled" || cat === "Watermark");
            if (activeCategory === "All") {
                filtered.push(item);
            } else if (activeCategory === "Watermark") {
                if (isWm) filtered.push(item);
            } else {
                if (cat === activeCategory && item.mode !== "tiled") filtered.push(item);
            }
        }

        if (filtered.length === 0) {
            logoList.innerHTML = '<div class="empty-msg">No PNG presets here.<br>Click <b>+ PNG</b> above to add.</div>';
            return;
        }

        for (var i = 0; i < filtered.length; i++) {
            (function(logo) {
                var row = document.createElement("div");
                row.className = "layer-row";
                row.setAttribute("draggable", "true");

                var op = (logo.opacity !== undefined) ? logo.opacity : (logo.mode === "tiled" ? 50 : 100);
                var specText = (logo.mode === "tiled")
                    ? ('Full Watermark &middot; ' + op + '%')
                    : (logo.refSize + 'px &middot; M:' + logo.refMargin + ' &middot; ' + op + '%');

                row.innerHTML =
                    '<div class="layer-thumb"><img src="' + logo.dataUrl + '" alt=""></div>' +
                    '<div class="layer-info">' +
                        '<div class="layer-name">' + logo.name + '</div>' +
                        '<div class="layer-spec">' + specText + '</div>' +
                    '</div>' +
                    buildBadgeHtml(logo) +
                    '<button class="row-icon-btn edit-btn" title="Edit Preset">' + ICON_GEAR + '</button>' +
                    '<button class="row-icon-btn del-btn" title="Delete Preset">' + ICON_TRASH + '</button>';

                row.ondragstart = function(e) {
                    dragSourceId = logo.id;
                    row.classList.add("dragging");
                    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
                };
                row.ondragend = function() {
                    row.classList.remove("dragging");
                    dragSourceId = null;
                };
                row.ondragover = function(e) {
                    if (!dragSourceId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    row.classList.add("drag-target");
                };
                row.ondragleave = function() {
                    row.classList.remove("drag-target");
                };
                row.ondrop = function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    row.classList.remove("drag-target");
                    if (dragSourceId && dragSourceId !== logo.id) {
                        reorderLogos(dragSourceId, logo.id);
                    }
                };

                row.onclick = function() { placeLogoNow(logo); };

                row.querySelector(".edit-btn").onclick = function(e) {
                    e.stopPropagation();
                    var copy = cloneLogo(logo);
                    copy.isNew = false;
                    openConfigPanel(copy);
                };

                row.querySelector(".del-btn").onclick = function(e) {
                    e.stopPropagation();
                    askConfirm('Delete logo preset "' + logo.name + '"?', function() {
                        deleteLogoById(logo.id);
                    });
                };

                logoList.appendChild(row);
            })(filtered[i]);
        }
    }

    // ==========================================
    // SHARED RENDER ENGINE (AUTO FULL-CANVAS WATERMARK)
    // ==========================================
    function drawPresetOnContext(ctx, docW, docH, logoImg, preset) {
        var refScaleBase = Math.sqrt(4000 * 6000);
        var ratio = Math.sqrt(docW * docH) / refScaleBase;
        var opacity = ((preset.opacity !== undefined) ? preset.opacity : 100) / 100;

        ctx.save();
        ctx.globalAlpha = opacity;

        if (preset.mode === "tiled") {
            var targetDim = (preset.wmSize || 500) * ratio;
            var space = (preset.wmSpace || 300) * ratio;
            var rotRad = ((preset.wmRot !== undefined) ? preset.wmRot : -35) * Math.PI / 180;

            var drawW = logoImg.naturalWidth || 100;
            var drawH = logoImg.naturalHeight || 100;
            if (drawW >= drawH) {
                drawH = drawH * (targetDim / drawW);
                drawW = targetDim;
            } else {
                drawW = drawW * (targetDim / drawH);
                drawH = targetDim;
            }

            var stepX = Math.max(4, drawW + space);
            var stepY = Math.max(4, drawH + space);

            var diag = Math.sqrt(docW * docW + docH * docH);
            var halfCols = Math.ceil((diag / 2) / stepX) + 1;
            var halfRows = Math.ceil((diag / 2) / stepY) + 1;

            ctx.translate(docW / 2, docH / 2);
            ctx.rotate(rotRad);

            for (var r = -halfRows; r <= halfRows; r++) {
                var rowOffset = (r % 2 !== 0) ? (stepX / 2) : 0;
                for (var c = -halfCols; c <= halfCols; c++) {
                    var cx = c * stepX + rowOffset;
                    var cy = r * stepY;
                    ctx.drawImage(logoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
                }
            }
        } else {
            var targetMaxDim = (preset.refSize || 400) * ratio;
            var targetMargin = ((preset.refMargin !== undefined) ? preset.refMargin : 100) * ratio;

            var sW = logoImg.naturalWidth || 100;
            var sH = logoImg.naturalHeight || 100;
            if (sW >= sH) {
                sH = sH * (targetMaxDim / sW);
                sW = targetMaxDim;
            } else {
                sW = sW * (targetMaxDim / sH);
                sH = targetMaxDim;
            }

            var x = 0, y = 0;
            var corner = preset.corner || "TR";
            if (corner === "TL") { x = targetMargin; y = targetMargin; }
            else if (corner === "TR") { x = docW - targetMargin - sW; y = targetMargin; }
            else if (corner === "BL") { x = targetMargin; y = docH - targetMargin - sH; }
            else { x = docW - targetMargin - sW; y = docH - targetMargin - sH; }

            ctx.drawImage(logoImg, x, y, sW, sH);
        }

        ctx.restore();
    }

    // ==========================================
    // CONFIG PANEL LOGIC (MAX 1000PX CHECK)
    // ==========================================
    if (btnAddLogo && fileInput) {
        btnAddLogo.onclick = function() { fileInput.click(); };

        fileInput.onchange = function(e) {
            var file = e.target.files[0];
            if (!file) return;

            if (file.type !== "image/png" && file.name.toLowerCase().indexOf(".png") === -1) {
                fileInput.value = "";
                return;
            }

            var reader = new FileReader();
            reader.onload = function(ev) {
                var dataUrl = ev.target.result;
                var checkImg = new Image();
                checkImg.onload = function() {
                    if (checkImg.naturalWidth > 1000 || checkImg.naturalHeight > 1000) {
                        showAlertModal(
                            "Image Too Large",
                            "Logo size (" + checkImg.naturalWidth + "x" + checkImg.naturalHeight + "px) exceeds 1000px limit. Please use a PNG 1000px or smaller."
                        );
                        return;
                    }

                    var startAsWm = (activeCategory === "Watermark");
                    currentEditLogo = {
                        id: String(new Date().getTime()),
                        name: file.name.replace(/\.png$/i, ""),
                        dataUrl: dataUrl,
                        mode: startAsWm ? "tiled" : "single",
                        category: (activeCategory !== "All") ? activeCategory : "Studio",
                        refSize: 400,
                        refMargin: 100,
                        corner: "TR",
                        opacity: startAsWm ? 50 : 100,
                        wmSize: 500,
                        wmSpace: 300,
                        wmRot: -35,
                        isNew: true
                    };
                    openConfigPanel(currentEditLogo);
                };
                checkImg.src = dataUrl;
            };
            reader.readAsDataURL(file);
            fileInput.value = "";
        };
    }

    function applyOpacityLimitsForMode(resetToDefault) {
        if (!currentEditLogo || !sliderOpacity) return;
        if (currentEditLogo.mode === "tiled") {
            sliderOpacity.min = 10;
            sliderOpacity.max = 75;
            if (resetToDefault) {
                currentEditLogo.opacity = 50;
            } else {
                if (currentEditLogo.opacity > 75) currentEditLogo.opacity = 50;
                if (currentEditLogo.opacity < 10) currentEditLogo.opacity = 10;
            }
        } else {
            sliderOpacity.min = 5;
            sliderOpacity.max = 100;
            if (resetToDefault) {
                currentEditLogo.opacity = 100;
            }
        }
        sliderOpacity.value = currentEditLogo.opacity;
    }

    function openConfigPanel(logo) {
        currentEditLogo = logo;
        var cfgTitle = document.getElementById("configTitle");
        if (cfgTitle) cfgTitle.textContent = logo.name;
        if (btnDeleteLogo) btnDeleteLogo.style.display = logo.isNew ? "none" : "block";

        if (sliderSize) sliderSize.value = logo.refSize;
        if (sliderMargin) sliderMargin.value = logo.refMargin;
        if (sliderWmSize) sliderWmSize.value = logo.wmSize;
        if (sliderWmSpace) sliderWmSpace.value = logo.wmSpace;
        if (sliderWmRot) sliderWmRot.value = logo.wmRot;

        applyOpacityLimitsForMode(false);
        updateConfigCategoryButtons();
        updateModeUI();
        updateCornerButtons();

        previewImgObj = new Image();
        previewImgObj.onload = function() { updatePreviewCanvas(); };
        previewImgObj.src = logo.dataUrl;

        showView(viewConfig, false);
    }

    var cfgCatBtns = document.querySelectorAll(".cfg-cat-btn");
    for (var cc = 0; cc < cfgCatBtns.length; cc++) {
        (function(btn) {
            btn.onclick = function() {
                if (!currentEditLogo) return;
                currentEditLogo.category = btn.getAttribute("data-cat");
                updateConfigCategoryButtons();
            };
        })(cfgCatBtns[cc]);
    }

    function updateConfigCategoryButtons() {
        for (var i = 0; i < cfgCatBtns.length; i++) {
            if (cfgCatBtns[i].getAttribute("data-cat") === currentEditLogo.category) {
                cfgCatBtns[i].classList.add("active");
            } else {
                cfgCatBtns[i].classList.remove("active");
            }
        }
    }

    function updateModeUI() {
        if (currentEditLogo.mode === "tiled") {
            if (btnModeTiled) btnModeTiled.classList.add("active");
            if (btnModeSingle) btnModeSingle.classList.remove("active");
            if (singleControls) singleControls.classList.add("hidden");
            if (tiledControls) tiledControls.classList.remove("hidden");
        } else {
            if (btnModeSingle) btnModeSingle.classList.add("active");
            if (btnModeTiled) btnModeTiled.classList.remove("active");
            if (tiledControls) tiledControls.classList.add("hidden");
            if (singleControls) singleControls.classList.remove("hidden");
        }
    }

    if (btnModeSingle) {
        btnModeSingle.onclick = function() {
            if (!currentEditLogo) return;
            currentEditLogo.mode = "single";
            if (currentEditLogo.category === "Watermark") {
                currentEditLogo.category = "Studio";
                updateConfigCategoryButtons();
            }
            applyOpacityLimitsForMode(true);
            updateModeUI();
            updatePreviewCanvas();
        };
    }

    if (btnModeTiled) {
        btnModeTiled.onclick = function() {
            if (!currentEditLogo) return;
            currentEditLogo.mode = "tiled";
            currentEditLogo.category = "Watermark";
            updateConfigCategoryButtons();
            applyOpacityLimitsForMode(true);
            updateModeUI();
            updatePreviewCanvas();
        };
    }

    if (btnDefaultVal) {
        btnDefaultVal.onclick = function() {
            if (sliderSize) sliderSize.value = 400;
            if (sliderMargin) sliderMargin.value = 100;
            if (sliderOpacity) sliderOpacity.value = 100;
            if (currentEditLogo) {
                currentEditLogo.corner = "TR";
                updateCornerButtons();
            }
            updatePreviewCanvas();
        };
    }

    function updateCornerButtons() {
        var btns = document.querySelectorAll(".pos-btn");
        for (var i = 0; i < btns.length; i++) {
            if (btns[i].getAttribute("data-corner") === currentEditLogo.corner) {
                btns[i].classList.add("active");
            } else {
                btns[i].classList.remove("active");
            }
        }
    }

    var posBtns = document.querySelectorAll(".pos-btn");
    for (var p = 0; p < posBtns.length; p++) {
        (function(btn) {
            btn.onclick = function() {
                if (!currentEditLogo) return;
                currentEditLogo.corner = btn.getAttribute("data-corner");
                updateCornerButtons();
                updatePreviewCanvas();
            };
        })(posBtns[p]);
    }

    if (btnOrientV) {
        btnOrientV.onclick = function() {
            btnOrientV.classList.add("active");
            if (btnOrientH) btnOrientH.classList.remove("active");
            if (previewCanvas) { previewCanvas.width = 88; previewCanvas.height = 132; }
            updatePreviewCanvas();
        };
    }

    if (btnOrientH) {
        btnOrientH.onclick = function() {
            btnOrientH.classList.add("active");
            if (btnOrientV) btnOrientV.classList.remove("active");
            if (previewCanvas) { previewCanvas.width = 132; previewCanvas.height = 88; }
            updatePreviewCanvas();
        };
    }

    if (btnBgDark) {
        btnBgDark.onclick = function() {
            btnBgDark.classList.add("active");
            if (btnBgLight) btnBgLight.classList.remove("active");
            if (previewCanvas) previewCanvas.classList.remove("bg-white");
        };
    }

    if (btnBgLight) {
        btnBgLight.onclick = function() {
            btnBgLight.classList.add("active");
            if (btnBgDark) btnBgDark.classList.remove("active");
            if (previewCanvas) previewCanvas.classList.add("bg-white");
        };
    }

    function syncSlidersToEditObj() {
        if (!currentEditLogo) return;
        currentEditLogo.refSize = parseInt(sliderSize.value, 10);
        currentEditLogo.refMargin = parseInt(sliderMargin.value, 10);
        currentEditLogo.wmSize = parseInt(sliderWmSize.value, 10);
        currentEditLogo.wmSpace = parseInt(sliderWmSpace.value, 10);
        currentEditLogo.wmRot = parseInt(sliderWmRot.value, 10);

        var op = parseInt(sliderOpacity.value, 10);
        if (currentEditLogo.mode === "tiled") {
            if (op > 75) op = 75;
            if (op < 10) op = 10;
        }
        currentEditLogo.opacity = op;

        if (valSize) valSize.textContent = currentEditLogo.refSize;
        if (valMargin) valMargin.textContent = currentEditLogo.refMargin;
        if (valWmSize) valWmSize.textContent = currentEditLogo.wmSize;
        if (valWmSpace) valWmSpace.textContent = currentEditLogo.wmSpace;
        if (valWmRot) valWmRot.textContent = currentEditLogo.wmRot;
        if (valOpacity) valOpacity.textContent = currentEditLogo.opacity;
    }

    function updatePreviewCanvas() {
        syncSlidersToEditObj();
        if (!currentEditLogo || !previewImgObj || !previewImgObj.complete || !previewCanvas) return;

        var w = previewCanvas.width;
        var h = previewCanvas.height;
        var ctx = previewCanvas.getContext("2d");
        ctx.clearRect(0, 0, w, h);
        drawPresetOnContext(ctx, w, h, previewImgObj, currentEditLogo);
    }

    if (sliderSize) sliderSize.oninput = updatePreviewCanvas;
    if (sliderMargin) sliderMargin.oninput = updatePreviewCanvas;
    if (sliderWmSize) sliderWmSize.oninput = updatePreviewCanvas;
    if (sliderWmSpace) sliderWmSpace.oninput = updatePreviewCanvas;
    if (sliderWmRot) sliderWmRot.oninput = updatePreviewCanvas;
    if (sliderOpacity) sliderOpacity.oninput = updatePreviewCanvas;

    if (btnCloseConfig) btnCloseConfig.onclick = function() { tabPresets.click(); };
    if (btnCancelConfig) btnCancelConfig.onclick = function() { tabPresets.click(); };

    if (btnSavePreset) {
        btnSavePreset.onclick = function() {
            syncSlidersToEditObj();
            if (currentEditLogo.mode === "tiled") {
                currentEditLogo.category = "Watermark";
            }
            if (currentEditLogo.isNew) {
                delete currentEditLogo.isNew;
                logos.push(currentEditLogo);
            } else {
                for (var i = 0; i < logos.length; i++) {
                    if (logos[i].id === currentEditLogo.id) {
                        logos[i] = currentEditLogo;
                        break;
                    }
                }
            }
            saveToStorage();
            renderLogoList();
            tabPresets.click();
        };
    }

    if (btnDeleteLogo) {
        btnDeleteLogo.onclick = function() {
            askConfirm('Delete logo preset "' + currentEditLogo.name + '"?', function() {
                deleteLogoById(currentEditLogo.id);
                tabPresets.click();
            });
        };
    }

    // ==========================================
    // SINGLE PHOTO PLACEMENT IN PHOTOSHOP (AUTO-SCALED FROM 4000x6000)
    // ==========================================
    function escJsxString(str) {
        return String(str || "")
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r?\n/g, " ");
    }

    function buildSingleLogoJsx(logoFilePath, layerName, refSize, refMargin, corner, opacityVal) {
        var safePath = String(logoFilePath || "").replace(/\\/g, "/").replace(/"/g, '\\"');
        var safeName = escJsxString(layerName || "Logo");
        var safeCorner = escJsxString(corner || "TR");

        return [
            '(function() {',
            '    if (!app.documents.length) return "NO_DOC";',
            '    var origUnits = app.preferences.rulerUnits;',
            '    app.preferences.rulerUnits = Units.PIXELS;',
            '    try {',
            '        var doc = app.activeDocument;',
            '        var docW = doc.width.as("px");',
            '        var docH = doc.height.as("px");',
            '        var logoFile = new File("' + safePath + '");',
            '        if (!logoFile.exists) return "NO_FILE";',
            '        var logoDoc = app.open(logoFile);',
            '        if (logoDoc.layers.length > 1) {',
            '            try { logoDoc.flatten(); } catch (fe) {}',
            '        }',
            '        var dupLayer = logoDoc.activeLayer.duplicate(doc, ElementPlacement.PLACEATBEGINNING);',
            '        logoDoc.close(SaveOptions.DONOTSAVECHANGES);',
            '        app.activeDocument = doc;',
            '        doc.activeLayer = dupLayer;',
            '        dupLayer.name = "' + safeName + '";',
            '        var refScaleBase = Math.sqrt(4000 * 6000);',
            '        var ratio = Math.sqrt(docW * docH) / refScaleBase;',
            '        var targetMaxDim = (' + Number(refSize || 400) + ') * ratio;',
            '        var targetMargin = (' + Number(refMargin !== undefined ? refMargin : 100) + ') * ratio;',
            '        var b0 = dupLayer.bounds;',
            '        var curW = b0[2].as("px") - b0[0].as("px");',
            '        var curH = b0[3].as("px") - b0[1].as("px");',
            '        var curMax = Math.max(curW, curH);',
            '        if (curMax > 0 && targetMaxDim > 0) {',
            '            var scalePct = (targetMaxDim / curMax) * 100;',
            '            dupLayer.resize(scalePct, scalePct, AnchorPosition.MIDDLECENTER);',
            '        }',
            '        var b1 = dupLayer.bounds;',
            '        var lx = b1[0].as("px");',
            '        var ly = b1[1].as("px");',
            '        var lw = b1[2].as("px") - lx;',
            '        var lh = b1[3].as("px") - ly;',
            '        var tx = targetMargin;',
            '        var ty = targetMargin;',
            '        var c = "' + safeCorner + '";',
            '        if (c === "TR") {',
            '            tx = docW - targetMargin - lw;',
            '            ty = targetMargin;',
            '        } else if (c === "BL") {',
            '            tx = targetMargin;',
            '            ty = docH - targetMargin - lh;',
            '        } else if (c === "BR") {',
            '            tx = docW - targetMargin - lw;',
            '            ty = docH - targetMargin - lh;',
            '        }',
            '        dupLayer.translate(tx - lx, ty - ly);',
            '        dupLayer.opacity = ' + Number(opacityVal !== undefined ? opacityVal : 100) + ';',
            '        return "OK";',
            '    } catch (err) {',
            '        return "ERR:" + err.message;',
            '    } finally {',
            '        app.preferences.rulerUnits = origUnits;',
            '    }',
            '})();'
        ].join("\n");
    }

    function buildFullOverlayJsx(overlayFilePath, layerName, opacityVal) {
        var safePath = String(overlayFilePath || "").replace(/\\/g, "/").replace(/"/g, '\\"');
        var safeName = escJsxString(layerName || "Watermark");

        return [
            '(function() {',
            '    if (!app.documents.length) return "NO_DOC";',
            '    var origUnits = app.preferences.rulerUnits;',
            '    app.preferences.rulerUnits = Units.PIXELS;',
            '    try {',
            '        var doc = app.activeDocument;',
            '        var docW = doc.width.as("px");',
            '        var docH = doc.height.as("px");',
            '        var wmFile = new File("' + safePath + '");',
            '        if (!wmFile.exists) return "NO_FILE";',
            '        var wmDoc = app.open(wmFile);',
            '        if (wmDoc.layers.length > 1) {',
            '            try { wmDoc.flatten(); } catch (fe) {}',
            '        }',
            '        var dupLayer = wmDoc.activeLayer.duplicate(doc, ElementPlacement.PLACEATBEGINNING);',
            '        wmDoc.close(SaveOptions.DONOTSAVECHANGES);',
            '        app.activeDocument = doc;',
            '        doc.activeLayer = dupLayer;',
            '        dupLayer.name = "' + safeName + '";',
            '        var b0 = dupLayer.bounds;',
            '        var curW = b0[2].as("px") - b0[0].as("px");',
            '        var curH = b0[3].as("px") - b0[1].as("px");',
            '        if (curW > 0 && curH > 0) {',
            '            dupLayer.resize((docW / curW) * 100, (docH / curH) * 100, AnchorPosition.MIDDLECENTER);',
            '        }',
            '        var b1 = dupLayer.bounds;',
            '        dupLayer.translate(-b1[0].as("px"), -b1[1].as("px"));',
            '        dupLayer.opacity = ' + Number(opacityVal !== undefined ? opacityVal : 50) + ';',
            '        return "OK";',
            '    } catch (err) {',
            '        return "ERR:" + err.message;',
            '    } finally {',
            '        app.preferences.rulerUnits = origUnits;',
            '    }',
            '})();'
        ].join("\n");
    }

    function placeLogoNow(logo) {
        if (!logo) return;

        if (logo.mode === "tiled") {
            var sizeScript = [
                '(function() {',
                '    if (!app.documents.length) return "NO_DOC";',
                '    var origUnits = app.preferences.rulerUnits;',
                '    app.preferences.rulerUnits = Units.PIXELS;',
                '    try {',
                '        var w = Math.round(app.activeDocument.width.as("px"));',
                '        var h = Math.round(app.activeDocument.height.as("px"));',
                '        return w + "," + h;',
                '    } catch (e) {',
                '        return "ERR:" + e.message;',
                '    } finally {',
                '        app.preferences.rulerUnits = origUnits;',
                '    }',
                '})();'
            ].join("\n");

            csInterface.evalScript(sizeScript, function(res) {
                if (!res || res === "NO_DOC") {
                    showAlertModal("No Document", "Photoshop ထဲမှာ ပုံတစ်ပုံ ဖွင့်ထားပါ။");
                    return;
                }
                if (String(res).indexOf("ERR:") === 0) {
                    showAlertModal("Document Error", res);
                    return;
                }

                var parts = String(res).split(",");
                var docW = parseInt(parts[0], 10);
                var docH = parseInt(parts[1], 10);
                if (!docW || !docH) return;

                var img = new Image();
                img.onload = function() {
                    var canvas = document.createElement("canvas");
                    canvas.width = docW;
                    canvas.height = docH;
                    var ctx = canvas.getContext("2d");
                    var tempPreset = cloneLogo(logo);
                    tempPreset.opacity = 100;
                    drawPresetOnContext(ctx, docW, docH, img, tempPreset);

                    var b64 = canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
                    ensureDir(DATA_ROOT);
                    var tempPng = path.join(DATA_ROOT, "_slp_wm_" + new Date().getTime() + ".png");
                    try {
                        fs.writeFileSync(tempPng, toBufferFromBase64(b64));
                    } catch (e) {
                        showAlertModal("File Write Error", e.message);
                        return;
                    }

                    var opVal = (logo.opacity !== undefined) ? logo.opacity : 50;
                    if (opVal > 75) opVal = 75;
                    if (opVal < 10) opVal = 10;

                    var jsxOverlay = buildFullOverlayJsx(tempPng, "Watermark - " + logo.name, opVal);
                    csInterface.evalScript(jsxOverlay, function(r) {
                        try { if (fs.existsSync(tempPng)) fs.unlinkSync(tempPng); } catch (e) {}
                        if (r !== "OK") {
                            showAlertModal("Watermark Error", "Photoshop response: " + (r || "Empty"));
                        }
                    });
                };
                img.src = logo.dataUrl;
            });
            return;
        }

        // Single Logo Placement
        var b64Data = (logo.dataUrl || "").split(",")[1];
        if (!b64Data) {
            showAlertModal("Preset Error", "Logo PNG data မရှိပါ။");
            return;
        }

        ensureDir(DATA_ROOT);
        var tempLogo = path.join(DATA_ROOT, "_slp_single_" + new Date().getTime() + ".png");
        try {
            fs.writeFileSync(tempLogo, toBufferFromBase64(b64Data));
        } catch (e) {
            showAlertModal("File Write Error", e.message);
            return;
        }

        var opSingle = (logo.opacity !== undefined) ? logo.opacity : 100;
        var jsxSingle = buildSingleLogoJsx(
            tempLogo,
            logo.name,
            logo.refSize || 400,
            logo.refMargin !== undefined ? logo.refMargin : 100,
            logo.corner || "TR",
            opSingle
        );

        csInterface.evalScript(jsxSingle, function(r) {
            try { if (fs.existsSync(tempLogo)) fs.unlinkSync(tempLogo); } catch (e) {}
            if (r === "NO_DOC") {
                showAlertModal("No Document", "Photoshop ထဲမှာ ပုံတစ်ပုံ ဖွင့်ထားပါ။");
            } else if (r !== "OK") {
                showAlertModal("Place Error", "Photoshop response: " + (r || "Empty"));
            }
        });
    }

    // ==========================================
    // SILENT BATCH PROCESSING (BROWSE OR DRAG & DROP)
    // ==========================================
    function getNextBatchFolder() {
        ensureDir(BATCH_ROOT);
        var num = 1;
        while (true) {
            var folderName = "Batch_" + pad3(num);
            var fullPath = path.join(BATCH_ROOT, folderName);
            if (!fs.existsSync(fullPath)) {
                ensureDir(fullPath);
                return { name: folderName, dir: fullPath };
            }
            num++;
        }
    }

    function fileToDataUrl(filePath) {
        var ext = path.extname(filePath).toLowerCase();
        var mime = "image/jpeg";
        if (ext === ".png") mime = "image/png";
        else if (ext === ".webp") mime = "image/webp";
        var buf = fs.readFileSync(filePath);
        return "data:" + mime + ";base64," + buf.toString("base64");
    }

    function handleSelectedFiles(fileList) {
        var validExt = [".jpg", ".jpeg", ".png", ".webp"];
        var validFiles = [];
        for (var i = 0; i < fileList.length; i++) {
            var f = fileList[i];
            var fName = f.name || (f.path ? path.basename(f.path) : "");
            if (fName && validExt.indexOf(path.extname(fName).toLowerCase()) !== -1) {
                validFiles.push(f);
            }
        }
        if (validFiles.length === 0) return;

        var folder = getNextBatchFolder();
        var batchEntry = {
            id: folder.name,
            name: folder.name,
            outputDir: folder.dir,
            files: [],
            thumbPath: "",
            status: "copying",
            progress: "0/" + validFiles.length
        };
        batches.unshift(batchEntry);
        renderBatchList();

        var idx = 0;
        function copyNextFile() {
            if (idx >= validFiles.length) {
                if (batchEntry.files.length > 0) {
                    try {
                        batchEntry.thumbPath = encodeURI("file:///" + batchEntry.files[0].replace(/\\/g, "/")).replace(/#/g, "%23");
                    } catch (e) {}
                    batchEntry.status = "ready";
                } else {
                    batchEntry.status = "empty";
                }
                renderBatchList();
                return;
            }

            var fileObj = validFiles[idx];
            var origName = fileObj.name || path.basename(fileObj.path);
            var destPath = path.join(folder.dir, origName);

            if (fs.existsSync(destPath)) {
                var ext = path.extname(origName);
                var base = path.basename(origName, ext);
                destPath = path.join(folder.dir, base + "_" + (idx + 1) + ext);
            }

            if (fileObj.path && fs.existsSync(fileObj.path)) {
                try {
                    fs.writeFileSync(destPath, fs.readFileSync(fileObj.path));
                    batchEntry.files.push(destPath);
                } catch (e) {}
                idx++;
                batchEntry.progress = idx + "/" + validFiles.length;
                renderBatchList();
                setTimeout(copyNextFile, 5);
            } else {
                var reader = new FileReader();
                reader.onload = function(ev) {
                    try {
                        var b64 = ev.target.result.split(",")[1];
                        fs.writeFileSync(destPath, toBufferFromBase64(b64));
                        batchEntry.files.push(destPath);
                    } catch (e) {}
                    idx++;
                    batchEntry.progress = idx + "/" + validFiles.length;
                    renderBatchList();
                    setTimeout(copyNextFile, 5);
                };
                reader.onerror = function() {
                    idx++;
                    setTimeout(copyNextFile, 5);
                };
                reader.readAsDataURL(fileObj);
            }
        }

        copyNextFile();
    }

    if (dropZone && batchFileInput) {
        dropZone.onclick = function() { batchFileInput.click(); };
        batchFileInput.onchange = function(e) {
            if (e.target.files && e.target.files.length > 0) {
                handleSelectedFiles(e.target.files);
            }
            batchFileInput.value = "";
        };
    }

    if (dropZone) {
        dropZone.ondragover = function(e) {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add("dragover");
        };
        dropZone.ondragleave = function(e) {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove("dragover");
        };
        dropZone.ondrop = function(e) {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove("dragover");
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                handleSelectedFiles(e.dataTransfer.files);
            }
        };
    }

    function deleteBatchById(batch) {
        deleteFolderRecursive(batch.outputDir);
        removeBatchState(batch.name);
        var next = [];
        for (var i = 0; i < batches.length; i++) {
            if (batches[i].id !== batch.id) next.push(batches[i]);
        }
        batches = next;
        renderBatchList();
    }

    function renderBatchList() {
        if (!batchList) return;
        batchList.innerHTML = "";
        if (batches.length === 0) {
            batchList.innerHTML = '<div class="empty-msg">No batch folders yet.<br>Click above to browse or drop photos.</div>';
            return;
        }

        for (var i = 0; i < batches.length; i++) {
            (function(b) {
                var row = document.createElement("div");
                row.className = "layer-row";

                var actionHtml = "";
                if (b.status === "copying") actionHtml = '<button class="btn-batch-action" disabled>' + (b.progress || "...") + '</button>';
                else if (b.status === "ready") actionHtml = '<button class="btn-batch-action">Start</button>';
                else if (b.status === "running") actionHtml = '<button class="btn-batch-action" disabled>' + (b.progress || "...") + '</button>';
                else if (b.status === "empty") actionHtml = '<button class="btn-batch-action" disabled>Empty</button>';
                else actionHtml = '<button class="btn-batch-action">Copy</button>';

                var statusLabel = b.status === "done" ? "Done"
                    : (b.status === "running" ? "Applying Logo..."
                    : (b.status === "copying" ? "Copying..."
                    : (b.status === "empty" ? "Empty" : "Ready")));

                var thumbHtml = b.thumbPath ? '<img src="' + b.thumbPath + '" alt="">' : '';

                row.innerHTML =
                    '<div class="layer-thumb batch-thumb">' + thumbHtml + '</div>' +
                    '<div class="layer-info">' +
                        '<div class="layer-name">' + b.name + '</div>' +
                        '<div class="layer-spec">' + b.files.length + ' photos &middot; ' + statusLabel + '</div>' +
                    '</div>' +
                    '<div class="batch-btns">' +
                        '<button class="btn-view" title="Open Folder">View</button>' +
                        actionHtml +
                        '<button class="row-icon-btn del-btn" title="Delete Folder">' + ICON_TRASH + '</button>' +
                    '</div>';

                row.querySelector(".btn-view").onclick = function(e) {
                    e.stopPropagation();
                    exec('explorer.exe "' + b.outputDir + '"');
                };

                var btn = row.querySelector(".btn-batch-action");
                if (b.status === "ready") {
                    btn.onclick = function(e) {
                        e.stopPropagation();
                        openBatchLogoPicker(b);
                    };
                } else if (b.status === "done") {
                    btn.onclick = function(e) {
                        e.stopPropagation();
                        copyBatchFilesToClipboard(b.outputDir, btn);
                    };
                }

                row.querySelector(".del-btn").onclick = function(e) {
                    e.stopPropagation();
                    askConfirm('Delete "' + b.name + '" and its files?', function() {
                        deleteBatchById(b);
                    });
                };

                batchList.appendChild(row);
            })(batches[i]);
        }
    }

    function openBatchLogoPicker(batch) {
        if (logos.length === 0 || !pickLogoList) return;
        if (pickLogoTitle) pickLogoTitle.textContent = "Logo for " + batch.name;
        pickLogoList.innerHTML = "";

        for (var i = 0; i < logos.length; i++) {
            (function(logo) {
                var row = document.createElement("div");
                row.className = "layer-row";
                var op = (logo.opacity !== undefined) ? logo.opacity : (logo.mode === "tiled" ? 50 : 100);
                var specText = (logo.mode === "tiled")
                    ? ('Full Watermark &middot; ' + op + '%')
                    : (logo.refSize + 'px &middot; M:' + logo.refMargin + ' &middot; ' + op + '%');

                row.innerHTML =
                    '<div class="layer-thumb"><img src="' + logo.dataUrl + '" alt=""></div>' +
                    '<div class="layer-info">' +
                        '<div class="layer-name">' + logo.name + '</div>' +
                        '<div class="layer-spec">' + specText + '</div>' +
                    '</div>' +
                    buildBadgeHtml(logo);
                row.onclick = function() { runHiddenBatchWithLogo(batch, logo); };
                pickLogoList.appendChild(row);
            })(logos[i]);
        }

        showView(viewBatchPickLogo, false);
    }

    if (btnClosePick) btnClosePick.onclick = function() { tabBatch.click(); };
    if (btnCancelPick) btnCancelPick.onclick = function() { tabBatch.click(); };

    function runHiddenBatchWithLogo(batch, logo) {
        batch.status = "running";
        batch.progress = "0/" + batch.files.length;
        tabBatch.click();
        renderBatchList();

        var logoImg = new Image();
        logoImg.onerror = function() {
            batch.status = "ready";
            renderBatchList();
        };
        logoImg.onload = function() {
            var idx = 0;

            function processNext() {
                if (idx >= batch.files.length) {
                    batch.status = "done";
                    saveBatchState(batch.name, "done");
                    renderBatchList();
                    return;
                }

                var copiedFilePath = batch.files[idx];
                var dataUrl;
                try { dataUrl = fileToDataUrl(copiedFilePath); }
                catch (err) { idx++; processNext(); return; }

                var photoImg = new Image();
                photoImg.onerror = function() { idx++; processNext(); };
                photoImg.onload = function() {
                    try {
                        var docW = photoImg.naturalWidth;
                        var docH = photoImg.naturalHeight;

                        var canvas = document.createElement("canvas");
                        canvas.width = docW;
                        canvas.height = docH;
                        var ctx = canvas.getContext("2d");
                        ctx.drawImage(photoImg, 0, 0, docW, docH);
                        drawPresetOnContext(ctx, docW, docH, logoImg, logo);

                        var base64Jpg = canvas.toDataURL("image/jpeg", 0.96).replace(/^data:image\/jpeg;base64,/, "");
                        var baseName = path.basename(copiedFilePath, path.extname(copiedFilePath));
                        var outFile = path.join(batch.outputDir, baseName + ".jpg");

                        if (copiedFilePath.toLowerCase() !== outFile.toLowerCase()) {
                            try { fs.unlinkSync(copiedFilePath); } catch (delErr) {}
                        }
                        fs.writeFileSync(outFile, toBufferFromBase64(base64Jpg));
                    } catch (e) {}

                    idx++;
                    batch.progress = idx + "/" + batch.files.length;
                    renderBatchList();
                    setTimeout(processNext, 15);
                };
                photoImg.src = dataUrl;
            }

            processNext();
        };
        logoImg.src = logo.dataUrl;
    }

    function copyBatchFilesToClipboard(outputDir, btnEl) {
        var safeDir = outputDir.replace(/'/g, "''");
        var psScript = "Add-Type -AssemblyName System.Windows.Forms; " +
            "$col = New-Object System.Collections.Specialized.StringCollection; " +
            "Get-ChildItem -LiteralPath '" + safeDir + "' -File | ForEach-Object { [void]$col.Add($_.FullName) }; " +
            "if ($col.Count -gt 0) { [System.Windows.Forms.Clipboard]::SetFileDropList($col) }";
        var cmd = 'powershell -NoProfile -Sta -Command "' + psScript + '"';
        exec(cmd, function(err) {
            if (!err && btnEl) {
                btnEl.textContent = "Copied";
                setTimeout(function() { btnEl.textContent = "Copy"; }, 1200);
            }
        });
    }

    // ==========================================
    // SILENT AUTO-UPDATE (POWERSHELL + LOOP GUARD)
    // ==========================================
    var APP_VERSION = "2.14";
    var VERSION_JSON_URL = "https://minkhant1999dev.github.io/SmartLogoPlacer/version.json";

    var appVersionBadge = document.getElementById("appVersionBadge");
    if (appVersionBadge) appVersionBadge.textContent = "v" + APP_VERSION;

    function isNewerVersion(remoteVer, localVer) {
        var r = String(remoteVer).split(".");
        var l = String(localVer).split(".");
        var maxLen = Math.max(r.length, l.length);
        for (var i = 0; i < maxLen; i++) {
            var rv = parseInt(r[i] || "0", 10);
            var lv = parseInt(l[i] || "0", 10);
            if (rv > lv) return true;
            if (rv < lv) return false;
        }
        return false;
    }

    function fetchText(url, cb) {
        var targetUrl = url + (url.indexOf("?") === -1 ? "?t=" : "&t=") + new Date().getTime();
        var tmpFile = path.join(os.tmpdir(), "slp_dl_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000) + ".tmp");
        var safeUrl = targetUrl.replace(/'/g, "''");
        var safeOut = tmpFile.replace(/'/g, "''");

        var psCmd =
            "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; " +
            "Invoke-WebRequest -Uri '" + safeUrl + "' -OutFile '" + safeOut + "' -UseBasicParsing -TimeoutSec 10;";

        exec('powershell -NoProfile -ExecutionPolicy Bypass -Command "' + psCmd + '"', function(err) {
            if (err || !fs.existsSync(tmpFile)) {
                try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (e) {}
                cb(err || new Error("Download failed"));
                return;
            }
            try {
                var content = fs.readFileSync(tmpFile, "utf8");
                try { fs.unlinkSync(tmpFile); } catch (e) {}
                cb(null, content);
            } catch (readErr) {
                cb(readErr);
            }
        });
    }

    function applyHotPatch(info, isManual) {
        var files = info.files || [];
        if (files.length === 0) return;

        var downloaded = {};
        var idx = 0;

        function nextFile() {
            if (idx >= files.length) {
                try {
                    for (var i = 0; i < files.length; i++) {
                        var fName = files[i];
                        var destPath = path.join(EXT_ROOT, fName);
                        ensureDir(path.dirname(destPath));
                        fs.writeFileSync(destPath, downloaded[fName], "utf8");
                    }
                    try { sessionStorage.setItem("slp_last_patched_ver", String(info.version)); } catch (se) {}
                    window.location.reload(true);
                } catch (writeErr) {
                    if (isManual && updTitle && updMsg) {
                        updTitle.textContent = "Permission Error";
                        updMsg.textContent = "Cannot overwrite files. Run Photoshop as Administrator once.";
                    }
                }
                return;
            }

            var fileName = files[idx];
            if (isManual && updMsg) updMsg.textContent = "Updating " + fileName + "...";

            fetchText(info.baseUrl + fileName, function(err, content) {
                if (err || !content) {
                    if (isManual && updTitle && updMsg) {
                        updTitle.textContent = "Update Failed";
                        updMsg.textContent = "Could not download " + fileName;
                    }
                    return;
                }
                downloaded[fileName] = content;
                idx++;
                nextFile();
            });
        }

        nextFile();
    }

    function runAutoUpdate(isManual) {
        if (isManual && updateModal) {
            updTitle.textContent = "Checking for Updates...";
            updMsg.textContent = "Current version: v" + APP_VERSION;
            if (btnUpdDownload) btnUpdDownload.classList.add("hidden");
            updateModal.classList.remove("hidden");
        }

        fetchText(VERSION_JSON_URL, function(err, text) {
            if (err) {
                if (isManual && updTitle && updMsg) {
                    updTitle.textContent = "Connection Error";
                    updMsg.textContent = "Could not reach update server.";
                }
                return;
            }
            try {
                var info = JSON.parse(text);
                var lastPatched = "";
                try { lastPatched = sessionStorage.getItem("slp_last_patched_ver") || ""; } catch (se) {}

                if (info && info.version && isNewerVersion(info.version, APP_VERSION)) {
                    if (!isManual && lastPatched === String(info.version)) {
                        return;
                    }
                    if (isManual && updTitle && updMsg) {
                        updTitle.textContent = "Updating to v" + info.version + "...";
                        updMsg.textContent = "Applying updates automatically...";
                    }
                    applyHotPatch(info, isManual);
                } else if (isManual && updTitle && updMsg) {
                    updTitle.textContent = "Up to Date";
                    updMsg.textContent = "You are using the latest version (v" + APP_VERSION + ").";
                }
            } catch (e) {
                if (isManual && updTitle && updMsg) {
                    updTitle.textContent = "Update Error";
                    updMsg.textContent = "Invalid version data.";
                }
            }
        });
    }

    if (btnUpdClose && updateModal) {
        btnUpdClose.onclick = function() { updateModal.classList.add("hidden"); };
    }
    if (btnCheckUpdate) {
        btnCheckUpdate.onclick = function() { runAutoUpdate(true); };
    }

    loadBatchesFromDisk();
    renderLogoList();
    showView(viewLibrary, true);
    runAutoUpdate(false);
})();
