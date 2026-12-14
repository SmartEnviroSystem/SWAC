import { CONFIG } from '../config/PipelineConfig.js';
import { getPipelineStates } from '../backend/PipelineExecutionAdapter.js';
import {
    createEdgeRecord, createPipelineRecord, deleteEdgeRecord, listPipelineEdges,
    recordsBase, recordsFrom, requestSmartData, updateEdgeRecord, updatePipelineRecord
} from '../backend/PipelineStorageClient.js';

const { jobs, jobParams, pipelines } = CONFIG.endpoints;
const configKeys = ['source_a', 'source_b', 'timestamp_column_a', 'timestamp_column_b',
    'matching_mode', 'tolerance_seconds'];

function query(table, key, value) {
    return recordsFrom(`${recordsBase(table)}&${new URLSearchParams({filter: `${key},eq,${value}`})}`);
}

function putRecord(table, id, fields) {
    const url = `${CONFIG.endpoints.records}/${table}/${id}?storage=${encodeURIComponent(CONFIG.storage)}`;
    return requestSmartData(url, {method: 'PUT', body: {id, ...fields}});
}

function parameter(key, type, value) {
    return {key, type, value: String(value)};
}

async function ensureJob(draftId, action) {
    const name = `SWAC_MATCH_${draftId}_${action}`;
    const desc = `SWAC matching draft ${draftId}, ${action}`;
    const find = () => query(jobs, 'name', name);
    let matches = await find();
    if (!matches.length) {
        // Pipeline mode ignores start. The past date suppresses standalone scheduling at startup.
        await requestSmartData(recordsBase(jobs), {method: 'POST', body: {
            name, desc, action, active: false, start: '2000-01-01T00:00:00', repeatsecs: 0, priority: 0
        }});
        matches = await find();
    }
    const job = matches[0];
    const id = Number(job?.id);
    if (matches.length !== 1 || !Number.isSafeInteger(id) || id <= 0 || job.desc !== desc || job.action !== action) {
        throw new Error(`Der zugehörige Job ${name} ist nicht eindeutig.`);
    }

    return id;
}

async function syncJobParams(id, settings) {
    const current = await query(jobParams, 'datajob_id', id);
    if (current.some(p => !settings.some(wanted => p.key === wanted.key))
            || new Set(current.map(p => p.key)).size !== current.length) {
        throw new Error(`Job ${id} enthält unerwartete oder doppelte Parameter.`);
    }
    for (const setting of settings) {
        const previous = current.find(p => p.key === setting.key);
        const fields = {...setting, datajob_id: id};
        if (!previous) {
            await requestSmartData(recordsBase(jobParams), {method: 'POST', body: fields});
        } else if (previous.type !== setting.type || previous.value !== setting.value) {
            await putRecord(jobParams, Number(previous.id), fields);
        }
    }
}

async function syncMatchingEdges(chainId, jobIds) {
    const remaining = await listPipelineEdges(chainId);
    for (let i = 0; i < jobIds.length - 1; i++) {
        const desired = {
            chainid: chainId, pre_job_id: jobIds[i], post_job_id: jobIds[i + 1],
            active: true, propagateinput: true, runon: 'success', onerror: 'fail'
        };
        const index = remaining.findIndex(e => Number(e.pre_job_id) === desired.pre_job_id
            && Number(e.post_job_id) === desired.post_job_id);
        if (index < 0) {
            await createEdgeRecord(desired);
        } else {
            const [existing] = remaining.splice(index, 1);
            if (!existing.active || !existing.propagateinput || existing.runon !== 'success' || existing.onerror !== 'fail') {
                await updateEdgeRecord(existing.id, desired);
            }
        }
    }
    for (const edge of remaining) {
        await deleteEdgeRecord(edge.id);
    }
}

async function assertIdle(pipelineId) {
    if (!pipelineId) return;
    const { pipelines: states } = await getPipelineStates();
    const state = states?.find(entry => Number(entry.chainid) === pipelineId);
    if (state?.currentRun || state?.waitingRuns?.length) {
        throw new Error('Die Pipeline läuft oder wartet gerade. Speichere die Änderungen nach dem Lauf.');
    }
}

export async function syncMatchingPipeline({ draftId, backendPipelineId, name, data, intermediateJobIds }) {
    const config = data.consolidation;
    const validIdentifier = value => CONFIG.patterns.tableName.test(value || '') && value.length <= 63;
    if (!configKeys.slice(0, 4).every(key => validIdentifier(config[key]))
            || config.source_a === config.source_b || !CONFIG.matchingModes.includes(config.matching_mode)
            || !Number.isInteger(config.tolerance_seconds)
            || config.tolerance_seconds < CONFIG.limits.toleranceMin
            || config.tolerance_seconds > CONFIG.limits.toleranceMax) {
        throw new Error('Übernimm zuerst eine gültige Konfiguration für das Zeitstempel-Matching.');
    }
    await assertIdle(backendPipelineId);
    if (new Set(intermediateJobIds).size !== intermediateJobIds.length) {
        throw new Error('Jeder Job darf in dieser Pipeline nur einmal vorkommen.');
    }
    for (const id of intermediateJobIds) {
        const [job] = await query(jobs, 'id', id);
        if (!job?.active || job.action === 'WriteData' || job.action === 'TimestampMatchingAction') {
            throw new Error(`Job ${id} muss aktiv sein und als Verarbeitungsschritt zwischen Matching und WriteData laufen können.`);
        }
    }

    const smartdataurl = '/SmartData';
    const connection = [parameter('smartdataurl', 'url', smartdataurl), parameter('storage', 'string', CONFIG.storage)];
    const matchingSettings = configKeys.map(key => parameter(key, key === 'tolerance_seconds' ? 'int' : 'string', config[key]));
    const matching = await ensureJob(draftId, 'TimestampMatchingAction');
    const writer = await ensureJob(draftId, 'WriteData');

    // Recover a pipeline created during a save that did not finish updating the visual draft.
    const linked = await query(pipelines, 'startjob_id', matching);
    if (linked.length > 1 || (linked.length === 1 && backendPipelineId && Number(linked[0].id) !== backendPipelineId)) {
        throw new Error('Zu diesem Matching-Job gibt es widersprüchliche Pipeline-Zuordnungen.');
    }
    const existingId = backendPipelineId || Number(linked[0]?.id) || null;
    if (existingId !== backendPipelineId) await assertIdle(existingId);

    // Updating via separate SmartData calls must not expose partially configured matching jobs.
    await putRecord(jobs, matching, {active: false});
    await syncJobParams(matching, [...connection, ...matchingSettings]);
    await syncJobParams(writer, [...connection, parameter('prejobfield', 'string', 'records')]);

    const fields = {name, desc: data.description || null, startjob_id: matching};
    const pipeline = existingId
        ? await updatePipelineRecord(existingId, fields)
        : await createPipelineRecord({...fields, timerenabled: false, priority: 0});
    const pipelineId = Number(pipeline.id);
    await syncMatchingEdges(pipelineId, [matching, ...intermediateJobIds, writer]);
    await putRecord(jobs, writer, {active: true});
    await putRecord(jobs, matching, {active: true});
    return {pipelineId, writer};
}
