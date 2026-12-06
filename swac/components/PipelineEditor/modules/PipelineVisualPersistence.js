import {buildVisualDefinition, persistVisualRecord, readVisualDefinition} from "../storage/PipelineVisualStorage.js";
import {getStoredPipeline} from "../backend/PipelineStorageClient.js";

let editor = null;

export function initPipelineVisualPersistence(editorN) {
    editor = editorN;
}

/**
 * Registriert die Event-Listener für das Speichern (`POST`), Aktualisieren (`PUT`)
 * und Umbenennen von VisualModel-Bäumen und initialisiert den UI-Zustand.
 */
export function setupVisualPersistence() {
    // Neuen VisualModel-Entwurf in der Datenbank anlegen
    editor.$('visualDbCreate')?.addEventListener('click', () => void persistVisualTree('POST'));

    // Bestehenden VisualModel-Entwurf in der Datenbank aktualisieren
    editor.$('visualDbUpdate')?.addEventListener('click', () => void persistVisualTree('PUT'));

    // Baumname nur bei nicht-leerer Eingabe übernehmen und Graph neu zeichnen
    editor.$('visualDbName')?.addEventListener('change', event => {
        const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);
        if (tree && event.target.value.trim()) {
            tree.name = event.target.value.trim();
            editor.renderFlow();
        }
    });

    // Initialen Button- und Statuszustand passend zum aktiven Baum setzen
    syncVisualPersistenceUi();
}


/**
 * Synchronisiert Namensfeld, Update-Button und Statusanzeige der visuellen
 * Persistenz-UI mit dem aktuell aktiven Pipeline-Baum und dem laufenden
 * Speicher-/Ladezustand.
 */
export function syncVisualPersistenceUi() {
    const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);

    // Namen nur überschreiben, wenn ein aktiver Baum gefunden wurde
    const name = editor.$('visualDbName');
    if (name && tree) name.value = tree.name;

    // Aktualisieren ist nur möglich, wenn bereits ein DB-Datensatz existiert und gerade keine Aktion läuft
    const update = editor.$('visualDbUpdate');
    if (update) update.disabled = !tree?.storedVisualId || editor.visualPersistenceBusy;

    // Status zwischen bestehendem DB-Entwurf und rein lokalem Baum unterscheiden
    const status = editor.$('visualDbStatus');
    if (status) status.textContent = tree?.storedVisualId
        ? `VisualModel-Entwurf: Datenbank-ID ${tree.storedVisualId} · nicht ausführbar.`
        : 'Lokaler VisualModel-Baum · noch nicht in PostgreSQL gespeichert.';
}


/**
 * Speichert (`POST`) oder aktualisiert (`PUT`) den aktuell aktiven VisualModel-Baum
 * nach Nutzerbestätigung als nicht ausführbaren Entwurf in SmartData/PostgreSQL,
 * synchronisiert den lokalen Baumzustand und aktualisiert die zugehörigen UI-Ansichten.
 *
 * @param {'POST'|'PUT'} method - HTTP-Speichermethode (`POST` für Neuanlage, `PUT` für Update).
 * @returns {Promise<void>} Löst auf, sobald der Speichervorgang und das UI-Update abgeschlossen sind.
 */
export async function persistVisualTree(method) {
    // Parallele Speichervorgänge blockieren
    if (editor.visualPersistenceBusy) return;

    const status = editor.$('visualDbStatus');
    const tree = (editor.pipelineTrees || []).find(t => t.id === editor.activeTreeId);

    try {
        if (!tree) throw new Error('Kein VisualModel-Baum ausgewählt.');

        const name = editor.$('visualDbName')?.value?.trim() || '';
        const definition = buildVisualDefinition(tree, editor.ownScripts || []);

        // Ein Update setzt einen bereits in der Datenbank angelegten Entwurf voraus
        if (method === 'PUT' && !tree.storedVisualId) {
            throw new Error('Dieser Baum wurde noch nicht gespeichert. Bitte zuerst POST verwenden.');
        }

        const verb = method === 'PUT' ? `VisualModel-Datenbank-ID ${tree.storedVisualId} aktualisieren?`
            : 'VisualModel-Entwurf neu in PostgreSQL speichern?';

        // Extra-Hinweis einblenden, falls eigene Skripte im Entwurf enthalten sind
        const containsScripts = definition.visualModel.ownScripts.length > 0;
        const warning = containsScripts
            ? '\nEigener Python-Code wird als ENTWURF mitgespeichert (nicht bereitgestellt oder ausgeführt).'
            : '';

        if (!window.confirm(`${verb}\nQuelle/Filter/Konsolidierung/Skript/Ziel werden als NICHT AUSFÜHRBARER Entwurf gespeichert.${warning}\nBitte keine Geheimnisse in den Parametern ablegen.`)) return;

        // Speichersperre aktivieren und beide Aktionsbuttons während des Requests deaktivieren
        editor.visualPersistenceBusy = true;
        for (const id of ['visualDbCreate', 'visualDbUpdate']) {
            const button = editor.$(id);
            if (button) button.disabled = true;
        }

        if (status) status.textContent = 'SWAC-Entwurf wird in SmartData gespeichert und per GET geprüft...';

        // Baseline mitschicken, damit beim Speichern ggf. Konflikte/Änderungen erkannt werden können
        const saved = await persistVisualRecord({
            method, name, definition,
            id: tree.storedVisualId,
            baseline: tree.storedVisualBaseline
        });

        // Lokalen Baum und Baseline mit dem bestätigten Speicherstand abgleichen
        tree.name = saved.name;
        tree.storedVisualId = Number(saved.id);
        tree.storedVisualBaseline = {name: saved.name, definition: saved.definition};
        tree.isDraft = true; // Gespeicherter Entwurf, KEINE ausführbare Pipeline.

        // Graph, Dropdown-Liste und Persistenz-UI auf den aktuellen Stand bringen
        editor.renderFlow();
        await editor.refreshStoredPipelines();
        const select = editor.$('storedPipelineSelect');
        if (select) select.value = String(saved.id);
        syncVisualPersistenceUi();

        if (status) status.textContent = `Erfolgreich per GET geprüft: VisualModel-Entwurf ID ${saved.id}. Kein Job ausgeführt.`;
    } catch (error) {
        if (status) status.textContent = `Speichern fehlgeschlagen: ${error.message}`;
    } finally {
        // Sperre in jedem Fall lösen und Buttons passend zum aktuellen DB-Status setzen
        editor.visualPersistenceBusy = false;
        const button = editor.$('visualDbCreate');
        if (button) button.disabled = false;
        const update = editor.$('visualDbUpdate');
        if (update) update.disabled = !tree?.storedVisualId;
    }
}


/**
 * Lädt einen gespeicherten VisualModel-Entwurf (oder nutzt einen bereits
 * vorab geladenen Datensatz), prüft auf Namenskonflikte bei eigenen Skripten
 * und legt ihn als nicht ausführbaren Baum im Editor an.
 *
 * @param {object|null} [preloaded=null] - Optional bereits geladener Pipeline-Datensatz.
 * @returns {Promise<void>} Löst auf, sobald Laden, Konfliktprüfung und Aktivierung abgeschlossen sind.
 */
export async function loadStoredVisualTree(preloaded = null) {
    const select = editor.$('storedPipelineSelect');
    const status = editor.$('storedPipelineStatus');

    try {
        // Ohne vorab geladenen Datensatz muss eine Auswahl im Dropdown vorliegen
        if (!preloaded && !select?.value) throw new Error('Bitte eine gespeicherte Pipeline auswählen.');

        const record = preloaded || await getStoredPipeline(select.value);
        const parsed = readVisualDefinition(record.definition);

        // Ein lokales eigenes Skript niemals stillschweigend durch abweichenden Code ersetzen
        for (const incoming of parsed.ownScripts) {
            const existing = (editor.ownScripts || []).find(s => s.name === incoming.name);
            if (existing && (existing.name !== incoming.name || existing.code !== incoming.code ||
                String(existing.description || '') !== String(incoming.description || '') ||
                String(existing.parameter || '') !== String(incoming.parameter || ''))) {
                throw new Error(`Eigenes Skript '${incoming.name}' existiert lokal mit anderem Code. Bitte zuerst einen Namenskonflikt lösen.`);
            }
        }

        // Nachfragen, falls derselbe DB-Entwurf bereits als Baum geöffnet ist
        const alreadyOpen = (editor.pipelineTrees || []).find(t => t.storedVisualId === Number(record.id));
        if (alreadyOpen && !window.confirm(`VisualModel ID ${record.id} ist bereits lokal geöffnet. Nochmals als eigenen Baum laden?`)) return;

        // Falls aktiv, zuerst die Backend-Pipeline-Ansicht schließen
        editor.closeBackendPipelineView();

        // Neuen Entwurfsbaum mit Baseline für spätere PUT-Vergleiche aufbauen
        const tree = {
            id: editor.nextTreeId++, name: String(record.name || `VisualModel ${record.id}`),
            data: parsed.data, isDraft: true,
            storedVisualId: Number(record.id),
            storedVisualBaseline: {name: record.name, definition: record.definition}
        };

        // Nur noch nicht vorhandene Skripte übernehmen (identische Duplikate überspringen)
        for (const script of parsed.ownScripts) {
            if (!(editor.ownScripts || []).some(s => s.name === script.name)) editor.ownScripts.push(script);
        }

        editor.pipelineTrees.push(tree);
        editor.activateTree(tree.id, 'source');

        if (status) status.textContent = `SWAC-VisualModel ID ${record.id} geladen: alle fünf Bausteine als Entwurf, nicht ausführbar.`;
    } catch (error) {
        if (status) status.textContent = `VisualModel-Laden fehlgeschlagen: ${error.message}`;
    }
}