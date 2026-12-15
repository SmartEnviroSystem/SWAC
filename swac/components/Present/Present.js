import SWAC from '../../swac.js';
import View from '../../View.js?ver=17.08.2026.9';
import Msg from '../../Msg.js';

export default class Present extends View {

    constructor(options = {}) {
        super(options);
        this.name = 'Present';
        if (typeof options.datadescription === 'string')
            this.options.datadescription = options.datadescription.replace(/^#/, '');
        this.rowsBySet = new Map();
        this.pendingRows = new Set();
        this.hiddenColorValues = new Map();
        this.legendAttributes = new Set();
        this.options.renderPageSize = Number(options.renderPageSize ?? 50);
        this.desc.text = 'Presents two dimensional datasets no matter of the number or names of columns. There are different templates for default presentation.';
        this.desc.developers = 'Florian Fehring (HSBI)';
        this.desc.license = 'GNU Lesser General Public License';
        this.setGuiFunctions([
            'filter', 'aggregation', 'computedColumns', 'datasource',
            'tableExport', 'settings', 'requestor'
        ]);

        this.desc.templates[0] = {
            name: 'table_per_dataset',
            desc: 'Creates a table for each dataset.'
        };
        this.desc.templates[1] = {
            name: 'card_per_dataset',
            desc: 'Creates a card for each dataset.'
        };
        this.desc.templates[2] = {
            name: 'table_for_all_datasets',
            desc: 'Creates a table which displays all datasets.'
        };
        this.desc.templates[3] = {
            name: 'hierarchical',
            desc: 'Creates a presentation of hierarchical data.'
        };
        this.desc.templates[4] = {
            name: 'flipdesktop_mobile',
            desc: 'View for data that automatically flips to a better view on desktop or mobile device size.'
        };

        this.desc.reqPerSet[0] = {
            name: '*',
            desc: 'at least one value as an attribute (named whatever you want)'
        };

        this.desc.optPerSet[0] = {
            name: 'id',
            desc: 'Datasets id. Required for ordering.'
        };

        this.desc.optPerSet[1] = {
            name: 'parent',
            desc: 'Parent set id. Required for ordering.'
        };
        this.desc.optPerSet[2] = {
            name: 'name',
            desc: 'Optional name of dataset, some templates show this.'
        };
        this.desc.optPerSet[3] = {
            name: 'icon',
            desc: 'When available icons are shown as picture.'
        };

        this.desc.opts[0] = {
            name: 'arangeable',
            desc: 'If true makes the presented data arangeable'
        };
        this.desc.opts[1] = {
            name: 'datadescription',
            desc: 'Optional legend ID with or without # to limit cell visibility changes to one Datadescription.',
            example: 'my_legend'
        };
        this.desc.opts[2] = {
            name: 'renderPageSize',
            desc: "Rows rendered per page with lazyLoadMode 'end'. Defaults to 50. Use 0 to render all loaded rows.",
            example: 50
        };
        this.desc.opts.push({
            name: 'rowHover',
            desc: 'Optional table row hover: 3% shading, plus 3% for expanded TableHierarchy groups.'
        });
        if (typeof options.arangeable === 'undefined')
            this.options.arangeable = false;

        if (!options.plugins) {
            this.options.plugins = new Map();
            this.options.plugins.set('TableHierarchy', {
                id: 'TableHierarchy',
                active: false
            });
            this.options.plugins.set('TableActions', {
                id: 'TableActions',
                active: false
            });
            this.options.plugins.set('TableSort', {
                id: 'TableSort',
                active: false
            });
            this.options.plugins.set('TableFilter', {
                id: 'TableFilter',
                active: false
            });
            this.options.plugins.set('FilterSort', {
                id: 'FilterSort',
                active: false
            });
            this.options.plugins.set('Datafilterbar', {
                id: 'Datafilterbar',
                active: false
            });
            this.options.plugins.set('DatasetAnalysis', {
                id: 'DatasetAnalysis',
                active: true
            });
        }
        this.enableGuiFunctions('Datafilterbar');
    }

    init() {
        return new Promise((resolve, reject) => {
            this.legendVisibilityHandler = event => {
                const legend = event.target;
                const {attribute, value, hidden} = event.detail;
                const key = JSON.stringify([legend.id, attribute, value]);
                const configured = this.options.datadescription && document.getElementById(this.options.datadescription);
                let legends = configured ? [configured] : Array.from(document.querySelectorAll('[swa]'))
                        .filter(source => source.swac_comp?.name === 'Datadescription');
                if (!configured && legends.length > 1)
                    legends = legends.filter(source => !this.options.datadescription
                            && source.swac_comp.formatedDataElements.includes(this.requestor));
                if (hidden) {
                    if (!legends.includes(legend))
                        return;
                    this.hiddenColorValues.set(key, {legend, attribute, valueKey: String(value)});
                } else if (!this.hiddenColorValues.delete(key)) {
                    return;
                }
                // Include untouched legends so the first click cannot hide another attribute.
                this.legendAttributes.clear();
                for (const source of legends) {
                    const description = source.swac_comp;
                    const {activeSource, activeSet} = description.options;
                    const definitions = description.data[activeSource]?.getSet(activeSet);
                    for (const name in definitions) {
                        const values = definitions[name]?.values;
                        if (values && Object.keys(values).length)
                            this.legendAttributes.add(name);
                    }
                }
                this.applyColorVisibility();
            };
            document.addEventListener('swac_datadescription_visibility', this.legendVisibilityHandler);
            if (this.options.rowHover === true) {
                this.requestor.classList.add('swac_present_rowhover');
                if (!document.getElementById('swac_present_rowhover_style')) {
                    const style = document.createElement('link');
                    style.id = 'swac_present_rowhover_style';
                    style.rel = 'stylesheet';
                    style.href = SWAC.config.swac_root + '/components/Present/rowhover.css?vers=' + SWAC.desc.version;
                    document.head.appendChild(style);
                }
            }
            // Add arangeable mechanism
            if (this.options.arangeable) {
                let gridelem = document.querySelector('#' + this.requestor.id + ' [uk-grid]');
                if (gridelem !== null) {
                    gridelem.setAttribute('uk-sortable', "handle: .uk-card");
                } else {
                    Msg.warn('present', 'Option >arangeable> for >'
                            + this.requestor.id + '< was set to true, but there is no '
                            + 'element in the template that is able to build '
                            + 'arangeable elements.', this.requestor);
                }
            }
            resolve();
        });
    }

    applyColorVisibility(rows, addedSet) {
        // Plugins may replace the original rows with a transformed table.
        const elements = rows || this.requestor.querySelectorAll(
                '.swac_repeatedForSet, .swac_repeatedForChild, .swac_datafilterbar_displayrow');
        for (const element of elements) {
            if (!rows && element.closest('[swa]') !== this.requestor)
                continue;
            const set = addedSet || element.swac_dataset
                    || this.data[element.getAttribute('swac_fromname')]?.getSet(element.getAttribute('swac_setid'));
            if (!set)
                continue;
            const hiddenAttributes = new Set();
            for (const {legend, attribute, valueKey} of this.hiddenColorValues.values()) {
                if (!(attribute in set) && !(attribute.split('.')[0] in set))
                    continue;
                const description = legend.swac_comp;
                const value = set[attribute] ?? description.getDescribedValue(set, attribute);
                if (value != null && value !== '' && description.getLegendValueKey(attribute, value) === valueKey)
                    hiddenAttributes.add(attribute);
            }
            let hasHiddenValue = false;
            let hasVisibleValue = false;
            for (const field of element.querySelectorAll('[swac_attrname], td[attrname], [swac_datafilterbar_col]')) {
                if (field.classList.contains('swac_repeatedForAttribute') || field.closest('[swa]') !== this.requestor
                        || field.closest('.swac_repeatedForSet, .swac_repeatedForChild, .swac_datafilterbar_displayrow') !== element)
                    continue;
                const attribute = field.getAttribute('swac_datafilterbar_col')
                        || field.getAttribute('swac_attrname') || field.getAttribute('attrname');
                // table_per_dataset stores the attribute on a label/value row.
                const parentCell = field.closest('td');
                const cell = field.matches('tr') ? field.lastElementChild
                        : parentCell && element.contains(parentCell) ? parentCell : field;
                const hidden = hiddenAttributes.has(attribute);
                cell?.classList.toggle('swac_legend_hidden', hidden);
                if (cell && !cell.hidden && (hidden || this.legendAttributes.has(attribute))) {
                    hasHiddenValue ||= hidden;
                    hasVisibleValue ||= !hidden;
                }
            }
            if (!element.matches('tr'))
                continue;
            // Only restore rows that the legend itself hid.
            if (hasHiddenValue && !hasVisibleValue) {
                if (!element.hidden) {
                    element.dataset.legendHidden = 'true';
                    element.hidden = true;
                }
            } else if (element.dataset.legendHidden) {
                delete element.dataset.legendHidden;
                element.hidden = false;
            }
        }
    }

    notifyAddSet(source, set) {
        const size = this.options.renderPageSize;
        if (this.options.lazyLoadMode !== 'end' || !Number.isInteger(size) || size <= 0
                || (!this.pendingRows.size && this.rowsBySet.size < size)) {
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
        this.renderNextPage();
        if (this.pendingRows.size || this.lastrequest)
            this.recheckEndMarker();
    }

    renderNextPage() {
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
        // Get repeateds if they are unkown
        if (!repeateds) {
            repeateds = this.requestor.querySelectorAll('[swac_setid="' + set.id + '"][swac_fromName="' + set.swac_fromName + '"]');
        }

        this.rowsBySet.set(set, repeateds);
        super.afterAddSet(set, repeateds);
        if (this.hiddenColorValues.size)
            this.applyColorVisibility(repeateds, set);
    }

    notifyDelSet(set) {
        this.pendingRows.delete(set);
        this.rowsBySet.delete(set);
        super.notifyDelSet(set);
    }

    delete() {
        document.removeEventListener('swac_datadescription_visibility', this.legendVisibilityHandler);
        this.hiddenColorValues.clear();
        this.endViOb.disconnect();
        this.endMarker = null;
        this.pendingRows.clear();
        this.rowsBySet.clear();
        super.delete();
    }
}
