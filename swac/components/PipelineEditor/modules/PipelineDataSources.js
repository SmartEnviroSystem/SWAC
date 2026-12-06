import {CONFIG, url as apiUrl} from '../config/PipelineConfig.js';

let editor = null;

export function initPipelineDataSources(editorN) {
    editor = editorN;
}

/**
 * Die Methode <code>updateSourceOptions()</code> aktualisiert das Quelltabellen-Dropdown in PipelineEditor.
 * Sie prüft, ob Tabellen geladen wurden, ob ein Fehler aufgetreten ist und ob Tabellen zur Auswahl stehen.
 * Anschließend aktualisiert sie den Hilfetext.
 */
export function updateSourceOptions() {
    const select = editor.$('fieldSource');
    if (!select) return;

    select.replaceChildren();

    let message = '';
    let isDisabled = true;

    // 1. Zustand ermitteln
    if (editor.tablesError) {
        message = 'Tabellen konnten nicht geladen werden';
    } else if (editor.availableTables === null) {
        message = 'Tabellen werden geladen ...';
    } else if (!editor.availableTables.length) {
        message = 'Keine Tabellen gefunden';
    } else {
        isDisabled = false;
        message = 'Bitte auswählen';
    }

    // 2. Dropdown-Zustand und Standard-Option setzen
    select.disabled = isDisabled;
    select.add(new Option(message, ''));

    // 3. Wenn Tabellen vorhanden sind, diese hinzufügen
    if (!isDisabled) {
        for (const name of editor.availableTables) {
            select.add(new Option(name, name));
        }
        select.value = editor.availableTables.includes(editor.pipeline?.source) ? editor.pipeline?.source : '';
    }

    // 4. Hilfetext aktualisieren
    const help = editor.$('sourceHelp');
    if (help) {
        help.textContent = editor.tablesError
            ? 'SmartData-API nicht erreichbar. Prüfe Payara und die Browser-Konsole.'
            : editor.availableTables === null
                ? 'Die Tabellen werden aus SmartData geladen.'
                : `Echte Tabellen aus dem Schema ${CONFIG.storage}.`;
    }
}

/**
 * Prüft, ob ein Datenbankattribut anhand seines Datentyps oder
 * Spaltennamens als mögliche Zeitstempel-Spalte erkannt werden kann.
 * Berücksichtigt typische Datentypen und bekannte Bezeichnungen
 * für Zeitstempel- und Datumsfelder.
 *
 * @param {Object} attribute - Datenbankattribut mit Name und Datentyp.
 * @returns {boolean} true, wenn das Attribut als Zeitstempel-Kandidat erkannt wird, sonst false.
 */
export function isTimestampCandidate(attribute) {
    const type = String(attribute.type || '').toLowerCase();
    const name = String(attribute.name || '').toLowerCase();

    return /(timestamp|timestamptz|datetime|date|time)/i.test(type) ||
        /^(ts|timestamp|time|datetime|recorded_at|measured_at|acquiretime|created_at|updated_at)$/.test(name);
}

/**
 * Prüft, ob der Datentyp eines Datenbankattributs einem Datums-
 * oder Zeitformat entspricht.
 * Berücksichtigt typische Typbezeichnungen wie TIMESTAMP,
 * TIMESTAMPTZ, DATETIME, DATE und TIME.
 *
 * @param {Object} attribute - Datenbankattribut mit Datentyp.
 * @returns {boolean} true, wenn der Datentyp ein Zeitformat erkennen lässt, sonst false.
 */
export function isTimestampType(attribute) {
    return /(timestamp|timestamptz|datetime|date|time)/i.test(
        String(attribute.type || '')
    );
}

/**
 * Aktualisiert die Dropdown-Menüs für die beiden Datenquellen
 * der Datenkonsolidierung.
 * Berücksichtigt Ladezustände und Fehler beim Abrufen der Tabellen,
 * stellt gültige vorherige Auswahlen wieder her und lädt anschließend
 * die zugehörigen Zeitstempel-Spalten für beide Tabellen.
 */
export function updateConsolidationTableOptions() {
    const sourceA = editor.$('fieldConSourceA');
    const sourceB = editor.$('fieldConSourceB');
    if (!sourceA || !sourceB) return;

    const p = editor.pipeline || {};
    const con = p.consolidation || {};

    const previousA = sourceA.value || con.source_a || p.source;
    const previousB = sourceB.value || con.source_b;

    const tables = editor.availableTables;
    let message = '';
    let isDisabled = true;

    // 1. Status einmalig für beide Dropdowns ermitteln
    if (editor.tablesError) {
        message = 'SmartData nicht erreichbar';
    } else if (tables === null) {
        message = 'Tabellen werden geladen ...';
    } else if (!tables.length) {
        message = 'Keine Tabellen vorhanden';
    } else {
        isDisabled = false;
        message = 'Bitte Tabelle auswählen';
    }

    // 2. Beide Select-Elemente in einer Schleife befüllen
    for (const select of [sourceA, sourceB]) {
        select.replaceChildren();
        select.disabled = isDisabled;
        select.add(new Option(message, ''));

        if (!isDisabled) {
            for (const name of tables) {
                select.add(new Option(name, name));
            }
        }
    }

    // 3. Ausgewählte Werte setzen und Spalten laden, falls Tabellen existieren
    if (tables?.length) {
        sourceA.value = tables.includes(previousA) ? previousA : '';
        sourceB.value = tables.includes(previousB) ? previousB : '';

        loadConsolidationColumns('a', con.timestamp_column_a);
        loadConsolidationColumns('b', con.timestamp_column_b);
    }
}

/**
 * Die Methode <code>loadAvailableTables()</code> lädt die verfügbaren Tabellen aus der SmartData-API.
 * Anschließend bereitet sie die Tabellennamen auf, entfernt doppelte und ungültige Einträge
 * und aktualisiert zwei Dropdown-Menüs in PipelineEditor.
 */
export async function loadAvailableTables() {
    try {
        const response = await fetch(
            `${CONFIG.endpoints.collections}?name=${encodeURIComponent(CONFIG.storage)}`,
            {headers: {'Accept': 'application/json'}}
        );

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const json = await response.json();
        if (!Array.isArray(json?.list)) {
            throw new Error('Unerwartetes Antwortformat der SmartData-API');
        }

        editor.availableTables = [...new Set(
            json.list
                .map(item => item?.name)
                .filter(name => typeof name === 'string' && name.length > 0)
        )].sort((a, b) => a.localeCompare(b));

        editor.tablesError = null;
    } catch (error) {
        editor.tablesError = error;
        editor.availableTables = [];
        console.error('PipelineEditor: Tabellen konnten nicht geladen werden:', error);
    } finally {
        // Wird garantiert ausgeführt – egal ob Erfolg oder Fehler
        updateSourceOptions();
        updateConsolidationTableOptions();
    }
}

/**
 * Lädt die Spalten einer ausgewählten Quelltabelle aus der SmartData-API.
 * Bereinigt und sortiert die Spalten anhand möglicher Zeitstempel-Datentypen
 * und befüllt das zugehörige Dropdown für die Zeitstempel-Auswahl.
 * Stellt eine gültige vorherige Spaltenauswahl wieder her und zeigt
 * erkannte Zeitspalten oder mögliche Ladefehler an.
 * Verhindert durch Request-Zähler, dass veraltete Anfragen die aktuelle
 * Benutzeroberfläche überschreiben.
 *
 * @param {string} side - Kennzeichnet die Datenquelle ('a' oder 'b').
 * @param {string} [preferredColumn=''] - Bevorzugte Zeitstempel-Spalte.
 * @returns {Promise<void>}
 */
export async function loadConsolidationColumns(side, preferredColumn = '') {
    const sideKey = side.toUpperCase();
    const tableSelect = editor.$('fieldConSource' + sideKey);
    const timeSelect = editor.$('fieldConTime' + sideKey);
    const hint = editor.$('conTimeHint' + sideKey);

    if (!tableSelect || !timeSelect || !hint) return;

    // Instanzvariablen absichern und Request-Zähler erhöhen
    editor.consolidationRequestNumbers ||= {};
    editor.consolidationRequestNumbers[side] = (editor.consolidationRequestNumbers[side] || 0) + 1;
    const requestNumber = editor.consolidationRequestNumbers[side];

    const table = tableSelect.value;
    editor.consolidationColumns ||= {};
    editor.consolidationColumns[side] = null;
    timeSelect.disabled = true;

    timeSelect.replaceChildren(
        new Option(table ? 'Spalten werden geladen ...' : 'Zuerst Tabelle auswählen', '')
    );

    hint.textContent = table
        ? `Lade Spalten für ${table} ...`
        : 'Bitte zuerst eine Quelltabelle auswählen.';

    if (!table) return;

    try {
        const url = apiUrl(CONFIG.endpoints.collection, table);
        const response = await fetch(url, {headers: {'Accept': 'application/json'}});

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = await response.json();
        if (!Array.isArray(data?.attributes)) {
            throw new Error('Spaltendefinition fehlt');
        }

        // Race-Condition-Guard (Prüfung, ob der Request noch aktuell ist und das Element existiert)
        if (
            requestNumber !== editor.consolidationRequestNumbers[side] ||
            (editor.root && !editor.root.contains(timeSelect))
        ) {
            return;
        }

        const attributes = data.attributes
            .filter(item => item && typeof item.name === 'string' && item.name.trim())
            .map(item => ({
                name: item.name,
                type: String(item.type || 'unbekannt')
            }));

        editor.consolidationColumns[side] = attributes;

        // Sortierung mit sicherem Aufruf der Klassenmethoden
        const sorted = [...attributes].sort((a, b) =>
            Number(isTimestampCandidate?.(b) || false) -
            Number(isTimestampCandidate?.(a) || false) ||
            a.name.localeCompare(b.name)
        );

        timeSelect.replaceChildren(new Option('Zeitstempel-Spalte auswählen', ''));

        sorted.forEach(item => {
            timeSelect.add(new Option(`${item.name} (${item.type})`, item.name));
        });

        timeSelect.disabled = !sorted.length;
        timeSelect.value = sorted.some(item => item.name === preferredColumn) ? preferredColumn : '';

        const candidates = sorted
            .filter(item => isTimestampType?.(item) ?? false)
            .map(item => item.name);

        hint.textContent = candidates.length
            ? `Mögliche Zeitspalten: ${candidates.join(', ')}. Datentyp prüfen.`
            : 'Keine Timestamp-Spalte erkannt. Für dieses zeitbasierte Matching ist eine echte Zeitspalte nötig.';
    } catch (error) {
        if (
            requestNumber !== editor.consolidationRequestNumbers[side] ||
            (editor.root && !editor.root.contains(timeSelect))
        ) {
            return;
        }

        timeSelect.replaceChildren(new Option('Spalten nicht verfügbar', ''));
        hint.textContent = `SmartData-Spalten konnten nicht geladen werden: ${error.message}`;

        console.error('PipelineEditor: Konsolidierungs-Spalten konnten nicht geladen werden:', error);
    }
}


/**
 * Die Methode <code>loadExistingJobs()</code> ist dafür zuständig,
 * bereits vorhandene Jobs aus SmartData abzurufen, aufzubereiten und anschließend im Dropdown-Menü anzuzeigen.
 */
export async function loadExistingJobs() {
    try {
        editor.availableJobs = await fetchRecords(
            apiUrl(CONFIG.endpoints.records, CONFIG.endpoints.jobs),
            'records'
        );

        editor.availableJobs = editor.availableJobs
            .filter(job => job && job.id != null)
            .sort((a, b) =>
                String(a.name || '').localeCompare(String(b.name || ''))
            );

        editor.jobsError = null;
    } catch (error) {
        editor.jobsError = error;
        editor.availableJobs = [];
        console.error(
            'PipelineEditor: Jobs konnten nicht geladen werden:',
            error
        );
    }

    updateJobOptions();
}


/**
 * Die Methode <code>loadJobParams()</code> ist dafür zuständig, die gespeicherten Parameter der vorhandenen
 * Jobs aus SmartData abzurufen und anschließend die Job-Detailansicht zu aktualisieren.
 */
export async function loadJobParams() {
    try {
        editor.jobParams = await fetchRecords(
            apiUrl(CONFIG.endpoints.records, CONFIG.endpoints.jobParams),
            'records'
        );
        editor.jobParamsError = null;
    } catch (error) {
        editor.jobParams = [];
        editor.jobParamsError = error;
        console.error(
            'PipelineEditor: Job-Parameter konnten nicht geladen werden:',
            error
        );
    }

    renderJobDetails();
}


/**
 * Die Methode <code>loadActionDescriptions()</code> lädt die Beschreibungen der verfügbaren Actions aus SmartDataJobs,
 * speichert sie und aktualisiert anschließend die Anzeige der Job-Details.
 */
export async function loadActionDescriptions() {
    try {
        editor.actionDescriptions = await fetchRecords(
            CONFIG.endpoints.jobActions,
            'list'
        );
        editor.actionDescriptionsError = null;
    } catch (error) {
        editor.actionDescriptions = [];
        editor.actionDescriptionsError = error;
        console.error(
            'PipelineEditor: Action-Beschreibungen konnten nicht geladen werden:',
            error
        );
    }

    renderJobDetails();
}


/**
 * Die Funktion <code>findJob(id)</code> sucht einen bestimmten Job in der Liste <code>availableJobs</code>
 * und gibt den passenden Job zurück.
 * @param id Die ID des Jobs, nach dem gesucht werden soll.
 * @returns {*} Gibt den gefundenen Job zurück.
 */
export function findJob(id) {
    return (editor.availableJobs || []).find(
        job => String(job.id) === String(id)
    );
}


/**
 * Die Methode <code>updateJobOptions()</code> aktualisiert ein Dropdown-Menü in PipelineEditor.
 * In diesem Dropdown werden die verfügbaren Jobs aus SmartData angezeigt.
 * Sie prüft außerdem, ob die Jobs geladen wurden, ob Fehler aufgetreten sind und ob bereits ein Job ausgewählt war.
 */
export function updateJobOptions() {
    // Hier wird das HTML-Element mit der ID fieldJob gesucht. Mit der Hilfsmethode $(id).
    const select = editor.$('fieldJob');
    if (!select) return; // existiert der Dropdown nicht, wird die Methode sofort beendet.

    // Bisherige Auswahl speichern
    const selectedBefore = select.value ||
        (editor.getActiveScriptStep()?.scriptType === 'job' ? String(editor.getActiveScriptStep().jobId || '') : '');

    // Alte Dropdown Einträge entfernen.
    select.replaceChildren();

    // Prüfen, in welchem Zustand sich die Jobs befinden.
    let message = '';
    let isDisabled = true;

    // 2. Zustand ermitteln (Guard Clauses / Variablen-Zuweisung)
    if (editor.jobsError) {
        message = 'Jobs konnten nicht geladen werden';
    } else if (editor.availableJobs === null) {
        message = 'Jobs werden geladen ...';
    } else if (!editor.availableJobs.length) {
        message = 'Keine Jobs gefunden';
    } else {
        isDisabled = false;
        message = 'Bitte Job auswählen';
    }

    // 3. Dropdown-Status und Standard-Option setzen
    select.disabled = isDisabled;
    select.add(new Option(message, ''));

    // 4. Nur wenn Jobs da sind, diese hinzufügen und den Wert setzen
    if (!isDisabled) {
        for (const job of editor.availableJobs) {
            select.add(new Option(
                `${job.name || 'Job'} (ID ${job.id})`,
                String(job.id)
            ));
        }

        select.value = findJob(selectedBefore) ? selectedBefore : '';
    }

    // Hilfetext aktualisieren
    const help = editor.$('jobHelp');

    if (help) {
        help.textContent = editor.jobsError
            ? 'SmartData nicht erreichbar. Payara und Browser-Konsole prüfen.'
            : editor.availableJobs === null
                ? 'Bestehende Jobs werden aus SmartData geladen.'
                : `${editor.availableJobs.length} vorhandene Jobs aus SmartData. Auswahl führt keinen Job aus.`;
    }

    // Job Details anzeigen
    renderJobDetails();
}


/**
 * Die Methode <code>renderJobDetails()</code> ist dafür zuständig,
 * die Detailinformationen eines ausgewählten Jobs auf der Benutzeroberfläche anzuzeigen.
 */
export function renderJobDetails() {
    const details = editor.$('jobDetails');
    const selected = editor.$('fieldJob');
    if (!details || !selected) return;

    details.replaceChildren(); // Alte Inhalte entfernen

    const job = findJob(selected.value);
    if (!job) return;

    // Lokaler Helfer für Überschriften
    const addHeading = text => {
        const h = document.createElement('h3');
        h.className = 'pm-script-subheading';
        h.textContent = text;
        details.appendChild(h);
    };

    // 1. Grundlegende Job-Infos
    appendJobField(details, 'Action / Job-Art', job.action || 'Keine Angabe');
    appendJobField(details, 'Beschreibung', job.desc || 'Keine Beschreibung vorhanden');
    appendJobText(details, `Status: ${job.active ? 'aktiv' : 'inaktiv'} · Job-ID: ${job.id}`);

    // 2. Job-Parameter Sektion
    addHeading('Gespeicherte Job-Parameter (nur lesbar)');
    if (editor.jobParamsError) {
        appendJobText(details, 'Die Job-Parameter konnten nicht geladen werden.');
    } else if (editor.jobParams === null) {
        appendJobText(details, 'Job-Parameter werden geladen ...');
    } else {
        const params = editor.jobParams.filter(p => String(p.datajob_id) === String(job.id));
        if (!params.length) appendJobText(details, 'Für diesen Job sind keine Parameter gespeichert.');

        params.forEach(p => appendJobField(
            details,
            `${p.key || 'Parameter'} (${p.type || 'unbekannter Typ'})`,
            p.value
        ));
    }

    // 3. Action-Beschreibung Sektion
    addHeading('Action-Beschreibung (SmartDataJobs)');
    if (editor.actionDescriptionsError) {
        appendJobText(details, 'getActionsDescription konnte nicht geladen werden.');
    } else if (editor.actionDescriptions === null) {
        appendJobText(details, 'Action-Beschreibungen werden geladen ...');
    } else {
        const cleanName = str => String(str || '').replace(/Action$/i, '').toLowerCase();
        const action = editor.actionDescriptions.find(item => cleanName(item.name) === cleanName(job.action));

        if (!action) {
            appendJobText(details, `Für "${job.action || 'unbekannt'}" liefert getActionsDescription derzeit keine Beschreibung.`);
        } else {
            appendJobText(details, `Dokumentierte Action: ${action.name}`);

            (action.params || []).forEach(p => {
                const mandatory = p.optional === false ? 'Pflichtfeld' : 'optional';
                const dataType = p.type ? ` · Typ: ${p.type}` : '';
                appendJobText(details, `${p.name}: ${mandatory}${dataType}${p.description ? ' — ' + p.description : ''}`);
            });
        }
    }
}


/**
 * Die Funktion <code>appendJobText()</code> erstellt ein HTML-Element und fügt es einem anderen Element hinzu.
 * Dabei wird bewusst <code>textContent</code> statt innerHTML verwendet.
 * Das ist besonders wichtig, wenn der Text aus einer API wie SmartData kommt.
 *
 * @param container Das HTML-Element, in das der neue Absatz eingefügt werden soll.
 * @param text Der Text, der angezeigt werden soll.
 * @param className Die CSS-Klasse des neuen Absatzes. Standardmäßig wird <code>pm-field-help</code> verwendet. (Optional)
 * @returns {HTMLParagraphElement} Diese Funktion gibt das neu erstellte HTML-Element zurück.
 */
export function appendJobText(container, text, className = 'pm-field-help') {
    const element = document.createElement('p');
    element.className = className;
    element.textContent = text;
    container.appendChild(element);
    return element;
}


/**
 * Die Funktion <code>appendJobField()</code> erstellt ein Feld zur Anzeige von Job-Informationen.
 * Sie fügt dabei ein Label und einen dazugehörigen Wert in einen Container ein.
 * Besonders interessant ist, dass die Funktion selbst entscheidet, wie der Wert dargestellt wird:
 * als normales Textfeld, als mehrzeiliges Textfeld oder ausgeblendet, wenn es sich um sensible Daten handelt.
 * @param container Das HTML-Element, in das das neue Feld eingefügt wird.
 * @param label Die Bezeichnung des Feldes, zum Beispiel "Job-ID" oder "Beschreibung".
 * @param value Der dazugehörige Wert, zum Beispiel "123" oder "Daten verarbeiten".
 */
export function appendJobField(container, label, value) {
    const wrapper = document.createElement('div');
    wrapper.className = 'pm-field';

    const title = document.createElement('label');
    title.textContent = label;
    wrapper.appendChild(title);

    const isSensitive = /(password|passwd|pwd|secret|token|api.?key)/i.test(label);
    const valueString = value == null ? '' : String(value);
    const isMultiline = !isSensitive && (valueString.length > 110 || valueString.includes('\n'));

    // Element einmalig erstellen (Entweder textarea oder input)
    const field = document.createElement(isMultiline ? 'textarea' : 'input');
    field.readOnly = true;
    field.value = isSensitive ? '[Wert aus Sicherheitsgründen ausgeblendet]' : valueString;

    // Spezifische Eigenschaften je nach Typ setzen
    if (isMultiline) {
        field.rows = 5;
        field.style.maxHeight = '220px';
    } else if (!isSensitive) {
        field.type = 'text';
    }

    wrapper.appendChild(field);
    container.appendChild(wrapper);
}

/**
 * Die Methode <code>fetchRecords()</code> lädt Daten von einer URL (z.B. von einer API), überprüft,
 * ob die Antwort gültig ist und gibt anschließend die gewünschte Daten zurück.
 * @param url Die Adresse, von der die Daten geladen werden sollen.
 * @param responseKey Der Name der Eigenschaft im JSON-Objekt, die es zurückbekommt.
 * @returns {Promise<*>} Die gewünschte Daten zurückgeben.
 */
async function fetchRecords(url, responseKey) {
    // Daten von Server laden
    const response = await fetch(url, {
        method: 'GET',
        headers: {'Accept': 'application/json'}
    });

    // Überprüfen, ob die Anfrage erfolgreich war
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${url})`);
    }

    // JSON-Daten auslesen
    const data = await response.json();

    // Daten überprüfen, ob die es vorhanden sind.
    if (!data || !Array.isArray(data[responseKey])) {
        throw new Error(`Unerwartetes JSON: ${responseKey} fehlt (${url})`);
    }

    // Gewünschte Daten zurückgeben.
    return data[responseKey];
}