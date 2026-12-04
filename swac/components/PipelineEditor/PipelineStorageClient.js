/** Read-only SmartData API for already stored backend pipeline definitions. */
const BASE = '/SmartData/smartdata/records/datapipelines';
const OPTIONS = { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'same-origin' };

async function recordsFrom(response) {
    if (!response.ok) throw new Error(`SmartData HTTP ${response.status}`);
    const data = await response.json();
    if (!data || !Array.isArray(data.records)) throw new Error('SmartData: invalid records response');
    return data.records;
}

export async function listStoredPipelines(fetchImpl = fetch) {
    return recordsFrom(await fetchImpl(`${BASE}?storage=smartmonitoring`, OPTIONS));
}

export async function getStoredPipeline(id, fetchImpl = fetch) {
    const n = Number(id);
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error('Invalid pipeline ID');
    const records = await recordsFrom(await fetchImpl(`${BASE}/${n}?storage=smartmonitoring`, OPTIONS));
    const result = records.find(item => Number(item.id) === n);
    if (!result) throw new Error(`Pipeline ${n} not found`);
    return result;
}