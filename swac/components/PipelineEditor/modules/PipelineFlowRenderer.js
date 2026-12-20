import { t, periodLabel } from './PipelineI18n.js';
import { CONFIG } from '../config/PipelineConfig.js';
import * as treeManager from './PipelineTreeManager.js';
import {GRAPH_CONFIG} from "../config/PipelineGraphConfig.js";

let editor = null;

export function initPipelineFlowRenderer(editorN) {
    editor = editorN;
}

/**
 * Aktualisiert die Vorschau aller Pipeline-Schritte und markiert den
 * aktuell ausgewählten Baustein.
 * Zeigt die Metadaten des aktiven Pipeline-Baums an und zeichnet
 * anschließend die visuelle Baumansicht.
 * Behandelt mögliche Fehler beim Zeichnen der Baumansicht.
 */
export function renderFlow() {
    const p = editor.pipeline || {};

    // 1. Vorschauen für die einzelnen Schritte aktualisieren
    editor.$('sourcePreview').textContent = p.source || t('form_source_select');

    const filter = editor.getActiveFilterStep() || {};
    const filterState = filter.filter || {column: '', operator: 'gt', value: '', enabled: false};
    const filterCount = 1 + (p.extraFilters || []).length;
    editor.$('filterPreview').textContent = filterState.enabled && !filterState.periodOnly
        ? `${filterCount} Filter · ${periodLabel(filter.period)} · ${filterState.column} ${displayOperator(filterState.operator)} ${filterState.value}`
        : `${filterCount} Filter · ${t('period_label')}: ${periodLabel(filter.period || '')}`;

    const cons = p.consolidation || {};
    editor.$('consolidationPreview').textContent = cons.configured
        ? `${cons.source_a} + ${cons.source_b} · ${displayMode(cons)}`
        : t('node_consolidation_default');

    const activeScript = editor.getActiveScriptStep() || {};
    const scriptCount = 1 + (p.extraScripts || []).length;
    editor.$('scriptPreview').textContent = `${scriptCount} ${scriptCount === 1 ? t('ui_step') : t('steps_label')} · ${activeScript.script || t('form_source_select')}`;

    const targetConfig = p.targetConfig || CONFIG.defaults.targetConfig;
    editor.$('targetPreview').textContent = p.target
        ? `${p.target} · ${targetConfig.format || 'table'} · ${targetConfig.writeMode || CONFIG.defaults.targetConfig.writeMode}`
        : t('ui_enter_a_value');

    // 2. Aktive Nodes / UI-Zustand markieren
    editor.root.querySelectorAll('.pm-node').forEach(node => {
        node.setAttribute('aria-pressed', String(node.dataset.step === editor.currentStep));
    });

    // 3. Baum-Metadaten sicher anzeigen
    const trees = editor.pipelineTrees || [];
    const tree = trees.find(item => item.id === editor.activeTreeId);

    if (tree) {
        editor.$('pipelineLabel').textContent =
            `${tree.name}${tree.isDraft ? t('ui_draft') : ''} · ${trees.length} ${trees.length === 1 ? t('tree_one') : t('tree_plural')}`;
    }

    const currentStepLabel = editor.$('currentStep');
    if (currentStepLabel) {
        currentStepLabel.textContent =
            t('selected_block') + t('node_' + editor.currentStep);
    }


    // Erstellt eine Liste aller vorhandenen Pipeline-Bäume
    treeManager.renderTreeList();


    editor.updateNavRunState();
    // 4. Visuellen Baum mit Fallback/Fehlerbehandlung rendern
    try {
        renderVisualTree();
    } catch (error) {
        console.error('PipelineEditor: Fehler beim Zeichnen des Pipeline-Baums:', error);

        const message = editor.$('visualModelMessage');
        if (message) {
            message.textContent = t('draw_error', error.message);
            message.hidden = false;
        }
    }
}

/**
 * Zeichnet alle vorhandenen Pipeline-Bäume mit Konva in der VisualModel-Ansicht.
 * Erstellt die Pipeline-Bausteine, Verbindungspfeile und Überschriften.
 * Hebt den aktiven Pipeline-Baum und den ausgewählten Bearbeitungsschritt hervor.
 * Ermöglicht die Auswahl von Pipeline-Schritten durch Klick auf die Bausteine.
 * Aktualisiert anschließend die grafische Darstellung.
 */
export function renderVisualTree() {
    if (!editor.visualModel?.stage || !editor.visualModel?.layer || !window.Konva) return;
    const vm = editor.visualModel;
    const K = window.Konva;
    const trees = editor.pipelineTrees || [];
    const columnWidth = editor.graphColumn || GRAPH_CONFIG.column;
    const { nodeWidth, nodeHeight, interval, baseY, colors} = GRAPH_CONFIG;
    const longest = Math.max(5, ...trees.map(tree =>
        5 + (tree.data?.extraFilters?.length || 0) + (tree.data?.extraScripts?.length || 0)
    ));
    const height = Math.max(GRAPH_CONFIG.height, baseY + interval * (longest - 1) + nodeHeight + 40);
    const canvasWidth = Math.max(GRAPH_CONFIG.minWidth, trees.length * columnWidth + 70);
    vm.requestor.style.width = `${canvasWidth}px`;
    vm.requestor.style.height = `${height}px`;
    vm.stage.width(canvasWidth);
    vm.stage.height(height);

    // NEU: alte Animation stoppen und Liste der laufenden Knoten leeren
    editor.pulseAnim?.stop();
    editor.pulseAnim = null;
    const runningRects = [];

    vm.layer.destroyChildren();

    const arrow = (ax, ay, bx, by) => vm.layer.add(new K.Arrow({
        points: [ax, ay, bx, by], stroke: '#91a4b9', fill: '#91a4b9',
        strokeWidth: 2, pointerLength: 8, pointerWidth: 8, listening: false
    }));
    const node = (tree, x, y, step, index, title, subtitle) => {
        const selectedIndex = step === 'filter' ? editor.currentFilterIndex
            : step === 'script' ? editor.currentScriptIndex : 0;
        const selected = tree.id === editor.activeTreeId && editor.currentStep === step && selectedIndex === index;

        // NEU: Laufzustand dieses Knotens
        const state = editor.getStepState(tree.id, step, index);
        const stateStroke = {running: '#207bb9', done: '#0eaa82', error: '#c0283a'}[state];
        const stateFill = {running: '#eaf4ff', done: '#f0fbf7', error: '#fdecee'}[state];

        const group = new K.Group({x, y, listening: true});

        // GEÄNDERT: Rechteck mit Zustandsfarben
        const rect = new K.Rect({
            x: 0, y: 0, width: nodeWidth, height: nodeHeight,
            fill: stateFill ?? (selected ? '#e6f3ff' : '#ffffff'),
            stroke: stateStroke ?? (selected ? '#1769aa' : colors[step]),
            strokeWidth: state ? 3 : (selected ? 2.8 : 1.5),
            cornerRadius: 9,
            shadowColor: state === 'error' ? '#c0283a' : '#304960',
            shadowBlur: state === 'error' ? 10 : 3,
            shadowOpacity: state === 'error' ? 0.35 : 0.09
        });
        group.add(rect);
        if (state === 'running') runningRects.push(rect);

        group.add(new K.Text({
            x: 10, y: 11, width: nodeWidth - 20, height: 20,
            text: title, fontSize: 13, fontStyle: 'bold',
            fill: '#203854', listening: false
        }));

        // GEÄNDERT: Bei Fehler steht die Fehlermeldung im Untertitel
        group.add(new K.Text({
            x: 10, y: 35, width: nodeWidth - 20, height: 24,
            text: state === 'error'
                ? (editor.runState?.errorMessage || t('ui_error'))
                : String(subtitle || ''),
            fontSize: 10.5,
            fill: state === 'error' ? '#9b1c2c' : '#697d91',
            wrap: 'none', ellipsis: true, listening: false
        }));

        // NEU: Fehler-Etikett oben rechts
        if (state === 'error') {
            group.add(new K.Text({
                x: nodeWidth - 62, y: 11, width: 52,
                text: t('ui_error_detail'), fontSize: 11, fontStyle: 'bold',
                fill: '#c0283a', align: 'right', listening: false
            }));
        }

        group.on('mouseenter', () => {
            vm.stage.draggable(false);
            vm.stage.container().style.cursor = 'pointer';
        });
        group.on('mouseleave', () => {
            vm.stage.draggable(true);
            vm.stage.container().style.cursor = 'grab';
        });
        group.on('click tap', event => {
            event.cancelBubble = true;
            editor.activateTree(tree.id, step, index);
        });
        vm.layer.add(group);
    };

    trees.forEach((tree, treeIndex) => {
        const p = tree.data || {};
        const base = treeIndex * columnWidth + 34;
        const centralX = base + 91;
        const leftX = base;
        const rightX = base + 183;
        const center = x => x + nodeWidth / 2;
        const con = p.consolidation || {};
        const hasB = Boolean(con.source_b);
        const filterSteps = editor.getFilterSteps(p);
        const scriptSteps = editor.getScriptSteps(p);
        const consY = baseY + interval;

        vm.layer.add(new K.Text({
            x: base, y: 28, width: nodeWidth * 2 + 12,
            text: `${tree.name}${tree.isDraft ? t('ui_draft') : ''}`,
            fill: tree.id === editor.activeTreeId ? '#1769aa' : '#465d75',
            fontStyle: 'bold', fontSize: 16, listening: false
        }));
        node(tree, hasB ? leftX : centralX, baseY, 'source', 0,
            hasB ? t('source_a') : t('node_source'), p.source || t('no_table_selected'));
        arrow(center(hasB ? leftX : centralX), baseY + nodeHeight, center(centralX), consY);
        if (hasB) {
            node(tree, rightX, baseY, 'consolidation', 0, t('source_b'), con.source_b);
            arrow(center(rightX), baseY + nodeHeight, center(centralX), consY);
        }
        const seconds = con.method === 'windows' ? con.cluster_seconds : con.tolerance_seconds;
        node(tree, centralX, consY, 'consolidation', 0, t('node_consolidation'),
            con.configured ? `${displayMode(con)} · ${seconds} ${Number(seconds) === 1 ? t('ui_second') : t('ui_seconds')}` : t('node_consolidation_default'));

        let priorY = consY;
        let position = 2;
        filterSteps.forEach((item, i) => {
            const y = baseY + interval * position++;
            arrow(center(centralX), priorY + nodeHeight, center(centralX), y);
            const detail = con.configured && !item.filter?.enabled ? t('ui_no_filter_condition')
                : item.filter?.enabled && !item.filter.periodOnly
                ? `${periodLabel(item.period)} · ${item.filter.column} ${displayOperator(item.filter.operator)} ${item.filter.value}`
                : `${t('period_label')}: ${periodLabel(item.period || CONFIG.defaults.period)}`;
            const join = con.configured && i > 0 ? (p.filterMode === 'or' ? ' ∨ ' : ' ∧ ') : '';
            node(tree, centralX, y, 'filter', i, `${join}Filter ${i + 1}`, detail);
            priorY = y;
        });
        scriptSteps.forEach((item, i) => {
            const y = baseY + interval * position++;
            arrow(center(centralX), priorY + nodeHeight, center(centralX), y);
            node(tree, centralX, y, 'script', i, `${t('node_script')} ${i + 1}`,
                item.scriptType === 'job' ? `Job: ${item.script || t('ui_please_select')}`
                    : item.script ? t('ui_script_configured') : t('form_source_select'));
            priorY = y;
        });
        const targetY = baseY + interval * position;
        arrow(center(centralX), priorY + nodeHeight, center(centralX), targetY);
        node(tree, centralX, targetY, 'target', 0, t('node_target'), p.target || t('no_target_selected'));
    });
    vm.stage.draggable(true);

    // NEU: Pulsieren des aktuell laufenden Knotens
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (runningRects.length && !reduceMotion) {
        editor.pulseAnim = new K.Animation((frame) => {
            const t = (Math.sin(frame.time / 200) + 1) / 2;
            runningRects.forEach((r) => {
                r.shadowColor('#207bb9');
                r.shadowBlur(4 + t * 14);
                r.shadowOpacity(0.3 + t * 0.4);
            });
        }, vm.layer);
        editor.pulseAnim.start();
    }

    vm.layer.batchDraw();
}
function displayMode(config) {
    if (config.method === 'windows') return t('con_windows');
    const mode = config.matching_mode;
    return ({
        intersection: t('ui_intersection'),
        union: t('ui_union')
    })[mode] ?? mode;
}

function displayOperator(op) {
    return ({
        gt: '>',
        gte: '≥',
        lt: '<',
        lte: '≤',
        eq: '=',
        neq: '≠'
    })[op] ?? op;
}