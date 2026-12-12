import { CONFIG, url as apiUrl } from '../config/PipelineConfig.js';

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
    const raw = String(value).trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) {
        throw new Error('Bitte eine Zahl mit Punkt als Dezimaltrennzeichen eingeben.');
    }
    const number = Number(raw);
    if (!Number.isFinite(number) || (integerType.test(type) && !Number.isSafeInteger(number))) {
        throw new Error('Ungültiger oder nicht sicher darstellbarer Zahlenwert.');
    }
    const apiOperator = ({gte: 'ge', lte: 'le'})[operator] || operator;
    const query = new URLSearchParams({filter: `${column},${apiOperator},${number}`});
    return `${apiUrl(CONFIG.endpoints.records, table)}&${query.toString()}`;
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
            const url = buildFilterQuery(table, chosen, op, raw, type);
            const controller = new AbortController();
            pending = controller;
            button.disabled = true;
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
    if (pipeline?.consolidation?.configured) {
        help.textContent = 'Filter nach Konsolidierung: Ausgabespalten und Backend-Anbindung fehlen noch.';
        return;
    }
    if (!table) {
        help.textContent = 'Bitte zuerst eine Quelle übernehmen.';
        return;
    }
    try {
        const response = await fetch(apiUrl(CONFIG.endpoints.collection, table), {
            headers: {Accept: 'application/json'}, credentials: 'same-origin', cache: 'no-store'
        });
        if (!response.ok) throw new Error(`SmartData HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data.attributes)) throw new Error('Spaltendefinition fehlt.');
        if (!current()) return;
        for (const item of data.attributes) {
            if (typeof item?.name === 'string' && item.name) {
                attributes.set(item.name, String(item.type || 'unbekannt'));
            }
        }
        column.replaceChildren(new Option('Keine Filterbedingung', ''));
        for (const [name, type] of [...attributes].sort((a, b) => a[0].localeCompare(b[0]))) {
            column.add(new Option(`${name} (${type})`, name));
        }
        if (savedFilter.column && !attributes.has(savedFilter.column)) {
            const missing = new Option(`${savedFilter.column} (nicht vorhanden)`, savedFilter.column);
            missing.dataset.missing = 'true';
            column.add(missing);
        }
        column.value = savedFilter.column || '';
        column.disabled = false;
        column.dataset.ready = 'true';
        help.textContent = `Echte Spalten aus ${table}.`;
        resetPreview();
    } catch (error) {
        if (current()) help.textContent = `Spalten konnten nicht geladen werden: ${error.message}`;
    }
}
