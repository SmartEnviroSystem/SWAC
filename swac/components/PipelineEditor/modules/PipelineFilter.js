import { destination, exportRows } from './PipelineResultExport.js';

import { CONFIG, url as apiUrl } from '../config/PipelineConfig.js';

import { previewRows } from './PipelineConsolidation.js';

// Unterstützte numerische Datentypen

const numericType =
    /^(?:int[248]?|smallint|integer|bigint|float[48]?|real|double precision|numeric|decimal)$/i;

const integerType =
    /^(?:int[248]?|smallint|integer|bigint)$/i;

// Vergleichsoperatoren

const comparisons = {
    gt: (a, b) => a > b,
    gte: (a, b) => a >= b,
    lt: (a, b) => a < b,
    lte: (a, b) => a <= b,
    eq: (a, b) => a === b,
    neq: (a, b) => a !== b
};

// Filter für eine einzelne Datenquelle

export function buildFilterQuery(
    table,
    column,
    operator,
    value,
    type
) {

    if (!table || !column || /[,]/.test(column)) {
        throw new Error(
            'Bitte eine gültige Tabelle und Spalte auswählen.'
        );
    }

    if (
        !numericType.test(type) ||
        !Object.hasOwn(comparisons, operator)
    ) {
        throw new Error(
            'Die Vorschau unterstützt derzeit nur numerische Vergleiche.'
        );
    }

    const number = numericValue(value, type);

    const apiOperator = ({
        gte: 'ge',
        lte: 'le'
    })[operator] || operator;

    const query = new URLSearchParams({
        filter: `${column},${apiOperator},${number}`
    });

    return `${apiUrl(CONFIG.endpoints.records, table)}&${query.toString()}`;
}

// Eingabewert überprüfen

function numericValue(value, type) {

    const raw = String(value).trim();

    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) {
        throw new Error(
            'Bitte eine Zahl mit Punkt als Dezimaltrennzeichen eingeben.'
        );
    }

    const number = Number(raw);

    if (
        !Number.isFinite(number) ||
        (integerType.test(type) && !Number.isSafeInteger(number))
    ) {
        throw new Error(
            'Ungültiger oder nicht sicher darstellbarer Zahlenwert.'
        );
    }

    return number;
}

// Ergebnisse einer einzelnen Datenquelle überprüfen

export function checkNumericRecords(
    records,
    column,
    operator,
    value,
    type
) {

    const number = Number(value);

    return records.every(row => {

        const actual = row?.[column];

        return typeof actual === 'number' &&
            Number.isFinite(actual) &&
            (!integerType.test(type) ||
                Number.isSafeInteger(actual)) &&
            comparisons[operator](actual, number);
    });
}

// Filterauswahl überprüfen

export function validateFilterSelection(editor) {

    const field = editor.$('fieldFilterColumn');

    if (!field || field.dataset.ready !== 'true') {
        return 'Filter-Spalten sind noch nicht verfügbar.';
    }

    if (field.selectedOptions[0]?.dataset.missing === 'true') {
        return 'Das gespeicherte Filterfeld ist nicht verfügbar.';
    }

    return null;
}

// NEU: Numerische Felder aus dem JSON-Ergebnis erkennen

function collectNumbers(obj, path, fields) {

    for (const [name, value] of Object.entries(obj)) {

        const parts = [...path, name];

        if (Number.isFinite(value)) {

            const label = parts
                .map(k => k.replace(/[\\.]/g, '\\$&'))
                .join('.');

            fields.set(label, parts);

        } else if (
            value &&
            typeof value === 'object' &&
            !Array.isArray(value)
        ) {

            // Verschachtelte JSON-Objekte untersuchen

            collectNumbers(value, parts, fields);
        }
    }
}

// Filterbereich initialisieren

export async function setupFilterPanel(
    editor,
    savedFilter = {}
) {

    const column = editor.$('fieldFilterColumn');
    const operator = editor.$('fieldFilterOperator');
    const value = editor.$('fieldFilterValue');
    const button = editor.$('submitSettings');
    const status = editor.$('filterPreviewStatus');
    const output = editor.$('filterPreviewOutput');
    const help = editor.$('filterColumnHelp');

    if (
        ![column, operator, value, button,
            status, output, help].every(Boolean)
    ) {
        return;
    }

    const pipeline = editor.pipeline;

    const table = pipeline?.source;

    const current = () =>
        editor.pipeline === pipeline &&
        editor.$('fieldFilterColumn') === column;

    const config =
        pipeline?.consolidation?.configured
            ? pipeline.consolidation
            : null;

    // NEU: JSON-Felder und konsolidierte Daten speichern

    const fields = new Map();

    const combined = [];

    const key = () => JSON.stringify([
        pipeline.source,
        pipeline.consolidation
    ]);

    const initial = key();

    const attributes = new Map();

    let revision = 0;

    let pending = null;

    // Vorschau zurücksetzen

    // Export der gefilterten Konsolidierungsergebnisse

    const exportPanel = editor.$('filterExportPanel');
    const exportButton = editor.$('filterExportButton');
    const exportStatus = editor.$('filterExportStatus');

    let exportSnapshot = null;
    let exporting = false;

    function clearFilterExport() {
        exportSnapshot = null;

        if (exportPanel) exportPanel.hidden = true;
        if (exportStatus) exportStatus.textContent = '';
        if (exportButton) exportButton.disabled = true;
    }

    function prepareFilterExport(rows, chosen, op, raw) {

        clearFilterExport();

        if (!exportPanel || !exportButton || !exportStatus ||
            !config || !rows.length || !current()) {
            return;
        }

        const target = destination(
            editor.availableTables,
            pipeline
        );

        if (!target) {
            return;
        }

        exportSnapshot = {
            rows: structuredClone(rows),
            config: structuredClone(config),
            rule: `${chosen} ${op} ${raw}`,
            batch: crypto.randomUUID(),
            target,
            source: pipeline.source,
            consolidation: structuredClone(config),
            targetConfig: { ...pipeline.targetConfig },
            tables: editor.availableTables,
            revision,
            sourceKey: key()
        };

        exportPanel.hidden = false;
        exportButton.disabled = exporting;
        exportButton.textContent = 'Filterergebnisse speichern';

        exportStatus.hidden = false;
        exportStatus.textContent =
            `${rows.length} Treffer bereit für ${target}.`;
    }

    if (exportButton) {

        exportButton.onclick = async () => {

            const snapshot = exportSnapshot;

            if (!snapshot || exporting) return;

            const valid = () =>
                current() &&
                exportSnapshot === snapshot &&
                revision === snapshot.revision &&
                key() === snapshot.sourceKey &&
                destination(
                    editor.availableTables,
                    pipeline
                ) === snapshot.target;

            if (!valid()) {
                clearFilterExport();
                status.textContent =
                    'Konfiguration geändert. Filter erneut testen.';
                return;
            }

            exporting = true;
            exportButton.disabled = true;

            exportStatus.textContent =
                'Zieltabelle wird geprüft ...';

            try {

                const saved = await exportRows(
                    snapshot,
                    count => valid() && window.confirm(
                        `${count} Filterergebnisse in ` +
                        `${snapshot.target} speichern?\n\n` +
                        'Die Datensätze werden angehängt.'
                    )
                );

                if (exportSnapshot !== snapshot) return;

                if (saved) {
                    exportStatus.textContent =
                        `${snapshot.rows.length} Ergebnisse gespeichert. ` +
                        `Batch: ${snapshot.batch}`;

                    exportSnapshot = null;
                } else {
                    exportStatus.textContent =
                        'Speichern abgebrochen.';
                }

            } catch (error) {

                if (exportSnapshot === snapshot) {
                    exportStatus.textContent =
                        error.message || 'Fehler beim Speichern.';

                    if (error.message?.includes('Speicherung unklar')) {
                        exportSnapshot = null;
                    }
                }

            } finally {

                exporting = false;
                exportButton.disabled = !exportSnapshot;
            }
        };
    }

    clearFilterExport();

    function resetPreview() {
        clearFilterExport();

        revision++;

        pending?.abort();

        pending = null;

        output.hidden = true;

        output.textContent = '';

        status.textContent = '';

        const type = attributes.get(column.value);

        value.inputMode =
            numericType.test(type || '')
                ? 'decimal'
                : 'text';

        button.disabled =
            column.dataset.ready !== 'true' ||
            (Boolean(column.value || value.value.trim()) && (
                !type ||
                !numericType.test(type) ||
                !Object.hasOwn(comparisons, operator.value) ||
                !value.value.trim()
            ));
    }

    for (const field of [column, operator, value]) {

        field.addEventListener('input', resetPreview);

        field.addEventListener('change', resetPreview);
    }

    // Filter testen

    button.disabled = true;
    button.textContent = 'Filter testen und übernehmen';

    button.runPreview = async () => {

        resetPreview();

        if (button.disabled) return false;

        // A numeric condition is optional.
        if (!column.value) return true;

        const token = revision;

        const chosen = column.value;

        const op = operator.value;

        const raw = value.value;

        const type = attributes.get(chosen);

        const stillCurrent = () =>
            current() && revision === token;

        try {

            const controller = new AbortController();

            pending = controller;

            button.disabled = true;

            // NEU: Filter direkt auf das
            // konsolidierte JSON anwenden

            if (config) {

                const field = fields.get(chosen);

                if (
                    !field ||
                    !numericType.test(type) ||
                    !Object.hasOwn(comparisons, op)
                ) {
                    throw new Error(
                        'Bitte ein numerisches Feld und einen Vergleich auswählen.'
                    );
                }

                const threshold = numericValue(raw, type);

                if (key() !== initial) {
                    throw new Error(
                        'Datenquelle geändert. Filter erneut öffnen.'
                    );
                }

                // Alle konsolidierten Datensätze filtern

                const rows = combined.filter(row => {

                    const actual = field.reduce(
                        (obj, part) =>
                            obj != null &&
                            Object.hasOwn(obj, part)
                                ? obj[part]
                                : undefined,
                        row
                    );

                    // Fehlende Werte ignorieren

                    if (!Number.isFinite(actual)) {
                        return false;
                    }

                    if (
                        Number.isInteger(actual) &&
                        !Number.isSafeInteger(actual)
                    ) {
                        throw new Error(
                            'Zahlenwert außerhalb des sicheren Bereichs.'
                        );
                    }

                    return comparisons[op](
                        actual,
                        threshold
                    );
                });

                prepareFilterExport(rows, chosen, op, raw);

                // Anzahl der Treffer anzeigen

                status.textContent =
                    `${rows.length} von ${combined.length} ` +
                    'Ergebniszeilen erfüllen die Bedingung. ' +
                    'Keine Daten gespeichert.';

                // Bis zu fünf Beispiele anzeigen

                output.textContent = JSON.stringify(
                    rows.slice(0, 5),
                    null,
                    2
                );

                output.hidden = false;
                return true;
            }

            // Bestehende Funktion für eine einzelne Quelle

            const url = buildFilterQuery(
                table,
                chosen,
                op,
                raw,
                type
            );

            status.textContent =
                'SmartData filtert die Datensätze ...';

            const response = await fetch(url, {

                headers: {
                    Accept: 'application/json'
                },

                credentials: 'same-origin',

                cache: 'no-store',

                signal: controller.signal
            });

            if (!response.ok) {
                throw new Error(
                    `SmartData HTTP ${response.status}`
                );
            }

            const data = await response.json();

            if (!Array.isArray(data.records)) {
                throw new Error(
                    'Antwort enthält keine Datensätze.'
                );
            }

            if (
                !checkNumericRecords(
                    data.records,
                    chosen,
                    op,
                    raw,
                    type
                )
            ) {
                throw new Error(
                    'Die API-Antwort enthält Werte außerhalb der Filterbedingung.'
                );
            }

            if (!stillCurrent()) {
                return;
            }

            status.textContent =
                `${data.records.length} zurückgegebene Datensätze. ` +
                'Alle erfüllen die Bedingung. ' +
                'Keine Daten gespeichert.';

            output.textContent = JSON.stringify(

                data.records.slice(0, 5).map(row => {

                    const sample = {};

                    for (
                        const key of new Set([
                            'id',
                            'ts',
                            chosen
                        ])
                    ) {

                        if (Object.hasOwn(row, key)) {

                            Object.defineProperty(
                                sample,
                                key,
                                {
                                    value: row[key],
                                    enumerable: true
                                }
                            );
                        }
                    }

                    return sample;

                }),

                null,
                2
            );

            output.hidden = false;
            return true;
        } catch (error) {

            if (stillCurrent()) {

                status.textContent =
                    `Vorschau fehlgeschlagen: ${error.message}`;
            }

        } finally {

            if (stillCurrent()) {

                pending = null;

                button.disabled = false;
            }
        }
    };

    // Filterfelder laden

    column.disabled = true;

    column.dataset.ready = 'false';

    if (!table) {

        help.textContent =
            'Bitte zuerst eine Quelle übernehmen.';

        return;
    }

    // Tabellenstruktur aus SmartData laden

    async function schema(source) {

        const response = await fetch(
            apiUrl(CONFIG.endpoints.collection, source),
            {
                headers: {
                    Accept: 'application/json'
                },

                credentials: 'same-origin',

                cache: 'no-store'
            }
        );

        if (!response.ok) {
            throw new Error(
                `SmartData HTTP ${response.status}`
            );
        }

        const data = await response.json();

        if (!Array.isArray(data.attributes)) {
            throw new Error('Spaltendefinition fehlt.');
        }

        return new Map(
            data.attributes

                .filter(item =>
                    typeof item?.name === 'string' &&
                    item.name
                )

                .map(item => [
                    item.name,
                    String(item.type || 'unbekannt')
                ])
        );
    }

    try {

        const schemas = config ? [] : [await schema(table)];

        if (!current()) return;

        column.replaceChildren(
            new Option('Keine Filterbedingung', '')
        );

        if (config) {
            const savedRows = previewRows(pipeline, config);

            for (const row of savedRows) {
                combined.push(row);
            }

            for (const row of combined) {

                collectNumbers(row, [], fields);
            }

            // NEU: Dropdown dynamisch mit JSON-Feldern füllen

            for (const name of [...fields.keys()].sort()) {

                attributes.set(name, 'numeric');

                column.add(
                    new Option(name, name)
                );
            }

        } else {

            // Normale Filterung ohne Konsolidierung

            for (
                const [name, type] of [...schemas[0]]
                    .sort((a, b) =>
                        a[0].localeCompare(b[0])
                    )
            ) {

                attributes.set(name, type);

                column.add(
                    new Option(
                        name + ' (' + type + ')',
                        name
                    )
                );
            }
        }

        // Gespeicherte Filter wiederherstellen

        let saved = savedFilter.column || '';

        if (config && saved && !fields.has(saved)) {

            const alias = saved.replace(
                /^source_([ab])\./,
                '$1_'
            );

            const candidates = alias !== saved
                ? [alias]
                : ['source_a.' + saved, 'a_' + saved];

            saved = candidates.find(
                name => fields.has(name)
            ) || saved;
        }

        if (saved && !attributes.has(saved)) {

            const missing = new Option(
                saved + ' (nicht vorhanden)',
                saved
            );

            missing.dataset.missing = 'true';

            column.add(missing);
        }

        column.value = saved;

        column.disabled = false;

        column.dataset.ready = 'true';

        // Information für den Benutzer

        help.textContent = config

            ? (
                fields.size

                    ? 'Numerische Felder aus ' +
                      combined.length +
                      ' konsolidierten Zeilen.'

                    : 'Keine numerischen Felder im Ergebnis.'
            )

            : `Echte Spalten aus ${table}.`;

        resetPreview();

    } catch (error) {

        if (current()) {

            help.textContent =
                `Spalten konnten nicht geladen werden: ${error.message}`;
        }
    }
}