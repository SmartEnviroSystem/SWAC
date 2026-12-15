import SWAC from '../../swac.js';
import View from '../../View.js';
import Msg from '../../Msg.js';
import Model from '../../Model.js';

// Period preset when showPeriod is active
const DEFAULT_PERIOD_DAYS = 30;

/**
 * Formats a date as value for an input of type datetime-local (local time).
 */
function toInputValue(date) {
    let pad = number => String(number).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
            + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

/**
 * Gets the start of the day, month or year the date is in.
 */
function startOfUnit(date, unit) {
    let start = new Date(date);
    start.setHours(0, 0, 0, 0);
    if (unit === 'month' || unit === 'year')
        start.setDate(1);
    if (unit === 'year')
        start.setMonth(0);
    return start;
}

/**
 * Adds days, months or years. From the first of a month no month is skipped.
 */
function addUnits(date, unit, count) {
    let moved = new Date(date);
    if (unit === 'day')
        moved.setDate(moved.getDate() + count);
    else if (unit === 'month')
        moved.setMonth(moved.getMonth() + count);
    else
        moved.setFullYear(moved.getFullYear() + count);
    return moved;
}

/**
 * Names the day, month or year the date is in, e.g. November 2026.
 */
function unitText(date, unit) {
    if (unit === 'day')
        return date.toLocaleDateString(undefined, {weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric'});
    if (unit === 'month')
        return date.toLocaleDateString(undefined, {month: 'long', year: 'numeric'});
    return String(date.getFullYear());
}

/**
 * Selects a dataset (e.g. a device) and an attribute of the collection that
 * dataset references (e.g. a measured value).
 *
 * The selectable datasets come from the FROM clause of the requestor. When a
 * dataset is selected, the definition of its collection is loaded over the
 * Model, so the attributes always match the selected dataset.
 *
 * Datasets need the attributes id, name and data_collection. Sources using
 * other names can be mapped with the general option attributeRenames.
 */
export default class Dataselect extends View {

    constructor(options = {}) {
        super(options);
        this.name = 'Dataselect';
        this.desc.text = 'Selects a dataset (e.g. a device) and an attribute of the collection the dataset references (e.g. a measured value). The attributes are loaded from the data source whenever the selected dataset changes. Optionally also a period, with from and till or by paging through days, months or years.';
        this.desc.developers = 'WebEng 2026/2027 Thema 3 (HSBI)';
        this.desc.license = 'GNU Lesser General Public License';

        this.desc.templates[0] = {
            name: 'dataselect',
            desc: 'Selectboxes for dataset, attribute and time attribute, the period inputs and the unit with arrows in one row. The visible fields share the width the page gives the component.'
        };
        this.desc.reqPerTpl[0] = {
            selc: '.swac_dataselect_set',
            desc: 'Select element offering the datasets. Needs an option with class swac_repeatForSet.'
        };
        this.desc.reqPerTpl[1] = {
            selc: '.swac_dataselect_attr',
            desc: 'Select element offering the attributes of the selected datasets collection.'
        };
        this.desc.optPerTpl[0] = {
            selc: '.swac_dataselect_attrarea',
            desc: 'Area around the attribute selection, hidden when showAttribute is false.'
        };
        this.desc.optPerTpl[1] = {
            selc: '.swac_dataselect_time',
            desc: 'Select element for the time attribute, used when the collection has no attribute named like defaultTimeAttr.'
        };
        this.desc.optPerTpl[2] = {
            selc: '.swac_dataselect_timearea',
            desc: 'Area around the time attribute selection, only shown when the collection has no attribute named like defaultTimeAttr.'
        };
        this.desc.optPerTpl[3] = {
            selc: '.swac_dataselect_from',
            desc: 'Input (datetime-local) for the start of the period, used when showPeriod is true.'
        };
        this.desc.optPerTpl[4] = {
            selc: '.swac_dataselect_to',
            desc: 'Input (datetime-local) for the end of the period, used when showPeriod is true.'
        };
        this.desc.optPerTpl[5] = {
            selc: '.swac_dataselect_periodarea',
            desc: 'Areas around the period inputs and the unit, shown when showPeriod is true. Without showPeriodInputs only the one with class swac_dataselect_unitarea is shown.'
        };
        this.desc.optPerTpl[6] = {
            selc: '.swac_dataselect_unitarea',
            desc: 'Area around the unit selection and the arrows, hidden when periodUnits is empty.'
        };
        this.desc.optPerTpl[7] = {
            selc: '.swac_dataselect_unit',
            desc: 'Select element for the unit (free, day, month, year). Its options name the selected day, month or year, e.g. "Month: November 2026".'
        };
        this.desc.optPerTpl[8] = {
            selc: '.swac_dataselect_prev',
            desc: 'Button moving the period one unit back.'
        };
        this.desc.optPerTpl[9] = {
            selc: '.swac_dataselect_next',
            desc: 'Button moving the period one unit forward.'
        };
        this.desc.reqPerSet[0] = {
            name: 'id',
            desc: 'Identifies the dataset.'
        };
        this.desc.reqPerSet[1] = {
            name: 'data_collection',
            desc: 'Name of the collection the dataset references. Map other attribute names with the option attributeRenames.'
        };
        this.desc.optPerSet[0] = {
            name: 'name',
            desc: 'Name shown for the dataset. Map other attribute names with the option attributeRenames.'
        };

        this.desc.opts[0] = {
            name: 'attributeTypes',
            desc: 'Types of attributes offered for selection. null (default) offers all attributes except the time attribute.',
            example: ['int2', 'int4', 'int8', 'float4', 'float8', 'numeric']
        };
        if (typeof options.attributeTypes === 'undefined')
            this.options.attributeTypes = null;
        this.desc.opts[1] = {
            name: 'excludedAttributes',
            desc: 'Attributes never offered for selection.'
        };
        if (!options.excludedAttributes)
            this.options.excludedAttributes = ['id', 'oo_id'];
        this.desc.opts[2] = {
            name: 'defaultTimeAttr',
            desc: 'Name of the time attribute. If the collection has it, it is used without asking. Otherwise the user selects the time attribute.'
        };
        if (!options.defaultTimeAttr)
            this.options.defaultTimeAttr = 'ts';
        this.desc.opts[3] = {
            name: 'showAttribute',
            desc: 'If false only the dataset is selected.'
        };
        if (typeof options.showAttribute === 'undefined')
            this.options.showAttribute = true;
        this.desc.opts[4] = {
            name: 'urlParam',
            desc: 'Name of the URL parameter holding the id of the dataset to preselect. The parameters attribute, start and end (format 2026-11-25T00:00) preselect the attribute and the period. The URL is kept up to date with the selection, so it can be shared. null disables both.'
        };
        if (typeof options.urlParam === 'undefined')
            this.options.urlParam = 'oo_id';
        this.desc.opts[5] = {
            name: 'attributeRequired',
            desc: 'If true an attribute has to be selected and is selected automatically when there is only one. If false (default) selecting an attribute is optional.'
        };
        if (typeof options.attributeRequired === 'undefined')
            this.options.attributeRequired = false;
        this.desc.opts[6] = {
            name: 'showPeriod',
            desc: 'If true the user also selects a period: from and till (preset to the last ' + DEFAULT_PERIOD_DAYS + ' days or to periodUnit) and next to it the unit with arrows (see periodUnits, showPeriodInputs). Both are required and from has to be before till.'
        };
        if (typeof options.showPeriod === 'undefined')
            this.options.showPeriod = false;
        this.desc.opts[7] = {
            name: 'multiple',
            desc: 'If true several datasets can be selected in a dropdown with checkboxes. The dropdown has a search field and scrolls when there are many datasets. Only attributes all their collections have are offered. The URL parameter holds the ids separated by commas.'
        };
        if (typeof options.multiple === 'undefined')
            this.options.multiple = false;
        this.desc.opts[8] = {
            name: 'filterAttribute',
            desc: 'Attribute of the collections holding the id of the dataset, for collections several datasets share. getSelection() delivers a matching filter (neoeq, so collections without the attribute are not filtered). null disables the filter.'
        };
        if (typeof options.filterAttribute === 'undefined')
            this.options.filterAttribute = 'oo_id';
        this.desc.opts[9] = {
            name: 'periodUnits',
            desc: 'Units offered next to the period (day, month, year). Choosing one selects the whole day, month or year the start is in, the arrows move the period by one unit. Without a unit (free) the arrows move it by its own length. When the component is inside a form, every step submits the form, so the page loads the new period at once. An empty list hides the selection.'
        };
        if (typeof options.periodUnits === 'undefined')
            this.options.periodUnits = ['day', 'month', 'year'];
        this.desc.opts[10] = {
            name: 'periodUnit',
            desc: 'Unit preset when the URL holds no period, e.g. year for the current year. null (default) presets the last ' + DEFAULT_PERIOD_DAYS + ' days.',
            type: 'String',
            example: 'year'
        };
        if (typeof options.periodUnit === 'undefined')
            this.options.periodUnit = null;
        this.desc.opts[11] = {
            name: 'showPeriodInputs',
            desc: 'If false the inputs for from and till are hidden and the period is only chosen with the unit and the arrows. Without periodUnit the current month is preset.'
        };
        if (typeof options.showPeriodInputs === 'undefined')
            this.options.showPeriodInputs = true;
        this.desc.opts[12] = {
            name: 'attributeInfo',
            desc: 'Translation key of the info text of the attribute selection, for pages that give the attribute a special meaning. Without translation the value is shown as text. null (default) uses the general text.',
            type: 'String',
            example: 'data_availability_info_attribute'
        };
        if (typeof options.attributeInfo === 'undefined')
            this.options.attributeInfo = null;

        this.desc.funcs[0] = {
            name: 'getSelection',
            desc: 'Gets the current selection.',
            returns: {
                desc: 'Object with id, set, name, collection, filter (of the first selected dataset), sets (all selected datasets, each with id, set, name, collection, filter), attribute, timeAttr, from and to (from and to as local datetime strings like 2026-10-01T00:00, null without showPeriod), unit (day, month or year when the period is exactly one of them, otherwise null) or null if no dataset is selected.',
                type: 'Object'
            }
        };
        this.desc.funcs[1] = {
            name: 'setSelection',
            desc: 'Selects a dataset and optionally an attribute.',
            params: [
                {name: 'id', desc: 'Id of the dataset to select, with option multiple also a list of ids', type: 'String|String[]'},
                {name: 'attribute', desc: 'Name of the attribute to select (optional)', type: 'String'}
            ],
            returns: {
                desc: 'Promise that resolves when the attributes are loaded.',
                type: 'Promise'
            }
        };
        this.desc.funcs[2] = {
            name: 'getAttributes',
            desc: 'Gets the attribute definitions of the selected datasets collection, including the ones not offered for selection.',
            returns: {
                desc: 'List of attribute definitions ({name, type, ...}) as delivered by the data source, empty if nothing is loaded.',
                type: 'Object[]'
            }
        };
        this.desc.funcs[3] = {
            name: 'setPeriod',
            desc: 'Selects the whole day, month or year a date is in (needs showPeriod). Like the arrows it fires the changed event and submits the surrounding form.',
            params: [
                {name: 'date', desc: 'Date inside the period', type: 'Date'},
                {name: 'unit', desc: 'day, month or year', type: 'String'},
                {name: 'apply', desc: 'If false the change is neither announced nor submitted (default true)', type: 'Boolean'}
            ]
        };

        this.desc.events[0] = {
            name: 'swac_REQUESTOR_ID_dataselect_changed',
            desc: 'Fired when the dataset, the attribute, the time attribute or the period changed. When the dataset changed, the event is fired after its attributes are loaded.',
            data: 'Delivers the new selection (in selection, see getSelection()) and what changed (in changed: set, attribute, timeattr or period).'
        };

        // Internal attributes
        this.sets = new Map();
        this.attributes = [];
        this.pendingAttribute = null;
        this.loadingCollection = null;
    }

    init() {
        return new Promise((resolve, reject) => {
            this.setSelect = this.requestor.querySelector('.swac_dataselect_set');
            this.attrSelect = this.requestor.querySelector('.swac_dataselect_attr');
            this.timeSelect = this.requestor.querySelector('.swac_dataselect_time');
            if (!this.setSelect || !this.attrSelect) {
                Msg.error('Dataselect', 'The template needs the elements .swac_dataselect_set and .swac_dataselect_attr.', this.requestor);
                resolve();
                return;
            }

            let attrArea = this.requestor.querySelector('.swac_dataselect_attrarea');
            if (attrArea && !this.options.showAttribute)
                attrArea.hidden = true;
            this.showTimeArea(false);
            // The info texts follow the use: several devices, or an attribute with a special meaning on the page
            if (this.options.multiple)
                this.setInfo(this.setSelect.parentElement.querySelector('[uk-tooltip]'), 'Dataselect.info_set_multiple', 'The devices whose data is used, several can be selected.');
            if (attrArea && this.options.attributeInfo)
                this.setInfo(attrArea.querySelector('[uk-tooltip]'), this.options.attributeInfo, this.options.attributeInfo);

            // Transfer required attribute from SWA-Statement to the dataset selection (allows browser check of required inputs)
            if (this.requestor.hasAttribute('required'))
                this.setSelect.required = true;
            if (this.options.multiple) {
                this.setSelect.multiple = true;
                // The placeholder option would be selectable in a list
                let placeholder = this.setSelect.querySelector('option[value=""]');
                if (placeholder)
                    placeholder.remove();
                this.initMultiple();
            }
            if (this.options.attributeRequired && this.options.showAttribute)
                this.attrSelect.required = true;

            this.setSelect.addEventListener('change', this.onSetChange.bind(this));
            this.attrSelect.addEventListener('change', this.notifyChange.bind(this, 'attribute'));
            if (this.timeSelect)
                this.timeSelect.addEventListener('change', this.notifyChange.bind(this, 'timeattr'));

            this.fromInput = this.requestor.querySelector('.swac_dataselect_from');
            this.toInput = this.requestor.querySelector('.swac_dataselect_to');
            if (this.options.showPeriod && this.fromInput && this.toInput)
                this.initPeriod();

            // Preselect after the datasets are loaded
            let thisRef = this;
            window.swac.reactions.addReaction(function () {
                thisRef.preselectFromUrl();
            }, this.requestor.id);

            resolve();
        });
    }

    /**
     * Remembers the dataset for getSelection().
     *
     * @param {WatchableSet} set Set that was added
     * @param {DOMElement[]} repeateds Option elements created for the set
     */
    afterAddSet(set, repeateds) {
        this.sets.set(String(set.id), set);
        this.addCheckbox(set);
        super.afterAddSet(set, repeateds);
    }

    /**
     * Shows a button with a dropdown of checkboxes instead of the list box.
     * The select stays the holder of the selection.
     */
    initMultiple() {
        // Not display:none, so the browser can still point to it when it is required and empty
        Object.assign(this.setSelect.style, {position: 'absolute', opacity: 0, width: '1px', height: '1px', pointerEvents: 'none'});
        this.setSelect.tabIndex = -1;
        this.multiButton = document.createElement('button');
        this.multiButton.type = 'button';
        this.multiButton.className = 'uk-select uk-text-left uk-text-truncate';
        this.multiList = document.createElement('ul');
        this.multiList.className = 'uk-list uk-margin-remove';
        // With many datasets the list scrolls instead of growing out of the window
        Object.assign(this.multiList.style, {maxHeight: '50vh', overflowY: 'auto'});
        let dropdown = document.createElement('div');
        dropdown.setAttribute('uk-dropdown', 'mode: click; pos: bottom-justify');
        dropdown.append(this.createSearch(dropdown), this.multiList);
        this.setSelect.after(this.multiButton, dropdown);
        for (let set of this.sets.values())
            this.addCheckbox(set);
        this.multiList.addEventListener('change', evt => {
            for (let option of this.setSelect.options) {
                if (option.value === evt.target.value)
                    option.selected = evt.target.checked;
            }
            this.onSetChange();
        });
        // A form reset restores the select without firing change
        let form = this.requestor.closest('form');
        if (form)
            form.addEventListener('reset', () => setTimeout(() => this.updateMultiple(), 0));
        this.updateMultiple();
    }

    /**
     * Creates the search field of the dropdown, it shows only the datasets whose name contains the text.
     *
     * @param {DOMElement} dropdown Dropdown the field is placed in, it gets the focus when opened
     * @returns {DOMElement} Search field
     */
    createSearch(dropdown) {
        let search = document.createElement('input');
        search.type = 'search';
        search.className = 'uk-input uk-form-small uk-margin-small-bottom';
        search.placeholder = this.getText('search', 'Search ...');
        search.setAttribute('swac_lang_id_placeholder', 'Dataselect.search');
        search.addEventListener('input', () => {
            let text = search.value.trim().toLowerCase();
            for (let item of this.multiList.children)
                item.hidden = text !== '' && !item.textContent.toLowerCase().includes(text);
        });
        // Enter would submit the form around
        search.addEventListener('keydown', evt => {
            if (evt.key === 'Enter')
                evt.preventDefault();
        });
        dropdown.addEventListener('shown', () => search.focus());
        return search;
    }

    addCheckbox(set) {
        if (!this.multiList)
            return;
        let box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'uk-checkbox uk-margin-small-right';
        box.value = String(set.id);
        let label = document.createElement('label');
        label.append(box, set.name);
        let item = document.createElement('li');
        item.appendChild(label);
        this.multiList.appendChild(item);
    }

    /**
     * Shows the selection of the select in the checkboxes and the button.
     */
    updateMultiple() {
        if (!this.multiList)
            return;
        let selected = this.selectedSets();
        for (let box of this.multiList.querySelectorAll('input'))
            box.checked = selected.some(set => String(set.id) === box.value);
        this.multiButton.textContent = selected.length > 0
                ? selected.map(set => set.name).join(', ') : this.getText('chooseset', 'Select device');
    }

    /**
     * Shows the period inputs, presets the last days and registers the checks.
     */
    initPeriod() {
        for (let curArea of this.requestor.querySelectorAll('.swac_dataselect_periodarea')) {
            // Without inputs only the unit with the arrows is shown
            if (this.options.showPeriodInputs || curArea.classList.contains('swac_dataselect_unitarea'))
                curArea.hidden = false;
        }
        let to = new Date();
        let from = new Date(to.getTime() - DEFAULT_PERIOD_DAYS * 24 * 60 * 60 * 1000);
        // defaultValue is what a form reset restores
        this.fromInput.defaultValue = this.fromInput.value = toInputValue(from);
        this.toInput.defaultValue = this.toInput.value = toInputValue(to);
        this.fromInput.required = true;
        this.toInput.required = true;

        for (let curInput of [this.fromInput, this.toInput]) {
            curInput.addEventListener('change', () => {
                this.checkPeriod();
                this.notifyChange('period');
            });
        }
        // A form reset restores the inputs without firing change
        let form = this.requestor.closest('form');
        if (form)
            form.addEventListener('reset', () => setTimeout(() => this.checkPeriod(), 0));
        this.initUnits();
    }

    /**
     * Shows the unit selection with the arrows for moving the period.
     */
    initUnits() {
        this.unitSelect = this.requestor.querySelector('.swac_dataselect_unit');
        let area = this.requestor.querySelector('.swac_dataselect_unitarea');
        if (!this.unitSelect || !area)
            return;
        if (this.options.periodUnits.length === 0) {
            area.hidden = true;
            this.unitSelect = null;
            return;
        }
        // Without inputs there is no free period, the info describes paging only
        let info = area.querySelector('[uk-tooltip]');
        if (info && !this.options.showPeriodInputs) {
            info.setAttribute('swac_lang_id_uk-tooltip', 'Dataselect.info_unit_paging');
            info.setAttribute('uk-tooltip', this.getText('info_unit_paging', 'Shows which day, month or year is displayed.'));
        }
        for (let option of [...this.unitSelect.options]) {
            // A free period needs the inputs
            if ((option.value && !this.options.periodUnits.includes(option.value)) || (!option.value && !this.options.showPeriodInputs))
                option.remove();
            // The texts are set by updateUnitTexts(), the translation would overwrite them
            else if (option.value)
                option.removeAttribute('swac_lang');
        }
        if (this.presetUnit())
            this.setPeriod(new Date(), this.presetUnit(), false);
        this.unitSelect.addEventListener('change', () => {
            if (this.unitSelect.value)
                this.setPeriod(new Date(this.fromInput.value), this.unitSelect.value);
        });
        this.requestor.querySelector('.swac_dataselect_prev').addEventListener('click', () => this.movePeriod(-1));
        this.requestor.querySelector('.swac_dataselect_next').addEventListener('click', () => this.movePeriod(1));
        // A changed input may no longer be a whole unit
        for (let curInput of [this.fromInput, this.toInput])
            curInput.addEventListener('change', () => this.showUnit());
    }

    /**
     * Selects the whole day, month or year the date is in.
     *
     * @param {Date} date Date inside the period
     * @param {String} unit day, month or year
     * @param {Boolean} apply If true (default) the change is announced and the form submitted
     */
    setPeriod(date, unit, apply = true) {
        let start = startOfUnit(isNaN(date) ? new Date() : date, unit);
        this.fromInput.value = toInputValue(start);
        this.toInput.value = toInputValue(addUnits(start, unit, 1));
        this.showUnit();
        if (apply)
            this.applyPeriod();
    }

    /**
     * Moves the period by its unit, or by its length if it is not a whole unit.
     *
     * @param {Number} steps Negative moves back
     */
    movePeriod(steps) {
        let from = new Date(this.fromInput.value);
        let to = new Date(this.toInput.value);
        if (isNaN(from) || isNaN(to))
            return;
        let unit = this.unitSelect.value;
        if (unit) {
            this.setPeriod(addUnits(from, unit, steps), unit);
            return;
        }
        let length = to - from;
        this.fromInput.value = toInputValue(new Date(from.getTime() + steps * length));
        this.toInput.value = toInputValue(new Date(to.getTime() + steps * length));
        this.applyPeriod();
    }

    /**
     * @returns {String} Unit preset when the URL holds no period, null for the last days
     */
    presetUnit() {
        if (this.options.periodUnit || this.options.showPeriodInputs)
            return this.options.periodUnit;
        return this.options.periodUnits.includes('month') ? 'month' : this.options.periodUnits[0];
    }

    /**
     * Shows the unit the period exactly matches, free otherwise.
     */
    showUnit() {
        if (!this.unitSelect)
            return;
        this.unitSelect.value = this.detectUnit() || '';
        this.updateUnitTexts();
    }

    /**
     * Shows in the unit selection which day, month or year each unit selects,
     * e.g. "Month: November 2026", so the current position stays visible.
     */
    updateUnitTexts() {
        let from = new Date(this.fromInput.value);
        for (let option of this.unitSelect.options) {
            if (!option.value)
                continue;
            let name = this.getText('unit_' + option.value, option.value);
            option.textContent = isNaN(from) ? name : name + ': ' + unitText(from, option.value);
        }
    }

    /**
     * @returns {String} day, month or year if the period is exactly one of them, otherwise null
     */
    detectUnit() {
        if (!this.options.showPeriod || !this.fromInput || !this.toInput)
            return null;
        let from = new Date(this.fromInput.value);
        if (isNaN(from))
            return null;
        for (let curUnit of this.options.periodUnits) {
            if (startOfUnit(from, curUnit).getTime() === from.getTime()
                    && toInputValue(addUnits(from, curUnit, 1)) === this.toInput.value)
                return curUnit;
        }
        return null;
    }

    /**
     * Announces the new period and loads it at once by submitting the form.
     */
    applyPeriod() {
        this.checkPeriod();
        this.notifyChange('period');
        let form = this.requestor.closest('form');
        if (form && this.getSelection())
            form.requestSubmit();
    }

    /**
     * Lets the browser block form submits while from is not before to.
     */
    checkPeriod() {
        let from = this.fromInput.value;
        let to = this.toInput.value;
        let invalid = from && to && from >= to;
        this.toInput.setCustomValidity(invalid ? this.getText('periodinvalid', 'The start must be before the end.') : '');
    }

    getText(key, fallback) {
        let dict = SWAC.lang.dict.Dataselect;
        return (dict && dict[key]) || fallback;
    }

    /**
     * Replaces the info text of an icon. The key is kept, so a later change of the language translates it.
     *
     * @param {DOMElement} icon Element with uk-tooltip
     * @param {String} key Translation key, e.g. Dataselect.info_set_multiple or a key of the page
     * @param {String} fallback Text if the key is not translated
     */
    setInfo(icon, key, fallback) {
        if (!icon)
            return;
        icon.setAttribute('swac_lang_id_uk-tooltip', key);
        icon.setAttribute('uk-tooltip', SWAC.lang.getTranslationForId(key) || fallback);
    }

    /**
     * Creates an option element.
     *
     * @param {String} value Value of the option
     * @param {String} text Text of the option, fallback if langKey is given
     * @param {String} langKey Key of the text in the language files (optional)
     * @returns {DOMElement} Option element
     */
    createOption(value, text, langKey = null) {
        let option = document.createElement('option');
        option.value = value;
        option.textContent = langKey ? this.getText(langKey, text) : text;
        // Lets SWAC translate the text again when the language is changed
        if (langKey)
            option.setAttribute('swac_lang', 'Dataselect.' + langKey);
        return option;
    }

    showTimeArea(show) {
        let timeArea = this.requestor.querySelector('.swac_dataselect_timearea');
        if (timeArea)
            timeArea.hidden = !show;
    }

    resetAttributes(langKey, fallback) {
        this.attributes = [];
        this.attrSelect.innerHTML = '';
        this.attrSelect.appendChild(this.createOption('', fallback, langKey));
        this.attrSelect.disabled = true;
        if (this.timeSelect) {
            this.timeSelect.innerHTML = '';
            this.timeSelect.disabled = true;
        }
        this.showTimeArea(false);
    }

    preselectFromUrl() {
        if (!this.options.urlParam)
            return;
        let params = new URLSearchParams(window.location.search);
        // The period is set first, so the change event of the dataset already carries it
        if (this.options.showPeriod && this.fromInput && this.toInput) {
            for (let [input, name] of [[this.fromInput, 'start'], [this.toInput, 'end']]) {
                if (params.get(name))
                    input.value = params.get(name);
                // An invalid date leaves the input empty, then the preset stays
                if (!input.value)
                    input.value = input.defaultValue;
            }
            this.checkPeriod();
            this.showUnit();
            // Without inputs only whole units can be selected
            if (!this.options.showPeriodInputs && this.unitSelect && !this.detectUnit())
                this.setPeriod(new Date(this.fromInput.value), this.presetUnit(), false);
        }
        let ids = (params.get(this.options.urlParam) || '').split(',').filter(id => this.sets.has(id));
        if (!this.options.multiple)
            ids = ids.slice(0, 1);
        if (ids.length > 0 && ids.join(',') !== this.selectedSets().map(set => String(set.id)).join(','))
            this.setSelection(ids, params.get('attribute'));
    }

    /**
     * Writes the selection into the URL, so the address can be shared.
     */
    writeToUrl() {
        let selection = this.getSelection();
        let values = {
            [this.options.urlParam]: selection && selection.sets.map(set => set.id).join(','),
            attribute: selection && selection.attribute,
            start: selection && selection.from,
            end: selection && selection.to
        };
        let params = new URLSearchParams(window.location.search);
        for (let name in values) {
            if (values[name])
                params.set(name, values[name]);
            else
                params.delete(name);
        }
        history.replaceState(history.state, '', '?' + params.toString() + window.location.hash);
    }

    /**
     * Loads the attributes of the selected datasets collection.
     *
     * @returns {Promise} Resolves when the attributes are shown
     */
    onSetChange() {
        this.updateMultiple();
        let sets = this.selectedSets();
        if (sets.length === 0) {
            this.loadingCollection = null;
            this.resetAttributes('choosesetfirst', 'Select device first');
            this.notifyChange('set');
            return Promise.resolve();
        }
        let withoutCollection = sets.find(set => !set.data_collection);
        if (withoutCollection) {
            Msg.error('Dataselect', 'Dataset >' + withoutCollection.id + '< has no attribute >data_collection<.', this.requestor);
            this.resetAttributes('structureerror', 'The data structure could not be loaded.');
            this.notifyChange('set');
            return Promise.resolve();
        }

        this.resetAttributes('loading', 'Loading ...');
        let collections = [...new Set(sets.map(set => set.data_collection))];
        let collection = collections.join(',');
        this.loadingCollection = collection;
        let thisRef = this;
        return Promise.all(collections.map(curCollection => Model.getValueDefinitions({fromName: curCollection}))).then(function (allDefinitions) {
            // Ignore the answer if another dataset was selected meanwhile
            if (thisRef.loadingCollection !== collection)
                return;
            // Only attributes every selected collection has can be used for all datasets
            let lists = allDefinitions.map(definitions => definitions || []);
            thisRef.attributes = lists[0].filter(curAttr => lists.every(list => list.some(other => other.name === curAttr.name)));
            thisRef.renderAttributes(thisRef.attributes);
            thisRef.notifyChange('set');
        }).catch(function (error) {
            if (thisRef.loadingCollection !== collection)
                return;
            Msg.error('Dataselect', 'Could not load the definition of >' + collection + '<: ' + error, thisRef.requestor);
            thisRef.resetAttributes('structureerror', 'The data structure could not be loaded.');
            thisRef.notifyChange('set');
        });
    }

    /**
     * Fills the attribute and time attribute selection.
     *
     * @param {Object[]} definitions Attribute definitions of the collection
     */
    renderAttributes(definitions) {
        let timeAttr = this.options.defaultTimeAttr;
        let hasTimeAttr = definitions.some(curAttr => curAttr.name === timeAttr);
        let names = [];
        let values = [];
        for (let curAttr of definitions) {
            if (this.options.excludedAttributes.includes(curAttr.name))
                continue;
            names.push(curAttr.name);
            if (curAttr.name === timeAttr)
                continue;
            if (!this.options.attributeTypes || this.options.attributeTypes.includes(curAttr.type))
                values.push(curAttr.name);
        }
        names.sort();
        values.sort();

        this.attrSelect.innerHTML = '';
        if (values.length === 0) {
            this.attrSelect.appendChild(this.createOption('', 'No matching values', 'noattributes'));
        } else {
            if (this.options.attributeRequired)
                this.attrSelect.appendChild(this.createOption('', 'Select measured value', 'chooseattribute'));
            else
                this.attrSelect.appendChild(this.createOption('', 'No column (optional)', 'noattribute'));
            for (let curName of values)
                this.attrSelect.appendChild(this.createOption(curName, curName));
            this.attrSelect.disabled = false;
            if (this.pendingAttribute && values.includes(this.pendingAttribute))
                this.attrSelect.value = this.pendingAttribute;
            else if (this.options.attributeRequired && values.length === 1)
                this.attrSelect.value = values[0];
        }
        this.pendingAttribute = null;

        // The time attribute is used without asking if the collection has it,
        // otherwise the user decides which attribute holds the time
        if (this.timeSelect) {
            // Common attributes of several datasets without the time attribute are never their time
            let noCommonTime = !hasTimeAttr && this.selectedSets().length > 1;
            this.timeSelect.innerHTML = '';
            if (hasTimeAttr) {
                this.timeSelect.appendChild(this.createOption(timeAttr, timeAttr));
            } else if (noCommonTime) {
                this.timeSelect.appendChild(this.createOption('', 'No common time attribute', 'notimeattr'));
            } else {
                this.timeSelect.appendChild(this.createOption('', 'Select time attribute', 'choosetimeattr'));
                for (let curName of names)
                    this.timeSelect.appendChild(this.createOption(curName, curName));
            }
            this.timeSelect.disabled = hasTimeAttr || noCommonTime;
        }
        this.showTimeArea(!hasTimeAttr);
    }

    notifyChange(changed) {
        if (this.options.urlParam)
            this.writeToUrl();
        document.dispatchEvent(new CustomEvent('swac_' + this.requestor.id + '_dataselect_changed', {
            detail: {
                requestor: this,
                changed: changed,
                selection: this.getSelection()
            },
            bubbles: true
        }));
    }

    selectedSets() {
        return [...this.setSelect.selectedOptions].map(option => this.sets.get(option.value)).filter(Boolean);
    }

    getSelection() {
        let sets = this.selectedSets();
        if (sets.length === 0)
            return null;
        let filterFor = curSet => this.options.filterAttribute ? this.options.filterAttribute + ',neoeq,' + curSet.id : null;
        let set = sets[0];
        return {
            id: set.id,
            set: set,
            name: set.name,
            collection: set.data_collection,
            filter: filterFor(set),
            sets: sets.map(curSet => ({id: curSet.id, set: curSet, name: curSet.name, collection: curSet.data_collection, filter: filterFor(curSet)})),
            attribute: this.attrSelect.value || null,
            timeAttr: (this.timeSelect && this.timeSelect.value) || null,
            from: (this.options.showPeriod && this.fromInput && this.fromInput.value) || null,
            to: (this.options.showPeriod && this.toInput && this.toInput.value) || null,
            unit: this.detectUnit()
        };
    }

    setSelection(id, attribute = null) {
        let ids = String(id).split(',');
        for (let option of this.setSelect.options)
            option.selected = ids.includes(option.value);
        this.pendingAttribute = attribute;
        return this.onSetChange();
    }

    getAttributes() {
        return this.attributes;
    }
}
