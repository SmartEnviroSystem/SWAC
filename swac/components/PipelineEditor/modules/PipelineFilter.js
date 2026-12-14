import { CONFIG, url as apiUrl } from '../config/PipelineConfig.js';

import { consolidateRows, fetchRows } from './PipelineConsolidation.js';

// Filter-Vorschau: lesender SmartData-Aufruf, keine Job-Ausführung.
const numericType = /^(?:int[248]?|smallint|integer|bigint|float[48]?|real|double precision|numeric|decimal)$/i;
const integerType = /^(?:int[248]?|smallint|integer|bigint)$/i;
const comparisons = {
    gt: (a, b) => a > b, gte: (a, b) => a >= b,
    lt: (a, b) => a < b, lte: (a, b) => a <= b,
    eq: (a, b) => a === b, neq: (a, b) => a !== b
};

export function buildFilterQuery(table, column, operator, value, type) {
    if (!table || !column || /[,]/.test(column)) {
        throw new Error('Bitte eine gültige Tabelle und Spalte auswählen.');
    }
    if (!numericType.test(type) || !Object.hasOwn(comparisons, operator)) {
        throw new Error('Die Vorschau unterstützt derzeit nur numerische Vergleiche.');
    }
    const number = numericValue(value, type);
    const apiOperator = ({gte: 'ge', lte: 'le'})[operator] || operator;
    const query = new URLSearchParams({filter: `${column},${apiOperator},${number}`});
    return `${apiUrl(CONFIG.endpoints.records, table)}&${query.toString()}`;
}

function numericValue(value, type) {
    const raw = String(value).trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) {
        throw new Error('Bitte eine Zahl mit Punkt als Dezimaltrennzeichen eingeben.');
    }
    const number = Number(raw);
    if (!Number.isFinite(number) || (integerType.test(type) && !Number.isSafeInteger(number))) {
        throw new Error('Ungültiger oder nicht sicher darstellbarer Zahlenwert.');
    }
    return number;
}

export function checkNumericRecords(records, column, operator, value, type) {
    const number = Number(value);
    return records.every(row => {
        const actual = row?.[column];
        return typeof actual === 'number' && Number.isFinite(actual)
            && (!integerType.test(type) || Number.isSafeInteger(actual))
            && comparisons[operator](actual, number);
    });
}

export function validateFilterSelection(editor) {
    const field = editor.$('fieldFilterColumn');
    if (!field || field.dataset.ready !== 'true') {
        return 'Filter-Spalten sind noch nicht verfügbar.';
    }
    if (field.selectedOptions[0]?.dataset.missing === 'true') {
        return 'Die gespeicherte Filterspalte fehlt in der gewählten Quelle.';
    }
    return null;
}

export async function setupFilterPanel(editor, savedFilter = {}) {
    const column = editor.$('fieldFilterColumn');
    const operator = editor.$('fieldFilterOperator');
    const value = editor.$('fieldFilterValue');
    const button = editor.$('filterPreviewButton');
    const status = editor.$('filterPreviewStatus');
    const output = editor.$('filterPreviewOutput');
    const help = editor.$('filterColumnHelp');
    if (![column, operator, value, button, status, output, help].every(Boolean)) return;

    const pipeline = editor.pipeline;
    const table = pipeline?.source;
    const current = () => editor.pipeline === pipeline && editor.$('fieldFilterColumn') === column;
    const config = pipeline?.consolidation?.configured ? pipeline.consolidation : null;
    const fields = new Map();
    const attributes = new Map();
    let revision = 0;
    let pending = null;

    function resetPreview() {
        revision++;
        pending?.abort();
        pending = null;
        output.hidden = true;
        output.textContent = '';
        status.textContent = '';
        const type = attributes.get(column.value);
        value.inputMode = numericType.test(type || '') ? 'decimal' : 'text';
        button.disabled = column.dataset.ready !== 'true' || !type
            || !numericType.test(type) || !Object.hasOwn(comparisons, operator.value)
            || !value.value.trim();
    }
    for (const field of [column, operator, value]) {
        field.addEventListener('input', resetPreview);
        field.addEventListener('change', resetPreview);
    }

    button.addEventListener('click', async () => {
        resetPreview();
        const token = revision;
        const chosen = column.value;
        const op = operator.value;
        const raw = value.value;
        const type = attributes.get(chosen);
        const stillCurrent = () => current() && revision === token;
        try {

            const controller = new AbortController();
            pending = controller;
            button.disabled = true;
            if (config) {
                const field = fields.get(chosen);
                if (!field || !numericType.test(type) || !Object.hasOwn(comparisons, op)) {
                    throw new Error('Bitte eine numerische Spalte und einen Vergleich auswählen.');
                }
                const threshold = numericValue(raw, type);
                status.textContent = 'Lade beide Quellen aus SmartData ...';
                const [a, b] = await Promise.all(['source_a', 'source_b'].map(side =>
                    fetchRows(config[side], controller.signal)));
                if (!stillCurrent()) return;
                const result = consolidateRows(a, b, config, row => {
                    const actual = row[field.side]?.[field.name];
                    if (actual == null) return false;
                    if (!Number.isFinite(actual) || (integerType.test(type) && !Number.isSafeInteger(actual))) {
                        throw new Error('Ungültiger Zahlenwert in der gewählten Spalte.');
                    }
                    return comparisons[op](actual, threshold);
                });
                status.textContent = `${result.accepted} von ${result.total} Ergebniszeilen erfüllen die Bedingung. Keine Daten gespeichert.`;
                output.textContent = JSON.stringify(result.samples, null, 2);
                output.hidden = false;
                return;
            }
            const url = buildFilterQuery(table, chosen, op, raw, type);
            status.textContent = 'SmartData filtert die Datensätze ...';
            const response = await fetch(url, {
                headers: {Accept: 'application/json'}, credentials: 'same-origin',
                cache: 'no-store', signal: controller.signal
            });
            if (!response.ok) throw new Error(`SmartData HTTP ${response.status}`);
            const data = await response.json();
            if (!Array.isArray(data.records)) throw new Error('Antwort enthält keine Datensätze.');
            if (!checkNumericRecords(data.records, chosen, op, raw, type)) {
                throw new Error('Die API-Antwort enthält Werte außerhalb der Filterbedingung.');
            }
            if (!stillCurrent()) return;
            status.textContent = `${data.records.length} zurückgegebene Datensätze; `
                + 'alle erfüllen die Bedingung. Keine Daten gespeichert.';
            output.textContent = JSON.stringify(data.records.slice(0, 5).map(row => {
                const sample = {};
                for (const key of new Set(['id', 'ts', chosen])) {
                    if (Object.hasOwn(row, key)) {
                        Object.defineProperty(sample, key, {value: row[key], enumerable: true});
                    }
                }
                return sample;
            }), null, 2);
            output.hidden = false;
        } catch (error) {
            if (stillCurrent()) status.textContent = `Vorschau fehlgeschlagen: ${error.message}`;
        } finally {
            if (stillCurrent()) {
                pending = null;
                button.disabled = false;
            }
        }
    });

    column.disabled = true;
    column.dataset.ready = 'false';
    if (!table) {
        help.textContent = 'Bitte zuerst eine Quelle übernehmen.';
        return;
    }
    async function schema(source) {
        const response = await fetch(apiUrl(CONFIG.endpoints.collection, source), {
            headers: {Accept: 'application/json'}, credentials: 'same-origin', cache: 'no-store'
        });
        if (!response.ok) throw new Error(`SmartData HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data.attributes)) throw new Error('Spaltendefinition fehlt.');
        return new Map(data.attributes.filter(item => typeof item?.name === 'string' && item.name)
            .map(item => [item.name, String(item.type || 'unbekannt')]));
    }
    try {
        const sources = config ? [config.source_a, config.source_b] : [table];
        const schemas = await Promise.all(sources.map(schema));
        if (!current()) return;
        if (config) {
            const types = [schemas[0].get(config.timestamp_column_a), schemas[1].get(config.timestamp_column_b)];
            if (!types.every(t => /timestamp|datetime/i.test(t))) throw new Error('Zeitspalten prüfen.');
            const zoned = t => /timestamptz|with time zone/i.test(t);
            if (zoned(types[0]) !== zoned(types[1])) throw new Error('Zeitzonen der Zeitspalten prüfen.');
        }
        column.replaceChildren(new Option('Keine Filterbedingung', ''));
        schemas.forEach((columns, index) => {
            const side = index ? 'source_b' : 'source_a';
            for (const [name, type] of [...columns].sort((a, b) => a[0].localeCompare(b[0]))) {
                if (config && !numericType.test(type)) continue;
                const key = config ? side + '.' + name : name;
                fields.set(key, {side, name});
                attributes.set(key, type);
                const prefix = config ? (index ? 'B · ' : 'A · ') : '';
                column.add(new Option(prefix + name + ' (' + type + ')', key));
            }
        });
        let saved = savedFilter.column || '';
        // Filters created before consolidation refer to source A.
        if (config && saved && !attributes.has(saved) && attributes.has('source_a.' + saved)) {
            saved = 'source_a.' + saved;
        }
        if (saved && !attributes.has(saved)) {
            const missing = new Option(saved + ' (nicht vorhanden)', saved);
            missing.dataset.missing = 'true';
            column.add(missing);
        }
        column.value = saved;
        column.disabled = false;
        column.dataset.ready = 'true';
        help.textContent = config ? `A: ${sources[0]} · B: ${sources[1]}. Nur numerische Spalten.` : `Echte Spalten aus ${table}.`;
        resetPreview();
    } catch (error) {
        if (current()) help.textContent = `Spalten konnten nicht geladen werden: ${error.message}`;
    }
}
