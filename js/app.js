/* Humanizer web app: UI logic, CSV handling, reports, and pattern grid. */
(function () {
  "use strict";

  // ---- CSV helpers ---------------------------------------------------------

  function parseCSV(text) {
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') inQuotes = false;
        else field += c;
      } else {
        if (c === '"') inQuotes = true;
        else if (c === ",") { row.push(field); field = ""; }
        else if (c === "\n" || c === "\r") {
          if (c === "\r" && text[i + 1] === "\n") i++;
          row.push(field); field = "";
          rows.push(row); row = [];
        } else field += c;
      }
    }
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter(function (r) {
      return r.some(function (f) { return f.trim().length > 0; });
    });
  }

  function stringifyCSV(rows) {
    return rows.map(function (row) {
      return row.map(function (field) {
        if (/[,"\n\r]/.test(field)) return '"' + field.replace(/"/g, '""') + '"';
        return field;
      }).join(",");
    }).join("\n");
  }

  function humanizeCSV(rows) {
    var cellsChanged = 0;
    var rowsChanged = 0;
    rows.forEach(function (row) {
      var changed = false;
      row.forEach(function (field, ci) {
        if (!field || !field.trim()) return;
        var res = Humanizer.humanize(field);
        if (res.text !== field) {
          row[ci] = res.text;
          changed = true;
          cellsChanged += res.stats.totalFixes || 0;
        }
      });
      if (changed) rowsChanged++;
    });
    return { rows: rows, cellsChanged: cellsChanged, rowsChanged: rowsChanged };
  }

  // ---- DOM refs ------------------------------------------------------------

  function $(id) { return document.getElementById(id); }
  var inputEl = $("inputText");
  var outputEl = $("outputText");
  var reportEl = $("report");
  var runBtn = $("humanizeBtn");
  var copyBtn = $("copyBtn2");
  var downloadBtn = $("downloadBtn");
  var statsEl = $("stats");
  var modeTabsEl = $("modeTabs");
  var csvOptionsEl = $("csvOptions");
  var fileInput = $("fileInput");
  var sampleBtn = $("sampleBtn");
  var clearBtn = $("clearBtn");

  var mode = "text";
  var lastResult = "";

  // ---- Tabs -----------------------------------------------------------------

  modeTabsEl.addEventListener("click", function (e) {
    var tab = e.target.closest("[data-mode]");
    if (!tab) return;
    setMode(tab.getAttribute("data-mode"));
  });

  function setMode(next) {
    mode = next;
    modeTabsEl.querySelectorAll("[data-mode]").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-mode") === mode);
    });
    csvOptionsEl.classList.toggle("hidden", mode !== "csv");
    downloadBtn.hidden = !(mode === "csv" && !!lastResult);
  }

  // ---- Buttons ---------------------------------------------------------------

  runBtn.addEventListener("click", runHumanize);

  copyBtn.addEventListener("click", function () {
    if (!lastResult) return;
    var done = function () { flash(copyBtn, "Copied!"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lastResult).then(done).catch(function () { fallbackCopy(done); });
    } else {
      fallbackCopy(done);
    }
  });

  function fallbackCopy(done) {
    outputEl.focus();
    outputEl.select();
    try { document.execCommand("copy"); } catch (e) {}
    done();
  }

  downloadBtn.addEventListener("click", function () {
    if (!lastResult) return;
    var blob = new Blob([lastResult], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "humanized.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  clearBtn.addEventListener("click", function () {
    inputEl.value = "";
    outputEl.value = "";
    reportEl.innerHTML = '<div class="report-none">Paste some text and hit <strong>Humanize it</strong> to see the report.</div>';
    statsEl.textContent = "";
    lastResult = "";
    downloadBtn.hidden = true;
  });

  sampleBtn.addEventListener("click", function () {
    if (inputEl.value.trim() && !confirm("Replace the current input with a sample?")) return;
    if (mode === "csv") {
      inputEl.value =
        'Name,Description\n' +
        'AlphaCom,"In today\'s rapidly evolving landscape, AlphaCom stands as a vibrant testament to innovation, showcasing cutting-edge solutions that enhance productivity. It is important to note that the future looks bright."\n' +
        'BetaWorks,"BetaWorks leverages AI to streamline operations. Let\'s dive in! A tempting approach would be to overhaul everything, but that would be disruptive. Additionally, the platform boasts a stunning UI and unmatched performance."';
    } else {
      inputEl.value =
        'In today\'s rapidly evolving landscape, "TechNova" stands as a vibrant testament to innovation, representing a pivotal moment in the evolving digital ecosystem. Let\'s dive in! Additionally, the platform boasts a stunning user interface and groundbreaking features — truly breathtaking — showcasing the deep commitment to excellence. ' +
        'Experts believe this underscores the importance of staying ahead of the curve in an industry where adaptability is the heart of the matter. It is important to note that the future looks bright and exciting times lie ahead. The team is high-quality, the product is data-driven, and the roadmap is well-defined.';
    }
    runHumanize();
  });

  // ---- File upload ------------------------------------------------------------

  function readFileText(file) {
    if (typeof HumanizerFile !== "undefined") {
      if (/\.docx$/i.test(file.name)) return HumanizerFile.textFromDocx(file);
      if (/\.odt$/i.test(file.name)) return HumanizerFile.textFromOdt(file);
    }
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(reader.error || new Error("Could not read the file")); };
      reader.readAsText(file);
    });
  }

  function showFileError(message) {
    var msg = $("fileMsg");
    msg.textContent = message;
    msg.classList.remove("hidden");
    setTimeout(function () { msg.classList.add("hidden"); }, 6000);
  }

  fileInput.addEventListener("change", function (e) {
    var file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    readFileText(file)
      .then(function (text) {
        inputEl.value = text;
        setMode(/\.(csv|tsv)$/i.test(file.name) ? "csv" : "text");
      })
      .catch(function (err) {
        showFileError("Could not read " + file.name + ": " + err.message);
      });
  });

  // ---- Humanize -----------------------------------------------------------------

  function looksBinary(s) {
    if (s.indexOf("\u0000") !== -1 || s.indexOf("PK\u0003\u0004") !== -1) return true;
    var bad = 0;
    var limit = Math.min(s.length, 2000);
    for (var i = 0; i < limit; i++) {
      var c = s.charCodeAt(i);
      if (c === 0xfffd) bad++;
      else if (c < 9 || (c > 13 && c < 32)) bad++;
    }
    return bad > limit * 0.1;
  }

  function runHumanize() {
    var raw = inputEl.value;
    if (!raw.trim()) {
      flash(runBtn, "Paste something first");
      return;
    }
    if (looksBinary(raw)) {
      flash(runBtn, "This is a binary file, not text");
      return;
    }

    if (mode === "csv") {
      var parsed = parseCSV(raw);
      if (!parsed.length) {
        flash(runBtn, "No CSV rows found");
        return;
      }
      var out = humanizeCSV(parsed);
      lastResult = stringifyCSV(out.rows);
      outputEl.value = lastResult;
      renderReport([
        {
          id: 0,
          name: "CSV cells rewritten",
          count: out.rowsChanged + " rows / " + out.cellsChanged + " fixes",
          note: "Auto-fixed across fields",
          mechanical: true,
        },
      ]);
      statsEl.textContent = out.rowsChanged + " of " + parsed.length + " rows changed \u00b7 " + out.cellsChanged + " cell edits";
      downloadBtn.hidden = false;
      return;
    }

    var result = Humanizer.humanize(raw);
    lastResult = result.text;
    outputEl.value = result.text;
    renderReport(result.changes);
    statsEl.textContent =
      result.stats.totalFixes + " fixes across " + result.stats.patterns + " patterns";
    downloadBtn.hidden = true;
  }

  // ---- Report -------------------------------------------------------------------

  function renderReport(changes) {
    if (!changes || !changes.length) {
      reportEl.innerHTML =
        '<div class="report-none">No AI patterns detected. This text may already read naturally.</div>';
      return;
    }
    var byPattern = {};
    changes.forEach(function (c) {
      var key = c.id + "|" + c.name;
      if (!byPattern[key] || c.mechanical) byPattern[key] = c;
    });
    var list = Object.keys(byPattern)
      .map(function (k) { return byPattern[k]; })
      .sort(function (a, b) { return a.id - b.id; });

    var html = list.map(function (c) {
      var cls = c.mechanical ? "fixed" : "review";
      var badge = c.mechanical ? "auto-fixed" : "for review";
      return (
        '<li class="' + cls + '">' +
        '<span class="tag">#' + c.id + "</span> " +
        "<strong>" + escapeHtml(c.name) + "</strong>" +
        '<span class="note">' + escapeHtml(c.note) + "</span>" +
        '<span class="count">' + escapeHtml(String(c.count)) + "&#183;" + badge + "</span>" +
        "</li>"
      );
    }).join("");
    reportEl.innerHTML = '<ul class="report-list">' + html + "</ul>";
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function flash(el, msg) {
    var old = el.textContent;
    el.textContent = msg;
    el.classList.add("flashed");
    setTimeout(function () {
      el.textContent = old;
      el.classList.remove("flashed");
    }, 1400);
  }

  // ---- Pattern grid -----------------------------------------------------------------

  function buildGrid() {
    var grid = $("patternGrid");
    var cat = Humanizer.catalog;
    var sync = (typeof HumanizerSync !== "undefined" && HumanizerSync.get()) || null;
    var syncNote = $("syncNote");

    if (sync && sync.patterns.length) {
      grid.innerHTML = sync.patterns.map(function (p) {
        var c = null;
        for (var i = 0; i < cat.length; i++) {
          if (cat[i].id === p.id) { c = cat[i]; break; }
        }
        var cls = c && c.mechanical ? "mech" : "flag";
        var label = c && c.mechanical ? "auto-fixed" : "for review";
        var ex = p.watch
          ? "Words to watch: " + p.watch
          : (c ? c.before + " \u2192 " + c.after : "");
        return (
          '<div class="pattern-card">' +
          "<strong>#" + p.id + " \u00b7 " + escapeHtml(p.title) + "</strong>" +
          '<span class="ex">' + escapeHtml(ex) + "</span>" +
          '<span class="' + cls + '">' + label + "</span>" +
          "</div>"
        );
      }).join("");
      $("patternCount").textContent = String(sync.patterns.length);
      if (syncNote) {
        syncNote.textContent =
          "Patterns and words to watch auto-synced from SKILL.md v" + sync.version + ".";
      }
    } else {
      grid.innerHTML = cat.map(function (p) {
        var cls = p.mechanical ? "mech" : "flag";
        var label = p.mechanical ? "auto-fixed" : "for review";
        return (
          '<div class="pattern-card">' +
          "<strong>#" + p.id + " \u00b7 " + escapeHtml(p.name) + "</strong>" +
          '<span class="ex">' + escapeHtml(p.before) + " \u2192 " + escapeHtml(p.after) + "</span>" +
          '<span class="' + cls + '">' + label + "</span>" +
          "</div>"
        );
      }).join("");
      $("patternCount").textContent = String(cat.length);
      if (syncNote) {
        syncNote.textContent = "Built-in catalog shown because SKILL.md could not be loaded here.";
      }
    }
  }

  // ---- Keyboard ----------------------------------------------------------------------

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runHumanize();
    }
  });

  function showVersion() {
    var badge = $("versionBadge");
    if (!badge) return;
    var sync = (typeof HumanizerSync !== "undefined" && HumanizerSync.get()) || null;
    badge.textContent = sync && sync.version ? "v" + sync.version : "";
  }

  buildGrid();
  showVersion();
  if (typeof HumanizerSync !== "undefined") {
    HumanizerSync.load(function (s) {
      if (s) {
        buildGrid();
        showVersion();
      }
    });
  }
})();