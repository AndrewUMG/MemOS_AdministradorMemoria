/* ────────────────────────── STATE ────────────────────────── */
let strategy = "worst";
let autoCompact = false;
let memory = [];
let originalPartitions = [];
let history = [];
let historyLabels = [];
let executedCommands = [];
let cmdCount = 0;
let partitionFields = [];
const procColorMap = {};
let colorIdx = 0;
const COLORS = ["p1", "p2", "p3", "p4", "p5", "p6"];
const TOTAL_H = 380;
let skipBeforeUnloadPrompt = false;

const QUICK_EXAMPLES = [
  {
    id: "contigua-local",
    title: "Contigua local",
    desc: "Kill + coalescing inmediato (sin cascada)",
    strategy: "worst",
    autoCompact: true,
    partitions: [50, 25, 55, 12],
    commands: [
      "execute p1 12K",
      "execute p2 30K",
      "execute p3 19K",
      "execute p4 20K",
      "kill p2",
      "execute p5 12K",
      "kill p1",
    ],
  },
  {
    id: "mejor-ajuste",
    title: "Mejor ajuste",
    desc: "Compara ubicacion de procesos con Best Fit",
    strategy: "best",
    autoCompact: false,
    partitions: [64, 32, 24, 16],
    commands: [
      "execute p1 10K",
      "execute p2 14K",
      "execute p3 22K",
      "kill p2",
      "execute p4 12K",
    ],
  },
  {
    id: "compact-total",
    title: "Compactacion total",
    desc: "Fragmenta y luego ejecuta compact",
    strategy: "first",
    autoCompact: false,
    partitions: [40, 35, 30, 20],
    commands: [
      "execute p1 18K",
      "execute p2 14K",
      "execute p3 17K",
      "kill p2",
      "execute p4 11K",
      "compact",
    ],
  },
];

/* ────────────────────────── INIT ────────────────────────── */
window.onload = () => {
  partitionFields = [50, 25, 55, 12];
  renderPFields();
  applyMemoryConfig();
  renderPresetExamples();
  bindUnloadProtection();
  syncConsoleToggleButton();
};

/* ─────────────────── PARTITION FIELDS ─────────────────── */
function renderPFields() {
  const el = document.getElementById("plist");
  el.innerHTML = "";
  partitionFields.forEach((v, i) => {
    const row = document.createElement("div");
    row.className = "prow";
    row.innerHTML = `
      <input type="number" value="${v}" min="1" placeholder="Tamaño K"
        oninput="partitionFields[${i}]=parseInt(this.value)||0">
      <button class="btn btn-danger" onclick="removePart(${i})" style="padding:5px 8px;">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>`;
    el.appendChild(row);
  });
}
function addPartitionField() {
  partitionFields.push(0);
  renderPFields();
}
function removePart(i) {
  partitionFields.splice(i, 1);
  renderPFields();
}

function applyMemoryConfig() {
  const vals = [...document.querySelectorAll("#plist input")]
    .map((i) => parseInt(i.value) || 0)
    .filter((v) => v > 0);
  partitionFields = vals;
  renderPFields();

  originalPartitions = [...vals];
  memory = vals.map((size) => ({ size, process: null }));

  history = [];
  historyLabels = [];
  executedCommands = [];
  cmdCount = 0;
  Object.keys(procColorMap).forEach((k) => delete procColorMap[k]);
  colorIdx = 0;

  document.getElementById("cmd-log").innerHTML =
    '<div class="log-item"><span class="log-msg" style="opacity:.4;text-align:center;width:100%;">Sin comandos aún</span></div>';

  pushSnap("Inicial");
  renderCanvas();
  updateStats();
  renderLegend();
}

/* ─────────────────── STRATEGY ─────────────────── */
function setStrategy(s, btn) {
  strategy = s;
  document
    .querySelectorAll(".stab")
    .forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  const n = {
    worst: "Peor Ajuste (Worst Fit)",
    best: "Mejor Ajuste (Best Fit)",
    first: "Primer Ajuste (First Fit)",
  };
  document.getElementById("strategy-label").textContent = "Estrategia: " + n[s];
}
function setStrategyByKey(s) {
  const btn = document.querySelector(`.stab[data-strategy="${s}"]`);
  if (!btn) return;
  setStrategy(s, btn);
}
function setAutoCompact(v) {
  autoCompact = !!v;
  document.getElementById("tsw").classList.toggle("on", autoCompact);
}

/* ─────────────────── TOGGLE ─────────────────── */
function toggleAutoCompact() {
  setAutoCompact(!autoCompact);
}

/* ─────────────────── COMMANDS ─────────────────── */
function setCmd(c) {
  openConsolePanel(true);
  document.getElementById("cmd-input").value = c;
  document.getElementById("cmd-input").focus();
}
function runCmd() {
  const raw = document.getElementById("cmd-input").value;
  if (!raw.trim()) return;
  document.getElementById("cmd-input").value = "";
  runCmdBatch(raw);
}
function onCmdKeydown(e) {
  if (e.key !== "Enter") return;
  const value = (e.target.value || "").trim();
  if (!value) return;

  const hasManyLines = value.includes("\n");
  const shouldRunSingle = !hasManyLines && !e.shiftKey && !e.ctrlKey && !e.metaKey;
  const shouldRunBatch = hasManyLines && (e.ctrlKey || e.metaKey);

  if (!shouldRunSingle && !shouldRunBatch) return;
  e.preventDefault();
  runCmd();
}
function parseCommandList(raw) {
  return raw
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .map((line) => line.replace(/^(?:[-*]\s+|\d+[\.)]\s*)/, "").trim())
    .filter((line) => line.length > 0);
}
function runCmdBatch(raw) {
  const commands = parseCommandList(raw);
  commands.forEach((cmd) => processCmd(cmd));
}
async function pasteAndRunCommands() {
  openConsolePanel(true);
  if (!navigator.clipboard || !navigator.clipboard.readText) {
    alert("Tu navegador no permite leer el portapapeles automaticamente.");
    return;
  }

  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      alert("El portapapeles esta vacio.");
      return;
    }
    const input = document.getElementById("cmd-input");
    input.value = text;
    input.focus();
    runCmdBatch(input.value);
  } catch {
    alert("No se pudo leer el portapapeles. Verifica permisos e intenta de nuevo.");
  }
}
function processCmd(raw) {
  executedCommands.push(raw);
  const p = raw.toLowerCase().split(/\s+/);
  cmdCount++;
  if (p[0] === "execute" && p.length >= 3) {
    const sz = parseInt(p[2]);
    if (isNaN(sz) || sz <= 0) {
      addLog(cmdCount, raw, "error", false, "Tamaño inválido");
      return;
    }
    execProcess(p[1], sz, raw);
  } else if (p[0] === "kill" && p.length >= 2) {
    killProcess(p[1], raw);
  } else if (p[0] === "compact") {
    doCompact(raw, true);
  } else {
    addLog(cmdCount, raw, "error", false, "Comando desconocido");
  }
}

/* ─────────────────── EXECUTE ─────────────────── */
function execProcess(name, size, raw) {
  if (memory.some((b) => b.process && b.process.name === name)) {
    addLog(cmdCount, raw, "error", false, `${name} ya está en memoria`);
    return;
  }
  let tgt = -1;
  if (strategy === "worst") {
    memory.forEach((b, i) => {
      if (!b.process && b.size >= size)
        if (tgt === -1 || b.size > memory[tgt].size) tgt = i;
    });
  } else if (strategy === "best") {
    memory.forEach((b, i) => {
      if (!b.process && b.size >= size)
        if (tgt === -1 || b.size < memory[tgt].size) tgt = i;
    });
  } else {
    tgt = memory.findIndex((b) => !b.process && b.size >= size);
  }
  if (tgt === -1) {
    addLog(cmdCount, raw, "error", false, "Sin espacio suficiente");
    return;
  }

  const blk = memory[tgt];
  const rem = blk.size - size;
  const col = getColor(name);

  if (rem > 0) {
    memory.splice(
      tgt,
      1,
      { size, process: { name, size, color: col } },
      { size: rem, process: null },
    );
  } else {
    memory[tgt] = { size: blk.size, process: { name, size, color: col } };
  }
  pushSnap(`exec ${name} ${size}K`);
  addLog(cmdCount, raw, "execute", true);
  renderCanvas();
  updateStats();
  renderLegend();
}

/* ─────────────────── KILL ─────────────────── */
function killProcess(name, raw) {
  if (!memory.some((b) => b.process && b.process.name === name)) {
    addLog(cmdCount, raw, "error", false, `${name} no está en memoria`);
    return;
  }
  if (autoCompact) {
    // Libera y compacta solo el hueco contiguo alrededor del proceso eliminado.
    memory = mergeContiguousAroundProcess(memory, name);
    pushSnap(`kill ${name} (contigua)`);
  } else {
    // Free blocks belonging to this process
    memory.forEach((b) => {
      if (b.process && b.process.name === name) b.process = null;
    });

    // Respeta particiones originales
    memory = restorePartitions(memory, originalPartitions);
    pushSnap(`kill ${name}`);
  }
  addLog(cmdCount, raw, "kill", true);
  renderCanvas();
  updateStats();
  renderLegend();
}

/*
  restorePartitions: walks the current flat array of blocks and maps them
  back onto originalPartitions, merging adjacent free sub-blocks within
  each original partition while leaving occupied sub-blocks intact.
*/
function restorePartitions(cur, orig) {
  // Deep copy so we don't mutate the original
  const src = JSON.parse(JSON.stringify(cur));
  const result = [];
  let srcIdx = 0;
  // Track how many bytes remain unconsumed in the current source block
  let srcRem = src.length > 0 ? src[0].size : 0;

  for (let pi = 0; pi < orig.length; pi++) {
    let partLeft = orig[pi];
    const partBlocks = [];

    while (partLeft > 0 && srcIdx < src.length) {
      const blk = src[srcIdx];
      const take = Math.min(srcRem, partLeft);

      partBlocks.push({
        size: take,
        process: blk.process ? { ...blk.process } : null,
      });
      partLeft -= take;
      srcRem -= take;

      if (srcRem === 0) {
        srcIdx++;
        srcRem = srcIdx < src.length ? src[srcIdx].size : 0;
      }
    }

    // Merge adjacent free sub-blocks within this partition boundary
    const merged = [];
    for (const b of partBlocks) {
      if (
        merged.length > 0 &&
        !merged[merged.length - 1].process &&
        !b.process
      ) {
        merged[merged.length - 1].size += b.size;
      } else {
        merged.push({ ...b });
      }
    }
    result.push(...merged);
  }
  return result;
}

/* ─────────────────── COMPACT ─────────────────── */
function runCompact() {
  const procs = memory.filter((b) => b.process);
  const freeTotal = memory
    .filter((b) => !b.process)
    .reduce((a, b) => a + b.size, 0);
  memory = procs.map((b) => ({ size: b.size, process: { ...b.process } }));
  if (freeTotal > 0) memory.push({ size: freeTotal, process: null });
}

function doCompact(raw, user) {
  if (!memory.some((b) => !b.process)) {
    if (user) addLog(cmdCount, raw, "compact", true);
    return;
  }
  runCompact();
  pushSnap("compact");
  if (user) addLog(cmdCount, raw, "compact", true);
  renderCanvas();
  updateStats();
}

/* ─────────────────── SNAPSHOT ─────────────────── */
function pushSnap(label) {
  history.push(JSON.parse(JSON.stringify(memory)));
  historyLabels.push(label);
}

/* ─────────────────── RENDER CANVAS ─────────────────── */
function renderCanvas() {
  const cv = document.getElementById("mem-canvas");
  if (!history.length) {
    cv.innerHTML = "";
    return;
  }
  const total = originalPartitions.reduce((a, b) => a + b, 0);
  cv.innerHTML = "";

  history.forEach((snap, si) => {
    if (si > 0) {
      const arr = document.createElement("div");
      arr.className = "arr";
      arr.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;
      cv.appendChild(arr);
    }
    const col = document.createElement("div");
    col.className = "scol";

    const lbl = document.createElement("div");
    lbl.className = "slbl" + (si === history.length - 1 ? " cur" : "");
    lbl.textContent = si === 0 ? "Inicial" : historyLabels[si];
    col.appendChild(lbl);

    const wrap = document.createElement("div");
    wrap.className = "mwrap";

    snap.forEach((blk) => {
      const px = Math.max(20, Math.round((blk.size / total) * TOTAL_H));
      const el = document.createElement("div");
      el.className = "mblk";
      el.style.height = px + "px";
      if (blk.process) {
        el.classList.add("proc-" + blk.process.color);
        el.innerHTML = `<div class="mbn">${blk.process.name.toUpperCase()}</div><div class="mbs">${blk.process.size} K</div>`;
      } else {
        el.classList.add("mb-free");
        el.innerHTML = `<div class="mbn" style="font-size:9px;">${blk.size} K</div><div class="mbs">libre</div>`;
      }
      wrap.appendChild(el);
    });
    col.appendChild(wrap);
    cv.appendChild(col);
  });
}

/* ─────────────────── LEGEND ─────────────────── */
function renderLegend() {
  const bar = document.getElementById("legend-bar");
  const procs = [
    ...new Set(memory.filter((b) => b.process).map((b) => b.process.name)),
  ];
  bar.innerHTML = `<span class="ltag" style="background:var(--free);color:var(--free-text);">Libre</span>`;
  procs.forEach((n) => {
    const c = procColorMap[n] || "p1";
    bar.innerHTML += `<span class="ltag" style="background:var(--${c}-bg);color:var(--${c}-text);">${n.toUpperCase()}</span>`;
  });
}

/* ─────────────────── STATS ─────────────────── */
function updateStats() {
  const used = memory.filter((b) => b.process).reduce((a, b) => a + b.size, 0);
  const free = memory.filter((b) => !b.process).reduce((a, b) => a + b.size, 0);
  const procs = new Set(
    memory.filter((b) => b.process).map((b) => b.process.name),
  ).size;
  const frags = memory.filter((b) => !b.process).length;
  document.getElementById("s-used").textContent = used + " K";
  document.getElementById("s-free").textContent = free + " K";
  document.getElementById("s-procs").textContent = procs;
  document.getElementById("s-frags").textContent = frags;
}

/* ─────────────────── LOG ─────────────────── */
function addLog(n, raw, type, ok, err) {
  const el = document.getElementById("cmd-log");
  const first = el.children[0];
  if (
    first &&
    !first.classList.contains("execute") &&
    !first.classList.contains("kill") &&
    !first.classList.contains("compact") &&
    !first.classList.contains("error")
  )
    el.innerHTML = "";
  const icons = { execute: "▶", kill: "✕", compact: "◈", error: "!" };
  const item = document.createElement("div");
  item.className = `log-item ${type}`;
  item.innerHTML = `<span class="log-n">${n}</span><span class="log-msg">${icons[type] || "?"} ${raw}${err ? " — " + err : ""}</span>`;
  el.insertBefore(item, el.firstChild);
}
function clearLog() {
  executedCommands = [];
  document.getElementById("cmd-log").innerHTML =
    '<div class="log-item"><span class="log-msg" style="opacity:.4;text-align:center;width:100%;">Sin comandos aún</span></div>';
}

function copyCommandHistory() {
  if (!executedCommands.length) {
    alert("No hay comandos para copiar.");
    return;
  }

  const text = executedCommands.join("\n");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => alert("Historial copiado al portapapeles."))
      .catch(() => fallbackCopyText(text));
    return;
  }
  fallbackCopyText(text);
}

function fallbackCopyText(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try {
    document.execCommand("copy");
    alert("Historial copiado al portapapeles.");
  } catch {
    alert("No se pudo copiar automaticamente. Copia manualmente el historial.");
  }
  document.body.removeChild(ta);
}

/* ─────────────────── COLORS ─────────────────── */
function getColor(name) {
  if (!procColorMap[name]) {
    procColorMap[name] = COLORS[colorIdx % COLORS.length];
    colorIdx++;
  }
  return procColorMap[name];
}

/* ─────────────────── RESET ─────────────────── */
function resetAll() {
  confirmSaveBeforeDataLoss(() => {
    applyMemoryConfig();
  });
}

function requestApplyMemoryConfig() {
  confirmSaveBeforeDataLoss(() => {
    applyMemoryConfig();
  });
}

/* ─────────────────── MODALS ─────────────────── */
function showHelp() {
  document.getElementById("help-modal").classList.add("show");
}
function closeHelp() {
  document.getElementById("help-modal").classList.remove("show");
}
function closeExportModal() {
  document.getElementById("export-modal").classList.remove("show");
}

function exportImage() {
  if (history.length <= 1) {
    alert("Ejecuta al menos un comando antes de exportar.");
    return;
  }
  document.getElementById("export-modal").classList.add("show");
}
function doExport() {
  closeExportModal();
  exportSnapshot({ silent: false });
}

function exportSnapshot({ silent = false } = {}) {
  if (history.length <= 1) {
    if (!silent) alert("Ejecuta al menos un comando antes de exportar.");
    return Promise.resolve(false);
  }

  const target = document.getElementById("snapshot-target");
  const width = target.scrollWidth;
  const height = target.scrollHeight;

  return html2canvas(target, {
    backgroundColor: "#f7f6f3",
    scale: 3,
    useCORS: true,
    logging: false,
    width,
    height,
    windowWidth: width,
    windowHeight: height,
    scrollX: 0,
    scrollY: 0,
  })
    .then((c) => {
      const a = document.createElement("a");
      a.download = `memoria-${strategy}-${Date.now()}.png`;
      a.href = c.toDataURL("image/png");
      a.click();
      return true;
    })
    .catch(() => {
      if (!silent) alert("Error al exportar. Intenta de nuevo.");
      return false;
    });
}

function hasSessionData() {
  return history.length > 1 || memory.some((b) => !!b.process);
}

function confirmSaveBeforeDataLoss(onContinue) {
  if (!hasSessionData()) {
    onContinue();
    return;
  }

  const shouldSave = confirm(
    "Los datos actuales se perderan. ¿Deseas guardar el ejercicio actual como imagen antes de continuar?",
  );

  if (shouldSave) {
    exportSnapshot({ silent: true }).finally(() => onContinue());
    return;
  }

  onContinue();
}

function bindUnloadProtection() {
  document.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    const isReloadShortcut = e.key === "F5" || (e.ctrlKey && key === "r");
    if (!isReloadShortcut || !hasSessionData()) return;

    e.preventDefault();
    confirmSaveBeforeDataLoss(() => {
      skipBeforeUnloadPrompt = true;
      window.location.reload();
    });
  });

  // Fallback para recarga desde navegador/cierre de pestana (limitacion del navegador).
  window.addEventListener("beforeunload", (e) => {
    if (skipBeforeUnloadPrompt || !hasSessionData()) return;
    e.preventDefault();
    e.returnValue = "";
  });
}

function renderPresetExamples() {
  const list = document.getElementById("preset-list");
  if (!list) return;

  list.innerHTML = QUICK_EXAMPLES.map(
    (ex) => `<button class="btn preset-btn" onclick="runPresetExample('${ex.id}')"><b>${ex.title}</b><span>${ex.desc}</span></button>`,
  ).join("");
}

function runPresetExample(exampleId) {
  const ex = QUICK_EXAMPLES.find((x) => x.id === exampleId);
  if (!ex) return;

  confirmSaveBeforeDataLoss(() => {
    partitionFields = [...ex.partitions];
    renderPFields();
    applyMemoryConfig();
    setStrategyByKey(ex.strategy || "worst");
    setAutoCompact(!!ex.autoCompact);

    ex.commands.forEach((cmd) => processCmd(cmd));
  });
}

function toggleToolPanel(name) {
  const target = document.getElementById(`panel-${name}`);
  if (!target) return;

  document.querySelectorAll(".tool-panel").forEach((panel) => {
    if (panel !== target) panel.classList.remove("show");
  });
  target.classList.toggle("show");
}

function openConsolePanel(open) {
  const panel = document.getElementById("console-panel");
  if (!panel) return;
  panel.classList.toggle("show", !!open);
  syncConsoleToggleButton();
}

function toggleConsolePanel() {
  const panel = document.getElementById("console-panel");
  if (!panel) return;
  panel.classList.toggle("show");
  syncConsoleToggleButton();

  if (panel.classList.contains("show")) {
    const input = document.getElementById("cmd-input");
    if (input) input.focus();
  }
}

function syncConsoleToggleButton() {
  const btn = document.getElementById("console-toggle-btn");
  const panel = document.getElementById("console-panel");
  if (!btn || !panel) return;

  const label = panel.classList.contains("show")
    ? "Ocultar consola"
    : "Mostrar consola";

  const nodes = Array.from(btn.childNodes).filter(
    (n) => n.nodeType === Node.TEXT_NODE,
  );
  if (nodes.length > 0) {
    nodes[nodes.length - 1].nodeValue = ` ${label}`;
  }
}

document.querySelectorAll(".overlay").forEach((el) => {
  el.addEventListener("click", (e) => {
    if (e.target === el) el.classList.remove("show");
  });
});

/* Fusionar solo bloques libres realmente contiguos al proceso eliminado */

function mergeContiguousAroundProcess(mem, processName) {
  const newMem = mem.map((b) => ({ ...b }));

  // 1) Marcar exactamente los bloques del proceso que se está eliminando.
  let freedAny = false;
  for (let i = 0; i < newMem.length; i++) {
    if (newMem[i].process && newMem[i].process.name === processName) {
      newMem[i].process = null;
      newMem[i].wasFreed = true;
      freedAny = true;
    }
  }

  if (!freedAny) return newMem;

  // 2) Para cada zona liberada, unir solo el vecino libre inmediato de arriba/abajo.
  // Evita fusión en cascada con huecos más lejanos (ej: tomar un 12K final no adyacente directo).
  while (true) {
    const firstFreed = newMem.findIndex((b) => b.wasFreed);
    if (firstFreed === -1) break;

    // Agrupar la zona liberada contigua (si el mismo proceso ocupaba varios bloques seguidos).
    let segStart = firstFreed;
    let segEnd = firstFreed;
    while (segStart > 0 && newMem[segStart - 1].wasFreed) segStart--;
    while (segEnd < newMem.length - 1 && newMem[segEnd + 1].wasFreed) segEnd++;

    let mergeStart = segStart;
    let mergeEnd = segEnd;

    // Solo un bloque libre inmediato arriba.
    if (mergeStart > 0 && !newMem[mergeStart - 1].process) {
      mergeStart--;
    }

    // Solo un bloque libre inmediato abajo.
    if (mergeEnd < newMem.length - 1 && !newMem[mergeEnd + 1].process) {
      mergeEnd++;
    }

    let totalSize = 0;
    for (let j = mergeStart; j <= mergeEnd; j++) totalSize += newMem[j].size;

    newMem.splice(mergeStart, mergeEnd - mergeStart + 1, {
      size: totalSize,
      process: null,
    });
  }

  return newMem.map(({ size, process }) => ({ size, process }));
}
