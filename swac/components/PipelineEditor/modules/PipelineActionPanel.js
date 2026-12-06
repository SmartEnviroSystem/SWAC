import { CONFIG } from "../config/PipelineConfig.js";
import {loadPipelineActions} from "../backend/PipelineExecutionAdapter.js";

let editor = null;

export function initPipelineActionPane(editorN) {
    editor = editorN;
}

/**
 * Lädt den Katalog verfügbarer Pipeline-Actions aus der API, speichert das
 * Ergebnis oder den aufgetretenen Fehler am Editor und aktualisiert die
 * Statusanzeige.
 *
 * @returns {Promise<void>} Löst auf, sobald Ladevorgang und Status-Update abgeschlossen sind.
 */
export async function loadPipelineActionCatalog() {
    const status = editor.$('pipelineActionsStatus');

    try {
        // Katalog abrufen und vorherigen Fehlerzustand zurücksetzen
        editor.pipelineActions = await loadPipelineActions();
        editor.pipelineActionsError = null;

        if (status) {
            const names = editor.pipelineActions.map(a => a.name);
            status.textContent =
                `Pipeline-Actions geladen (${names.length}): ${names.join(', ')}`;
        }
    } catch (error) {
        // Bei Fehler leere Liste setzen, damit nachfolgende UI-Logik sicher weiterarbeitet
        editor.pipelineActions = [];
        editor.pipelineActionsError = error;

        if (status) {
            status.textContent =
                `Pipeline-Actions konnten nicht geladen werden: ${error.message}`;
        }

        console.error('PipelineEditor: Pipeline-API:', error);
    }
}


/**
 * Rendert das Formular zur Konfiguration einer Backend-Pipeline-Action für den
 * aktuell gewählten Schritt, verwaltet den Entwurf (`draft`) im aktiven Baum und
 * aktualisiert live die JSON-Vorschau.
 */
export function renderPipelineActionForm() {
    const host = editor.$('pipelineActionPanel');
    if (!host) return;
    host.replaceChildren();

    // Panel aktuell nur beim Schritt "script" einblenden; in anderen Schritten verstecken
    const kind = editor.currentStep;
    if (kind !== 'script') {
        host.hidden = true;
        return;
    }
    host.hidden = false;

    const tree = (editor.pipelineTrees || [])
        .find(t => t.id === editor.activeTreeId);
    const catalog = editor.pipelineActions || [];

    if (!tree || !catalog.length) {
        host.textContent = 'Keine Pipeline-Actions verfügbar.';
        return;
    }

    // Erlaubte Actions je nach Schritt einschränken (hier im "script"-Schritt alle Katalog-Actions)
    const allowed = kind === 'source'
        ? ['ReadData']
        : kind === 'target'
            ? ['WriteData']
            : catalog.map(a => a.name);

    const actions = catalog.filter(a => allowed.includes(a.name));

    if (!actions.length) {
        host.textContent = 'Passende Backend-Action nicht gefunden.';
        return;
    }

    // Entwurf pro Schritt und Skript-Index im Baum-Zustand vorhalten
    const index = kind === 'script'
        ? (editor.currentScriptIndex || 0) : 0;
    const key = `${kind}:${index}`;

    tree.data.pipelineExecutionDrafts ||= {};
    const drafts = tree.data.pipelineExecutionDrafts;

    // Falls noch kein Entwurf existiert oder die gespeicherte Action nicht mehr gültig ist,
    // initial auf "PythonScript" (falls verfügbar) oder die erste erlaubte Action setzen
    if (!drafts[key] ||
        !actions.some(a => a.name === drafts[key].action)) {
        drafts[key] = {
            action: kind === 'script' &&
            actions.some(a => a.name === 'PythonScript')
                ? 'PythonScript' : actions[0].name,
            params: {}
        };
    }

    // Überschrift und Action-Auswahlfeld aufbauen
    const title = document.createElement('div');
    title.className = 'pm-script-subheading';
    title.textContent = 'Verarbeitung auswählen';
    host.appendChild(title);

    const selectorField = document.createElement('div');
    selectorField.className = 'pm-field';

    const selectorLabel = document.createElement('label');
    selectorLabel.textContent = 'Action auswählen';
    selectorLabel.htmlFor = 'pipelineActionSelect';

    const selector = document.createElement('select');
    selector.id = 'pipelineActionSelect';

    actions.forEach(action => {
        const option = document.createElement('option');
        option.value = action.name;
        option.textContent = action.name;
        selector.appendChild(option);
    });

    selector.value = drafts[key].action;
    selector.disabled = kind !== 'script';
    selectorField.append(selectorLabel, selector);
    host.appendChild(selectorField);

    // Container für dynamische Parameterfelder und aufklappbare JSON-Vorschau anlegen
    const fields = document.createElement('div');
    host.appendChild(fields);

    const previewTitle = document.createElement('summary');
    previewTitle.textContent = 'Technische JSON-Vorschau';
    const technicalDetails = document.createElement('details');
    technicalDetails.appendChild(previewTitle);
    host.appendChild(technicalDetails);

    const preview = document.createElement('pre');
    preview.className = 'pm-custom-code-preview';
    preview.style.whiteSpace = 'pre-wrap';
    preview.style.overflowWrap = 'anywhere';
    technicalDetails.appendChild(preview);

    const note = document.createElement('p');
    note.className = 'pm-field-help';
    note.textContent =
        'Nur lokale Konfiguration. Noch keine Speicherung in PostgreSQL und keine Ausführung.';
    host.appendChild(note);

    // Rendert die Parameterfelder zur aktuellen Action und typisiert/validiert die JSON-Vorschau
    const drawFields = () => {
        fields.replaceChildren();
        const draft = drafts[key];
        const action = actions.find(a => a.name === draft.action);
        const essential = CONFIG.essentialParams;

        // Entweder konfigurierte Kernparameter nutzen oder sonst alle Pflichtparameter der Action anzeigen
        const paramsToShow = (action?.params || []).filter(param =>
            essential[draft.action]
                ? essential[draft.action].includes(param.name)
                : param.optional === false
        );

        const updatePreview = () => {
            const params = {};
            try {
                for (const param of paramsToShow) {
                    const raw = draft.params[param.name];
                    if (raw === undefined || raw.trim() === '') continue;

                    // Eingaben anhand des deklarierten Parametertyps in Zielwerte umwandeln
                    if (param.type === 'int') {
                        const number = Number(raw);
                        if (!Number.isSafeInteger(number)) {
                            throw new Error(param.name + ': ganze Zahl erforderlich');
                        }
                        params[param.name] = number;
                    } else if (param.type === 'json') {
                        params[param.name] = JSON.parse(raw);
                    } else {
                        params[param.name] = raw;
                    }
                }

                preview.textContent = JSON.stringify({
                    action: draft.action,
                    params
                }, null, 2);
            } catch (error) {
                preview.textContent =
                    'Ungültiger Parameter: ' + error.message;
            }
        };

        for (const param of paramsToShow) {
            const wrapper = document.createElement('div');
            wrapper.className = 'pm-field';

            const label = document.createElement('label');
            label.textContent = param.name +
                (param.optional === false ? ' *' : '');

            // JSON-Parameter erhalten eine Textarea, andere Typen ein Input-Feld
            const input = param.type === 'json'
                ? document.createElement('textarea')
                : document.createElement('input');

            if (param.type !== 'json') {
                input.type = param.type === 'int'
                    ? 'number' : 'text';
                if (param.type === 'int') input.step = '1';
            } else {
                input.rows = 3;
                input.placeholder = '{}';
            }

            input.value = draft.params[param.name] || '';
            input.addEventListener('input', () => {
                draft.params[param.name] = input.value;
                updatePreview();
            });

            wrapper.append(label, input);

            if (param.description) {
                const hint = document.createElement('span');
                hint.className = 'pm-field-help';
                hint.textContent = param.description;
                wrapper.appendChild(hint);
            }

            fields.appendChild(wrapper);
        }

        updatePreview();
    };

    // Beim Wechsel der Action Parameter zurücksetzen und Felder neu aufbauen
    selector.addEventListener('change', () => {
        drafts[key] = {
            action: selector.value,
            params: {}
        };
        drawFields();
    });

    drawFields();
}