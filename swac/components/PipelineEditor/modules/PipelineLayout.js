import { t } from './PipelineI18n.js';
import { GRAPH_CONFIG } from "../config/PipelineGraphConfig.js";

let editor = null;

export function initPipelineLayout(editorN) {
    editor = editorN;
}

/**
 * Ermittelt die DOM-Elemente für die Vollbild-/Erweiterungsansicht des
 * Pipeline-Editors und registriert die Event-Listener zum Umschalten und Schließen.
 */
export function setupEditorExpansion() {
    // Relevante DOM-Referenzen am Editor-Objekt ablegen
    editor.expandButton = editor.$('vmExpand');
    editor.expandLabel = editor.$('vmExpandLabel');
    editor.editorCard = editor.root.querySelector(
        '.pm-card[data-pm-editor]'
    );

    // Ohne Button oder Editor-Karte können keine Listener registriert werden
    const { expandButton, editorCard } = editor;
    if (!expandButton || !editorCard) return;

    // Erweiterungszustand beim Klick auf den Toggle-Button invertieren
    expandButton.addEventListener('click', () => {
        const expanded = editorCard.classList.contains('pm-editor-expanded');
        setEditorExpanded(!expanded);
    });

    // Escape schließt die erweiterte Ansicht nur, wenn sie aktuell geöffnet ist
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape'
            && editorCard.classList.contains('pm-editor-expanded')) {
            setEditorExpanded(false);
        }
    });
}

/**
 * Dieser Code gehört zur Initialisierung der Benutzeroberfläche.
 * Er verbindet die drei Zoom-Schaltflächen mit den entsprechenden Funktionen.
 * Dadurch kann der Benutzer die grafische Pipeline-Ansicht vergrößern,
 * verkleinern oder auf die ursprüngliche Ansicht zurücksetzen.
 */
export function setupZoomControls() {
    editor.$('vmZoomIn')?.addEventListener('click', () => changeZoom(0.15));
    editor.$('vmZoomOut')?.addEventListener('click', () => changeZoom(-0.15));

    editor.$('vmReset')?.addEventListener('click', () => {
        if (!editor.visualModel) return;

        editor.visualModel.resetZoom();

        const label = editor.$('vmZoomLabel');
        if (label) label.textContent = '100 %';

        const viewport = editor.$('visualViewport');
        if (viewport) {
            viewport.scrollTop = 0;
            viewport.scrollLeft = 0;
        }
    });
}

/**
 * Vergrößert oder verkleinert den Pipeline-Editor.
 * Passt die CSS-Klassen und die Beschriftungen der Erweiterungsschaltfläche
 * entsprechend dem aktuellen Zustand an.
 * Aktualisiert die Accessibility-Attribute für Screenreader.
 * Zeichnet die VisualModel-Ansicht nach der Größenänderung neu.
 *
 * @param {boolean} expanded - Gibt an, ob der Editor vergrößert dargestellt werden soll.
 */
export function setEditorExpanded(expanded) {
    if (!editor.editorCard || !editor.expandButton) return;

    editor.editorCard.classList.toggle('pm-editor-expanded', expanded);
    document.body.classList.toggle('pm-editor-open', expanded);

    editor.expandButton.setAttribute(
        'aria-pressed',
        String(expanded)
    );

    editor.expandButton.setAttribute(
        'aria-label',
        expanded ? t('ui_collapse_editor') : t('ui_expand_editor')
    );

    editor.expandButton.title = expanded
        ? t('ui_collapse_editor')
        : t('ui_expand_editor');

    if (editor.expandLabel) {
        editor.expandLabel.textContent = expanded
            ? t('ui_collapse_view')
            : t('btn_expand_view');
    }

    // VisualModel nach Größenänderung neu zeichnen.
    requestAnimationFrame(() => {
        if (editor.visualModel) {
            editor.renderVisualTree();
        }
    });
}


/**
 * Scrollt den sichtbaren Bereich des Graph-Viewports weich zum Knoten an der
 * angegebenen Position (sofern keine reduzierte Bewegung bevorzugt wird).
 *
 * @param {number} position - Nullbasierter Index des Ziel-Knotens in der Spur.
 */
export function scrollToStepNode(position) {
    const viewport = this.$('visualViewport');
    if (!viewport) return;

    // Vertikale Basisposition des Knotens aus den Layout-Vorgaben berechnen
    const { baseY, interval } = GRAPH_CONFIG;
    const y = baseY + interval * position;

    // 120 px Puffer nach oben lassen, damit der Knoten nicht direkt am oberen Rand klebt
    viewport.scrollTo({
        top: Math.max(0, y - 120),
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
}

/**
 * Verändert die Zoomstufe der grafischen Pipeline-Ansicht.
 * Begrenzt den Zoom auf einen Bereich von 50 % bis 160 %
 * und aktualisiert anschließend die Zoomanzeige.
 *
 * @param {number} delta - Veränderung des Zoomfaktors.
 *                         Positive Werte vergrößern, negative verkleinern.
 */
function changeZoom(delta) {
    if (!editor.visualModel) return;

    const current = editor.visualModel.stage.scaleX();
    const next = Math.max(
        0.5,
        Math.min(1.6, Math.round((current + delta) * 100) / 100)
    );

    editor.visualModel.zoom(next);

    const label = editor.$('vmZoomLabel');
    if (label) label.textContent = `${Math.round(next * 100)} %`;
}