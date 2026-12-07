/**
 * SmartMonitoring – persisted SmartDataJobs pipeline & edges editor.
 * Reads/writes datajobs_pipelines and datajobs_edges (linked via chainid, storage=smartmonitoring),
 * reads existing jobs from datajobs, and runs/monitors pipelines via
 * /SmartDataJobs/smartdatajobs/jobexecution/{startPipeline,stopPipeline,states} & datajobs_log.
 */
import {
    createEdgeRecord,
    createPipelineRecord,
    deleteEdgeRecord,
    listPipelineEdges,
    listPipelineLogs,
    updateEdgeRecord,
    updatePipelineRecord
} from './PipelineStorageClient.js';
import {
    getPipelineStates,
    startPipelineExecution,
    stopPipelineExecution
} from './PipelineExecutionAdapter.js';

const clone = value => JSON.parse(JSON.stringify(value));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (isObject(value)) return '{' + Object.keys(value).sort()
        .map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    return JSON.stringify(value);
}

function toTimestampOrNull(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) {
        throw new Error(`Ungültiger Zeitstempel: ${text}`);
    }
    return date.toISOString();
}

function toLocalDatetimeInput(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toNullableInt(raw, label) {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    const n = Number(text);
    if (!Number.isSafeInteger(n)) {
        throw new Error(`${label} muss eine ganze Zahl sein.`);
    }
    return n;
}

function normalizePipeline(record) {
    return {
        name: String(record?.name || '').trim(),
        desc: record?.desc == null ? '' : String(record.desc),
        timerenabled: record?.timerenabled === true || record?.timerenabled === false ? record.timerenabled : null,
        timerstart: record?.timerstart ?? null,
        timerstop: record?.timerstop ?? null,
        timerrepeatsecs: record?.timerrepeatsecs ?? null,
        priority: record?.priority ?? null,
        startjob_id: record?.startjob_id != null && record.startjob_id !== '' ? Number(record.startjob_id) : null
    };
}

function normalizeEdges(edges) {
    if (!Array.isArray(edges)) return [];
    return edges.map(edge => ({
        id: edge?.id != null ? Number(edge.id) : null,
        pre_job_id: edge?.pre_job_id != null && edge.pre_job_id !== '' ? Number(edge.pre_job_id) : null,
        post_job_id: edge?.post_job_id != null && edge.post_job_id !== '' ? Number(edge.post_job_id) : null,
        active: edge?.active !== false,
        onerror: String(edge?.onerror || 'skip').trim() || 'skip'
    }));
}

function validatePipelineAndEdges(pipeline, edges) {
    if (!pipeline.name || pipeline.name.length > 255) {
        throw new Error('Bitte einen Pipeline-Namen (1 bis 255 Zeichen) eingeben.');
    }
    if (!Number.isSafeInteger(pipeline.startjob_id) || pipeline.startjob_id <= 0) {
        throw new Error('Bitte einen gültigen Startjob (startjob_id) für datajobs_pipelines auswählen.');
    }
    for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        if (!Number.isSafeInteger(edge.pre_job_id) || edge.pre_job_id <= 0) {
            throw new Error(`Kante ${i + 1}: pre_job_id fehlt oder ist ungültig.`);
        }
        if (!Number.isSafeInteger(edge.post_job_id) || edge.post_job_id <= 0) {
            throw new Error(`Kante ${i + 1}: post_job_id fehlt oder ist ungültig.`);
        }
        if (!edge.onerror) {
            throw new Error(`Kante ${i + 1}: onerror darf nicht leer sein (z. B. "skip").`);
        }
    }
}

const HTML = `
<div class="pm-field-help" style="font-size:12px;margin-bottom:8px">BACKEND-PIPELINE · DATAJOBS_PIPELINES &amp; DATAJOBS_EDGES (SMARTMONITORING)</div>
<h3 id="wbTitle" style="margin:0 0 7px"></h3>
<p class="pm-field-help" style="margin-bottom:14px">Bearbeitet direkt einen Eintrag in <code>datajobs_pipelines</code> und die zugehörigen Kanten in <code>datajobs_edges</code> (verknüpft über <code>chainid</code>). Vorhandene Jobs aus <code>datajobs</code> werden nur ausgewählt.</p>

<label for="wbName" style="display:block;font-weight:600;margin-bottom:5px">Pipeline-Name *</label>
<input id="wbName" type="text" style="width:100%;padding:8px;margin-bottom:12px;box-sizing:border-box" maxlength="255">

<label for="wbDesc" style="display:block;font-weight:600;margin-bottom:5px">Beschreibung (desc)</label>
<input id="wbDesc" type="text" style="width:100%;padding:8px;margin-bottom:12px;box-sizing:border-box" maxlength="255">

<label for="wbStartJob" style="display:block;font-weight:600;margin-bottom:5px">Startjob (startjob_id → datajobs.id) *</label>
<select id="wbStartJob" style="width:100%;padding:8px;margin-bottom:12px"></select>

<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
  <div>
    <label for="wbTimerEnabled" style="display:block;font-weight:600;margin-bottom:5px">Timer aktiv (timerenabled)</label>
    <select id="wbTimerEnabled" style="width:100%;padding:8px">
      <option value="">Nicht gesetzt (null)</option>
      <option value="true">true (aktiv)</option>
      <option value="false">false (inaktiv)</option>
    </select>
  </div>
  <div>
    <label for="wbPriority" style="display:block;font-weight:600;margin-bottom:5px">Priorität (priority)</label>
    <input id="wbPriority" type="number" step="1" placeholder="leer = null" style="width:100%;padding:8px;box-sizing:border-box">
  </div>
</div>

<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px">
  <div>
    <label for="wbTimerStart" style="display:block;font-weight:600;margin-bottom:5px">Timer-Start (timerstart)</label>
    <input id="wbTimerStart" type="datetime-local" style="width:100%;padding:8px;box-sizing:border-box">
  </div>
  <div>
    <label for="wbTimerStop" style="display:block;font-weight:600;margin-bottom:5px">Timer-Stopp (timerstop)</label>
    <input id="wbTimerStop" type="datetime-local" style="width:100%;padding:8px;box-sizing:border-box">
  </div>
  <div>
    <label for="wbTimerRepeat" style="display:block;font-weight:600;margin-bottom:5px">Intervall Sek. (timerrepeatsecs)</label>
    <input id="wbTimerRepeat" type="number" min="1" step="1" placeholder="leer = null" style="width:100%;padding:8px;box-sizing:border-box">
  </div>
</div>

<div style="display:flex;align-items:center;justify-content:space-between;margin:14px 0 6px">
  <label style="font-weight:600">Kanten (datajobs_edges für chainid)</label>
  <button type="button" class="pm-btn" id="wbAddEdge" style="width:auto;padding:6px 12px">+ Kante hinzufügen</button>
</div>
<p class="pm-field-help" style="margin-bottom:8px">Verbindet <code>pre_job_id</code> → <code>post_job_id</code> mit <code>active</code> und <code>onerror</code>.</p>
<div id="wbEdgesList" style="display:grid;gap:8px;margin-bottom:14px"></div>

<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:12px">
  <button type="button" class="pm-btn pm-btn-primary" id="wbUpdate" style="flex:1">Änderungen speichern (PUT)</button>
  <button type="button" class="pm-btn" id="wbCreate" style="flex:1">Als neue Pipeline speichern (POST)</button>
</div>

<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:8px">
  <button type="button" class="pm-btn" id="wbRun" style="flex:1">▶ Pipeline starten (startPipeline)</button>
  <button type="button" class="pm-btn" id="wbStop" style="flex:1">■ Pipeline stoppen (stopPipeline)</button>
  <button type="button" class="pm-btn" id="wbRefreshStates" style="flex:1">Live-Status / Logs aktualisieren</button>
</div>

<p id="wbStatus" role="status" aria-live="polite" class="pm-field-help" style="margin:12px 0"></p>

<details open style="margin-top:8px">
  <summary>Live-Zustand (states?storage=smartmonitoring) &amp; Log (datajobs_log)</summary>
  <pre id="wbStateOutput" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;background:#f3f6fa;padding:8px;border-radius:6px"></pre>
</details>

<details style="margin-top:8px">
  <summary>Aktuelle Tabellenstruktur (datajobs_pipelines + datajobs_edges JSON)</summary>
  <pre id="wbPreview" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto"></pre>
</details>

<button type="button" class="pm-btn" id="wbClose" style="width:100%;margin-top:12px">Zurück zum SWAC-Editor</button>
`;

export function mountPipelineBackendWorkbench({ viewer, record, jobs = [], onClose, onSaved }) {
    if (!viewer || !record || !isObject(record)) throw new Error('Invalid backend pipeline record');

    const panel = document.createElement('div');
    panel.id = 'backendPipelineWorkbench';
    panel.style.cssText = 'padding:14px 16px;box-sizing:border-box';
    panel.innerHTML = HTML;
    viewer.replaceChildren(panel);

    const $ = id => panel.querySelector('#' + id);

    let currentId = record.id == null ? null : Number(record.id);
    if (currentId !== null && (!Number.isSafeInteger(currentId) || currentId <= 0)) {
        throw new Error('Invalid pipeline database ID');
    }

    const availableJobs = [...jobs];
    let pipelineModel = normalizePipeline(record);
    let edgesModel = normalizeEdges(record.edges);
    let baseline = clone({ id: currentId, pipeline: pipelineModel, edges: edgesModel });
    let lastChainRunId = null;
    let pollTimer = null;
    let busy = false;
    let disposed = false;

    const tell = message => {
        if (!disposed) $('wbStatus').textContent = message;
    };

    const updatePreview = () => {
        $('wbPreview').textContent = JSON.stringify({
            datajobs_pipelines: { id: currentId, ...pipelineModel },
            datajobs_edges: edgesModel.map(edge => ({ ...edge, chainid: currentId }))
        }, null, 2);
    };

    const setBusy = value => {
        busy = value;
        for (const id of ['wbUpdate', 'wbCreate', 'wbRun', 'wbStop', 'wbRefreshStates', 'wbAddEdge']) {
            const el = $(id);
            if (el) el.disabled = value;
        }
        if (!value) {
            $('wbUpdate').disabled = !currentId;
            $('wbRun').disabled = !currentId;
            $('wbStop').disabled = !currentId;
        }
    };

    function populateJobSelect(select, selectedId, placeholder = 'Job auswählen') {
        select.replaceChildren();
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = placeholder;
        select.appendChild(empty);

        for (const job of availableJobs) {
            const opt = document.createElement('option');
            opt.value = String(job.id);
            opt.textContent = `${job.name || 'Job'} (ID ${job.id}${job.action ? ' · ' + job.action : ''})`;
            select.appendChild(opt);
        }

        if (selectedId != null && selectedId !== '') {
            const val = String(selectedId);
            if (![...select.options].some(o => o.value === val)) {
                const fallback = document.createElement('option');
                fallback.value = val;
                fallback.textContent = `Job ID ${val}`;
                select.appendChild(fallback);
            }
            select.value = val;
        }
    }

    function renderEdges() {
        const container = $('wbEdgesList');
        container.replaceChildren();

        if (!edgesModel.length) {
            const empty = document.createElement('p');
            empty.className = 'pm-field-help';
            empty.textContent = 'Noch keine Kanten vorhanden. Eine Pipeline ohne Kanten führt nur den Startjob aus.';
            container.appendChild(empty);
            return;
        }

        edgesModel.forEach((edge, idx) => {
            const row = document.createElement('div');
            row.style.cssText = 'display:grid;grid-template-columns:1.2fr 1.2fr .7fr .9fr auto;gap:6px;align-items:center;padding:8px;border:1px solid #d5deeb;border-radius:8px;background:#f8fbfe';

            const preSelect = document.createElement('select');
            preSelect.setAttribute('aria-label', `Kante ${idx + 1} pre_job_id`);
            populateJobSelect(preSelect, edge.pre_job_id, 'pre_job_id');
            preSelect.addEventListener('change', () => {
                edge.pre_job_id = preSelect.value ? Number(preSelect.value) : null;
                updatePreview();
            });

            const postSelect = document.createElement('select');
            postSelect.setAttribute('aria-label', `Kante ${idx + 1} post_job_id`);
            populateJobSelect(postSelect, edge.post_job_id, 'post_job_id');
            postSelect.addEventListener('change', () => {
                edge.post_job_id = postSelect.value ? Number(postSelect.value) : null;
                updatePreview();
            });

            const activeSelect = document.createElement('select');
            activeSelect.setAttribute('aria-label', `Kante ${idx + 1} active`);
            activeSelect.add(new Option('active: true', 'true'));
            activeSelect.add(new Option('active: false', 'false'));
            activeSelect.value = edge.active ? 'true' : 'false';
            activeSelect.addEventListener('change', () => {
                edge.active = activeSelect.value === 'true';
                updatePreview();
            });

            const onErrorSelect = document.createElement('select');
            onErrorSelect.setAttribute('aria-label', `Kante ${idx + 1} onerror`);
            for (const mode of ['skip', 'stop', 'continue']) {
                onErrorSelect.add(new Option(`onerror: ${mode}`, mode));
            }
            if (!['skip', 'stop', 'continue'].includes(edge.onerror)) {
                onErrorSelect.add(new Option(`onerror: ${edge.onerror}`, edge.onerror));
            }
            onErrorSelect.value = edge.onerror || 'skip';
            onErrorSelect.addEventListener('change', () => {
                edge.onerror = onErrorSelect.value;
                updatePreview();
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'pm-btn';
            delBtn.style.cssText = 'width:auto;padding:6px 10px';
            delBtn.textContent = '×';
            delBtn.title = 'Kante entfernen';
            delBtn.addEventListener('click', () => {
                edgesModel.splice(idx, 1);
                renderEdges();
                updatePreview();
            });

            row.append(preSelect, postSelect, activeSelect, onErrorSelect, delBtn);
            container.appendChild(row);
        });
    }

    function readFormIntoModel() {
        const timerEnabledRaw = $('wbTimerEnabled').value;
        pipelineModel = {
            name: $('wbName').value.trim(),
            desc: $('wbDesc').value.trim() || null,
            timerenabled: timerEnabledRaw === '' ? null : timerEnabledRaw === 'true',
            timerstart: toTimestampOrNull($('wbTimerStart').value),
            timerstop: toTimestampOrNull($('wbTimerStop').value),
            timerrepeatsecs: toNullableInt($('wbTimerRepeat').value, 'timerrepeatsecs'),
            priority: toNullableInt($('wbPriority').value, 'priority'),
            startjob_id: $('wbStartJob').value ? Number($('wbStartJob').value) : null
        };
    }

    function refreshView() {
        $('wbTitle').textContent = currentId
            ? `${pipelineModel.name} (datajobs_pipelines ID ${currentId})`
            : 'Neue Backend-Pipeline (noch nicht gespeichert)';
        $('wbName').value = pipelineModel.name || '';
        $('wbDesc').value = pipelineModel.desc || '';
        populateJobSelect($('wbStartJob'), pipelineModel.startjob_id, 'Startjob auswählen');

        $('wbTimerEnabled').value = pipelineModel.timerenabled === null ? '' : String(pipelineModel.timerenabled);
        $('wbPriority').value = pipelineModel.priority ?? '';
        $('wbTimerStart').value = toLocalDatetimeInput(pipelineModel.timerstart);
        $('wbTimerStop').value = toLocalDatetimeInput(pipelineModel.timerstop);
        $('wbTimerRepeat').value = pipelineModel.timerrepeatsecs ?? '';

        renderEdges();
        updatePreview();

        $('wbUpdate').disabled = !currentId;
        $('wbRun').disabled = !currentId;
        $('wbStop').disabled = !currentId;
    }

    function isDirty() {
        readFormIntoModel();
        return canonical({ pipeline: pipelineModel, edges: edgesModel }) !==
            canonical({ pipeline: baseline.pipeline, edges: baseline.edges });
    }

    async function syncEdgesInDatabase(chainId) {
        const existingEdges = await listPipelineEdges(chainId);
        const keptIds = new Set(
            edgesModel
                .map(edge => edge.id)
                .filter(id => Number.isSafeInteger(id) && id > 0)
        );

        for (const oldEdge of existingEdges) {
            const oldId = Number(oldEdge.id);
            if (!keptIds.has(oldId)) {
                await deleteEdgeRecord(oldId);
            }
        }

        const savedEdges = [];
        for (const edge of edgesModel) {
            const payload = {
                pre_job_id: edge.pre_job_id,
                post_job_id: edge.post_job_id,
                active: Boolean(edge.active),
                onerror: edge.onerror || 'skip',
                chainid: chainId
            };
            if (Number.isSafeInteger(edge.id) && edge.id > 0) {
                savedEdges.push(await updateEdgeRecord(edge.id, payload));
            } else {
                savedEdges.push(await createEdgeRecord(payload));
            }
        }
        return savedEdges;
    }

    async function persist(method) {
        if (busy) return;
        try {
            readFormIntoModel();
            validatePipelineAndEdges(pipelineModel, edgesModel);

            const isUpdate = method === 'PUT';
            if (isUpdate && !currentId) {
                throw new Error('Zuerst eine neue Pipeline mit POST speichern.');
            }

            if (!window.confirm(isUpdate
                ? `Pipeline ID ${currentId} in datajobs_pipelines & datajobs_edges aktualisieren?`
                : 'Neue Pipeline in datajobs_pipelines & datajobs_edges anlegen?')) {
                return;
            }

            setBusy(true);
            tell(isUpdate ? 'Pipeline und Kanten werden aktualisiert...' : 'Neue Pipeline und Kanten werden gespeichert...');

            const savedPipeline = isUpdate
                ? await updatePipelineRecord(currentId, pipelineModel)
                : await createPipelineRecord(pipelineModel);

            const savedId = Number(savedPipeline.id);
            const savedEdges = await syncEdgesInDatabase(savedId);

            currentId = savedId;
            pipelineModel = normalizePipeline(savedPipeline);
            edgesModel = normalizeEdges(savedEdges);
            baseline = clone({ id: currentId, pipeline: pipelineModel, edges: edgesModel });

            refreshView();
            tell(`Gespeichert in datajobs_pipelines (ID ${savedId}) und datajobs_edges (${edgesModel.length} Kante(n)).`);
            if (typeof onSaved === 'function') {
                await onSaved({ ...savedPipeline, edges: savedEdges });
            }
        } catch (error) {
            tell(`Fehler beim Speichern: ${error.message}`);
        } finally {
            setBusy(false);
        }
    }

    async function refreshExecutionStatus() {
        if (!currentId || disposed) return;
        try {
            const [statesPayload, logs] = await Promise.all([
                getPipelineStates(),
                listPipelineLogs({
                    chainId: currentId,
                    ...(lastChainRunId ? { chainRunId: lastChainRunId } : {})
                })
            ]);

            const pipelinesMap = statesPayload?.pipelines || {};
            const pipelineState = pipelinesMap[String(currentId)] ?? pipelinesMap[currentId] ?? null;

            $('wbStateOutput').textContent = JSON.stringify({
                pipelineId: currentId,
                chainrunid: lastChainRunId,
                liveState: pipelineState,
                recentLogs: logs.slice(-20)
            }, null, 2);

            const stateName = pipelineState?.state || 'idle';
            if (stateName === 'running' || stateName === 'waiting') {
                scheduleStatePoll();
            } else {
                stopStatePoll();
            }
        } catch (error) {
            stopStatePoll();
            $('wbStateOutput').textContent = `Status/Log-Abfrage fehlgeschlagen: ${error.message}`;
        }
    }

    function scheduleStatePoll() {
        stopStatePoll();
        pollTimer = window.setTimeout(() => {
            void refreshExecutionStatus();
        }, 2000);
    }

    function stopStatePoll() {
        if (pollTimer !== null) {
            window.clearTimeout(pollTimer);
            pollTimer = null;
        }
    }

    $('wbAddEdge').addEventListener('click', () => {
        const lastPost = edgesModel.length
            ? edgesModel[edgesModel.length - 1].post_job_id
            : pipelineModel.startjob_id;
        edgesModel.push({
            id: null,
            pre_job_id: lastPost || null,
            post_job_id: null,
            active: true,
            onerror: 'skip'
        });
        renderEdges();
        updatePreview();
    });

    for (const id of ['wbName', 'wbDesc', 'wbStartJob', 'wbTimerEnabled', 'wbPriority', 'wbTimerStart', 'wbTimerStop', 'wbTimerRepeat']) {
        $(id)?.addEventListener('change', () => {
            try {
                readFormIntoModel();
                updatePreview();
            } catch {
                // Validierung beim Speichern
            }
        });
    }

    $('wbUpdate').addEventListener('click', () => { void persist('PUT'); });
    $('wbCreate').addEventListener('click', () => { void persist('POST'); });

    $('wbRun').addEventListener('click', async () => {
        if (busy) return;
        try {
            if (!currentId) throw new Error('Die Pipeline muss zuerst gespeichert werden.');
            if (isDirty()) throw new Error('Ungespeicherte Änderungen vorhanden. Bitte zuerst PUT speichern.');

            setBusy(true);
            tell(`Pipeline ${currentId} wird über startPipeline gestartet...`);
            const startRes = await startPipelineExecution(currentId);
            lastChainRunId = startRes?.chainrunid || null;
            tell(`Pipeline ${currentId} gestartet (chainrunid: ${lastChainRunId || 'unbekannt'}, state: ${startRes?.state || 'gestartet'}).`);
            await refreshExecutionStatus();
        } catch (error) {
            tell(`Start fehlgeschlagen: ${error.message}`);
        } finally {
            setBusy(false);
        }
    });

    $('wbStop').addEventListener('click', async () => {
        if (busy) return;
        try {
            if (!currentId) throw new Error('Keine gespeicherte Pipeline ausgewählt.');
            setBusy(true);
            tell(`Stop-Anfrage für Pipeline ${currentId} wird gesendet...`);
            const stopRes = await stopPipelineExecution(currentId);
            tell(`stopPipeline Antwort: ${JSON.stringify(stopRes)}`);
            await refreshExecutionStatus();
        } catch (error) {
            tell(`Stoppen fehlgeschlagen: ${error.message}`);
        } finally {
            setBusy(false);
        }
    });

    $('wbRefreshStates').addEventListener('click', () => {
        void refreshExecutionStatus();
    });

    $('wbClose').addEventListener('click', () => {
        stopStatePoll();
        if (typeof onClose === 'function') onClose();
    });

    refreshView();
    if (currentId) {
        void refreshExecutionStatus();
    }
    tell(currentId
        ? 'Backend-Pipeline aus datajobs_pipelines & datajobs_edges geladen.'
        : 'Neue Backend-Pipeline. Startjob und optional Kanten festlegen, dann mit POST speichern.');

    return {
        destroy() {
            disposed = true;
            stopStatePoll();
        }
    };
}