import { CONFIG } from '../config/PipelineConfig.js';


let editor = null;

export function initPipelineTreeManager(editorN) {
    editor = editorN;
}

/**
 * Aktiviert einen Pipeline-Baum anhand seiner ID.
 * Übernimmt dessen Daten und Entwurfsstatus, bestimmt den Skriptmodus
 * und wählt den gewünschten oder standardmäßigen Bearbeitungsschritt aus.
 * Scrollt anschließend zur Position des ausgewählten Baums in der visuellen Ansicht.
 *
 * @param {number} id - ID des zu aktivierenden Pipeline-Baums.
 * @param {string} [step] - Optionaler Bearbeitungsschritt.
 */
export function activateTree(id, step, stepIndex = null) {
    const trees = editor.pipelineTrees || [];
    const tree = trees.find(item => item.id === id);
    if (!tree) return;

    editor.activeTreeId = tree.id;
    editor.pipeline = tree.data;
    editor.newDraft = tree.isDraft;
    editor.syncVisualPersistenceUi();
    editor.currentFilterIndex = 0;
    editor.currentScriptIndex = 0;
    editor.scriptMode = editor.pipeline?.scriptType === 'job' ? 'job' : 'existing';

    // Klassenkontext: editor.selectStep aufrufen
    if (typeof editor.selectStep === 'function') {
        editor.selectStep(step || (tree.isDraft ? 'source' : 'script'), stepIndex);
    }

    // Viewport-Scrollen korrigieren und absichern
    const index = trees.findIndex(item => item.id === id);
    const viewport = editor.$('visualViewport');

    if (viewport && index >= 0) {
        // Multiplikation mit der Spaltenbreite (Fallback auf 85px, falls graphColumn nicht existiert)
        const columnWidth = editor.graphColumn || 85;
        viewport.scrollLeft = Math.max(0, index * columnWidth);
    }
}

/**
* Registriert den Klick-Handler zum Erstellen eines neuen Pipeline-Baums.
* Erzeugt eine neue Pipeline mit eindeutiger ID und initialisiert
* alle Pipeline-Schritte mit ihren Standardwerten.
* Fügt den neuen Baum der Pipeline-Liste hinzu, aktiviert ihn
* und wechselt zum ersten Bearbeitungsschritt.
* Der neue Pipeline-Baum wird zunächst nur lokal im Browser angelegt.
*/
export function setupCreateTreeButton(){
    const newPipelineBtn = editor.$('newPipeline');
    if (newPipelineBtn) {
        newPipelineBtn.addEventListener('click', () => {
            editor.nextTreeId ??= 1;

            const id = editor.nextTreeId++;

            const tree = {
                id,
                name: `Pipeline ${id}`,
                data: {
                    source: '',
                    period: CONFIG.defaults.period,
                    filter: structuredClone(CONFIG.defaults.filter),
                    script: '',
                    scriptType: CONFIG.defaults.scriptType,
                    jobId: null,
                    description: '',
                    parameter: '',
                    target: '',
                    targetConfig: structuredClone(CONFIG.defaults.targetConfig),
                    consolidation: typeof editor.blankConsolidation === 'function'
                        ? editor.blankConsolidation()
                        : {},
                    extraFilters: [],
                    extraScripts: []
                },
                isDraft: true
            };

            editor.pipelineTrees ||= [];
            editor.pipelineTrees.push(tree);

            activateTree?.(id, 'source');
            editor.showMessage?.(`Neuer Pipeline-Baum ${id} angelegt (nur lokal im Browser).`);
        });
    }
}

/**
 * Erstellt die Liste aller vorhandenen Pipeline-Bäume in der Seitenleiste.
 * Zeigt für jeden Baum den Namen, den Entwurfsstatus und die Baum-ID an.
 * Markiert den aktiven Baum und ermöglicht durch Klick den Wechsel
 * zu einem anderen Pipeline-Baum. Neben jedem Baum gibt es einen Löschen-Button.
 */
export function renderTreeList() {
    const container = editor.$('pipelineTreeList');
    if (!container) return;

    container.replaceChildren();

    const trees = editor.pipelineTrees || [];
    for (const tree of trees) {
        const div = document.createElement('div');
        div.className = 'pm-tree-row';

        // Baum-Button (Name + Status)
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pm-sidebar-btn pm-tree-entry';
        button.setAttribute('aria-current', String(tree.id === editor.activeTreeId));

        const title = document.createElement('strong');
        title.textContent = tree.name;

        const status = document.createElement('span');
        status.className = 'pm-tree-status';
        status.textContent = `${tree.storedVisualId ? 'DB ' + tree.storedVisualId + ' · ' : ''}${tree.isDraft ? 'Entwurf · ' : ''}${5 + (tree.data?.extraFilters?.length || 0) + (tree.data?.extraScripts?.length || 0)} Schritte · Baum ${tree.id}`;

        button.append(title, status);

        // Aktionszeile
        const actions = document.createElement('div');
        actions.className = 'pm-tree-actions';

        const btnRun = document.createElement('button');
        btnRun.type = 'button';
        btnRun.className = 'pm-sidebar-btn pm-tree-entry-run';

        const runStatus = editor.runResults?.[tree.id] ?? 'idle';
        const runLabels = {
            idle:    `${CONFIG.labels.run.idle}`,
            running: `${CONFIG.labels.run.running}`,
            success: `${CONFIG.labels.run.success}`,
            error:   `${CONFIG.labels.run.error}`
        };
        btnRun.textContent = runLabels[runStatus];
        btnRun.classList.add(`pm-run-${runStatus}`);
        btnRun.disabled = runStatus === 'running';

        const btnDelete = document.createElement('button');
        btnDelete.type = 'button';
        btnDelete.className = 'pm-sidebar-btn pm-tree-entry-danger';
        btnDelete.textContent = '×';
        btnDelete.title = 'Pipeline löschen';
        btnDelete.setAttribute('aria-label', `Baum ${tree.name} löschen`);

        actions.append(btnRun, btnDelete);
        div.append(button, actions);

        // Normaler Klick
        btnRun.addEventListener('click', async () => {
            btnRun.disabled = true;
            try {
                await runTree(tree.id);
            } finally {
                btnRun.disabled = false;
            }
        });

        button.addEventListener('click', (e) => {
            if (e.detail > 1) return; // zweiter Klick eines Doppelklicks
            activateTree(tree.id);
        });

        // Löschen
        btnDelete.addEventListener('click', () => {
            deleteTree(tree.id);
        });

        // Doppelklick: umbenennen
        button.addEventListener('dblclick', () => {
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'pm-tree-rename';
            input.value = tree.name;

            button.replaceWith(input);
            input.focus();
            input.select();

            let abgebrochen = false;

            const fertig = () => {
                const neuerName = input.value.trim();
                if (!abgebrochen && neuerName && neuerName !== tree.name) {
                    tree.name = neuerName;
                    title.textContent = neuerName;
                }
                input.replaceWith(button);
            };

            input.addEventListener('blur', fertig, {once: true});

            input.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key === 'Enter') input.blur();
                if (e.key === 'Escape') {
                    abgebrochen = true;
                    input.blur();
                }
            });
        });

        container.appendChild(div);
    }
}


/**
 * Löscht eine Pipeline-Struktur nach Sicherheitsabfrage aus dem Editor und
 * aktualisiert bei Bedarf den aktiven Baum sowie die Graph-Ansicht.
 *
 * @param {string|number} treeId - ID der zu löschenden Pipeline.
 */
function deleteTree(treeId) {
    // Gesuchte Pipeline ermitteln; bei unbekannter ID direkt abbrechen
    const index = editor.pipelineTrees.findIndex((tree) => tree.id === treeId);
    if (index === -1) return;

    // Nutzerbestätigung einholen, bevor der Eintrag unwiderruflich entfernt wird
    const tree = editor.pipelineTrees[index];
    if (!confirm(`Pipeline "${tree.name}" wirklich löschen?`)) return;

    editor.pipelineTrees.splice(index, 1);

    // War der gelöschte Baum aktiv, den ersten übrigen aktivieren
    if (editor.activeTreeId === treeId) {
        const next = editor.pipelineTrees[0];
        if (next) {
            activateTree(next.id); // rendert die Liste mit
            return;
        }

        // Keine Pipelines mehr vorhanden: aktiven Zustand und Graph leeren
        editor.activeTreeId = null;
        editor.pipeline = null;
    }

    editor.renderFlow();
}

/**
 * Stellt sicher, dass die angegebene Pipeline aktiv geladen ist, und startet
 * anschließend deren Ausführung.
 *
 * @param {string|number} treeId - ID der auszuführenden Pipeline.
 * @returns {Promise<void>} Löst auf, sobald die Pipeline-Ausführung abgeschlossen ist.
 */
async function runTree(treeId) {
    // Existenz der Pipeline prüfen; unbekannte IDs ignorieren
    const tree = editor.pipelineTrees.find((t) => t.id === treeId);
    if (!tree) return;

    // Nur bei Wechsel aktivieren, damit der aktuelle Zustand nicht unnötig neu geladen wird
    if (editor.activeTreeId !== treeId) activateTree(treeId);

    // Asynchrone Pipeline-Ausführung abwarten
    await editor.runPipeline();
}