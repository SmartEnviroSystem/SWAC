import { CONFIG } from "../config/PipelineConfig.js";

let editor = null;

export function initPipelineScriptManager(editorN) {
   editor = editorN;
}

/**
 * Sucht ein Skript anhand seines Namens in den vordefinierten
 * und eigenen Skripten.
 *
 * @param {string} name - Name des gesuchten Skripts.
 * @returns {Object|undefined} Das gefundene Skript oder undefined,
 * wenn kein passendes Skript existiert.
 */
export function findScript(name) {
    return [...editor.predefinedScripts, ...editor.ownScripts].find(
        script => script.name === name
    );
}

/**
 * Befüllt das Skript-Dropdown mit den verfügbaren Skripten.
 * Erstellt getrennte Gruppen für vordefinierte und eigene Skripte,
 * berücksichtigt fehlende oder ungültige Einträge und stellt
 * anschließend die bisherige Skriptauswahl aus der Pipeline wieder her.
 * Bei ausgewähltem Job wird die Skriptauswahl geleert.
 */
export function populateScriptList() {
    const select = editor.$('fieldScript');
    if (!select) return;

    select.replaceChildren();
    select.add(new Option('Bitte auswählen', ''));

    const createGroup = (title, scripts) => {
        if (!Array.isArray(scripts) || !scripts.length) return;

        const group = document.createElement('optgroup');
        group.label = title;

        for (const script of scripts) {
            if (script?.name) {
                group.appendChild(new Option(script.name, script.name));
            }
        }

        select.add(group);
    };

    const predefined = editor.predefinedScripts || [];
    const own = editor.ownScripts || [];

    createGroup('Vorhandene Skripte', predefined);
    createGroup('Eigene Skripte', own);

    const p = editor.getActiveScriptStep() || {};
    select.value = p.scriptType === 'job' ? '' : (p.script || '');
}

/**
 * Zeigt die Metadaten des aktuell ausgewählten Skripts an.
 * Übernimmt Beschreibung und Parameter in die entsprechenden Formularfelder.
 * Prüft, ob es sich um ein eigenes Skript handelt, und zeigt gegebenenfalls
 * dessen Quellcode in der Vorschau an.
 * Blendet die Codevorschau bei vordefinierten Skripten aus.
 */
export function showSelectedScriptMetadata() {
    const scriptSelect = editor.$('fieldScript');
    if (!scriptSelect) return;

    const scriptName = scriptSelect.value;
    const selected = typeof findScript === 'function' ? findScript(scriptName) : null;

    const descField = editor.$('fieldDescription');
    if (descField) {
        descField.value = selected?.description || '';
    }

    const paramField = editor.$('fieldParameter');
    if (paramField) {
        paramField.value = selected?.parameter || '';
    }

    const ownScripts = editor.ownScripts || [];
    const own = ownScripts.find(script => script.name === scriptName);

    const previewWrapper = editor.$('ownCodePreviewWrapper');
    if (previewWrapper) {
        previewWrapper.hidden = !own;
    }

    const previewCode = editor.$('ownCodePreview');
    if (previewCode) {
        previewCode.textContent = own?.code || '';
    }
}

/**
 * Wechselt zwischen den verfügbaren Skript- und Job-Modi.
 * Zeigt abhängig vom gewählten Modus das passende Formularpanel an
 * und blendet die übrigen Bereiche aus.
 * Aktualisiert die aktive Modus-Schaltfläche sowie die Beschriftung
 * der Übernehmen-Schaltfläche und entfernt vorhandene Meldungen.
 *
 * @param {'existing'|'new'|'job'} nextMode - Der gewünschte Skriptmodus.
 */
export function setScriptMode(nextMode) {
    editor.scriptMode = nextMode;

    const existingScriptPanel = editor.$('existingScriptPanel');
    if (existingScriptPanel) {
        existingScriptPanel.hidden = nextMode !== 'existing';
    }

    const newScriptPanel = editor.$('newScriptPanel');
    if (newScriptPanel) {
        newScriptPanel.hidden = nextMode !== 'new';
    }

    const existingJobPanel = editor.$('existingJobPanel');
    if (existingJobPanel) {
        existingJobPanel.hidden = nextMode !== 'job';
    }

    if (editor.root) {
        editor.root.querySelectorAll('.pm-mode-btn').forEach(btn => {
            btn.setAttribute(
                'aria-pressed',
                String(btn.dataset.scriptMode === nextMode)
            );
        });
    }

    const submitBtn = editor.$('submitSettings');
    if (submitBtn) {
        submitBtn.textContent = nextMode === 'new'
            ? 'Eigenes Skript übernehmen'
            : nextMode === 'job'
                ? 'Job übernehmen'
                : 'Änderungen übernehmen';
    }

    if (typeof editor.clearMessage === 'function') {
        editor.clearMessage();
    }
}

/**
 * Initialisiert den Skriptbereich des Pipeline-Editors.
 * Befüllt die Skript- und Job-Dropdowns und stellt gespeicherte
 * Skriptinformationen sowie eigene Skriptvorschauen wieder her.
 * Registriert Ereignis-Listener für die Skript- und Job-Auswahl,
 * die Modus-Schaltflächen und den Import von Python-Dateien.
 * Aktiviert abschließend den aktuell ausgewählten Skriptmodus.
 */
export function setupScriptPanel() {
    populateScriptList();

    const p = editor.getActiveScriptStep() || {};
    if (p.script && p.scriptType !== 'job') {
        const descField = editor.$('fieldDescription');
        if (descField) {
            descField.value = p.description || '';
        }

        const paramField = editor.$('fieldParameter');
        if (paramField) {
            paramField.value = p.parameter || '';
        }

        const ownScripts = editor.ownScripts || [];
        const own = ownScripts.find(script => script.name === p.script);

        const previewWrapper = editor.$('ownCodePreviewWrapper');
        if (previewWrapper) {
            previewWrapper.hidden = !own;
        }

        const previewCode = editor.$('ownCodePreview');
        if (previewCode) {
            previewCode.textContent = own?.code || '';
        }
    }

    editor.updateJobOptions();

    const jobField = editor.$('fieldJob');
    if (jobField) {
        jobField.addEventListener('change', () => editor.renderJobDetails());
    }

    const scriptField = editor.$('fieldScript');
    if (scriptField) {
        scriptField.addEventListener('change', () => showSelectedScriptMetadata());
    }

    if (editor.root) {
        editor.root.querySelectorAll('.pm-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                setScriptMode(btn.dataset.scriptMode);
            });
        });
    }

    const fileInput = editor.$('newScriptFile');
    if (fileInput) {
        fileInput.addEventListener('change', async event => {
            const file = event.target.files?.[0];
            if (!file) return;

            // Syntax-Bug behoben: Dateigrößen-Prüfung auf 100 KB (100 * 1024 Bytes)
            if (!file.name.toLowerCase().endsWith('.py') || file.size > CONFIG.limits.scriptMaxBytes) {
                editor.showMessage?.('Bitte eine .py-Datei bis maximal 100 KB wählen.');
                event.target.value = '';
                return;
            }

            try {
                const code = await file.text();

                const codeField = editor.$('newScriptCode');
                if (codeField) codeField.value = code;

                const nameField = editor.$('newScriptName');
                if (nameField) nameField.value = file.name;

                editor.showMessage?.('Python-Datei in den Editor geladen.');
            } catch (error) {
                editor.showMessage?.('Datei konnte nicht gelesen werden.');
            }
        });
    }

    setScriptMode(editor.scriptMode || 'existing');
}

/**
 * Validiert die Eingaben aus dem Formular für eigene Skripte, speichert das
 * Skript in der Liste der eigenen Skripte und aktiviert es im aktuellen Schritt.
 *
 * @param {object} activeScript - Aktiver Skript-Konfigurationszustand, der aktualisiert wird.
 */
export function submitNewScript(activeScript) {
    const nameField = editor.$('newScriptName');
    const codeField = editor.$('newScriptCode');
    const descField = editor.$('newScriptDescription');
    const paramField = editor.$('newScriptParameter');

    const name = nameField ? nameField.value.trim() : '';
    const code = codeField ? codeField.value : '';

    // Dateinamen gegen das erlaubte Muster (z. B. .py-Endung) prüfen
    if (!CONFIG.patterns.scriptName.test(name)) {
        editor.showMessage?.('Bitte einen gültigen Dateinamen wie mein_skript.py eingeben.');
        return;
    }

    // Leeren Code bzw. reine Leerzeichen/Zeilenumbrüche ablehnen
    if (!code.trim()) {
        editor.showMessage?.('Bitte Python-Code eingeben oder eine .py-Datei importieren.');
        return;
    }

    // UTF-8-Bytegröße messen, da Zeichen wie Umlaute mehr als 1 Byte belegen können
    if (new TextEncoder().encode(code).byteLength > CONFIG.limits.scriptMaxBytes) {
        editor.showMessage?.('Der Python-Code darf maximal 100 KB groß sein.');
        return;
    }

    // Konflikte mit vordefinierten Skripten verhindern, damit Namen eindeutig bleiben
    const predefinedScripts = editor.predefinedScripts || [];
    if (predefinedScripts.some(script => script.name === name)) {
        editor.showMessage?.('Dieser Skriptname ist bereits vergeben. Bitte einen anderen Namen wählen.');
        return;
    }

    const custom = {
        name,
        code,
        description: descField ? descField.value.trim() : '',
        parameter: paramField ? paramField.value.trim() : ''
    };

    // Bestehendes eigenes Skript mit gleichem Namen überschreiben, sonst anhängen
    editor.ownScripts ||= [];
    const existingIndex = editor.ownScripts.findIndex(script => script.name === name);

    if (existingIndex >= 0) {
        editor.ownScripts[existingIndex] = custom;
    } else {
        editor.ownScripts.push(custom);
    }

    // Aktiven Schritt auf das neue Skript umstellen und ggf. alte Job-ID verwerfen
    activeScript.script = name;
    activeScript.jobId = null;
    activeScript.scriptType = 'custom';
    activeScript.description = custom.description;
    activeScript.parameter = custom.parameter;

    // Zur Auswahl bestehender Skripte wechseln und betroffene UI-Bereiche neu zeichnen
    editor.scriptMode = 'existing';

    editor.renderFlow?.();
    editor.renderDetails?.();
    editor.renderPipelineActionForm();

    editor.showMessage?.(`Eigenes Skript „${name}“ wurde zur Skriptliste hinzugefügt.`);
}

/**
 * Übernimmt die ausgewählten Werte eines bestehenden Skripts aus den Formularfeldern
 * in den aktiven Skript-Zustand und ermittelt den Skripttyp (`custom` oder `predefined`).
 *
 * @param {object} activeScript - Aktiver Skript-Konfigurationszustand, der aktualisiert wird.
 */
export function submitExistingScript(activeScript) {
    const scriptField = editor.$('fieldScript');
    const descField = editor.$('fieldDescription');
    const paramField = editor.$('fieldParameter');

    // Gewähltes Skript übernehmen und ggf. eine alte Job-ID verwerfen
    activeScript.script = scriptField ? scriptField.value : '';
    activeScript.jobId = null;

    // Prüfen, ob das Skript aus den eigenen Skripten stammt, sonst als vordefiniert einstufen
    const ownScripts = editor.ownScripts || [];
    activeScript.scriptType = ownScripts.some(
        script => script.name === activeScript.script
    ) ? 'custom' : CONFIG.defaults.scriptType;

    activeScript.description = descField ? descField.value : '';
    activeScript.parameter = paramField ? paramField.value : '';
}