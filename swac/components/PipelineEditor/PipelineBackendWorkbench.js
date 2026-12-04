/**
 * SmartMonitoring – persisted SmartDataJobs graph editor.
 * Separate from the local five-block SWAC draft. Uses only same-origin APIs.
 * No automatic execution, no authentication bypass, no arbitrary HTML from data.
 */
import { getStoredPipeline } from './PipelineStorageClient.js';

const RECORDS = '/SmartData/smartdata/records/datapipelines?storage=smartmonitoring';
const EXECUTE = '/SmartDataJobs/smartdatajobs/pipelineexecution/run';
const clone = value => JSON.parse(JSON.stringify(value));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (isObject(value)) return '{' + Object.keys(value).sort()
        .map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    return JSON.stringify(value);
}

async function api(url, method, data) {
    const response = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            ...(data === undefined ? {} : { 'Content-Type': 'application/json' })
        },
        ...(data === undefined ? {} : { body: JSON.stringify(data) })
    });
    const body = await response.text();
    let decoded;
    try { decoded = JSON.parse(body); } catch { decoded = body; }
    if (!response.ok) {
        const detail = decoded?.error?.message || decoded?.errors?.join?.('; ') ||
            (typeof decoded === 'string' ? decoded : JSON.stringify(decoded));
        throw new Error(`HTTP ${response.status}: ${String(detail || response.statusText).slice(0, 400)}`);
    }
    return decoded;
}

function validateGraph(graph) {
    if (!isObject(graph) || !isObject(graph.steps)) throw new Error('steps muss ein JSON-Objekt sein.');
    const keys = Object.keys(graph.steps);
    if (!keys.length || keys.length > 100) throw new Error('1 bis 100 Schritte erforderlich.');
    if (!keys.includes(graph.entry)) throw new Error('Entry muss auf einen vorhandenen Schritt zeigen.');
    for (const id of keys) {
        if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) throw new Error(`Ungueltige Schritt-ID: ${id}`);
        const step = graph.steps[id];
        if (!isObject(step) || typeof step.action !== 'string' || !step.action.trim() || !isObject(step.params)) {
            throw new Error(`Schritt ${id}: Action und params-Objekt erforderlich.`);
        }
    }
    if (!Array.isArray(graph.connections)) throw new Error('connections muss ein JSON-Array sein.');
    if (keys.length > 1 && graph.connections.length === 0) {
        throw new Error('Mehrere Schritte ohne connections. Bitte gültige Backend-Verbindungen konfigurieren.');
    }
    if (JSON.stringify(graph).length > 950000) throw new Error('Graph ist zu gross.');
    return graph;
}

const HTML = `
<div class="pm-field-help" style="font-size:12px;margin-bottom:8px">BACKEND-GRAPH · AUS POSTGRESQL / SMARTDATA</div>
<h3 id="wbTitle" style="margin:0 0 7px"></h3>
<p class="pm-field-help" style="margin-bottom:14px">Dieser Graph wird jetzt hier bearbeitet. Der lokale SWAC-Entwurf (Quelle / Filter / Skript / Ziel) bleibt getrennt und unverändert. Nur «Speichern» schreibt in die Datenbank.</p>
<label style="display:block;font-weight:600;margin-bottom:5px">Pipeline-Name</label>
<input id="wbName" type="text" style="width:100%;padding:8px;margin-bottom:15px;box-sizing:border-box" maxlength="120">
<div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:10px">
<button type="button" class="pm-btn" id="wbAddStep">+ Schritt</button>
<button type="button" class="pm-btn" id="wbDeleteStep">Schritt entfernen</button>
</div>
<label style="display:block;font-weight:600;margin-bottom:5px">Backend-Schritt auswählen</label>
<select id="wbStep" style="width:100%;padding:8px;margin-bottom:12px"></select>
<label style="display:block;font-weight:600;margin-bottom:5px">Action</label>
<select id="wbAction" style="width:100%;padding:8px;margin-bottom:12px"></select>
<label style="display:block;font-weight:600;margin-bottom:5px">Action-Parameter (JSON-Objekt)</label>
<textarea id="wbParams" spellcheck="false" rows="9" style="width:100%;box-sizing:border-box;padding:8px;font-family:monospace"></textarea>
<p class="pm-field-help">Die Parameter muessen zur gewaehlten Action passen. Keine automatische Ausfuehrung.</p>
<button type="button" class="pm-btn" id="wbApply" style="margin:9px 0 17px;width:100%">Schritt übernehmen (nur lokal)</button>
<label style="display:block;font-weight:600;margin-bottom:5px">Einstiegsschritt (entry)</label>
<select id="wbEntry" style="width:100%;padding:8px;margin-bottom:13px"></select>
<label style="display:block;font-weight:600;margin-bottom:5px">Verbindungen (connections, JSON-Array)</label>
<textarea id="wbConnections" spellcheck="false" rows="4" style="width:100%;box-sizing:border-box;padding:8px;font-family:monospace"></textarea>
<p class="pm-field-help">Bei mehr als einem Schritt muessen die Verbindungen dem SmartDataJobs-Format entsprechen. Bestehende Verbindungen werden unveraendert uebernommen.</p>
<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:12px">
<button type="button" class="pm-btn" id="wbUpdate" style="flex:1">Änderungen speichern (PUT)</button>
<button type="button" class="pm-btn" id="wbCreate" style="flex:1">Als neue Pipeline speichern (POST)</button>
</div>
<button type="button" class="pm-btn" id="wbRun" style="width:100%;margin-top:8px">Pipeline ausführen (POST /run)</button>
<p id="wbStatus" role="status" aria-live="polite" class="pm-field-help" style="margin:12px 0"></p>
<details style="margin-top:8px"><summary>Gesamte Definition (JSON)</summary><pre id="wbPreview" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto"></pre></details>
<details style="margin:10px 0"><summary>Ausführungsergebnis (JSON)</summary><pre id="wbResult" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto"></pre></details>
<button type="button" class="pm-btn" id="wbClose" style="width:100%;margin-top:12px">Zurück zum SWAC-Editor</button>
`;

/** Mount a complete persisted-graph editor into the existing separate backend viewer. */
export function mountPipelineBackendWorkbench({ viewer, record, actions = [], onClose, onSaved }) {
    if (!viewer || !record || !isObject(record.definition)) throw new Error('Invalid backend graph');
    const panel = document.createElement('div');
    panel.id = 'backendPipelineWorkbench';
    panel.style.cssText = 'padding:14px 16px;box-sizing:border-box';
    panel.innerHTML = HTML; // Static markup only; no record data interpolated.
    viewer.replaceChildren(panel);
    const $ = id => panel.querySelector('#' + id);
    let currentId = record.id == null ? null : Number(record.id);
    if (currentId !== null && (!Number.isSafeInteger(currentId) || currentId <= 0)) throw new Error('Invalid database ID');
    let baseline = clone({ id: currentId, name: String(record.name || ''), definition: record.definition });
    let model = clone(baseline);
    let selectedStep = Object.keys(model.definition.steps || {})[0];
    let busy = false;
    let disposed = false;

    const tell = message => { if (!disposed) $('wbStatus').textContent = message; };
    const preview = () => { $('wbPreview').textContent = JSON.stringify(model, null, 2); };
    const setBusy = value => {
        busy = value;
        for (const id of ['wbUpdate','wbCreate','wbRun','wbAddStep','wbDeleteStep','wbApply']) $(id).disabled = value;
    };
    function fillOptions(select, entries, value) {
        select.replaceChildren();
        for (const [v, caption] of entries) {
            const o = document.createElement('option');
            o.value = v;
            o.textContent = caption;
            select.appendChild(o);
        }
        if (value !== undefined) select.value = value;
    }
    function syncSelectors() {
        const ids = Object.keys(model.definition.steps);
        fillOptions($('wbStep'), ids.map(id => [id, `${id} — ${model.definition.steps[id].action}`]), selectedStep);
        fillOptions($('wbEntry'), ids.map(id => [id, id]), model.definition.entry);
        const actionNames = [...new Set([model.definition.steps[selectedStep]?.action, ...actions.map(x => x.name)])]
            .filter(Boolean);
        fillOptions($('wbAction'), actionNames.map(name => [name, name]), model.definition.steps[selectedStep]?.action);
    }
    function loadSelected() {
        syncSelectors();
        const s = model.definition.steps[selectedStep];
        $('wbParams').value = JSON.stringify(s.params || {}, null, 2);
    }
    function commitStep() {
        const parsed = JSON.parse($('wbParams').value);
        if (!isObject(parsed)) throw new Error('params muss ein JSON-Objekt sein, zum Beispiel {"url":"..."}.');
        model.definition.steps[selectedStep].params = parsed;
        model.definition.steps[selectedStep].action = $('wbAction').value;
    }
    function commitAll(validate = true) {
        commitStep();
        const name = $('wbName').value.trim();
        if (!name || name.length > 120) throw new Error('Bitte einen Pipeline-Namen (max. 120 Zeichen) eingeben.');
        model.name = name;
        model.definition.entry = $('wbEntry').value;
        model.definition.connections = JSON.parse($('wbConnections').value);
        if (validate) validateGraph(model.definition);
        preview();
    }
    function warn(message) { tell(`Fehler: ${message}`); }
    function refreshView() {
        $('wbTitle').textContent = currentId ? `${model.name} (Datenbank-ID ${currentId})` : 'Neue Backend-Pipeline (noch nicht gespeichert)';
        $('wbName').value = model.name;
        loadSelected();
        $('wbConnections').value = JSON.stringify(model.definition.connections || [], null, 2);
        $('wbRun').disabled = !currentId;
        $('wbUpdate').disabled = !currentId;
        preview();
    }
    function dirty() {
        commitAll();
        return canonical({name:model.name,definition:model.definition}) !==
            canonical({name:baseline.name,definition:baseline.definition});
    }

    $('wbStep').addEventListener('change', () => {
        const requested = $('wbStep').value;
        try {
            commitStep();
            selectedStep = requested;
            loadSelected();
            preview();
        } catch (error) {
            $('wbStep').value = selectedStep;
            warn(error.message);
        }
    });
    $('wbAction').addEventListener('change', () => {
        tell('Action gewechselt. Die Parameter werden nicht automatisch geloescht; bitte auf Kompatibilitaet pruefen.');
    });
    $('wbApply').addEventListener('click', () => {
        try { commitAll(false); syncSelectors(); tell('Schritt lokal uebernommen. Noch NICHT gespeichert.'); }
        catch (e) { warn(e.message); }
    });
    $('wbAddStep').addEventListener('click', () => {
        try {
            commitAll(false);
            let n = 1;
            while (model.definition.steps[`step_${n}`]) n++;
            selectedStep = `step_${n}`;
            model.definition.steps[selectedStep] = {action:'CheckNet', params:{}};
            loadSelected();
            preview();
            tell('Neuer Schritt lokal erstellt. Connections ggf. ergänzen, dann speichern.');
        } catch (e) { warn(e.message); }
    });
    $('wbDeleteStep').addEventListener('click', () => {
        try {
            commitAll(false);
            const ids = Object.keys(model.definition.steps);
            if (ids.length === 1) throw new Error('Der letzte Schritt darf nicht entfernt werden.');
            if (!window.confirm(`Schritt ${selectedStep} nur im lokalen Entwurf entfernen?`)) return;
            const removed = selectedStep;
            delete model.definition.steps[removed];
            selectedStep = Object.keys(model.definition.steps)[0];
            if (model.definition.entry === removed) model.definition.entry = selectedStep;
            loadSelected();
            preview();
            tell(`Schritt ${removed} lokal entfernt. Bestehende Connections manuell kontrollieren.`);
        } catch (e) { warn(e.message); }
    });
    $('wbEntry').addEventListener('change', () => { model.definition.entry = $('wbEntry').value; preview(); });
    $('wbClose').addEventListener('click', () => { if (typeof onClose === 'function') onClose(); });

    async function persist(method) {
        if (busy) return;
        try {
            commitAll();
            if (method === 'PUT' && !currentId) throw new Error('Zuerst eine neue Pipeline mit POST speichern.');
            setBusy(true);
            const isUpdate = method === 'PUT';
            if (isUpdate) {
                // Protect against overwriting a pipeline changed by somebody else since load.
                const latest = await getStoredPipeline(currentId);
                if (canonical({name:latest.name,definition:latest.definition}) !==
                    canonical({name:baseline.name,definition:baseline.definition})) {
                    throw new Error('Die Datenbank-Version wurde inzwischen geändert. Bitte neu laden, bevor du überschreibst.');
                }
            }
            if (!window.confirm(isUpdate
                    ? `Pipeline ID ${currentId} in deiner lokalen PostgreSQL-Datenbank aktualisieren?`
                    : 'Neue Pipeline in deiner lokalen PostgreSQL-Datenbank anlegen?')) return;
            tell(isUpdate ? 'Änderungen werden gespeichert...' : 'Neue Pipeline wird gespeichert...');
            const url = isUpdate ? `/SmartData/smartdata/records/datapipelines/${currentId}?storage=smartmonitoring` : RECORDS;
            const data = isUpdate ? {id:currentId,name:model.name,definition:model.definition}
                : {name:model.name,definition:model.definition};
            const result = await api(url, method, data);
            const id = isUpdate ? currentId : Number(isObject(result) ? (result.id ?? result.createdId) : result);
            if (!Number.isSafeInteger(id) || id <= 0) {
                throw new Error('POST erfolgreich, aber keine gueltige Pipeline-ID in der Antwort. Liste aktualisieren.');
            }
            const verified = await getStoredPipeline(id);
            if (canonical({name:verified.name,definition:verified.definition}) !==
                canonical({name:model.name,definition:model.definition})) {
                throw new Error(`Pipeline ${id} gespeichert, aber GET-Daten weichen ab. Bitte vor weiteren Änderungen prüfen.`);
            }
            currentId = id;
            model = clone({id,name:verified.name,definition:verified.definition});
            baseline = clone(model);
            selectedStep = Object.keys(model.definition.steps)[0];
            refreshView();
            tell(`Erfolgreich gespeichert und per GET geprüft: Pipeline-ID ${id}.`);
            if (typeof onSaved === 'function') await onSaved(verified);
        } catch (e) { warn(e.message); }
        finally { setBusy(false); $('wbRun').disabled = !currentId; $('wbUpdate').disabled = !currentId; }
    }
    $('wbUpdate').addEventListener('click', () => { void persist('PUT'); });
    $('wbCreate').addEventListener('click', () => { void persist('POST'); });

    $('wbRun').addEventListener('click', async () => {
        if (busy) return;
        try {
            if (!currentId) throw new Error('Die Pipeline muss zuerst gespeichert werden.');
            if (dirty()) throw new Error('Nicht gespeicherte Änderungen. Zuerst PUT speichern oder erneut laden.');
            const actionsUsed = Object.values(model.definition.steps).map(s => s.action).join(', ');
            if (!window.confirm(`Pipeline ID ${currentId} wirklich ausführen?\nActions: ${actionsUsed}\nAchtung: Actions können externe Effekte und Datenänderungen verursachen.`)) return;
            setBusy(true);
            tell(`Pipeline ${currentId} wird ausgeführt...`);
            const result = await api(EXECUTE, 'POST', {pipelineId:currentId,input:{}});
            $('wbResult').textContent = JSON.stringify(result,null,2);
            tell(`POST /run erfolgreich beantwortet (Pipeline ID ${currentId}). Ergebnis unten kontrollieren.`);
        } catch (e) {
            $('wbResult').textContent = '';
            warn(`${e.message} — Für HTTP 401/403 SmartUser-Anmeldung/Berechtigung prüfen.`);
        } finally { setBusy(false); $('wbRun').disabled = !currentId; $('wbUpdate').disabled = !currentId; }
    });

    validateGraph(model.definition);
    refreshView();
    tell(currentId ? 'Backend-Pipeline geladen. Änderungen erst durch PUT dauerhaft speichern.' :
        'Neuer Backend-Graph. Mit POST als Pipeline speichern; keine automatische Ausführung.');
    return {destroy() { disposed = true; }};
}