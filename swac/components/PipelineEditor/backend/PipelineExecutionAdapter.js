/**
 * SmartDataJobs JobExecution API adapter.
 * Starts/stops pipelines, reads live execution states, and loads action descriptions.
 */
import { CONFIG } from '../config/PipelineConfig.js';

async function callJobExecution(baseEndpoint, params = {}, method = 'GET', fetchImpl = fetch) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') {
            query.set(key, String(value));
        }
    }
    const fullUrl = query.toString() ? `${baseEndpoint}?${query.toString()}` : baseEndpoint;

    const response = await fetchImpl(fullUrl, {
        method,
        headers: {
            Accept: 'application/json'
        },
        credentials: 'same-origin'
    });

    const raw = await response.text();
    let data;
    try {
        data = raw ? JSON.parse(raw) : {};
    } catch {
        data = { raw };
    }

    if (!response.ok) {
        const detail = data?.error?.message || data?.message ||
            (typeof data?.raw === 'string' ? data.raw : JSON.stringify(data));
        throw new Error(`JobExecution HTTP ${response.status}: ${String(detail || response.statusText).slice(0, 350)}`);
    }

    return data;
}

export async function startPipelineExecution(pipelineId, storage = CONFIG.storage, fetchImpl = fetch) {
    const id = Number(pipelineId);
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error('Ungültige Pipeline-ID für startPipeline.');
    }
    return callJobExecution(CONFIG.endpoints.startPipeline, { id, storage }, 'GET', fetchImpl);
}

export async function stopPipelineExecution(pipelineId, storage = CONFIG.storage, fetchImpl = fetch) {
    const id = Number(pipelineId);
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error('Ungültige Pipeline-ID für stopPipeline.');
    }
    return callJobExecution(CONFIG.endpoints.stopPipeline, { id, storage }, 'GET', fetchImpl);
}

export async function getPipelineStates(storage = CONFIG.storage, fetchImpl = fetch) {
    return callJobExecution(CONFIG.endpoints.states, { storage }, 'GET', fetchImpl);
}

export async function getPipelineWriteConflicts(chainrunid, storage = CONFIG.storage, fetchImpl = fetch) {
    return callJobExecution(CONFIG.endpoints.pipelineWriteConflicts, { chainrunid, storage }, 'GET', fetchImpl);
}

export async function loadPipelineActions(fetchImpl = fetch) {
    const data = await callJobExecution(CONFIG.endpoints.jobActions, {}, 'GET', fetchImpl);
    if (!data || !Array.isArray(data.actions)) {
        throw new Error('Invalid pipeline action catalog.');
    }
    return data.actions;
}

export function findPipelineAction(actions, name) {
    return actions.find(action => action.name === name) || null;
}