import Present from '../Present/Present.js';
import SWAC from '../../swac.js';
import defaultLabels from './langs/en.js';

export default class Heatmap extends Present {

    constructor(options = {}) {
        let heatmapOptions = Object.assign({mode: 'numbers', categories: {}, rowLabelAttribute: 'name',
            renderPageSize: 50, lazyLoadMode: 'end', fillWidth: false, rowToggle: false, hiddenRows: [],
            cornerLabel: null, cellText: null}, options);
        // Present's component-specific plugins are not located in Heatmap/plugins.
        if (!heatmapOptions.plugins)
            heatmapOptions.plugins = new Map();
        super(heatmapOptions);

        this.name = 'Heatmap';

        this.desc.text = 'Displays numeric values or status categories as a heatmap.';
        this.desc.templates = [];
        this.desc.templates[0] = {
            name: 'heatmap',
            desc: 'Heatmap with coloured values.'
        };
        this.desc.depends.push({
            name: 'Colorcalculations.js',
            path: SWAC.config.swac_root + 'algorithms/Colorcalculations.js',
            desc: 'Contrast colour of the category icons'
        });
        const categoryTemplate = {name: 'categories', style: 'categories', desc: 'Device and period status grid.'};
        if (this.options.mode === 'categories')
            this.desc.templates.unshift(categoryTemplate);
        this.rowsBySet = new Map();
        this.pendingRows = new Set();
        this.dirtyRows = new Set();
        this.categoryColumns = [];
        this.hiddenColorValues = new Map();
        this.statisticMode = 'median';
        this.desc.opts[1] = {
            name: 'datadescription',
            desc: 'Datadescription ID without #. Required in numeric mode.',
            example: 'heatmap_legend'
        };
        this.desc.opts[2] = {
            name: 'renderPageSize',
            desc: 'Rows rendered per page. Defaults to 50. Use 0 to render all rows.',
            example: 100
        };
        this.desc.opts[3] = {
            name: 'mode',
            desc: 'Default: numbers. Use categories for device and period statuses.',
            example: 'categories'
        };
        this.desc.opts[4] = {
            name: 'categories',
            desc: 'Category keys mapped to {label, color, icon?}. Without icon the tile only shows the colour. Null means normal (styled by the key normal, if given), an absent value means no data.',
            example: {
                normal: {label: 'Normal', color: '#b7e4c7'},
                warning: {label: 'Warning', color: '#ffd166', icon: 'warning'}
            }
        };
        this.desc.opts[5] = {
            name: 'rowLabelAttribute',
            desc: 'Category row heading attribute. Defaults to name.',
            example: 'device'
        };
        this.desc.opts[6] = {
            name: 'fillWidth',
            desc: 'If true the category columns share the whole width, but get not narrower than the compact tiles (then the grid scrolls). Default false.',
            example: true
        };
        this.desc.opts[7] = {
            name: 'rowToggle',
            desc: 'Category mode: true or a list of set ids. These rows get an eye button at their end that hides or shows the row. Default false.',
            type: 'Boolean|Array'
        };
        this.desc.opts[8] = {
            name: 'hiddenRows',
            desc: 'Category mode: ids of the sets whose rows are shown hidden (only the name and the eye button). The eye button updates the list.',
            type: 'Array',
            example: [3, 7]
        };
        this.desc.opts[9] = {
            name: 'cornerLabel',
            desc: 'Category mode: text of the top left cell above the row names, e.g. what the columns are (Month, Day, Hour). Default is rowLabelAttribute.',
            type: 'String',
            example: 'Month'
        };
        this.desc.opts[10] = {
            name: 'cellText',
            desc: 'Category mode: function (set, column) returning a short text shown in the tile instead of the icon, e.g. a percentage, or null for none. The text is also added to the tooltip.',
            type: 'Function',
            example: '(set, column) => null'
        };
        this.desc.events.push({name: 'swac_REQUESTOR_ID_heatmap_cell_clicked', desc: 'Category cell activated. Event detail contains set, attribute and value.'});
        this.desc.events.push({name: 'swac_REQUESTOR_ID_heatmap_row_toggled', desc: 'Row hidden or shown with the eye button. Event detail contains set and hidden (true if the row is hidden now).'});
        
    }

    init() {
        if (this.options.mode === 'categories') {
            return super.init().then(() => {
                this.renderCategoryLegend();
                this.categoryClick = event => {
                    const toggle = event.target.closest('.heatmap-row-toggle');
                    if (toggle && this.requestor.contains(toggle)) {
                        this.toggleRow(toggle.closest('tr'));
                        return;
                    }
                    const button = event.target.closest('.heatmap-tile');
                    if (!button || !this.requestor.contains(button))
                        return;
                    const set = button.closest('tr').swac_dataset;
                    const attribute = button.dataset.period;
                    this.requestor.dispatchEvent(new CustomEvent('swac_' + this.requestor.id + '_heatmap_cell_clicked', {
                        bubbles: true, detail: {set, attribute, value: set[attribute]}
                    }));
                };
                this.requestor.addEventListener('click', this.categoryClick);
            });
        }
        if (!this.options.datadescription) {
            return Promise.reject(new Error('Heatmap requires options.datadescription: the ID of a Datadescription component.'));
        }
        let thisRef = this;
        return super.init().then(function () {
            let legend = document.getElementById(thisRef.options.datadescription);
            thisRef.addStatisticModeSelector(legend);
            thisRef.legendChangeHandler = function (event) {
                if (event.target.matches('.swac_datadescription_datacheck')
                        || event.target.closest('.swac_datadescription_empty_legend'))
                    thisRef.renderColors();
            };
            legend.addEventListener('change', thisRef.legendChangeHandler);
            thisRef.legendVisibilityHandler = event => {
                const {attribute, value, color, hidden} = event.detail || {};
                if (!attribute || value === undefined)
                    return;
                const key = attribute + '\u0000' + value;
                if (hidden)
                    thisRef.hiddenColorValues.set(key, {attribute, color});
                else
                    thisRef.hiddenColorValues.delete(key);
                thisRef.applyColorVisibility();
            };
            legend.addEventListener('swac_Datadescription_' + legend.id + '_visibility', thisRef.legendVisibilityHandler);
            window.swac.reactions.addReaction(function () {
                thisRef.renderColors();
            }, thisRef.requestor.id, thisRef.options.datadescription);
        });
    }

    addStatisticModeSelector(legend) {
        const title = legend.querySelector('.swac_datadescription_legendtitle');
        if (!title)
            return;
        const selector = document.createElement('select');
        selector.className = 'uk-select uk-form-small swac_heatmap_statistic_mode';
        selector.setAttribute('swac_langattr', 'aria-label:Heatmap.modeLabel');
        selector.setAttribute('aria-label', SWAC.lang.getTranslationForId('Heatmap.modeLabel') || defaultLabels.modeLabel);
        for (const [value, languageKey] of [
            ['median', 'modeMedian'],
            ['mean', 'modeMean']
        ]) {
            const option = document.createElement('option');
            option.value = value;
            const id = 'Heatmap.' + languageKey;
            option.setAttribute('swac_lang', id);
            option.textContent = SWAC.lang.getTranslationForId(id) || defaultLabels[languageKey];
            selector.appendChild(option);
        }
        selector.value = this.statisticMode;
        selector.addEventListener('change', () => {
            this.statisticMode = selector.value;
            this.updateInformation(this.statisticMode, legend);
            this.renderColors(true);
        });
        title.insertAdjacentElement('afterend', selector);
        this.statisticModeSelector = selector;
        this.updateInformation(this.statisticMode, legend);
    }

    updateInformation(mode, legend) {
        const article = legend.closest('article');
        if (!article)
            return;
        const keySuffix = mode === 'mean' ? 'Mean' : 'Median';
        for (const key of ['Legend', 'Low', 'Middle']) {
            const prefix = 'Heatmap.info' + key;
            const element = article.querySelector(
                `[swac_lang="data_heatmap_${key.toLowerCase()}"], [swac_lang="${prefix}Median"], [swac_lang="${prefix}Mean"]`);
            if (!element)
                continue;
            const id = prefix + keySuffix;
            element.setAttribute('swac_lang', id);
            element.textContent = SWAC.lang.getTranslationForId(id) || defaultLabels['info' + key + keySuffix];
        }
    }

    createRepeatedForValue(attribute, set, template) {
        if (this.options.attrVisibility?.[0]?.hide?.includes(attribute))
            return;
        super.createRepeatedForValue(attribute, set, template);
        if (set && template.hasAttribute('data-heatmap-number')) {
            const cell = template.parentElement.lastElementChild;
            cell.hidden = false;
            cell.title = attribute;
            cell.textContent = document.getElementById(this.options.datadescription)
                    .swac_comp.formatLegendValue(set[attribute] ?? '');
        }
    }

    applyColorVisibility() {
        const normalize = color => {
            const probe = document.createElement('span');
            probe.style.color = color;
            document.body.append(probe);
            const result = getComputedStyle(probe).color;
            probe.remove();
            return result;
        };
        const hiddenColors = new Map();
        for (const {attribute, color} of this.hiddenColorValues.values()) {
            if (!hiddenColors.has(attribute))
                hiddenColors.set(attribute, new Set());
            hiddenColors.get(attribute).add(normalize(color));
        }
        for (const row of this.requestor.querySelectorAll('.swac_repeatedForSet')) {
            const hide = [...row.querySelectorAll('.swac_repeatedForValue[swac_attrname]')].some(cell =>
                hiddenColors.get(cell.getAttribute('swac_attrname'))?.has(getComputedStyle(cell).backgroundColor));
            row.hidden = hide;
        }
    }

    notifyAddSet(source, set) {
        if (!this.pendingRows.size && (this.options.renderPageSize <= 0 || this.rowsBySet.size < this.options.renderPageSize)) {
            return super.notifyAddSet(source, set);
        }
        this.pendingRows.add(set);
        if (this.pendingRows.size === 1)
            this.recheckEndMarker();
    }

    onEndVi(entries) {
        this.endMarker = entries.at(-1).target;
        if (entries.at(-1).isIntersecting)
            super.onEndVi(entries);
    }

    addDataLazy() {
        if (!this.pendingRows.size)
            return super.addDataLazy();
        let remaining = this.options.renderPageSize;
        this.pageAttributes = super.getAvailableAttributes();
        try {
            for (const set of this.pendingRows) {
                this.pendingRows.delete(set);
                super.notifyAddSet(this.data[set.swac_fromName], set);
                if (--remaining <= 0)
                    break;
            }
        } finally {
            this.pageAttributes = null;
        }
        if (this.options.mode !== 'categories')
            this.renderColors(false);
        if (this.pendingRows.size || this.lastrequest)
            this.recheckEndMarker();
    }

    recheckEndMarker() {
        if (this.endMarker) {
            this.endViOb.unobserve(this.endMarker);
            this.endViOb.observe(this.endMarker);
        }
    }

    getAvailableAttributes() {
        return this.pageAttributes || super.getAvailableAttributes();
    }

    afterAddSet(set, repeateds) {
        this.rowsBySet.set(set, repeateds || []);
        if (this.options.mode === 'categories')
            this.scheduleCategoryRows(set);
        super.afterAddSet(set, repeateds);
    }

    notifyChangedValue(set, attribute) {
        if (this.options.mode === 'categories') {
            this.scheduleCategoryRows(set);
            return;
        }
        for (const row of this.rowsBySet.get(set) || []) {
            for (const cell of row.querySelectorAll('.swac_repeatedForValue[data-heatmap-number]')) {
                const name = cell.getAttribute('swac_attrname');
                if (attribute === undefined || name === attribute)
                    cell.textContent = document.getElementById(this.options.datadescription)
                            .swac_comp.formatLegendValue(set[name] ?? '');
            }
        }
    }

    notifyAddedValue(set, attribute) {
        this.notifyChangedValue(set, attribute);
    }

    notifyCommit(set) {
        this.notifyChangedValue(set);
    }

    notifyDelSet(set) {
        this.pendingRows.delete(set);
        super.notifyDelSet(set);
        this.rowsBySet.delete(set);
        if (this.options.mode === 'categories')
            this.scheduleCategoryRows(set);
    }

    scheduleCategoryRows(set) {
        for (const row of this.rowsBySet.get(set) || [])
            this.dirtyRows.add(row);
        if (this.categoryPending)
            return;
        this.categoryPending = true;
        queueMicrotask(() => {
            this.categoryPending = false;
            if (!this.deleted)
                this.renderCategoryRows();
            this.dirtyRows.clear();
        });
    }

    renderCategoryRows() {
        const table = this.requestor.querySelector('.heatmap-categories');
        if (!table)
            return;
        const rows = table.querySelectorAll('.swac_repeatedForSet');
        const label = this.options.rowLabelAttribute;
        const keys = new Set();
        for (const row of rows) {
            for (const key of Object.keys(row.swac_dataset)) {
                if (key !== 'id' && key !== label && !key.startsWith('swac_'))
                    keys.add(key);
            }
        }
        const columns = this.options.attributeOrder.filter(key => keys.delete(key)).concat([...keys].sort());
        const changed = columns.length !== this.categoryColumns.length ||
            columns.some((key, index) => key !== this.categoryColumns[index]);
        if (changed) {
            const header = table.tHead.rows[0];
            header.replaceChildren(header.cells[0]);
            for (const key of columns) {
                const th = document.createElement('th');
                th.scope = 'col';
                th.textContent = key;
                header.append(th);
            }
            // Column of the eye buttons
            if (this.options.rowToggle) {
                const th = document.createElement('th');
                th.className = 'heatmap-toggle-col';
                header.append(th);
            }
            this.categoryColumns = columns;
            table.classList.toggle('heatmap-fill', this.options.fillWidth);
            table.style.minWidth = this.options.fillWidth ? 'calc(' + (this.options.rowToggle ? 16 : 14) + 'rem + ' + (columns.length * 1.95) + 'rem)' : '';
        }
        for (const row of changed ? rows : this.dirtyRows) {
            const set = row.swac_dataset;
            const heading = row.cells[0];
            heading.textContent = set[label] ?? set.id;
            if (changed)
                row.replaceChildren(heading);
            columns.forEach((key, index) => {
                let button = row.cells[index + 1]?.firstElementChild;
                if (!button) {
                    button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'heatmap-tile';
                    button.dataset.period = key;
                    row.insertCell().append(button);
                }
                const status = this.categoryStatus(set[key]);
                button.style.backgroundColor = status.color;
                const text = this.options.cellText ? this.options.cellText(set, key) : null;
                const title = [heading.textContent, key, status.label].concat(text ? [text] : []).join(' · ');
                button.title = title;
                button.setAttribute('aria-label', title);
                const mark = document.createElement('span');
                mark.className = 'heatmap-status';
                // The tile is filled with the category colour, the icon gets its contrast colour
                mark.style.color = Colorcalculations.calculateContrastColor(status.color);
                // A text of the page wins over the icon. A category without icon only
                // shows its colour, unknown values show their name.
                if (text)
                    mark.textContent = text;
                else if (status.icon)
                    mark.setAttribute('uk-icon', status.icon);
                else if (set[key] !== null && !Object.hasOwn(this.options.categories, set[key]))
                    mark.textContent = status.label;
                button.replaceChildren(mark);
            });
            this.renderRowToggle(row, columns.length + 1);
        }
    }

    /**
     * Adds the eye button at the end of the row, if the option rowToggle names the row.
     *
     * @param {HTMLTableRowElement} row Row of a set
     * @param {Number} index Index of the cell after the tiles
     */
    renderRowToggle(row, index) {
        const set = row.swac_dataset;
        const toggleable = this.options.rowToggle === true
                || (Array.isArray(this.options.rowToggle) && this.options.rowToggle.includes(set.id));
        if (!toggleable)
            return;
        let toggle = row.cells[index]?.firstElementChild;
        if (!toggle) {
            toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'uk-icon-button heatmap-row-toggle';
            row.insertCell().append(toggle);
        }
        const hidden = this.options.hiddenRows.includes(set.id);
        row.classList.toggle('heatmap-row-hidden', hidden);
        const lang = SWAC.lang.dict.Heatmap;
        toggle.title = hidden ? lang.showRow : lang.hideRow;
        toggle.setAttribute('aria-label', toggle.title + ': ' + row.cells[0].textContent);
        toggle.setAttribute('aria-pressed', String(hidden));
        // A new element, UIkit draws the icon of new elements
        const icon = document.createElement('span');
        icon.setAttribute('uk-icon', hidden ? 'eye-slash' : 'eye');
        toggle.replaceChildren(icon);
    }

    /**
     * Hides or shows the row and tells the page.
     *
     * @param {HTMLTableRowElement} row Row of a set
     */
    toggleRow(row) {
        const set = row.swac_dataset;
        const hidden = !this.options.hiddenRows.includes(set.id);
        this.options.hiddenRows = hidden ? this.options.hiddenRows.concat([set.id])
                : this.options.hiddenRows.filter(id => id !== set.id);
        this.renderRowToggle(row, this.categoryColumns.length + 1);
        this.requestor.dispatchEvent(new CustomEvent('swac_' + this.requestor.id + '_heatmap_row_toggled', {
            bubbles: true, detail: {set, hidden}
        }));
    }

    categoryStatus(value) {
        const lang = SWAC.lang.dict.Heatmap;
        if (value === null)
            return this.options.categories.normal || {label: lang.normal, color: '#eeeeee', icon: 'check'};
        if (value === undefined)
            return {label: lang.noData, color: '#ffffff', icon: 'question'};
        if (Object.hasOwn(this.options.categories, value))
            return this.options.categories[value];
        return {label: lang.unknown + ' (' + value + ')', color: '#eeeeee'};
    }

    renderCategoryLegend() {
        const legend = this.requestor.querySelector('.heatmap-category-legend');
        this.requestor.querySelector('.heatmap-categories thead th').textContent = this.options.cornerLabel ?? this.options.rowLabelAttribute;
        legend.replaceChildren();
        for (const value of [...Object.keys(this.options.categories).filter(key => key !== 'normal'), null, undefined]) {
            const status = this.categoryStatus(value);
            const entry = document.createElement('span');
            const swatch = document.createElement('span');
            swatch.className = 'heatmap-swatch';
            swatch.style.backgroundColor = status.color;
            // Only the colour, the icons are shown in the tiles
            entry.append(swatch, document.createTextNode(status.label));
            legend.append(entry);
        }
    }

    renderColors(updateLegend = this.options.autoLegend) {
        let element = document.getElementById(this.options.datadescription);
        if (!element || !element.swac_comp)
            return;
        let legend = element.swac_comp;
        legend.options.backgroundColor = true;
        if (updateLegend) {
            this.legendWorker?.terminate();
            const attributes = new Set(Array.from(this.getAvailableAttributes().values()).flat());
            const columns = [];
            for (const attribute of attributes) {
                if (attribute.startsWith('swac_') || this.options.attrVisibility?.[0]?.hide?.includes(attribute))
                    continue;
                const values = [];
                for (const source of Object.values(this.data)) {
                    for (const set of source.getSets()) {
                        if (Number.isFinite(set?.[attribute]))
                            values.push(set[attribute]);
                    }
                }
                if (values.length)
                    columns.push([attribute, values]);
            }
            const worker = new Worker(new URL('./statistics.js', import.meta.url));
            this.legendWorker = worker;
            worker.onmessage = ({data}) => {
                if (this.legendWorker !== worker || this.deleted)
                    return;
                worker.terminate();
                this.legendWorker = null;
                this.updateLegend(legend, data);
                this.formatColors(legend);
                this.applyColorVisibility();
            };
            worker.postMessage(columns);
            return;
        }
        this.formatColors(legend);
        this.applyColorVisibility();
    }

    formatColors(legend) {
        let source = legend.data[legend.options.activeSource];
        if (!source)
            return;
        legend.formatDataElementBackground(this.requestor);
    }

    getMedian(list) {
        if (list.length === 0)
            return null;
        let sorted = list.slice().sort(function (first, second) {
            return first - second;
        });
        let middle = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }

    updateLegend(legend, statistics) {
        let definitions = {id: 1};
        let previousSource = legend.data[legend.options.activeSource];
        let previous = previousSource ? previousSource.getSet(legend.options.activeSet) : {};
        let emptyLegend = legend.requestor.querySelector('.swac_datadescription_empty_legend');
        let defaultCheck = emptyLegend && emptyLegend.querySelector('.swac_datadescription_datacheck');
        const middleField = legend.requestor.querySelector('[data-statistic="medianValue"]');
        const labelKey = this.statisticMode + 'Label';
        const middleLabel = SWAC.lang.getTranslationForId('Heatmap.' + labelKey) || defaultLabels[labelKey];
        if (middleField) {
            middleField.setAttribute('data-label', middleLabel);
            const labelInput = middleField.parentNode.querySelector('.swac_datadescription_value_txt');
            if (labelInput)
                labelInput.value = middleLabel;
        }
        for (const [attribute, min, median, max, mean] of statistics) {
            let oldDefinition = previous[attribute];
            if (oldDefinition && oldDefinition.autoCalculate === false) {
                definitions[attribute] = oldDefinition;
                continue;
            }
            let automatic = oldDefinition ? oldDefinition.autoCalculate !== false : !defaultCheck || defaultCheck.checked;
            if (!automatic) {
                let manual = {txt_title: attribute, txt_desc: '', visualise: true,
                    autoCalculate: false, calcmode: '<', includeMax: true, values: {}};
                let valid = true;
                for (let field of legend.requestor.querySelectorAll('[data-statistic]')) {
                    let input = field.parentNode.querySelector('.swac_datadescription_value_value');
                    let value = input?.dataset.valueKey ?? input?.value;
                    if (!input || value.trim() === '' || !Number.isFinite(Number(value))) {
                        valid = false;
                        break;
                    }
                    manual.values[String(Number(value))] = {
                        col: field.value || field.getAttribute('data-color'),
                        txt: field.getAttribute('data-label')
                    };
                }
                if (valid && Object.keys(manual.values).length > 0)
                    definitions[attribute] = manual;
                continue;
            }
            {
                const center = this.statisticMode === 'mean' ? mean : median;
                let limits = {
                    minValue: (min + center) / 2,
                    medianValue: (max + center) / 2,
                    maxValue: max
                };
                let definition = {
                    txt_title: attribute,
                    txt_desc: legend.formatLegendValue(min) + ' - ' + legend.formatLegendValue(max),
                    visualise: true,
                    autoCalculate: true,
                    minValue: min,
                    medianValue: median,
                    maxValue: max,
                    calcmode: '<',
                    includeMax: true,
                    values: {}
                };
                for (let field of legend.requestor.querySelectorAll('[data-statistic]')) {
                    let statistic = field.getAttribute('data-statistic');
                    if (min === max && statistic !== 'minValue')
                        continue;
                    let value = limits[statistic];
                    let key = String(value);
                    if (!definition.values[key]) {
                        definition.values[key] = {
                            col: field.value || field.getAttribute('data-color'),
                            txt: field.getAttribute('data-label')
                        };
                    }
                }
                definitions[attribute] = definition;
            }
        }
        legend.removeAllData();
        legend.options.activeSource = null;
        legend.options.activeSet = null;
        if (Object.keys(definitions).length > 1)
            legend.addData(this.requestor.id + '_legend', [definitions]);
        for (let element of legend.requestor.querySelectorAll('.swac_repeatedForLegend:not(.swac_datadescription_empty_legend)'))
            element.remove();
        let template = legend.requestor.querySelector('.swac_repeatForLegend');
        for (let attribute in definitions) {
            if (attribute !== 'id')
                legend.addNewAttributeElementToLegend(template, definitions, attribute);
        }
        if (Object.keys(definitions).length === 1 && legend.options.showWhenNoData)
            legend.getLegend();
    }

    delete() {
        this.deleted = true;
        this.statisticModeSelector?.remove();
        this.legendWorker?.terminate();
        this.endViOb.disconnect();
        this.pendingRows.clear();
        this.rowsBySet.clear();
        window.swac.loadedComponents.delete(this.requestor.id);
        if (this.options.mode === 'categories') {
            this.requestor.removeEventListener('click', this.categoryClick);
            super.delete();
            return;
        }
        let element = document.getElementById(this.options.datadescription);
        if (element && this.legendChangeHandler)
            element.removeEventListener('change', this.legendChangeHandler);
        if (element && element.swac_comp) {
            let thisRef = this;
            element.swac_comp.formatedDataElements = element.swac_comp.formatedDataElements.filter(function (curElement) {
                return curElement !== thisRef.requestor;
            });
        }
        super.delete();
    }
}
