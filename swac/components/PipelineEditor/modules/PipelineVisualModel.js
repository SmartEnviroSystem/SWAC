import { CONFIG } from '../config/PipelineConfig.js';
import {GRAPH_CONFIG} from "../config/PipelineGraphConfig.js";

let editor = null;

export function initPipelineVisualModel(editorN) {
    editor = editorN;
}


/**
 * Lädt die Konva-Bibliothek dynamisch, falls sie noch nicht verfügbar ist.
 * Verwendet einen gemeinsamen Ladeprozess, um parallele Ladevorgänge zu vermeiden.
 * Behandelt erfolgreiche Ladevorgänge und mögliche Ladefehler.
 *
 * @returns {Promise<Object>} Die geladene Konva-Bibliothek.
 * @throws {Error} Wenn Konva nicht geladen werden kann oder nicht verfügbar ist.
 */
export async function loadKonva() {
    if (window.Konva) return window.Konva;

    return window.__konvaLoading ||= new Promise((resolve, reject) => {
        const konvaUrl = CONFIG.libs.konva;
        const script = document.createElement('script');

        script.src = konvaUrl;
        script.async = true;

        script.onload = () => {
            if (window.Konva) {
                console.log('Konva erfolgreich geladen:', window.Konva.version);
                resolve(window.Konva);
            } else {
                window.__konvaLoading = null;
                reject(new Error('Konva geladen, aber window.Konva fehlt.'));
            }
        };

        script.onerror = () => {
            window.__konvaLoading = null;
            reject(new Error('Konva konnte nicht geladen werden: ' + konvaUrl));
        };

        document.head.appendChild(script);
    });
}


/**
 * Lädt die VisualModel-Klasse dynamisch über einen Modulimport.
 * Unterstützt Default- und benannte Exporte und speichert die
 * geladene Klasse für spätere Aufrufe im globalen Cache.
 *
 * @returns {Promise<Function>} Die geladene VisualModel-Klasse.
 * @throws {Error} Wenn das Modul nicht geladen werden kann oder
 * keinen gültigen Klassenexport enthält.
 */
export async function loadVisualModelClass() {
    // Bereits geladene Klasse direkt zurückgeben (Caching)
    if (window.__visualModelClass) return window.__visualModelClass;

    const url = CONFIG.libs.visualmodel;
    console.log('Lade VisualModel:', url);

    try {
        const module = await import(url);
        const VisualModelClass = module.default || module.VisualModel;

        if (typeof VisualModelClass !== 'function') {
            throw new Error('VisualModel enthält keinen gültigen Klassenexport.');
        }

        console.log('VisualModel erfolgreich geladen.');
        // Klasse im globalen Cache speichern und zurückgeben
        return (window.__visualModelClass = VisualModelClass);
    } catch (error) {
        console.error('Fehler beim Laden von VisualModel:', error);
        throw error;
    }
}

/**
 * Initialisiert die VisualModel-Komponente für die grafische Darstellung
 * der Pipeline.
 * Lädt zunächst Konva und die VisualModel-Klasse, erzeugt und konfiguriert
 * eine VisualModel-Instanz und bindet die Klickereignisse der Pipeline-Knoten.
 * Speichert die initialisierte Instanz und zeichnet anschließend den Pipeline-Baum.
 * Behandelt mögliche Initialisierungsfehler und zeigt diese in der Oberfläche an.
 *
 * @returns {Promise<void>}
 */
export async function initializeVisualModel() {
    const messageEl = editor.$('visualModelMessage');

    try {
        await editor.loadKonva();
        const VisualModel = await loadVisualModelClass();

        const instance = new VisualModel({
            showMenue: false,
            showScenegraph: false,
            plugins: new Map(),
            allowZoom: false,
            stageWidth: GRAPH_CONFIG.minWidth,
            stageHeight: editor.graphHeight || 400, // Fallback, falls graphHeight nicht definiert
            autosave: false
        });

        instance.requestor = editor.$('visualModelHost');

        const general = instance.options.attributeDefaults.get('VisualmodelGeneral');

        instance.options.attributeDefaults.set(editor.graphSource, {
            ...general,
            dragmode: 'none',
            onClick: event => {
                const set = event.target?.attrs?.swac_set;
                if (set?.pmTreeId && set?.pmStep) {
                    editor.activateTree(set.pmTreeId, set.pmStep);
                }
            }
        });

        await instance.init();

        editor.visualModel = instance;
        if (messageEl) messageEl.hidden = true;

        editor.renderVisualTree();
    } catch (error) {
        console.error('PipelineEditor: VisualModel-Initialisierung fehlgeschlagen:', error);

        if (messageEl) {
            messageEl.textContent = `VisualModel konnte nicht geladen werden: ${error.message}. Die Bausteine unten bleiben bedienbar. Prüfe F12 → Console.`;
            messageEl.hidden = false;
        }
    }
}