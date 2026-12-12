import { CONFIG, url as apiUrl } from '../config/PipelineConfig.js';
import { requestSmartData, recordsFrom, recordsBase } from '../backend/PipelineStorageClient.js';

// Standalone integration test only. The backend defaults to 100 if size is omitted.
export const READ_TEST_SIZE = 50000;
const numeric = /^(?:int[248]?|smallint|integer|bigint|float[48]?|real|double precision|numeric|decimal)$/i;
const integer = /^(?:int[248]?|smallint|integer|bigint)$/i;
const operators = Object.freeze({ gt: 'gt', lt: 'lt', eq: 'eq', neq: 'neq', gte: 'ge', lte: 'le' });
const identifier = CONFIG.patterns.tableName;

export async function prepareReadJob(data, fetchImpl = fetch, origin = window.location.origin) {
    if (!data || !identifier.test(data.source || '') || /^(?:datajobs(?:_|$)|datapipelines$)/i.test(data.source)) {
        throw new Error('Bitte eine gültige Messdaten-Quelltabelle auswählen.');
    }
    if (data.consolidation?.configured) throw new Error('Konsolidierung ist noch nicht angebunden.');
    const steps = [{ period: data.period, filter: data.filter }, ...(data.extraFilters || [])];
    if (steps.some(step => step.period !== 'Alle Daten')) {
        throw new Error('ReadData-Test unterstützt derzeit nur Alle Daten (bei jedem Filter).');
    }
    const schema = await requestSmartData(apiUrl(CONFIG.endpoints.collection, data.source), { fetchImpl });
    if (!Array.isArray(schema.attributes)) throw new Error('Spaltendefinition fehlt.');
    const columns = new Map(schema.attributes.map(a => [a.name, String(a.type || '')]));
    const filters = [];
    for (const { filter: f } of steps) {
        if (!f?.enabled) continue;
        const type = columns.get(f.column) || '';
        const raw = String(f.value ?? '').trim();
        if (!identifier.test(f.column || '') || !numeric.test(type) || !Object.hasOwn(operators, f.operator)) {
            throw new Error('Nur vorhandene numerische Filterspalten und Vergleichsoperatoren werden unterstützt.');
        }
        if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) throw new Error('Ungültiger numerischer Filterwert.');
        const n = Number(raw);
        if (!Number.isFinite(n) || (integer.test(type) && !Number.isSafeInteger(n))) throw new Error('Filterwert nicht sicher darstellbar.');
        filters.push(`${f.column},${operators[f.operator]},${n}`);
    }
    const urlparams = { storage: CONFIG.storage, collection: data.source, size: READ_TEST_SIZE };
    if (filters.length) urlparams.filter = filters.join(';');
    return [
        { key: 'smartdataurl', type: 'url', value: new URL('/SmartData', origin).href },
        { key: 'requestmethod', type: 'string', value: 'GET' },
        { key: 'urlparams', type: 'string', value: JSON.stringify(urlparams) }
    ];
}

const positiveId = value => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Ungültige Datenbank-ID.');
    return id;
};
const query = (table, field, value, fetchImpl) => recordsFrom(
    `${recordsBase(table)}&${new URLSearchParams({filter: `${field},eq,${value}`})}`, fetchImpl
);

export async function syncDraftReadJob(draftId, plan, fetchImpl = fetch) {
    const id = positiveId(draftId);
    const name = `SWAC_READ_DRAFT_${id}`;
    const desc = `SWAC managed ReadData test for draft ${id}`;
    const tables = CONFIG.endpoints;
    const findJobs = async () => (await query(tables.jobs, 'name', name, fetchImpl)).filter(j => j.name === name);
    let jobs = await findJobs();
    if (!jobs.length) {
        await requestSmartData(recordsBase(tables.jobs), {
            method: 'POST', fetchImpl,
            body: { name, desc, action: 'ReadData', active: false, repeatsecs: 0, priority: 0 }
        });
        jobs = await findJobs();
    }
    if (jobs.length !== 1) throw new Error('ReadData-Testjob nicht eindeutig.');
    const job = jobs[0];
    const jobId = positiveId(job.id);
    if (job.desc !== desc || job.action !== 'ReadData' || job.active !== false || Number(job.repeatsecs) !== 0) {
        throw new Error('Vorhandener Job ist kein eigener inaktiver ReadData-Testjob.');
    }
    // Never edit a job that has been attached to any backend pipeline.
    for (const [table, field] of [[tables.pipelines, 'startjob_id'], [tables.edges, 'pre_job_id'], [tables.edges, 'post_job_id']]) {
        const refs = await query(table, field, jobId, fetchImpl);
        if (refs.some(row => Number(row[field]) === jobId)) throw new Error('ReadData-Testjob ist bereits in einer Pipeline verknüpft.');
    }
    const readParams = async () => (await query(tables.jobParams, 'datajob_id', jobId, fetchImpl)).filter(p => Number(p.datajob_id) === jobId);
    let params = await readParams();
    if (params.some(p => !plan.some(wanted => wanted.key === p.key)) || new Set(params.map(p => p.key)).size !== params.length) {
        throw new Error('Unerwartete oder doppelte Job-Parameter; keine Änderung.');
    }
    for (const wanted of plan) {
        const old = params.find(p => p.key === wanted.key);
        const body = { ...wanted, datajob_id: jobId };
        if (!old) {
            await requestSmartData(recordsBase(tables.jobParams), { method: 'POST', body, fetchImpl });
        } else if (old.type !== wanted.type || old.value !== wanted.value) {
            const paramId = positiveId(old.id);
            await requestSmartData(apiUrl(`${tables.records}/${tables.jobParams}`, String(paramId)), {
                method: 'PUT', body: { ...body, id: paramId }, fetchImpl
            });
        }
    }
    params = await readParams();
    if (params.length !== plan.length || !plan.every(w => params.some(p => p.key === w.key && p.type === w.type && p.value === w.value))) {
        throw new Error('ReadData-Parameter konnten nicht bestätigt werden.');
    }
    return jobId;
}
