/**
 * SWAC VisualModel persistence via SmartData generic records (`datapipelines` under `storage=smartmonitoring`)
 * combined with automatic registration of executable job pipelines in `datajobs_pipelines` + `datajobs_edges`.
 */
import { CONFIG } from '../config/PipelineConfig.js';
import { createPipelineRecord, listPipelineEdges } from '../backend/PipelineStorageClient.js';

const COLLECTION = `${CONFIG.endpoints.records}/${CONFIG.endpoints.draftPipelines}`;
const STORAGE = `?storage=${CONFIG.storage}`;
export const VISUAL_SCHEMA = 'swac-visual-draft-1';
const MAX_DEFINITION_SIZE = 900000;
const clone = v => JSON.parse(JSON.stringify(v));
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const DATA_FIELDS = ['source', 'period', 'filter', 'script', 'scriptType', 'jobId',
    'description', 'parameter', 'target', 'targetConfig', 'consolidation',
    'extraFilters', 'filterMode', 'extraScripts', 'consolidationWriterJobId'];
const SENSITIVE_KEY = /(?:password|passwd|userpwd|secret|token|authorization|api[_-]?key|credential)/i;

function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (plain(value)) return '{' + Object.keys(value).sort()
        .map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    return JSON.stringify(value);
}

function comparableRecord(value) {
    const out = clone(value);
    const data = out?.definition?.visualModel?.data;
    if (plain(data) && data.jobId === null) delete data.jobId;
    if (plain(out?.definition) && out.definition.backend_pipeline_id == null) {
        delete out.definition.backend_pipeline_id;
    }
    return out;
}

function recordsEqual(first, second) {
    return canonical(comparableRecord(first)) === canonical(comparableRecord(second));
}

function redact(value) {
    if (Array.isArray(value)) return value.map(redact);
    if (!plain(value)) return value;
    const result = {};
    for (const [k, v] of Object.entries(value)) {
        if (!SENSITIVE_KEY.test(k) && k !== '__proto__' && k !== 'constructor' && k !== 'prototype') {
            Object.defineProperty(result, k, { value: redact(v), enumerable: true, writable: true, configurable: true });
        }
    }
    return result;
}

function safeData(data) {
    if (!plain(data)) throw new Error('SWAC-Pipeline-Daten fehlen.');
    const copy = {};
    for (const key of DATA_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, key)) copy[key] = clone(data[key]);
    }
    if (plain(data.pipelineExecutionDrafts)) {
        const drafts = {};
        for (const [key, draft] of Object.entries(data.pipelineExecutionDrafts)) {
            if (/^(?:source|script|target):\d+$/.test(key) && plain(draft) && typeof draft.action === 'string') {
                drafts[key] = { action: draft.action, params: redact(draft.params || {}) };
            }
        }
        copy.pipelineExecutionDrafts = drafts;
    }
    return copy;
}

export function isVisualDraft(definition) {
    return plain(definition) && definition.schema_version === VISUAL_SCHEMA;
}

export function buildVisualDefinition(tree, ownScripts = [], { backendPipelineId = null } = {}) {
    if (!tree || !plain(tree.data)) throw new Error('Kein aktiver VisualModel-Baum.');
    const data = safeData(tree.data);
    const wanted = [data, ...(Array.isArray(data.extraScripts) ? data.extraScripts : [])]
        .filter(x => x && x.scriptType === 'custom')
        .map(x => String(x.script || ''));
    const scripts = [];
    for (const name of new Set(wanted)) {
        if (!/^[A-Za-z0-9_.-]+\.py$/i.test(name)) throw new Error(`Ungültiger Skriptname: ${name}`);
        const found = ownScripts.find(x => x.name === name);
        if (!found || typeof found.code !== 'string') {
            throw new Error(`Eigenes Skript '${name}' fehlt lokal. Bitte zuerst im Skript-Editor übernehmen.`);
        }
        if (found.code.length > 102400) throw new Error(`Skript ${name} ist größer als 100 KB.`);
        scripts.push({ name, code: found.code, description: String(found.description || ''), parameter: String(found.parameter || '') });
    }
    const resolvedBackendId = backendPipelineId ?? tree.backendPipelineId ?? null;
    const numericBackendId = Number(resolvedBackendId);
    const hasValidBackendId = Number.isSafeInteger(numericBackendId) && numericBackendId > 0;

    const definition = {
        schema_version: VISUAL_SCHEMA,
        kind: 'visual-model-draft',
        executable: hasValidBackendId,
        ...(hasValidBackendId ? { backend_pipeline_id: numericBackendId } : {}),
        visualModel: { data, ownScripts: scripts }
    };
    if (JSON.stringify(definition).length > MAX_DEFINITION_SIZE) {
        throw new Error('VisualModel-Entwurf ist zu groß für die Datenbank.');
    }
    return definition;
}

export function readVisualDefinition(definition) {
    if (!isVisualDraft(definition) || !plain(definition.visualModel)) {
        throw new Error('Diese Pipeline ist kein SWAC-VisualModel-Entwurf. Bitte Backend-Graph laden.');
    }
    const { data, ownScripts } = definition.visualModel;
    if (!plain(data) || !Array.isArray(ownScripts)) throw new Error('VisualModel-Daten beschädigt.');
    const scripts = ownScripts.map(script => {
        if (!plain(script) || typeof script.name !== 'string' || typeof script.code !== 'string' ||
            !/^[A-Za-z0-9_.-]+\.py$/i.test(script.name) || script.code.length > 102400) {
            throw new Error('Ungültiger eigener Skript-Eintrag im gespeicherten VisualModel.');
        }
        return clone(script);
    });
    const rawBackendId = Number(definition.backend_pipeline_id);
    const backendPipelineId = Number.isSafeInteger(rawBackendId) && rawBackendId > 0 ? rawBackendId : null;
    return { data: safeData(data), ownScripts: scripts, backendPipelineId };
}

export async function getVisualDraftRecord(id, fetchImpl = fetch) {
    const n = Number(id);
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error('Invalid draft ID');
    const response = await fetchImpl(`${COLLECTION}/${n}${STORAGE}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin'
    });
    if (!response.ok) throw new Error(`SmartData HTTP ${response.status}`);
    const data = await response.json();
    const records = Array.isArray(data?.records) ? data.records : [];
    const found = records.find(item => Number(item.id) === n);
    if (!found) throw new Error(`Entwurf ${n} nicht gefunden.`);
    return found;
}

export async function persistVisualRecord({ method, name, definition, id, baseline, fetchImpl = fetch }) {
    if (method !== 'POST' && method !== 'PUT') throw new Error('Nur POST oder PUT erlaubt.');
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
        throw new Error('Pipeline-Name: 1 bis 120 Zeichen erforderlich.');
    }
    if (!isVisualDraft(definition)) {
        throw new Error('Nur gültige SWAC-VisualModel-Definitionen können hier gespeichert werden.');
    }
    const update = method === 'PUT';
    if (update) {
        if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0 || !baseline) {
            throw new Error('Kein bereits gespeicherter VisualModel-Entwurf vorhanden.');
        }
        const latest = await getVisualDraftRecord(id, fetchImpl);
        if (!isVisualDraft(latest.definition)) throw new Error('Datensatz ist inzwischen kein SWAC-Entwurf mehr.');
        if (!recordsEqual({ name: latest.name, definition: latest.definition },
            { name: baseline.name, definition: baseline.definition })) {
            throw new Error('Datenbankeintrag wurde inzwischen geändert. Bitte neu laden, nicht überschreiben.');
        }
    }
    const url = `${COLLECTION}${update ? '/' + Number(id) : ''}${STORAGE}`;
    const payload = update
        ? { id: Number(id), name: name.trim(), definition }
        : { name: name.trim(), definition };
    const response = await fetchImpl(url, {
        method,
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const raw = await response.text();
    let decoded;
    try { decoded = JSON.parse(raw); } catch { decoded = raw; }
    if (!response.ok) {
        const detail = decoded?.error?.message || decoded?.message ||
            (typeof decoded === 'string' ? decoded : JSON.stringify(decoded));
        throw new Error(`SmartData HTTP ${response.status}: ${String(detail || response.statusText).slice(0, 350)}`);
    }
    const savedId = update ? Number(id) : Number(plain(decoded) ? (decoded.id ?? decoded.createdId) : decoded);
    if (!Number.isSafeInteger(savedId) || savedId <= 0) {
        throw new Error('POST akzeptiert, aber keine gültige ID zurückgegeben. Bitte Datenbankliste aktualisieren.');
    }
    const saved = await getVisualDraftRecord(savedId, fetchImpl);
    if (!recordsEqual({ name: saved.name, definition: saved.definition },
        { name: name.trim(), definition })) {
        throw new Error(`ID ${savedId} gespeichert, aber GET-Daten weichen ab. Bitte Datensatz prüfen.`);
    }
    return saved;
}

export async function registerJobPipelineFromVisual({
                                                        name,
                                                        desc = null,
                                                        startjob_id,
                                                        timerenabled = null,
                                                        timerstart = null,
                                                        timerstop = null,
                                                        timerrepeatsecs = null,
                                                        priority = null
                                                    }, fetchImpl = fetch) {
    const jobId = Number(startjob_id);
    if (!Number.isSafeInteger(jobId) || jobId <= 0) {
        throw new Error('Für die Registrierung in datajobs_pipelines wird eine gültige startjob_id benötigt.');
    }
    const pipeline = await createPipelineRecord({
        name: String(name || 'Pipeline').trim(),
        desc,
        timerenabled,
        timerstart,
        timerstop,
        timerrepeatsecs,
        priority,
        startjob_id: jobId
    }, CONFIG.storage, fetchImpl);
    const edges = await listPipelineEdges(pipeline.id, CONFIG.storage, fetchImpl);
    return { pipeline, edges };
}