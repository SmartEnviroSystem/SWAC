import { showText, t } from './PipelineI18n.js';
import { CONFIG, url } from '../config/PipelineConfig.js';

// Spalten der Ergebnistabelle

const keys = [
    'batch_key',
    'row_no',
    'filter_rule',
    'source_a_name',
    'source_b_name',
    'row_json'
];

// Verfügbare Tabellen laden und Quelltabellen ausschließen

export function targetNames(tables, pipeline) {

    const sources = [
        pipeline.source,
        pipeline.consolidation?.source_a,
        pipeline.consolidation?.source_b
    ].map(name => String(name || '').toLowerCase());

    return [...new Set(tables || [])]
        .filter(name =>
            typeof name === 'string' &&
            CONFIG.patterns.tableName.test(name) &&
            !sources.includes(name.toLowerCase())
        )
        .sort();
}

// Neue Zieltabelle über die SmartData API erstellen

export async function createResultTable(
    name,
    tables,
    pipeline,
    confirmCreate,
    send = fetch
) {

    // Tabellenname überprüfen

    if (
        CONFIG.storage !== 'smartmonitoring' ||
        !/^[a-z][a-z0-9_]{0,62}$/.test(name) ||
        name.startsWith('pg_') ||
        !targetNames([name], pipeline).includes(name)
    ) {
        throw new Error(
            t('ui_enter_a_valid_table_name') +
            t('ui_use_lowercase_letters_numbers_and_underscores')
        );
    }

    // Prüfen, ob die Tabelle bereits existiert

    if (!Array.isArray(tables)) {
        throw new Error(t('ui_table_list_unavailable'));
    }

    if (tables.some(t => String(t).toLowerCase() === name)) {
        throw new Error(t('ui_this_table_already_exists'));
    }

    // Bestätigung durch den Benutzer

    if (!confirmCreate(name)) {
        return false;
    }

    // Tabellenstruktur definieren

    const attributes = [
        {
            name: 'id',
            type: 'bigserial',
            isIdentity: true,
            isAutoIncrement: true,
            isNullable: false
        },

        ...keys.map(key => ({
            name: key,

            type: key === 'row_no'
                ? 'integer'
                : key === 'batch_key'
                    ? 'varchar(36)'
                    : 'text',

            isNullable: false
        }))
    ];

    // POST-Anfrage an SmartData senden

    const result = await send(
        url(CONFIG.endpoints.collection, name),
        {
            method: 'POST',
            credentials: 'same-origin',
            redirect: 'error',
            cache: 'no-store',

            headers: {
                'Content-Type': 'application/json'
            },

            body: JSON.stringify({
                name,
                attributes
            })
        }
    );

    // Antwort überprüfen

    if ([304, 409].includes(result.status)) {
        throw new Error(t('ui_table_already_exists'));
    }

    if ([401, 403].includes(result.status)) {
        throw new Error(
            t('ui_permission_denied_when_creating_the_table')
        );
    }

    if (result.status !== 201) {
        throw new Error(
            t('ui_creation_unconfirmed_check_dbeaver_before_retrying')
        );
    }

    return true;
}

// Dropdown und Eingabefeld konfigurieren

export function setupTargetPicker(editor) {

    const picker = editor.$('targetPicker');

    const field = editor.$('fieldTarget');

    const button = editor.$('createResultTable');

    const status = editor.$('createResultStatus');

    if (!picker || !field || !button || !status) {
        return;
    }

    // Vorhandene Tabellen im Dropdown anzeigen

    const names = targetNames(
        editor.availableTables,
        editor.pipeline
    );

    for (const name of names) {
        picker.add(new Option(name, name));
    }

    // Gespeicherte Zieltabelle auswählen

    picker.value = names.includes(editor.pipeline.target)
        ? editor.pipeline.target
        : '';

    field.value = '';

    let pending = false;

    // Nur eine Möglichkeit gleichzeitig aktivieren

    const update = () => {

        button.disabled = pending || !field.value.trim();

        picker.disabled = pending || !!field.value.trim();

        field.disabled = pending;
    };

    field.addEventListener('input', update);

    update();

    // Neue Tabelle erstellen

    button.addEventListener('click', async () => {

        if (pending) {
            return;
        }

        const name = field.value.trim();

        pending = true;

        update();

        try {

            const created = await createResultTable(
                name,
                editor.availableTables,
                editor.pipeline,

                value => window.confirm(
                    t('create_prompt', value)
                )
            );

            if (!created) {
                showText(status, 'ui_cancelled');
                return;
            }

            // Tabellenliste aktualisieren

            editor.availableTables = [
                ...new Set([
                    ...editor.availableTables,
                    name
                ])
            ];

            if (editor.$('targetPicker') !== picker) {
                return;
            }

            // Neue Tabelle automatisch auswählen

            picker.add(new Option(name, name));

            picker.value = name;

            field.value = '';

            // Ausgabeformat automatisch einstellen

            editor.$('fieldTargetFormat').value = 'table';

            editor.$('fieldTargetWriteMode').value = 'append';

            picker.dispatchEvent(
                new Event('change', {
                    bubbles: true
                })
            );

            showText(status, 'table_created');

        } catch (error) {

            status.textContent =
                error.message +
                t('ui_check_dbeaver_before_retrying');

        } finally {

            pending = false;

            update();
        }
    });
}

// Zieltabelle und Schreibmodus überprüfen

export function destination(tables, pipeline) {

    const { target, targetConfig } = pipeline;

    if (
        !targetNames(tables, pipeline).includes(target) ||
        targetConfig?.format !== 'table' ||
        targetConfig.writeMode !== 'append'
    ) {
        return null;
    }

    return target;
}

export async function checkResultTable(target, send = fetch) {
    const schema = await send(
        url(CONFIG.endpoints.collection, target),
        { credentials: 'same-origin', cache: 'no-store', redirect: 'error' }
    );

    if (!schema.ok) {
        throw new Error(t('ui_target_table_unavailable'));
    }

    const { attributes } = await schema.json();

    const columns = new Map(
        (attributes || []).map(a => [a.name, a.type])
    );

    const number =
        /^(int[248]?|integer|smallint|bigint|bigserial|serial)$/i;

    const text =
        /^(text|varchar|character varying)([(][0-9]+[)])?$/i;

    if (
        columns.size !== keys.length + 1 ||
        !number.test(columns.get('id')) ||
        !keys.every(key =>
            (key === 'row_no' ? number : text)
                .test(columns.get(key))
        )
    ) {
        throw new Error(
            t('ui_the_target_table_does_not_match')
        );
    }
}

// Gefilterte Ergebnisse speichern

export async function exportRows(
    snapshot,
    confirmWrite,
    send = fetch
) {

    const {
        rows,
        config,
        rule,
        batch,
        target
    } = snapshot;

    if (
        !target ||
        destination(snapshot.tables, snapshot) !== target
    ) {
        throw new Error(t('ui_check_the_target_and_write_mode'));
    }

    // Originaldaten schützen

    if (
        CONFIG.storage !== 'smartmonitoring' ||
        [config.source_a, config.source_b].some(
            name =>
                !name ||
                name.toLowerCase() === target.toLowerCase()
        )
    ) {
        throw new Error(t('ui_check_the_sources_and_storage'));
    }

    if (!rows.length || rows.length > 20000) {
        throw new Error(t('ui_invalid_row_count'));
    }

    // Daten für PostgreSQL vorbereiten

    const body = JSON.stringify(

        rows.map((row, i) => ({

            batch_key: batch,

            row_no: i + 1,

            filter_rule: rule,

            source_a_name: config.source_a,

            source_b_name: config.source_b,

            row_json: JSON.stringify(row)

        }))
    );

    if (new Blob([body]).size > 5000000) {
        throw new Error(
            t('ui_export_exceeds_mb_narrow_the_filter')
        );
    }

    const options = {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error'
    };

    await checkResultTable(target, send);

    // Benutzer vor dem Speichern fragen

    if (!confirmWrite(rows.length)) {
        return false;
    }

    const uncertain =
        t('ui_save_outcome_unknown_check_dbeaver_batch') + batch;

    try {

        // Gefilterte Datensätze an SmartData senden

        const response = await send(
            url(CONFIG.endpoints.records, target),
            {
                ...options,

                method: 'POST',

                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },

                body
            }
        );

        if (!response.ok) {
            throw new Error();
        }

        const raw = (await response.text()).trim();

        const ids = raw
            .replace(/^\[(.*)\]$/s, '$1')
            .split(',')
            .map(value => value.trim());

        if (
            ids.length !== rows.length ||
            new Set(ids).size !== rows.length ||
            !ids.every(id => /^[1-9]\d*$/.test(id))
        ) {
            throw new Error();
        }

        return true;

    } catch {

        throw Object.assign(new Error(uncertain), { code: 'EXPORT_UNCERTAIN' });
    }
}