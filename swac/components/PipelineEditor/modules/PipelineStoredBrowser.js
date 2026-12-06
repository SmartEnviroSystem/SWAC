import { getStoredPipeline, listStoredPipelines } from "../backend/PipelineStorageClient.js";
import { isVisualDraft } from "../storage/PipelineVisualStorage.js";
import { mountPipelineBackendWorkbench } from "../backend/PipelineBackendWorkbench.js";
import {loadStoredVisualTree} from "./PipelineVisualPersistence.js";

let editor = null;

export function initPipelineStoredBrowser(editorN) {
    editor = editorN;
}

/**
 * Registriert die Click-Handler für den Browser gespeicherter Pipelines
 * (Aktualisieren, Laden in Backend- oder Visual-Ansicht, Anlegen, Anzeigen und Schließen).
 */
export function setupStoredPipelineBrowser() {
    // Liste gespeicherter Pipelines neu laden
    editor.$('storedPipelinesRefresh')?.addEventListener('click', () => {
        void refreshStoredPipelines();
    });

    // Neuen Backend-Pipeline-Eintrag anlegen
    editor.$('storedPipelinesNewBackend')?.addEventListener('click', () => editor.openNewStoredBackendPipeline());

    // Gespeicherte Pipeline in die Backend-Ansicht laden
    editor.$('storedPipelinesLoad')?.addEventListener('click', () => {
        void loadStoredPipelineIntoBackendView();
    });

    // Gespeicherte Pipeline als visuellen Baum laden
    editor.$('storedPipelinesLoadVisual')?.addEventListener('click', () => {
        void loadStoredVisualTree();
    });

    // Backend-Pipeline-Ansicht wieder schließen
    editor.$('backendPipelineClose')?.addEventListener('click', () => {
        closeBackendPipelineView();
    });

    // Details oder Inhalt der gewählten gespeicherten Pipeline anzeigen
    editor.$('storedPipelinesView')?.addEventListener('click', () => {
        void showStoredPipeline();
    });
}


/**
 * Lädt gespeicherte Pipelines aus SmartData neu, befüllt das Auswahlfeld
 * (`<select>`) und stellt nach Möglichkeit die vorherige Auswahl wieder her.
 *
 * @returns {Promise<void>} Löst auf, sobald Ladevorgang und UI-Update abgeschlossen sind.
 */
export async function refreshStoredPipelines() {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    if (!select || !status) return;

    // Aktuelle Auswahl merken und Select während des Ladevorgangs sperren
    const previous = select.value;
    select.disabled = true;
    status.textContent = 'Pipelines werden geladen...';

    try {
        const records = await listStoredPipelines();

        // Bestehende Optionen entfernen und Platzhalter neu aufbauen
        select.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Pipeline auswÃ¤hlen'; // Achtung: Encoding-Fehler („auswählen“)
        select.appendChild(placeholder);

        // Nur Datensätze mit gültiger, positiver Ganzzahl-ID übernehmen
        for (const record of records) {
            const id = Number(record.id);
            if (!Number.isSafeInteger(id) || id <= 0) continue;

            const option = document.createElement('option');
            option.value = String(id);
            option.textContent = `${record.name || 'Pipeline'} (ID ${id})${isVisualDraft(record.definition) ? ' · SWAC-Entwurf' : ''}`;
            select.appendChild(option);
        }

        // Frühere Auswahl nur setzen, wenn die Option weiterhin existiert
        if ([...select.options].some(option => option.value === previous)) select.value = previous;
        status.textContent = `${select.options.length - 1} Pipeline(s) aus SmartData geladen.`;
    } catch (error) {
        status.textContent = `SmartData-Laden fehlgeschlagen: ${error.message}`;
    } finally {
        // Select in jedem Fall wieder freigeben
        select.disabled = false;
    }
}

/**
 * Blendet reguläre Editor-Bereiche vorübergehend aus, macht den Backend-Pipeline-Viewer
 * sichtbar und mountet darin die Workbench zum Bearbeiten eines Backend-Datensatzes.
 *
 * @param {object} record - Geladener Backend-Pipeline-Datensatz inklusive Definition/Metadaten.
 * @throws {Error} Wenn der Viewer oder der übergeordnete Pipeline-Editor-Bereich im DOM fehlt.
 */
export function openBackendRecordEditor(record) {
    const viewer = editor.$('backendPipelineViewer');
    if (!viewer) throw new Error('Backend-Pipeline-Viewer fehlt.');

    const section = viewer.closest('section[aria-label="Pipeline-Editor"]');
    if (!section) throw new Error('Pipeline-Editor-Bereich fehlt.');

    // Vorherige Workbench-Zustände sauber zurücksetzen, bevor neu aufgebaut wird
    closeBackendPipelineView();

    // Geschwisterelemente außer Viewer und Kartenkopf merken und ausblenden,
    // damit deren ursprünglicher display-Wert beim Schließen wiederhergestellt werden kann
    editor.backendViewerHidden = [...section.children]
        .filter(el => el !== viewer && !el.classList.contains('pm-card-head'))
        .map(el => ({element: el, display: el.style.display}));
    for (const item of editor.backendViewerHidden) item.element.style.display = 'none';

    // Einstellungen-Bereich ebenfalls temporär verstecken
    const settings = editor.root.querySelector('section.pm-settings');
    if (settings) {
        editor.backendSettingsHidden = {element: settings, display: settings.style.display};
        settings.style.display = 'none';
    }

    viewer.hidden = false;
    viewer.style.display = 'block';

    try {
        editor.backendWorkbench = mountPipelineBackendWorkbench({
            viewer,
            record,
            actions: editor.pipelineActions || [],
            onClose: () => closeBackendPipelineView(),
            onSaved: async saved => {
                // Liste aktualisieren und gespeicherten Eintrag erneut auswählen
                await refreshStoredPipelines();
                const select = editor.$('storedPipelineSelect');
                if (select) select.value = String(saved.id);
                const status = editor.$('storedPipelineStatus');
                if (status) status.textContent = `Pipeline ${saved.id} in SmartData gespeichert und geprüft.`;
            }
        });
    } catch (error) {
        // Bei Mount-Fehlern ausgeblendete Bereiche wiederherstellen und Fehler weiterreichen
        closeBackendPipelineView();
        throw error;
    }

    viewer.scrollIntoView({behavior: 'auto', block: 'nearest'});
}

/**
 * Baut die Backend-Pipeline-Workbench ab, stellt zuvor ausgeblendete
 * Editor- und Einstellungsbereiche wieder her und versteckt den Viewer.
 */
export function closeBackendPipelineView() {
    // Laufende Workbench sauber abbauen und Referenz lösen (auch idempotent beim erneuten Aufruf)
    editor.backendWorkbench?.destroy?.();
    editor.backendWorkbench = null;

    // Ursprüngliche display-Werte der ausgeblendeten Editor-Elemente wiederherstellen
    for (const item of editor.backendViewerHidden || []) item.element.style.display = item.display;
    editor.backendViewerHidden = [];

    // Einstellungsbereich wieder einblenden, falls er zuvor versteckt wurde
    if (editor.backendSettingsHidden) {
        editor.backendSettingsHidden.element.style.display = editor.backendSettingsHidden.display;
        editor.backendSettingsHidden = null;
    }

    // Viewer selbst komplett ausblenden
    const viewer = editor.$('backendPipelineViewer');
    if (viewer) {
        viewer.hidden = true;
        viewer.style.display = 'none';
    }
}


/**
 * Lädt eine ausgewählte gespeicherte Pipeline, gibt sie formatiert als JSON
 * in der Vorschau aus und klappt den zugehörigen Details-Bereich auf, ohne
 * das VisualModel zu verändern.
 *
 * @returns {Promise<void>} Löst auf, sobald Laden und JSON-Anzeige abgeschlossen sind.
 */
async function showStoredPipeline() {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');
    const preview = editor.$('storedPipelineJson');
    const details = editor.$('storedPipelineJsonDetails');

    // Ohne gewählte Pipeline oder benötigte DOM-Elemente abbrechen
    if (!select?.value || !status || !preview || !details) {
        if (status) status.textContent = 'Bitte zuerst eine Pipeline auswÃ¤hlen.'; // Achtung: Encoding-Fehler („auswählen“)
        return;
    }

    try {
        const record = await getStoredPipeline(select.value);

        // Nur relevante Felder formatiert als JSON darstellen (2 Leerzeichen Einrückung)
        preview.textContent = JSON.stringify({
            id: record.id,
            name: record.name,
            definition: record.definition
        }, null, 2);

        details.open = true;
        status.textContent = `Pipeline ${record.id} geladen (JSON-Ansicht, VisualModel unverÃ¤ndert).`; // Achtung: Encoding-Fehler („unverändert“)
    } catch (error) {
        status.textContent = `Pipeline konnte nicht geladen werden: ${error.message}`;
    }
}

/**
 * Lädt den ausgewählten Pipeline-Datensatz aus dem Speicher und öffnet ihn
 * je nach Format entweder im visuellen Entwurfsbaum oder im Backend-Editor.
 *
 * @returns {Promise<void>} Löst auf, sobald der Ladevorgang und das Öffnen der Ansicht abgeschlossen sind.
 */
async function loadStoredPipelineIntoBackendView() {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');

    // Ohne gewählte Pipeline-ID gar nicht erst einen Request absetzen
    if (!select?.value) {
        if (status) status.textContent = 'Bitte eine gespeicherte Pipeline auswählen.';
        return;
    }

    if (status) status.textContent = 'Backend-Pipeline wird geladen...';

    try {
        const record = await getStoredPipeline(select.value);

        // SWAC-Entwürfe in die visuelle Baumansicht umleiten statt als Backend-Graph zu öffnen
        if (isVisualDraft(record.definition)) {
            await loadStoredVisualTree(record);
            return;
        }

        // Echten Backend-Graph in dessen eigenem Editor öffnen
        openBackendRecordEditor(record);
        if (status) status.textContent = `Pipeline ${record.id} zur Bearbeitung geladen (Backend-Graph).`;
    } catch (error) {
        if (status) status.textContent = `Laden fehlgeschlagen: ${error.message}`;
    }
}