import { CONFIG, url as apiUrl } from '../config/PipelineConfig.js';

// Read-only preview. The executable JobRunner implementation is separate.
const MAX_ROWS = 10000;
const SAMPLE_ROWS = 5;

// Treat timestamps without a timezone as wall-clock time, independent of browser timezone.
// Preserve PostgreSQL's microsecond resolution (within JS safe-integer range).
function timeKey(value) {
    if (value == null) return null;
    if (typeof value !== 'string') throw new Error('Zeitstempel muss ein ISO-Datum sein.');
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
    if (!m) throw new Error(`Nicht unterstütztes Zeitstempelformat: ${value}`);
    const milliseconds = Date.parse(`${m[1]}T${m[2]}${m[4] || 'Z'}`);
    const key = milliseconds * 1000 + Number((m[3] || '').padEnd(6, '0'));
    if (!Number.isSafeInteger(key)) throw new Error(`Ungültiger Zeitstempel: ${value}`);
    return key;
}

function entries(rows, column) {
    return rows.map((row, index) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Ungültiger Datensatz.');
        return { row, index, time: timeKey(row[column]) };
    });
}

function byId(a, b) {
    const x = a.row.id, y = b.row.id;
    if (Number.isSafeInteger(x) && Number.isSafeInteger(y) && x !== y) return x < y ? -1 : 1;
    return a.index - b.index;
}

function lowerBound(sorted, key) {
    let lo = 0, hi = sorted.length;
    while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (sorted[mid].time < key) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

// A-centric nearest match, inclusive tolerance. One B may match several A rows.
// At equal distances prefer the smaller numeric B id, then original row order.
// Union additionally includes each unmatched A and each unused B, including null timestamps.
export function consolidateRows(rowsA, rowsB, config, accept = null) {
    const { timestamp_column_a, timestamp_column_b, matching_mode, tolerance_seconds } = config;
    if (!CONFIG.matchingModes.includes(matching_mode) || !Number.isInteger(tolerance_seconds)
        || tolerance_seconds < CONFIG.limits.toleranceMin || tolerance_seconds > CONFIG.limits.toleranceMax) {
        throw new Error('Ungültiger Matching-Modus oder Toleranz.');
    }
    const aRows = entries(rowsA, timestamp_column_a);
    const bRows = entries(rowsB, timestamp_column_b);
    const sorted = bRows.filter(b => b.time !== null).sort((a, b) => a.time - b.time || byId(a, b));
    const unique = sorted.filter((b, i) => i === 0 || sorted[i - 1].time !== b.time);
    const used = new Set();
    const samples = [];
    let matched = 0;
    let accepted = 0;
    const pushSample = (a, b) => {
        const row = {
            difference_seconds: a && b ? Math.abs(a.time - b.time) / 1000000 : null,
            source_a: a?.row ?? null,
            source_b: b?.row ?? null
        };
        if (accept && !accept(row)) return;
        accepted++;
        if (samples.length < SAMPLE_ROWS) samples.push(row);
    };
    for (const a of aRows) {
        let best = null;
        if (a.time !== null) {
            const i = lowerBound(unique, a.time);
            for (const b of [unique[i - 1], unique[i]]) {
                if (!b) continue;
                const distance = Math.abs(b.time - a.time);
                if (distance > tolerance_seconds * 1000000) continue;
                if (!best || distance < Math.abs(best.time - a.time)
                    || (distance === Math.abs(best.time - a.time) && byId(b, best) < 0)) best = b;
            }
        }
        if (best) {
            matched++;
            used.add(best.index);
            pushSample(a, best);
        } else if (matching_mode === 'union') pushSample(a, null);
    }
    const unmatchedA = aRows.length - matched;
    const unmatchedB = bRows.length - used.size;
    if (matching_mode === 'union') for (const b of bRows) {
        if (!used.has(b.index)) pushSample(null, b);
    }
    return { matched, unmatchedA, unmatchedB, total: matched + (matching_mode === 'union' ? unmatchedA + unmatchedB : 0), samples, ...(accept ? {accepted} : {}) };
}

export async function fetchRows(table, signal) {
    const response = await fetch(`${apiUrl(CONFIG.endpoints.records, table)}&size=${MAX_ROWS + 1}`, {
        headers: {Accept: 'application/json'}, credentials: 'same-origin', cache: 'no-store', signal
    });
    if (!response.ok) throw new Error(`SmartData HTTP ${response.status} (${table})`);
    const data = await response.json();
    if (!Array.isArray(data.records)) throw new Error(`Keine Datensätze in Antwort (${table}).`);
    if (data.records.length > MAX_ROWS) throw new Error(`Vorschau begrenzt auf ${MAX_ROWS} Datensätze pro Quelle. Kleinere Tabelle wählen.`);
    return data.records;
}

const previews = new WeakMap();

function signature(config) {
    return JSON.stringify([
        config.source_a,
        config.source_b,
        config.timestamp_column_a,
        config.timestamp_column_b,
        config.matching_mode,
        config.tolerance_seconds
    ]);
}

export function previewRows(pipeline, config) {
    const saved = previews.get(pipeline);

    if (!saved || saved.key !== signature(config)) {
        throw new Error(
            'Bitte zuerst die Konsolidierung testen und übernehmen.'
        );
    }

    return saved.rows;
}

export function setupConsolidationPreview(editor) {
    const pipeline = editor.pipeline;
    const button = editor.$('consolidationPreviewButton');
    const status = editor.$('consolidationPreviewStatus');
    const output = editor.$('consolidationPreviewOutput');
    const form = editor.$('detailsForm');
    if (![button, status, output, form].every(Boolean)) return;
    let revision = 0, pending = null;
    const current = () => editor.pipeline === pipeline && editor.$('consolidationPreviewButton') === button;
    const reset = () => {
        previews.delete(pipeline);
        revision++;
        pending?.abort();
        pending = null;
        button.disabled = false;
        status.textContent = '';
        output.hidden = true;
        output.textContent = '';
    };
    for (const field of form.querySelectorAll('input, select')) {
        field.addEventListener('input', reset);
        field.addEventListener('change', reset);
    }
    button.addEventListener('click', async () => {
        reset();
        const token = revision;
        const stillCurrent = () => current() && revision === token;
        try {
            const config = editor.readConsolidationConfiguration();
            const error = editor.validateConsolidation(config);
            if (error) throw new Error(error);
            const types = ['a', 'b'].map(side => String(editor.consolidationColumns[side].find(
                c => c.name === config[`timestamp_column_${side}`]).type).toLowerCase());
            if (types.some(t => !/timestamp|datetime/.test(t))) throw new Error('Vorschau benötigt zwei Timestamp-Spalten.');
            const zoned = t => /timestamptz|with time zone/.test(t);
            if (zoned(types[0]) !== zoned(types[1])) throw new Error('Zeitspalten mit und ohne Zeitzone nicht mischen.');
            pending = new AbortController();
            button.disabled = true;
            status.textContent = 'Lade beide Quellen aus SmartData ...';
            const [a, b] = await Promise.all([fetchRows(config.source_a, pending.signal), fetchRows(config.source_b, pending.signal)]);
            if (!stillCurrent()) return;
            const rows = [];

            const result = consolidateRows(a, b, config, row => {
                rows.push(row);
                return true;
            });

            if (rows.length !== result.total) {
                throw new Error('Konsolidierung unvollstaendig.');
            }

            previews.set(pipeline, {
                key: signature(config),
                rows: rows
            });
            status.textContent = `A: ${a.length}, B: ${b.length} geladene Datensätze. `
                + `${result.matched} passende A-Zeilen, ${result.unmatchedA} ohne Partner, ${result.unmatchedB} ungenutzte B-Zeilen. `
                + `${result.total} Ergebniszeilen (aus den geladenen Daten). Keine Daten gespeichert.`;
            output.textContent = JSON.stringify(result.samples, null, 2);
            output.hidden = false;
        } catch (error) {
            if (stillCurrent()) status.textContent = `Konsolidierungstest fehlgeschlagen: ${error.message}`;
        } finally {
            if (stillCurrent()) {
                pending?.abort();
                pending = null;
                button.disabled = false;
            }
        }
    });
}
