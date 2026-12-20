import SWAC from '../../../../swac.js';
import Msg from '../../../../Msg.js';
import Plugin from '../../../../Plugin.js'

export default class LinechartSPL extends Plugin {
    
    formatDate(dateString) {
        const locale = SWAC.lang.activeLang === 'de'
            ? 'de-DE'
            : 'en-US';
    
    const date = new Date(dateString);

    if (isNaN(date.getTime())) {
        return dateString;
    }

    return new Intl.DateTimeFormat(locale, {
        dateStyle: 'short',
        timeStyle: 'medium'
    }).format(date);
}

    constructor(opts = {}) {
        super(opts);
        this.name = 'Charts/plugins/Linechart';
        this.desc.templates[0] = {
            name: 'linechart',
            style: false,
            desc: 'Default template createing a chartjs instance for linechart'
        };
        // Set default options
        this.desc.opts[0] = {
            name: 'showdatalabels',
            desc: 'If true the values of the data points are shown in the diagram'
        };
        this.options.showdatalabels = false;
        this.desc.opts[1] = {
            name: 'scales',
            desc: 'Scales to show at the diagram. Can be configured like documented at chart.js documentation.'
        };
        if (!opts.scales)
            this.options.scales = {};
        this.desc.opts[2] = {
            name: 'legend',
            desc: 'Legend configuration as specified in chart.js documentation (https://www.chartjs.org/docs/latest/configuration/legend.html)'
        };
        if (!opts.legend)
            this.options.legend = {
                display: true,
                labels: {
                    color: 'rgb(0, 0, 0)'
                }
            };
    }

    init() {
	let thisRef = this;
        return new Promise((resolve, reject) => {
            // Read optional chart settings from the host plugin configuration.
            let pluginConfig = thisRef.requestor.parent.swac_comp.options.plugins
            	.get(thisRef.requestor.pluginname)
                || thisRef.requestor.parent.swac_comp.options.plugins.get('Linechart');
            if (pluginConfig && pluginConfig.legend)
	    if (pluginConfig && typeof pluginConfig.sharedYAxis !== 'undefined') {
    	    	thisRef.options.sharedYAxis = pluginConfig.sharedYAxis;
	    }
            thisRef.options.legend = pluginConfig.legend;
	    if (pluginConfig && typeof pluginConfig.sharedYAxis !== 'undefined') {
    		thisRef.options.sharedYAxis = pluginConfig.sharedYAxis;
	    }
            // Check if content area is available
            if (!thisRef.contElements || thisRef.contElements.length === 0) {
                Msg.error('LinechartSPL', 'This plugin needs a contElement to insert the chart.', this.requestor);
            }
            resolve();
        });
    }

   

    afterAddSet(set, repeateds) {
        if (!this.chart) {
            this.initChart(set);
            return;
        }

        // Get component where this plugin instance belongs to
        let comp = this.requestor.parent.swac_comp;

        // Check if xAxis attr exists
        if (!set[comp.options.xAxisAttrName]) {
            Msg.error('LinechartSPL', 'The attribute >' + comp.options.xAxisAttrName + '< does not exists in dataset >' + set.swac_fromName + '[' + set.id + ']<. Cannot add set to chart.', comp.requestor);
            return;
        }

        // Add x value
        // A Set instead of searching the whole label list for every dataset,
        // rebuilt when the list was changed elsewhere (e.g. a removed dataset)
        let labels = this.chart.config._config.data.labels;
        if (!this.labelSet || this.labelSet.size !== labels.length)
            this.labelSet = new Set(labels);
        if (!this.labelSet.has(set[comp.options.xAxisAttrName])) {
            this.labelSet.add(set[comp.options.xAxisAttrName]);
            labels.push(set[comp.options.xAxisAttrName]);
        }

        // Calculate color for dataset useing datadescription component
        let col = 'gray';
        if (comp.datadescription)
            col = comp.datadescription.getValueColor(set);

        let rsName = comp.getReadableSourceName(set.swac_fromName);

        // Add y values to the datasets
        for (let curYAttr of comp.options.yAxisAttrNames) {
            // Check if yattr is available in dataset
            if (typeof set[curYAttr] === 'undefined') {
                Msg.warn('LinechartSPL', 'Dataset >' + set.swac_fromName + '[' + set.id + ']< does not contain the y attribute >' + curYAttr + '<. This will be missing at x >' + set[comp.options.xAxisAttrName] + '<', comp.requestor);
                continue;
            }

            let sourceFound = false;
            for (let curSets of this.chart.data.datasets) {
                // Add new dataset to the correct chart datasets
                if (rsName + '_' + curYAttr === curSets._swacKey) {
                    curSets.data.push(set);
                    if (comp.datadescription)
                        curSets.backgroundColor.push(col);
                    sourceFound = true;
                    break;
                }
            }

            // Create new datasource in chart for data from new source
            if (!sourceFound) {
                let odesc = {
                    _swacKey: rsName + '_' + curYAttr,
                    label: rsName + ' – ' + SWAC.lang.getTranslationForId('Charts_Linechart.' + curYAttr),
	            data: [set],
                    parsing: {
                        xAxisKey: comp.options.xAxisAttrName,
                        yAxisKey: curYAttr
                    },
			yAxisID: this.options.sharedYAxis
    				? 'y'
    				: 'y_' + curYAttr
                };

                // Calculate color for dataset (dot) useing datadescription component
                if (comp.datadescription) {
                    odesc.backgroundColor = [comp.datadescription.getValueColor(set)];
                    odesc.borderColor = comp.datadescription.getAttributeColor(curYAttr);
                } else if (comp.options.sourceColors && comp.options.sourceColors[set.swac_fromName + '_' + curYAttr]) {
                    odesc.backgroundColor = comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];
                    odesc.borderColor = comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];
                } else {
                    Msg.warn('LinechartSPL', 'There is no color defined for >' + set.swac_fromName + '_' + curYAttr + '< dots will be default colored', comp.requestor);
                    odesc.backgroundColor = set.swac_fromName + '_' + curYAttr;
                    odesc.borderColor = set.swac_fromName + '_' + curYAttr;
                }
                this.chart.data.datasets.push(odesc);
            }
        }
        // Redraw once per frame, not once per dataset (thousands of datasets would block the page)
        if (!this.updatePending) {
            this.updatePending = true;
            requestAnimationFrame(() => {
                this.updatePending = false;
                this.chart.update();
            });
        }
    }

    /**
     * Initilises the charttype based on the given set
     * 
     * @param {WatchableSet} set Representative dataset for chart data
     */
    initChart(set) {
        // Get component where this plugin instance belongs to
        let comp = this.requestor.parent.swac_comp;
        // Get draw area (only one contElement supported)
        var ctx = this.contElements[0].querySelector('canvas');

        // Auto configure xAxis
        if (!this.options.scales.x) {
            this.options.scales.x = {};
        }
        // Add title for xAxis if not configured
        if (!this.options.scales.x.title) {
            this.options.scales.x.title = {
                display: true,
                align: 'center',
                text: comp.options.xAxisAttrName
            };
        }

        // Check if xAxis attr exists
        if (!set[comp.options.xAxisAttrName]) {
            Msg.error('LinechartSPL', 'The attribute >' + comp.options.xAxisAttrName + '< does not exists in dataset >' + set.swac_fromName + '[' + set.id + ']<. Cannot add set to chart.', comp.requestor);
            return;
        }

        // Set type of xAxis
        if (!this.options.scales.x.type) {
            this.options.scales.x.type = comp.getScaleTypeForAttr(comp.options.xAxisAttrName);
        }

        // Add x value to list of labels
        let label_inst = [set[comp.options.xAxisAttrName]];

        let rsName = comp.getReadableSourceName(set.swac_fromName);

        // Create datasets array
        let datasets_inst = [];

        // Create parsing instruction (e.g. which attr should be shown on which axis?)
        let parsing_inst = {
            xAxisKey: comp.options.xAxisAttrName,
        };

        // Create scales for y axis
        for (let curYAttr of comp.options.yAxisAttrNames) {

    let yAxisID = this.options.sharedYAxis
        ? 'y'
        : 'y_' + curYAttr;

    if (!this.options.scales[yAxisID]) {
        this.options.scales[yAxisID] = {};
    }

    if (!this.options.scales[yAxisID].title) {
        this.options.scales[yAxisID].title = {
            display: true,
            align: 'center',
            text: this.options.sharedYAxis
                ? [...new Set(comp.options.yAxisAttrNames)]
                    .map(attr => {
                        if (attr === 'swac_sampling_interval_sec')
                            return SWAC.lang.getTranslationForId('Charts_Linechart.sampling_interval');

                        if (attr === 'swac_sampling_median_sec')
                            return SWAC.lang.getTranslationForId('Charts_Linechart.sampling_median');

                        return SWAC.lang.getTranslationForId('Charts_Linechart.' + attr);
                    })
                    .join(' / ')
                : SWAC.lang.getTranslationForId(
                    'Charts_Linechart.' + (curYAttr === 'swac_sampling_interval_sec'
                        ? 'sampling_interval'
                        : 'sampling_median')
                )
        };
    }

    if (!this.options.scales[yAxisID].type) {
        let stype = comp.getScaleTypeForAttr(curYAttr);

        if (stype !== 'category')
            this.options.scales[yAxisID].type = stype;
    }

    parsing_inst['y_' + curYAttr] = curYAttr;

    let ddesc = {
        _swacKey: rsName + '_' + curYAttr,
        label: rsName + ' – ' + SWAC.lang.getTranslationForId('Charts_Linechart.' + curYAttr),
        data: [set],
	borderWidth: 1,
        yAxisID: yAxisID,
        parsing: {
            xAxisKey: comp.options.xAxisAttrName,
            yAxisKey: curYAttr
        }
    };

    if (comp.datadescription) {
        ddesc.backgroundColor = [
            comp.datadescription.getValueColor(set)
        ];
        ddesc.borderColor =
            comp.datadescription.getAttributeColor(curYAttr);

    } else if (comp.options.sourceColors &&
        comp.options.sourceColors[set.swac_fromName + '_' + curYAttr]) {

        ddesc.backgroundColor =
            comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];

        ddesc.borderColor =
            comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];

    } else {
        Msg.warn('LinechartSPL',
            'There is no color defined for >' +
            set.swac_fromName + '_' + curYAttr +
            '< dots will be default colored',
            comp.requestor);

        ddesc.backgroundColor = set.swac_fromName + '_' + curYAttr;
        ddesc.borderColor = set.swac_fromName + '_' + curYAttr;
    }

    datasets_inst.push(ddesc);
}

    this.options.legend = this.options.legend || {};
    this.options.legend.labels = this.options.legend.labels || {};

    const originalGenerateLabels =
        Chart.defaults.plugins.legend.labels.generateLabels;

    this.options.legend.labels.generateLabels = function(chart) {
        const labels = originalGenerateLabels(chart);

        labels.forEach(label => {
            const dataset = chart.data.datasets[label.datasetIndex];
            const key = dataset._swacKey || '';

            if (key.endsWith('_swac_sampling_interval_sec')) {
                label.text = SWAC.lang.getTranslationForId('Charts_Linechart.sampling_interval');
            }

            if (key.endsWith('_swac_sampling_median_sec')) {
                label.text = SWAC.lang.getTranslationForId('Charts_Linechart.sampling_median');
            }
        });
        return labels;
    };        
        this.chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: label_inst,
                datasets: datasets_inst
            },
            options: {
                parsing: parsing_inst,
                scales: {
		    ...this.options.scales,
                    x: {
                        ...this.options.scales.x,
                        ticks: {
                            ...this.options.scales.x?.ticks,
                            callback: (value, index) => {
                                return this.formatDate(label_inst[index]);
		            }
			}
		    }
	        },
                plugins: {
                    legend: this.options.legend,
	            tooltip: {
                        callbacks: {
			    title: (items) => {
                                if (!items.length) return '';
				return this.formatDate(items[0].label);
                            },
			    label: function(context) {
                                let label = context.dataset.label || '';
                                let key = context.dataset._swacKey || '';
                                    if (key.endsWith('_swac_sampling_interval_sec')) {
                                        label = SWAC.lang.getTranslationForId('Charts_Linechart.sampling_interval');
                                    } else if (key.endsWith('_swac_sampling_median_sec')) {
			                label = SWAC.lang.getTranslationForId('Charts_Linechart.sampling_median');
				    }
                                return label + ': ' + context.formattedValue + 's';
                            }
                        }
                    }
		},
                zoom: {
                    zoom: {
                        wheel: {
                            enabled: true,
                        },
                        pinch: {
                            enabled: true
                        },
                        mode: 'xy',
                    },
                    pan: {
                        enabled: true
                    }
                }
            }
        });

        // Add zoom plugin
        var js = document.createElement("script");
        js.type = "text/javascript";
        js.src = '/SWAC/swac/components/Charts/libs/chartjs/chartjs-plugin-zoom.min.js';
        document.body.appendChild(js);
    }

    afterRemoveSet(set) {
        // Get component where this plugin instance belongs to
        let comp = this.requestor.parent.swac_comp;
        let rsName = comp.getReadableSourceName(set.swac_fromName);
        // Look at each source (datasets array entry in chart.js)
        for (let curSets of this.chart.data.datasets) {
            for (let curYAttr of comp.options.yAxisAttrNames) {
                if (rsName + '_' + curYAttr === curSets._swacKey) {
                    // Look at each set
                    for (let i in curSets.data) {
                        if (curSets.data[i].id === set.id) {
                            curSets.data.splice(i, 1);
                            break;
                        }
                    }
                }
            }
        }

        // Remove labels from x axis
        for (let i in  this.chart.data.labels) {
            if (this.chart.data.labels[i] === set[comp.options.xAxisAttrName]) {
                this.chart.data.labels.splice(i, 1);
            }
        }

        this.chart.update();
    }
}
