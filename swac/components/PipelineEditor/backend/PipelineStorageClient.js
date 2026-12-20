/**
 * SmartData CRUD client for datajobs_pipelines, datajobs_edges
 * and datajobs_log under storage=smartmonitoring.
 */
import { CONFIG, url as buildUrl } from '../config/PipelineConfig.js';

const OPTIONS_GET = {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin'
};

function assertPositiveInt(value, label = 'ID') {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n <= 0) {
        throw new Error(`Invalid ${label}: ${value}`);
    }
    return n;
}

async function parseJsonOrText(response) {
    const raw = await response.text();
    if (!raw) return {};
    try {
        return JSON.parse(raw);
    } catch {
        return { raw };
    }
}

export async function requestSmartData(targetUrl, { method = 'GET', body, fetchImpl = fetch } = {}) {
    const response = await fetchImpl(targetUrl, {
        method,
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });

    const data = await parseJsonOrText(response);

    if (!response.ok) {
        const detail = data?.error?.message || data?.message ||
            (typeof data?.raw === 'string' ? data.raw : JSON.stringify(data));
        throw new Error(`SmartData HTTP ${response.status}: ${String(detail || response.statusText).slice(0, 350)}`);
    }

    return data;
}

export async function recordsFrom(targetUrl, fetchImpl = fetch) {
    const data = await requestSmartData(targetUrl, { method: 'GET', fetchImpl });
    if (!data || !Array.isArray(data.records)) {
        throw new Error('SmartData: invalid records response');
    }
    return data.records;
}

function extractCreatedId(result) {
    if (Array.isArray(result) && result.length === 1) return assertPositiveInt(result[0]);
    if (typeof result === 'number' || typeof result === 'string') {
        return assertPositiveInt(result, 'created ID');
    }
    if (result && typeof result === 'object') {
        const candidate = result.id ?? result.createdId ?? result.record?.id;
        if (candidate !== undefined) {
            return assertPositiveInt(candidate, 'created ID');
        }
    }
    throw new Error('SmartData: missing valid ID in response');
}

export function recordsBase(table, storage = CONFIG.storage) {
    return `${CONFIG.endpoints.records}/${encodeURIComponent(table)}?storage=${encodeURIComponent(storage)}`;
}

// --- Pipelines (datajobs_pipelines) ---

export async function listStoredPipelines(storage = CONFIG.storage, fetchImpl = fetch) {
    return recordsFrom(recordsBase(CONFIG.endpoints.pipelines, storage), fetchImpl);
}

export async function getStoredPipeline(id, storage = CONFIG.storage, fetchImpl = fetch) {
    const n = assertPositiveInt(id, 'pipeline ID');
    const records = await recordsFrom(`${recordsBase(CONFIG.endpoints.pipelines, storage)}&filter=id,eq,${n}`, fetchImpl);
    const result = records.find(item => Number(item.id) === n);
    if (!result) throw new Error(`Pipeline ${n} not found`);
    return result;
}

export async function createPipelineRecord(payload, storage = CONFIG.storage, fetchImpl = fetch) {
    const result = await requestSmartData(recordsBase(CONFIG.endpoints.pipelines, storage), {
        method: 'POST',
        body: payload,
        fetchImpl
    });
    const id = extractCreatedId(result);
    return getStoredPipeline(id, storage, fetchImpl);
}

export async function updatePipelineRecord(id, payload, storage = CONFIG.storage, fetchImpl = fetch) {
    const n = assertPositiveInt(id, 'pipeline ID');
    await requestSmartData(`${recordsBase(CONFIG.endpoints.pipelines, storage)}&filter=id,eq,${n}`, {
        method: 'PUT',
        body: { ...payload, id: n },
        fetchImpl
    });
    return getStoredPipeline(n, storage, fetchImpl);
}

export async function deletePipelineRecord(id, storage = CONFIG.storage, fetchImpl = fetch) {
    const n = assertPositiveInt(id, 'pipeline ID');
    return requestSmartData(`${recordsBase(CONFIG.endpoints.pipelines, storage)}&filter=id,eq,${n}`, {
        method: 'DELETE',
        fetchImpl
    });
}

// --- Edges (datajobs_edges, verknüpft über chainid) ---

export async function listPipelineEdges(chainId, storage = CONFIG.storage, fetchImpl = fetch) {
    const n = assertPositiveInt(chainId, 'chainid');
    return recordsFrom(
        `${recordsBase(CONFIG.endpoints.edges, storage)}&filter=chainid,eq,${n}`,
        fetchImpl
    );
}

export async function createEdgeRecord(payload, storage = CONFIG.storage, fetchImpl = fetch) {
    const chainId = assertPositiveInt(payload?.chainid, 'chainid');
    const result = await requestSmartData(recordsBase(CONFIG.endpoints.edges, storage), {
        method: 'POST',
        body: { ...payload, chainid: chainId },
        fetchImpl
    });
    const id = extractCreatedId(result);
    const edges = await listPipelineEdges(chainId, storage, fetchImpl);
    return edges.find(edge => Number(edge.id) === id) || { id, ...payload, chainid: chainId };
}

export async function updateEdgeRecord(edgeId, payload, storage = CONFIG.storage, fetchImpl = fetch) {
    const id = assertPositiveInt(edgeId, 'edge ID');
    await requestSmartData(buildUrl(`${CONFIG.endpoints.records}/${CONFIG.endpoints.edges}`, String(id), storage), {
        method: 'PUT',
        body: { ...payload, id },
        fetchImpl
    });
    if (payload?.chainid != null) {
        const edges = await listPipelineEdges(payload.chainid, storage, fetchImpl);
        const found = edges.find(edge => Number(edge.id) === id);
        if (found) return found;
    }
    return { id, ...payload };
}

export async function deleteEdgeRecord(edgeId, storage = CONFIG.storage, fetchImpl = fetch) {
    const id = assertPositiveInt(edgeId, 'edge ID');
    return requestSmartData(buildUrl(`${CONFIG.endpoints.records}/${CONFIG.endpoints.edges}`, String(id), storage), {
        method: 'DELETE',
        fetchImpl
    });
}

// --- Ausführungs-Logs (datajobs_log) ---

// SmartData's equality filter binds UUIDs as strings. Match the run locally and
// load only the requested action result, not historical payloads or job inputs.
export async function pipelineRunOutcome(chainId, chainRunId, writerId, fetchImpl = fetch) {
    const id = assertPositiveInt(chainId);
    const base = recordsBase(CONFIG.endpoints.logs);
    const fields = 'id,chainid,chainrunid,datajob_id,runstate,iserror,wastimeout';
    const recent = await recordsFrom(`${base}&filter=chainid,eq,${id}&includes=${fields}&order=id,DESC&size=1000`, fetchImpl);
    const logs = recent.filter(row => Number(row.chainid) === id && row.chainrunid === chainRunId);
    const failed = logs.find(row => row.iserror || row.wastimeout || ['failed', 'error', 'timeout'].includes(row.runstate))
        || logs.find(row => ['stopped', 'skipped'].includes(row.runstate));
    const selected = failed || logs.find(row => Number(row.datajob_id) === writerId && row.runstate === 'finished');
    let result = {};
    if (selected) {
        const rows = await recordsFrom(`${base}&filter=id,eq,${assertPositiveInt(selected.id)}&includes=id,chainrunid,result`, fetchImpl);
        const value = rows.find(row => Number(row.id) === Number(selected.id) && row.chainrunid === chainRunId)?.result;
        result = (typeof value === 'string' ? JSON.parse(value) : value) || {};
    }
    return {logs, failed, result};
}

export async function listPipelineLogs({ chainId, chainRunId, storage = CONFIG.storage } = {}, fetchImpl = fetch) {
    const filters = [];
    if (chainId != null && chainId !== '') {
        filters.push(`filter=chainid,eq,${assertPositiveInt(chainId, 'chainid')}`);
    }
    if (chainRunId) {
        filters.push(`filter=chainrunid,eq,${encodeURIComponent(String(chainRunId))}`);
    }
    const querySuffix = filters.length ? `&${filters.join('&')}` : '';
    return recordsFrom(`${recordsBase(CONFIG.endpoints.logs, storage)}${querySuffix}`, fetchImpl);
}

export { OPTIONS_GET, buildUrl };