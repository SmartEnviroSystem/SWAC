import View from '../../View.js';
import {
    getPipelineStates,
    getPipelineWriteConflicts,
    startPipelineExecution,
    stopPipelineExecution
} from './backend/PipelineExecutionAdapter.js';
import { listPipelineLogs } from './backend/PipelineStorageClient.js';
import forms from './forms/PipelineForms.js';
import {createPipelineDraft, postPipelineDraft} from './backend/PipelineBackendClient.js';
import { CONFIG } from './config/PipelineConfig.js';
import { GRAPH_CONFIG } from "./config/PipelineGraphConfig.js";
import * as scriptManager from './modules/PipelineScriptManager.js'
import * as treeManager from './modules/PipelineTreeManager.js';
import * as rendererFlow from './modules/PipelineFlowRenderer.js';
import * as dataSources from './modules/PipelineDataSources.js';
import { setupFilterPanel, validateFilterSelection } from './modules/PipelineFilter.js';
import { setupConsolidationPreview } from './modules/PipelineConsolidation.js';
import * as layout from './modules/PipelineLayout.js';
import * as visualModel from './modules/PipelineVisualModel.js';
import * as storedBrowser from './modules/PipelineStoredBrowser.js';
import * as visualPersistence from './modules/PipelineVisualPersistence.js';
import * as actionPane from './modules/PipelineActionPanel.js';

/**
 * PipelineEditor for SmartMonitoring.
 * Frontend-only implementation based on the existing group 4 prototype.
 * Data retrieval, Job execution, persistence and secure Python handling
 * must be implemented through the existing SWAC/SmartData architecture.
 */

export default class PipelineEditor extends View {

    constructor(options = {}) {
        super(options);

        this.name = 'PipelineEditor';
        this.desc.text = 'Visual editor for data-processing pipelines and block configuration.';
        this.desc.developers = 'Web Engineering Gruppe 4 (HSBI)';

        this.desc.templates[0] = {
            name: 'pipelineeditor',
            style: 'pipelineeditor',
            desc: 'Pipeline-Verwaltung, Pipeline-Flow und Bausteinkonfiguration'
        };

        this.desc.reqPerTpl[0] = {
            selc: '.pm-app',
            desc: 'Container of the PipelineEditor UI'
        };

        if (options.showWhenNoData === undefined) {
            this.options.showWhenNoData = true;
        }

        this.forms = forms || {};

        // Klassenvariablen
        // Instanzvariablen: Skriptverwaltung
        this.predefinedScripts = [];
        this.ownScripts = [];

        // Instanzvariablen: Pipeline-Verwaltung
        this.blankConsolidation = null;
        this.example = null;
        this.pipelineTrees = [];

        this.activeTreeId = null;
        this.nextTreeId = null;
        this.pipeline = null;

        // Instanzvariablen: Bearbeitungszustand
        this.currentStep = null;
        this.visualModel = null;
        this.scriptMode = null;

        // Instanzvariablen: Graph-Konfiguration
        this.graphSource = null;
        this.graphHeight = null;
        this.graphColumn = null;

        // Beschriftung
        this.labels = [];

        //Tabellen
        this.availableTables = null;
        this.tablesError = null;
        this.consolidationColumns = {a: null, b: null};
        this.consolidationRequestNumbers = {a: 0, b: 0};

        // Jobs und deren Parameter
        this.availableJobs = null;
        this.jobsError = null;
        this.jobParams = null;
        this.jobParamsError = null;
        this.actionDescriptions = null;
        this.actionDescriptionsError = null;

        // PipelineEditor vergrößern und wieder verkleinern
        this.expandButton = null;
        this.expandLabel = null;
        this.editorCard = null;

        // Wiederholbare Schritte: 0 = erster, bisheriger Filter bzw. Skript.
        this.currentFilterIndex = 0;
        this.currentScriptIndex = 0;
        this.backendSubmitting = false;
        this.visualPersistenceBusy = false;
    }


    async init() {

        // This code checks whether a specific HTML element is present before the PipelineEditor continues processing.
        const root = this.requestor;
        if (!root || !root.querySelector('.pm-app')) {
            throw new Error('PipelineEditor: HTML template was not loaded.');
        }

        this.root = root; // für alle Klassenmethoden root element speichern.
        scriptManager.initPipelineScriptManager(this);
        treeManager.initPipelineTreeManager(this);
        rendererFlow.initPipelineFlowRenderer(this);
        dataSources.initPipelineDataSources(this);
        layout.initPipelineLayout(this);
        visualModel.initPipelineVisualModel(this);
        storedBrowser.initPipelineStoredBrowser(this);
        visualPersistence.initPipelineVisualPersistence(this);
        actionPane.initPipelineActionPane(this);

        this.initializeVariables();
        this.initializeUI();
        await this.loadData();
        this.setupStoredPipelineBrowser();
        this.setupVisualPersistence();
        await this.refreshStoredPipelines();

        // Initiales Rendern von Flow und Details beim Start erzwingen (behebt das Leerbleiben beim Laden)
        this.renderFlow();
        this.selectStep(this.currentStep || 'source');
    }


    initializeVariables() {
        // Vordefinierte Python-Skripte
        this.predefinedScripts = CONFIG.predefinedScripts.map(script => ({...script}));

        // Datenkonsolidierung
        this.blankConsolidation = (source = '') => ({
            source_a: source,
            source_b: '',
            timestamp_column_a: '',
            timestamp_column_b: '',
            matching_mode: CONFIG.defaults.consolidation.matching_mode,
            tolerance_seconds: CONFIG.defaults.consolidation.tolerance_seconds,
            configured: false
        });

        // Beispiel-Pipeline
        this.example = () => ({
            source: 'exampledata_timeseries_1week',
            period: CONFIG.defaults.period,
            filter: structuredClone(CONFIG.defaults.filter),
            script: CONFIG.predefinedScripts[0].name, // normalize_value.py
            scriptType: CONFIG.defaults.scriptType,
            jobId: null,
            description: CONFIG.predefinedScripts[0].description,
            parameter: CONFIG.predefinedScripts[0].parameter,
            target: "ergebnis_tabelle",
            targetConfig: CONFIG.defaults.targetConfig,
            consolidation: this.blankConsolidation(
                'exampledata_timeseries_1week'
            ),
            extraFilters: [],
            extraScripts: []
        });

        // Pipeline-Baum
        this.pipelineTrees = [{
            id: 1,
            name: 'Messdaten aufbereiten',
            data: this.example(),
            isDraft: false
        }];

        // Aktive Pipeline
        this.activeTreeId = 1;
        this.nextTreeId = 2;
        this.pipeline = this.pipelineTrees[0].data;

        // Bearbeitungszustand
        this.currentStep = 'script';
        this.visualModel = null;
        this.scriptMode = 'existing';
        this.currentFilterIndex = 0;
        this.currentScriptIndex = 0;

        // Graph-Konfiguration
        this.graphSource = GRAPH_CONFIG.source;
        this.graphHeight = GRAPH_CONFIG.height;
        this.graphColumn = GRAPH_CONFIG.column;

        // Beschriftung
        this.labels = CONFIG.labels;
    }

    $(id) {
        return this.root.querySelector('#' + id);
    }

    initializeUI() {

        //setupZoomControls
        layout.setupZoomControls();

        // Feature: Vergrößern und verkleinern
        layout.setupEditorExpansion();
        // Ende der Vergrößerungsfunktion

        // Dieser Code registriert Klick-Ereignisse für alle Pipeline-Bausteine mit der
        // CSS-Klasse .pm-node
        this.root.querySelectorAll('.pm-node').forEach(node => {
            node.addEventListener('click', () => {
                this.selectStep(node.dataset.step);
            });
        });

        /*
         * Registriert den Submit-Handler für das Detailformular und verarbeitet
         * die Einstellungen des aktuell ausgewählten Pipeline-Schritts.
         *
         * Liest die Formulareingaben aus, validiert sie und übernimmt die
         * Konfiguration für Datenquelle, Filter, Konsolidierung, Skript oder
         * Ausgabeziel in das Pipeline-Datenobjekt.
         *
         * Aktualisiert anschließend die Pipeline-Vorschau und zeigt
         * entsprechende Erfolgs- oder Fehlermeldungen an.
         *
         * Die Einstellungen werden zunächst lokal im Browser gespeichert.
         * Eine tatsächliche Datenverarbeitung oder Serverspeicherung erfolgt
         * durch diesen Handler nicht.
         */
        this.$('detailsForm').addEventListener('submit', event => {
            event.preventDefault();

            if (this.currentStep === 'source') {
                const sourceField = this.$('fieldSource');
                const nextSource = sourceField ? sourceField.value : '';

                if (nextSource && nextSource !== this.pipeline.source) {
                    this.pipeline.source = nextSource;
                    this.pipeline.consolidation ||= {};
                    this.pipeline.consolidation.source_a = nextSource;
                    this.pipeline.consolidation.timestamp_column_a = '';
                    this.pipeline.consolidation.configured = false;
                }
            }

            if (this.currentStep === 'filter') {
                const selectionError = validateFilterSelection(this);
                if (selectionError) {
                    this.showMessage?.(selectionError);
                    return;
                }
                const colField = this.$('fieldFilterColumn');
                const valField = this.$('fieldFilterValue');
                const opField = this.$('fieldFilterOperator');
                const periodField = this.$('fieldPeriod');

                const column = colField ? colField.value.trim() : '';
                const value = valField ? valField.value.trim() : '';
                const operator = opField ? opField.value : 'gt';

                if ((column && !value) || (!column && value)) {
                    this.showMessage?.('Für einen Filter bitte sowohl Spaltenname als auch Vergleichswert eingeben.');
                    return;
                }

                const nextFilter = {
                    column, operator, value, enabled: Boolean(column && value)
                };
                if (this.currentFilterIndex === 0) {
                    this.pipeline.period = periodField ? periodField.value : CONFIG.defaults.period;
                    this.pipeline.filter = nextFilter;
                } else {
                    this.getActiveFilterStep().period = periodField ? periodField.value : CONFIG.defaults.period;
                    this.getActiveFilterStep().filter = nextFilter;
                }
            }

            if (this.currentStep === 'consolidation') {
                const config = typeof this.readConsolidationConfiguration === 'function'
                    ? this.readConsolidationConfiguration()
                    : {};

                const error = typeof this.validateConsolidation === 'function'
                    ? this.validateConsolidation(config)
                    : null;

                if (error) {
                    this.showMessage?.(error);
                    return;
                }

                this.pipeline.consolidation = {
                    ...config,
                    configured: true
                };

                this.pipeline.source = config.source_a;

                const jsonEl = this.$('consolidationJson');
                if (jsonEl) jsonEl.textContent = JSON.stringify(config, null, 2);

                const hintEl = this.$('conPreviewHint');
                if (hintEl) hintEl.textContent = 'Konfiguration übernommen. Speichere die Pipeline, um sie ausführen zu können.';

                this.renderFlow?.();

                this.showMessage?.(
                    'Konsolidierung konfiguriert. Noch keine Daten zusammengeführt oder gespeichert.'
                );

                return;
            }

            if (this.currentStep === 'script') {
                const activeScript = this.getActiveScriptStep();
                if (this.scriptMode === 'job') {
                    const jobField = this.$('fieldJob');
                    const jobName = jobField ? jobField.value : '';
                    const job = typeof this.findJob === 'function' ? this.findJob(jobName) : null;

                    if (!job) {
                        this.showMessage?.('Bitte zuerst einen vorhandenen Job auswählen.');
                        return;
                    }

                    activeScript.jobId = job.id;
                    activeScript.script = job.name;
                    activeScript.scriptType = 'job';
                    activeScript.description = job.desc || '';
                    activeScript.parameter = '';

                    this.renderFlow?.();

                    this.showMessage?.(
                        `Job „${job.name}“ ausgewählt. Eine Job-Ausführung oder Speicherung findet noch nicht statt.`
                    );

                    return;
                }

                // Eigenes Skript übernehmen
                if (this.scriptMode === 'new') {
                    scriptManager.submitNewScript(activeScript);
                    return;
                }

                // Vorhandenes Skript übernehmen
                scriptManager.submitExistingScript(activeScript);
            }

            if (this.currentStep === 'target') {
                const targetField = this.$('fieldTarget');
                const formatField = this.$('fieldTargetFormat');
                const writeModeField = this.$('fieldTargetWriteMode');
                const timestampField = this.$('fieldTargetTimestamp');

                const target = targetField ? targetField.value.trim() : '';
                if (!CONFIG.patterns.tableName.test(target)) {
                    this.showMessage?.('Bitte einen gültigen Tabellennamen eingeben (Buchstaben, Zahlen und Unterstriche).');
                    return;
                }

                this.pipeline.target = target;
                this.pipeline.targetConfig = {
                    format: formatField ? formatField.value : 'table',
                    writeMode: writeModeField ? writeModeField.value : 'replace',
                    includeTimestamp: timestampField ? timestampField.checked : true
                };
            }

            this.renderFlow?.();
            this.showMessage?.('Einstellungen übernommen.');
        });

        // Erstellen eines neuen PipelineBaums
        treeManager.setupCreateTreeButton();

        // Ausdrücklich nur der Konfigurationstest; KEINE Job-Ausführung oder Datenbank-Speicherung.
        const savePipelineBtn = this.$('savePipeline');
        if (savePipelineBtn) {
            savePipelineBtn.addEventListener('click', () => this.sendPipelineConfiguration());
        }
    }

    openNewStoredBackendPipeline() {
        const defaultStartJobId = this.availableJobs?.[0]?.id != null
            ? Number(this.availableJobs[0].id)
            : null;
        const record = {
            id: null,
            name: 'Neue Backend-Pipeline',
            desc: '',
            timerenabled: null,
            timerstart: null,
            timerstop: null,
            timerrepeatsecs: null,
            priority: null,
            startjob_id: defaultStartJobId,
            edges: []
        };
        this.openBackendRecordEditor(record);
        const status = this.$('storedPipelineStatus');
        if (status) status.textContent = 'Neue Backend-Pipeline für datajobs_pipelines & datajobs_edges erstellt (noch nicht gespeichert).';
    }
    async loadData() {
        await this.loadAvailableTables();
        await this.loadExistingJobs();
        await this.loadJobParams();
        await this.loadActionDescriptions();
        await this.loadPipelineActionCatalog();
        this.renderPipelineActionForm();
        await this.initializeVisualModel();
    }

    // Der erste Schritt bleibt mit der bisherigen Datenstruktur kompatibel.
    getActiveFilterStep() {
        const p = this.pipeline;
        if (!p) return null;
        if (this.currentFilterIndex === 0) return {period: p.period, filter: p.filter};
        p.extraFilters ||= [];
        return p.extraFilters[this.currentFilterIndex - 1] || null;
    }

    getActiveScriptStep() {
        const p = this.pipeline;
        if (!p) return null;
        if (this.currentScriptIndex === 0) return p;
        p.extraScripts ||= [];
        return p.extraScripts[this.currentScriptIndex - 1] || null;
    }

    getFilterSteps(p) {
        return [
            {
                period: p.period || CONFIG.defaults.period,
                filter: p.filter || {}}, ...(p.extraFilters || [])];
    }

    getScriptSteps(p) {
        return [p, ...(p.extraScripts || [])];
    }

    addRepeatedStep(type) {
        const p = this.pipeline;
        if (!p || !['filter', 'script'].includes(type)) return;
        if (type === 'filter') {
            p.extraFilters ||= [];
            if (p.extraFilters.length >= CONFIG.limits.maxFilters - 1) {
                return this.showMessage(`Maximal ${CONFIG.limits.maxFilters} Filter erlaubt.`);
            }
            p.extraFilters.push({
                    period: CONFIG.defaults.period,
                    filter: structuredClone(CONFIG.defaults.filter)
            });
            this.selectStep('filter', p.extraFilters.length);
        } else {
            p.extraScripts ||= [];
            if (p.extraScripts.length >= CONFIG.limits.maxScripts - 1) {
                return this.showMessage(`Maximal ${CONFIG.limits.maxScripts} Skript-/Job-Schritte erlaubt.`);
            }
            p.extraScripts.push({
                script: '',
                scriptType: 'predefined',
                jobId: null,
                description: '',
                parameter: ''
            });
            this.selectStep('script', p.extraScripts.length);
        }
        this.showMessage('Neuer Schritt angelegt. Bitte konfigurieren und übernehmen.');
    }

    deleteRepeatedStep(type) {
        const field = type === 'filter' ? 'extraFilters' : 'extraScripts';
        const index = type === 'filter' ? this.currentFilterIndex : this.currentScriptIndex;
        if (!index) return this.showMessage('Der erste Schritt bleibt erhalten.');
        this.pipeline[field].splice(index - 1, 1);
        this.selectStep(type, Math.max(0, index - 1));
    }

    moveRepeatedStep(type, delta) {
        const isFilter = type === 'filter';
        const index = isFilter ? this.currentFilterIndex : this.currentScriptIndex;
        const data = this.pipeline;
        const list = isFilter ? this.getFilterSteps(data) : this.getScriptSteps(data).map(step => ({
            script: step.script || '', scriptType: step.scriptType || 'predefined',
            jobId: step.jobId ?? null, description: step.description || '', parameter: step.parameter || ''
        }));
        const next = index + delta;
        if (next < 0 || next >= list.length) return;
        [list[index], list[next]] = [list[next], list[index]];
        if (isFilter) {
            data.period = list[0].period;
            data.filter = list[0].filter;
            data.extraFilters = list.slice(1);
        } else {
            Object.assign(data, list[0]);
            data.extraScripts = list.slice(1);
        }
        this.selectStep(type, next);
    }

    setupRepeatedControls(type) {
        const form = this.$('detailsForm');
        if (!form) return;
        const isFilter = type === 'filter';
        const current = isFilter ? this.currentFilterIndex : this.currentScriptIndex;
        const count = 1 + ((isFilter ? this.pipeline.extraFilters : this.pipeline.extraScripts) || []).length;
        const wrapper = document.createElement('div');
        wrapper.className = 'pm-repeat-controls';
        const title = document.createElement('label');
        title.textContent = `${isFilter ? 'Filter' : 'Skript / Job'} auswählen (${count})`;
        const select = document.createElement('select');
        select.setAttribute('aria-label', `${type} Schritt auswählen`);
        for (let i = 0; i < count; i++) select.add(new Option(`${isFilter ? 'Filter' : 'Skript / Job'} ${i + 1}`, String(i)));
        select.value = String(Math.min(current, count - 1));
        select.addEventListener('change', () => this.selectStep(type, Number(select.value)));
        wrapper.append(title, select);
        const toolbar = document.createElement('div');
        toolbar.className = 'pm-repeat-actions';
        for (const [text, action, disabled] of [
            [`+ ${isFilter ? 'Filter' : 'Skript / Job'}`, () => this.addRepeatedStep(type), false],
            ['↑', () => this.moveRepeatedStep(type, -1), current === 0],
            ['↓', () => this.moveRepeatedStep(type, 1), current >= count - 1],
            ['Entfernen', () => this.deleteRepeatedStep(type), current === 0]
        ]) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pm-repeat-btn';
            button.textContent = text;
            button.disabled = disabled;
            button.addEventListener('click', action);
            toolbar.appendChild(button);
        }
        wrapper.appendChild(toolbar);
        const note = document.createElement('small');
        note.className = 'pm-field-help';
        note.textContent = 'Änderungen am aktuellen Schritt zuerst mit „Änderungen übernehmen“ bestätigen.';
        wrapper.appendChild(note);
        form.prepend(wrapper);
    }

    async sendPipelineConfiguration() {
        if (this.backendSubmitting) return;
        const endpoint = this.$('pipelineBackendEndpoint')?.value?.trim() || '';
        if (!endpoint) return this.showMessage('Bitte zuerst einen Backend-Testendpunkt angeben.');
        const tree = (this.pipelineTrees || []).find(t => t.id === this.activeTreeId);
        if (!tree) return this.showMessage('Keine Pipeline ausgewählt.');
        const payload = createPipelineDraft(tree);
        const button = this.$('savePipeline');
        this.backendSubmitting = true;
        if (button) button.disabled = true;
        try {
            const response = await postPipelineDraft(endpoint, payload);
            const hint = response?.message || 'Backend hat die Konfiguration empfangen.';
            this.showMessage(`Backend-Antwort: ${hint} (keine Pipeline ausgeführt).`);
        } catch (error) {
            this.showMessage(`Backend-Test fehlgeschlagen: ${error.message}`);
        } finally {
            this.backendSubmitting = false;
            if (button) button.disabled = false;
        }
    }

    /**
     * Rendert das Eingabeformular für den aktuell ausgewählten Pipeline-Schritt.
     * Fügt das passende HTML-Formular in den Detailbereich ein und stellt
     * die gespeicherten Pipeline-Einstellungen wieder her.
     * Initialisiert abhängig vom ausgewählten Schritt die zugehörigen
     * Formulare, Dropdowns und Ereignis-Listener.
     */
    renderDetails() {
        const detailsForm = this.$('detailsForm');
        if (!detailsForm) return;

        const step = this.currentStep;
        const forms = this.forms || {};
        const automaticTarget = step === 'target' && this.pipeline?.consolidation?.configured;
        if (automaticTarget) {
            detailsForm.innerHTML = '<p class="pm-field-help">WriteData legt eine Tabelle aus Pipeline-Name und Lauf-ID an. '
                + 'Den vollständigen Tabellennamen zeigt der Editor nach dem Lauf an.</p>';
            return;
        }
        const formHtml = forms[step] || '';

        detailsForm.innerHTML =
            formHtml +
            '<button id="submitSettings" type="submit" class="pm-btn pm-btn-primary">Änderungen übernehmen</button>';
        if (step === 'filter' || step === 'script') this.setupRepeatedControls(step);

        const p = this.pipeline || {};

        if (step === 'source') {
            this.updateSourceOptions?.();
        }

        if (step === 'filter') {
            const selectedFilter = this.getActiveFilterStep() || {};
            const filter = selectedFilter.filter || {column: '', operator: 'gt', value: '', enabled: false};

            const periodField = this.$('fieldPeriod');
            if (periodField) periodField.value = selectedFilter.period || CONFIG.defaults.period;

            const opField = this.$('fieldFilterOperator');
            if (opField) opField.value = filter.operator || 'gt';

            const valField = this.$('fieldFilterValue');
            if (valField) valField.value = filter.value == null ? '' : String(filter.value);
            void setupFilterPanel(this, filter);
        }

        if (step === 'consolidation') {
            const submitBtn = this.$('submitSettings');
            if (submitBtn) {
                submitBtn.textContent = 'Konsolidierung übernehmen';
            }

            this.setupConsolidationPanel?.();
            setupConsolidationPreview(this);
        }

        if (step === 'script') {
            scriptManager.setupScriptPanel?.();
        }

        if (step === 'target') {
            const targetConfig = p.targetConfig || {
                format: 'table',
                writeMode: 'replace',
                includeTimestamp: true
            };

            const targetField = this.$('fieldTarget');
            if (targetField) targetField.value = p.target || '';

            const formatField = this.$('fieldTargetFormat');
            if (formatField) formatField.value = targetConfig.format || 'table';

            const writeModeField = this.$('fieldTargetWriteMode');
            if (writeModeField) writeModeField.value = targetConfig.writeMode || 'replace';

            const timestampField = this.$('fieldTargetTimestamp');
            if (timestampField) timestampField.checked = targetConfig.includeTimestamp !== false;
        }
    }

    /**
     * Liest die aktuellen Einstellungen des Konsolidierungsformulars aus.
     * Erfasst die beiden Quelltabellen, deren Zeitstempel-Spalten,
     * den Matching-Modus und die zeitliche Toleranz.
     *
     * @returns {Object} Die aktuelle Konsolidierungskonfiguration.
     */
    readConsolidationConfiguration() {
        const modeEl = this.$('fieldConMode');
        let rawMode = modeEl ? modeEl.value.trim().toLowerCase() : '';

        // Fallback: Falls der Text statt des Value-Attributes ausgelesen wird
        let matchingMode = CONFIG.defaults.consolidation.matching_mode;
        if (rawMode.includes('union') || rawMode.includes('nicht passende')) {
            matchingMode = 'union';
        } else if (rawMode.includes('intersection') || rawMode.includes('passende')) {
            matchingMode = 'intersection';
        } else if (rawMode === 'union' || rawMode === 'intersection') {
            matchingMode = rawMode;
        }

        return {
            source_a: this.$('fieldConSourceA')?.value || '',
            source_b: this.$('fieldConSourceB')?.value || '',
            timestamp_column_a: this.$('fieldConTimeA')?.value || '',
            timestamp_column_b: this.$('fieldConTimeB')?.value || '',
            matching_mode: matchingMode,
            tolerance_seconds: Number(this.$('fieldConTolerance')?.value || 0)
        };
    }

    /**
     * Überprüft die Konsolidierungskonfiguration auf Vollständigkeit und Gültigkeit.
     * Kontrolliert die Quelltabellen, die ausgewählten Zeitstempel-Spalten,
     * deren Datentypen, den Matching-Modus und die zeitliche Toleranz.
     *
     * Gibt beim ersten gefundenen Fehler eine entsprechende Fehlermeldung zurück.
     *
     * @param {Object} config - Die zu überprüfende Konsolidierungskonfiguration.
     * @returns {string|null} Fehlermeldung bei ungültiger Konfiguration,
     *                        andernfalls null.
     */
    validateConsolidation(config) {
        const tables = this.availableTables || [];
        const cols = this.consolidationColumns || {};

        if (!config?.source_a || !config?.source_b) {
            return 'Bitte zwei Tabellen auswählen.';
        }

        if (config.source_a === config.source_b) {
            return 'Bitte zwei unterschiedliche Tabellen auswählen.';
        }

        if (!tables.includes(config.source_a) || !tables.includes(config.source_b)) {
            return 'Bitte nur vorhandene SmartData-Tabellen verwenden.';
        }

        for (const side of ['a', 'b']) {
            const columnName = config[`timestamp_column_${side}`];
            const column = (cols[side] || []).find(item => item.name === columnName);

            if (!column) {
                return `Bitte eine vorhandene Zeitspalte für Tabelle ${side.toUpperCase()} auswählen.`;
            }

            if (!this.isTimestampType?.(column)) {
                return `Spalte „${column.name}“ in Tabelle ${side.toUpperCase()} hat keinen geeigneten Zeit-Datentyp.`;
            }
        }

        // Sicherer Vergleich nach Normalisierung
        const mode = String(config.matching_mode || '').toLowerCase().trim();
        if (!CONFIG.matchingModes.includes(mode)) {
            return `Ungültiger Matching-Modus (Erhalten: "${config.matching_mode}").`;
        }

        if (
            !Number.isInteger(config.tolerance_seconds) ||
            config.tolerance_seconds < CONFIG.limits.toleranceMin ||
            config.tolerance_seconds > CONFIG.limits.toleranceMax
        ) {
            return `Die Toleranz muss zwischen ${CONFIG.limits.toleranceMin} und ${CONFIG.limits.toleranceMax} Sekunden liegen.`;
        }

        return null;
    }

    /**
     * Initialisiert das Konsolidierungsformular und übernimmt vorhandene Einstellungen.
     * Befüllt die Formularfelder mit den gespeicherten Konfigurationswerten,
     * registriert Ereignis-Listener für Änderungen und aktualisiert die
     * Dropdown-Menüs der beiden Quelltabellen.
     * Zeigt eine bereits übernommene Konsolidierungskonfiguration
     * als formatierte JSON-Vorschau an.
     */
    setupConsolidationPanel() {
        const p = this.pipeline || {};
        const c = p.consolidation || {};

        const modeEl = this.$('fieldConMode');
        const toleranceEl = this.$('fieldConTolerance');
        const jsonEl = this.$('consolidationJson');
        const hintEl = this.$('conPreviewHint');

        if (modeEl) modeEl.value = c.matching_mode || '';
        if (toleranceEl) toleranceEl.value = c.tolerance_seconds ?? '';

        const updatePreview = () => {
            if (jsonEl) jsonEl.textContent = 'Einstellungen verändert – bitte Konsolidierung übernehmen.';
            if (hintEl) hintEl.textContent = 'Noch nicht übernommen. Es werden keine Daten verarbeitet.';
        };

        // Event-Listener sicher anbinden, falls root existiert
        if (this.root) {
            this.root.querySelectorAll('#detailsForm input, #detailsForm select').forEach(field => {
                field.addEventListener('input', updatePreview);
            });
        }

        const sourceA = this.$('fieldConSourceA');
        if (sourceA) {
            sourceA.addEventListener('change', () => this.loadConsolidationColumns('a'));
        }

        const sourceB = this.$('fieldConSourceB');
        if (sourceB) {
            sourceB.addEventListener('change', () => this.loadConsolidationColumns('b'));
        }

        // Tabellen-Optionen über die Instanz aktualisieren
        this.updateConsolidationTableOptions();

        // Vorhandene Konfiguration anzeigen, falls konfiguriert
        if (c.configured && jsonEl && hintEl) {
            const {configured, ...config} = c;
            jsonEl.textContent = JSON.stringify(config, null, 2);
            hintEl.textContent = 'Zuletzt übernommene Konfiguration (nur lokal im Browser).';
        }
    }


    /** BEGIN runPipeline **/
    resolveBackendPipelineId(tree) {
        if (tree?.backendPipelineId != null) {
            const n = Number(tree.backendPipelineId);
            if (Number.isSafeInteger(n) && n > 0) return n;
        }
        const opt = this.$('storedPipelineSelect')?.selectedOptions?.[0];
        const raw = opt?.dataset?.backendId ?? '';
        const n = Number(raw);
        return Number.isSafeInteger(n) && n > 0 ? n : null;
    }

    stopPipelinePolling() {
        if (this.livePollTimer != null) {
            window.clearTimeout(this.livePollTimer);
            this.livePollTimer = null;
        }
    }

    getStepState(treeId, step, index) {
        const rs = this.runState;
        if (!rs || rs.treeId !== treeId) return null;
        const pos = rs.steps.findIndex((s) => s.step === step && s.index === index);
        return pos < 0 ? null : this.getRunStateAt(pos);
    }

    getRunSteps(tree) {
        const p = tree.data;
        return [
            { step: 'source', index: 0 },
            { step: 'consolidation', index: 0 },
            ...this.getFilterSteps(p).map((_, i) => ({ step: 'filter', index: i })),
            ...this.getScriptSteps(p).map((_, i) => ({ step: 'script', index: i })),
            { step: 'target', index: 0 }
        ];
    }

    async runPipeline() {
        const tree = this.pipelineTrees.find((t) => t.id === this.activeTreeId);
        if (!tree) return;

        const backendPipelineId = this.resolveBackendPipelineId(tree);
        if (!backendPipelineId) {
            const msg = 'Kein Backend-Job verknüpft. Bitte im Baustein „Skript / Job“ einen vorhandenen Job auswählen und die Pipeline speichern.';
            this.runResults = this.runResults || {};
            this.runResults[tree.id] = 'error';
            treeManager.renderTreeList();
            const banner = this.$('visualModelMessage');
            if (banner) {
                banner.textContent = `✕ ${msg}`;
                banner.classList.add('pm-vm-message-error');
                banner.hidden = false;
            }
            return;
        }

        // Erneuter Klick während laufender Ausführung sendet stopPipeline
        if (this.isRunning && this.activeBackendRunPipelineId === backendPipelineId) {
            try {
                await stopPipelineExecution(backendPipelineId);
                this.stopPipelinePolling();
                this.activeChainRunId = null;
                this.isRunning = false;
                this.activeBackendRunPipelineId = null;
                this.runResults[tree.id] = 'idle';
                this.renderFlow();
            } catch (err) {
                this.showMessage?.(`Stoppen fehlgeschlagen: ${err.message}`);
            }
            return;
        }

        if (this.isRunning) return;
        if (tree.data.consolidation?.configured && !tree.data.consolidationWriterJobId) {
            this.showMessage?.('Speichere die Konsolidierungspipeline zuerst, damit Matching und WriteData verknüpft werden.');
            return;
        }

        this.isRunning = true;
        this.activeBackendRunPipelineId = backendPipelineId;
        this.visualModelMessage = this.$('visualModelMessage');
        if (this.visualModelMessage) {
            this.visualModelMessage.hidden = true;
            this.visualModelMessage.classList.remove('pm-vm-message-error');
        }
        this.runResults = this.runResults || {};
        this.runResults[tree.id] = 'running';

        const steps = this.getRunSteps(tree);
        const firstScriptIdx = steps.findIndex(s => s.step === 'script');
        this.runState = {
            treeId: tree.id,
            steps,
            active: firstScriptIdx >= 0 ? firstScriptIdx : 0,
            error: null,
            errorMessage: ''
        };
        this.renderFlow();

        try {
            const startRes = await startPipelineExecution(backendPipelineId);
            this.activeChainRunId = startRes?.chainrunid || null;
            if (!this.activeChainRunId) throw new Error('Das Backend hat keine Lauf-ID zurückgegeben.');
            this.showMessage?.(`Backend-Pipeline ${backendPipelineId} gestartet (chainrunid: ${this.activeChainRunId || 'läuft'}).`);
            await this.pollBackendExecution(tree, backendPipelineId);
        } catch (err) {
            console.error('Pipeline-Start fehlgeschlagen:', err);
            this.isRunning = false;
            this.activeBackendRunPipelineId = null;
            this.runResults[tree.id] = 'error';
            if (this.runState) {
                this.runState.error = this.runState.active;
                this.runState.errorMessage = err.message;
            }
            if (this.visualModelMessage) {
                this.visualModelMessage.textContent = `✕ Backend-Start fehlgeschlagen: ${err.message}`;
                this.visualModelMessage.classList.add('pm-vm-message-error');
                this.visualModelMessage.hidden = false;
            }
            this.renderFlow();
        }
    }

    async pollBackendExecution(tree, backendPipelineId) {
        const chainRunId = this.activeChainRunId;
        const stillCurrent = () => chainRunId && this.activeBackendRunPipelineId === backendPipelineId
            && this.activeChainRunId === chainRunId;
        if (!stillCurrent()) return;
        try {
            const { pipelines } = await getPipelineStates();
            if (!stillCurrent()) return;
            if (!Array.isArray(pipelines)) throw new Error('Unerwartetes Format der Pipeline-Statusantwort.');
            const pipeline = pipelines.find(entry => Number(entry.chainid) === backendPipelineId);
            const pending = pipeline?.currentRun?.chainrunid === chainRunId
                || pipeline?.waitingRuns?.some(run => run.chainrunid === chainRunId);
            if (pending) {
                this.renderFlow();
                this.livePollTimer = window.setTimeout(() => {
                    void this.pollBackendExecution(tree, backendPipelineId);
                }, 1500);
                return;
            }

            // Read the log after the state snapshot. The runner persists results before removing the run.
            const logs = await listPipelineLogs({chainId: backendPipelineId, chainRunId});
            if (!stillCurrent()) return;
            const resultOf = log => {
                if (typeof log?.result !== 'string') return log?.result || {};
                try { return JSON.parse(log.result) || {}; } catch { return {}; }
            };
            const failed = logs.find(log => log.iserror === true || log.wastimeout === true
                || ['failed', 'error', 'timeout', 'skipped', 'stopped'].includes(log.runstate));
            const writerId = Number(tree.data.consolidationWriterJobId);
            const writeLog = logs.find(log => Number(log.datajob_id) === writerId && log.runstate === 'finished'
                && resultOf(log).chainrunid === chainRunId && resultOf(log).collection);
            const hasMatching = Boolean(tree.data.consolidation?.configured || writerId);
            const missingOutput = hasMatching ? !writeLog : !logs.some(log => log.runstate === 'finished');
            let errText;
            if (failed) {
                const result = resultOf(failed);
                const error = result.error;
                errText = result.statemsg || error?.message || (typeof error === 'string' ? error : null)
                    || `Schrittstatus: ${failed.runstate || 'fehlgeschlagen'}`;
                if (error?.code === 'SOURCE_AS_TARGET') {
                    const response = await getPipelineWriteConflicts(chainRunId).catch(() => null);
                    if (!stillCurrent()) return;
                    const conflict = response?.conflicts?.find(item => item.runid === failed.runid);
                    errText = conflict?.message || errText;
                }
            } else if (missingOutput) {
                errText = hasMatching ? 'Der Lauf hat keine Ergebnistabelle geschrieben.'
                    : 'Für den Lauf wurde kein erfolgreicher Schritt protokolliert.';
            }

            this.stopPipelinePolling();
            this.isRunning = false;
            this.activeBackendRunPipelineId = null;
            this.activeChainRunId = null;
            if (errText) {
                this.runResults[tree.id] = 'error';
                if (this.runState) {
                    this.runState.error = this.runState.active;
                    this.runState.errorMessage = errText;
                }
                if (this.visualModelMessage) {
                    this.visualModelMessage.textContent = `✕ Pipeline ${backendPipelineId} fehlgeschlagen: ${errText}`;
                    this.visualModelMessage.classList.add('pm-vm-message-error');
                    this.visualModelMessage.hidden = false;
                }
            } else {
                this.runResults[tree.id] = 'success';
                if (this.runState) {
                    this.runState.active = this.runState.steps.length;
                    this.runState.error = null;
                }
                if (writeLog) {
                    const { storage, collection, rowCount } = resultOf(writeLog);
                    const message = `Ergebnistabelle ${storage}.${collection} (${rowCount} Zeilen).`;
                    this.showMessage?.(message);
                    if (this.visualModelMessage) {
                        this.visualModelMessage.textContent = message;
                        this.visualModelMessage.hidden = false;
                    }
                } else {
                    this.showMessage?.(`Pipeline ${backendPipelineId} erfolgreich beendet (${logs.length} Log-Einträge).`);
                }
            }

            this.renderFlow();
        } catch (err) {
            if (!stillCurrent()) return;
            this.stopPipelinePolling();
            this.activeChainRunId = null;
            this.isRunning = false;
            this.activeBackendRunPipelineId = null;
            this.runResults[tree.id] = 'error';
            if (this.visualModelMessage) {
                this.visualModelMessage.textContent = `✕ Statusabfrage fehlgeschlagen: ${err.message}`;
                this.visualModelMessage.classList.add('pm-vm-message-error');
                this.visualModelMessage.hidden = false;
            }
            this.renderFlow();
        }
    }

    getRunStateAt(pos) {
        const rs = this.runState;
        if (rs.error === pos) return 'error';
        if (pos < rs.active) return 'done';
        if (pos === rs.active) return 'running';
        return null;
    }

    updateNavRunState() {
        const rs = this.runState;

        document.querySelectorAll('.pm-step-nav .pm-node').forEach((node) => {
            node.classList.remove('pm-node-running', 'pm-node-done', 'pm-node-error');
            node.removeAttribute('aria-current');
            if (!rs || rs.treeId !== this.activeTreeId) return;

            const states = rs.steps
                .map((s, i) => (s.step === node.dataset.step ? this.getRunStateAt(i) : undefined))
                .filter((s) => s !== undefined);

            let cls = null;
            if (states.includes('error')) cls = 'error';
            else if (states.includes('running')) cls = 'running';
            else if (states.length && states.every((s) => s === 'done')) cls = 'done';

            if (cls) node.classList.add(`pm-node-${cls}`);
            if (cls === 'running') node.setAttribute('aria-current', 'step');
        });
    }
    /** ENDE MOCKUP runPipeline **/

    /**
     * Wechselt zum angegebenen Pipeline-Schritt.
     * Speichert den neuen Schritt als aktuellen Bearbeitungsschritt,
     * entfernt vorhandene Meldungen und aktualisiert anschließend
     * das Detailformular sowie die Pipeline-Übersicht.
     *
     * @param {string} step - Der auszuwählende Pipeline-Schritt.
     */
    selectStep(step, index = null) {
        if (!step) return;
        if (step === 'filter') {
            const count = this.getFilterSteps(this.pipeline || {}).length;
            if (index !== null) this.currentFilterIndex = Math.min(count - 1, Math.max(0, Number(index) || 0));
            else this.currentFilterIndex = Math.min(count - 1, this.currentFilterIndex || 0);
        }
        if (step === 'script') {
            const count = this.getScriptSteps(this.pipeline || {}).length;
            if (index !== null) this.currentScriptIndex = Math.min(count - 1, Math.max(0, Number(index) || 0));
            else this.currentScriptIndex = Math.min(count - 1, this.currentScriptIndex || 0);
            this.scriptMode = this.getActiveScriptStep()?.scriptType === 'job' ? 'job' : 'existing';
        }

        this.currentStep = step;

        if (typeof this.clearMessage === 'function') {
            this.clearMessage();
        }

        // Details und Flow im neuen Schritt aktualisieren
        this.renderDetails?.();
        this.renderPipelineActionForm();
        this.renderFlow?.();
    }

    //Hilfsfunktionen
    /**
     * Zeigt eine Nachricht im Feedback-Bereich an.
     *
     * @param {string} message - Der anzuzeigende Nachrichtentext.
     */
    showMessage(message) {
        this.$('feedback').textContent = message;
        this.$('feedback').hidden = false;
    }

    /**
     * Diese Methode blendet den Feedback-Bereich wieder aus.
     */
    clearMessage() {
        this.$('feedback').hidden = true;
    }
}

/**
 * Damit die Funktionen durch this. verwenden können
 */
Object.assign(PipelineEditor.prototype, {

    //PipelineScriptManager.js
    findScript: scriptManager.findScript,
    populateScriptList: scriptManager.populateScriptList,
    showSelectedScriptMetadata: scriptManager.showSelectedScriptMetadata,
    setScriptMode: scriptManager.setScriptMode,
    setupScriptPanel: scriptManager.setupScriptPanel,

    //PipelineTreeManager.js
    activateTree: treeManager.activateTree,

    //PipelineFlowRenderer.js
    renderFlow: rendererFlow.renderFlow,
    renderVisualTree: rendererFlow.renderVisualTree,

    //PipelineDataSources.js
    loadAvailableTables: dataSources.loadAvailableTables,
    updateSourceOptions: dataSources.updateSourceOptions,
    updateConsolidationTableOptions: dataSources.updateConsolidationTableOptions,
    loadConsolidationColumns: dataSources.loadConsolidationColumns,
    isTimestampCandidate: dataSources.isTimestampCandidate,
    isTimestampType: dataSources.isTimestampType,
    loadExistingJobs: dataSources.loadExistingJobs,
    loadJobParams: dataSources.loadJobParams,
    loadActionDescriptions: dataSources.loadActionDescriptions,
    findJob: dataSources.findJob,
    updateJobOptions: dataSources.updateJobOptions,
    renderJobDetails: dataSources.renderJobDetails,
    appendJobText: dataSources.appendJobText,
    appendJobField: dataSources.appendJobField,

    //PipelineLayout.js
    scrollToStepNode: layout.scrollToStepNode,

    //PipelineVisualModel.js
    loadKonva: visualModel.loadKonva,
    loadVisualModelClass: visualModel.loadVisualModelClass,
    initializeVisualModel: visualModel.initializeVisualModel,

    //PipelineStoredBrowser.js
    setupStoredPipelineBrowser: storedBrowser.setupStoredPipelineBrowser,
    refreshStoredPipelines: storedBrowser.refreshStoredPipelines,
    openBackendRecordEditor: storedBrowser.openBackendRecordEditor,
    closeBackendPipelineView: storedBrowser.closeBackendPipelineView,

    //PipelineVisualPersistence.js
    setupVisualPersistence: visualPersistence.setupVisualPersistence,
    syncVisualPersistenceUi: visualPersistence.syncVisualPersistenceUi,

    //PipelineActionPanel.js
    loadPipelineActionCatalog: actionPane.loadPipelineActionCatalog,
    renderPipelineActionForm: actionPane.renderPipelineActionForm,
});