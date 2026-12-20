import { t } from './PipelineI18n.js';
import { consolidationRequest, resultFilter } from './PipelineConsolidation.js';
import { CONFIG } from '../config/PipelineConfig.js';
import { getPipelineStates } from '../backend/PipelineExecutionAdapter.js';
import {
    createEdgeRecord, createPipelineRecord, deleteEdgeRecord, listPipelineEdges,
    recordsBase, recordsFrom, requestSmartData, updateEdgeRecord, updatePipelineRecord
} from '../backend/PipelineStorageClient.js';

const { jobs, jobParams, pipelines } = CONFIG.endpoints;
export const configKeys = ['source_a', 'source_b', 'timestamp_column_a', 'timestamp_column_b',
    'matching_mode', 'tolerance_seconds', 'method', 'cluster_seconds'];

function query(table, key, value) {
    return recordsFrom(`${recordsBase(table)}&${new URLSearchParams({filter: `${key},eq,${value}`})}`).then(rows =>
        rows.filter(row => String(row[key]) === String(value)));
}

function putRecord(table, id, fields) {
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(t('matching_conflict'));
    const url = `${CONFIG.endpoints.records}/${table}/${id}?storage=${encodeURIComponent(CONFIG.storage)}`;
    return requestSmartData(url, {method: 'PUT', body: {id, ...fields}});
}

function parameter(key, type, value) {
    return {key, type, value: String(value)};
}

// A migrated SWAC job keeps its name and ID. Check it before changing the draft link.
export async function migratedReader(draftId) {
    const old = await query(jobs, 'name', `SWAC_MATCH_${draftId}_TimestampMatchingAction`);
    if (!old.length) return null;
    const id = Number(old[0].id);
    if (old.length !== 1 || !Number.isSafeInteger(id) || id <= 0
            || old[0].desc !== `SWAC matching draft ${draftId}, TimestampMatchingAction`) {
        throw new Error(t('matching_conflict'));
    }
    if (old[0].action !== 'ReadData') throw new Error(t('migration_pending', id));
    return id;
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
        throw new Error(t('matching_conflict'));
    }

    return id;
}

async function syncJobParams(id, settings) {
    const current = await query(jobParams, 'datajob_id', id);
    if (current.some(p => !settings.some(wanted => p.key === wanted.key))
            || new Set(current.map(p => p.key)).size !== current.length) {
        throw new Error(t('matching_params', id));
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
    const saved = await query(jobParams, 'datajob_id', id);
    if (saved.length !== settings.length || !settings.every(setting => saved.some(p =>
        p.key === setting.key && p.value === setting.value && p.type === setting.type))) {
        throw new Error(t('matching_params', id));
    }
}

async function syncMatchingEdges(chainId, jobIds) {
    const remaining = (await listPipelineEdges(chainId)).filter(edge => Number(edge.chainid) === chainId);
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

export async function assertIdle(pipelineId) {
    if (!pipelineId) return;
    const { pipelines: states } = await getPipelineStates();
    if (!Array.isArray(states)) throw new Error(t('invalid_run_status'));
    const state = states.find(entry => Number(entry.chainid) === pipelineId);
    if (state?.currentRun || state?.waitingRuns?.length) {
        throw new Error(t('matching_busy'));
    }
}

export async function syncMatchingPipeline({ draftId, backendPipelineId, name, data, intermediateJobIds, readerId }) {
    const config = data.consolidation;
    const validIdentifier = value => CONFIG.patterns.tableName.test(value || '') && value.length <= 63;
    const validMethod = config.method === 'windows'
        ? Number.isInteger(config.cluster_seconds) && config.cluster_seconds >= 1 && config.cluster_seconds <= 86400
        : CONFIG.matchingModes.includes(config.matching_mode) && Number.isInteger(config.tolerance_seconds)
            && config.tolerance_seconds >= CONFIG.limits.toleranceMin && config.tolerance_seconds <= CONFIG.limits.toleranceMax;
    if (!validMethod || !configKeys.slice(0, 4).every(key => validIdentifier(config[key]))
            || config.source_a === config.source_b) {
        throw new Error(t('matching_save_first'));
    }
    if (new Set(intermediateJobIds).size !== intermediateJobIds.length) {
        throw new Error(t('matching_conflict'));
    }
    for (const id of intermediateJobIds) {
        const [job] = await query(jobs, 'id', id);
        if (!job?.active || job.action === 'WriteData' || job.action === 'TimestampMatchingAction') {
            throw new Error(t('matching_invalid_job', id));
        }
    }

    const smartdataurl = '/SmartData';
    const connection = [parameter('smartdataurl', 'url', smartdataurl), parameter('storage', 'string', CONFIG.storage)];
    const {url, body} = consolidationRequest(config, resultFilter(data));
    const matchingSettings = [parameter('url', 'url', url), parameter('requestmethod', 'string', 'POST'),
        parameter('body', 'string', JSON.stringify(body))];
    const matching = readerId ?? await ensureJob(draftId, 'ReadData');
    if (intermediateJobIds.includes(matching)) throw new Error(t('matching_conflict'));
    const writer = await ensureJob(draftId, 'WriteData');

    // Recover a pipeline created during a save that did not finish updating the visual draft.
    const linked = await query(pipelines, 'startjob_id', matching);
    if (linked.length > 1 || (backendPipelineId && Number(linked[0]?.id) !== backendPipelineId)) {
        throw new Error(t('matching_conflict'));
    }
    const existingId = backendPipelineId || Number(linked[0]?.id) || null;
    if (existingId !== backendPipelineId) await assertIdle(existingId);

    // Updating via separate SmartData calls must not expose partially configured matching jobs.
    await putRecord(jobs, matching, {active: false});
    await syncJobParams(matching, matchingSettings);
    // The target picker creates new tables through SmartData before saving the pipeline.
    await syncJobParams(writer, [...connection, parameter('prejobfield', 'string', 'records'),
        parameter('collection', 'string', data.target),
        parameter('format', 'string', data.targetConfig.format),
        parameter('write_mode', 'string', data.targetConfig.writeMode)]);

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
