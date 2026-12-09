import SWAC from '../../../../swac.js';
import Msg from '../../../../Msg.js';
import Plugin from '../../../../Plugin.js'

export default class BarchartSPL extends Plugin {

    constructor(opts = {}) {
        super(opts);
        this.name = 'Charts/plugins/Barchart';
        this.desc.templates[0] = {
            name: 'barchart',
            style: false,
            desc: 'Default template createing a chartjs instance for barchart'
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
        this.desc.opts[3] = {
            name: 'indexAxis',
            desc: 'x (default) for vertical bars. y for horizontal bars: the values of xAxisAttrName become the rows and the y attributes run along the horizontal scale x_ATTRNAME. A value [from, to] draws a bar from from to to, e.g. periods on a time axis with scales: {x_period: {type: \'time\'}}.',
            example: 'y'
        };
        if (!opts.indexAxis)
            this.options.indexAxis = 'x';
        this.desc.opts[4] = {
            name: 'aspectRatio',
            desc: 'Ratio of width to height of the chart (chart.js option aspectRatio), e.g. 4 for a flat chart with few rows. Default is the ratio of the canvas.',
            type: 'Number',
            example: 4
        };
        this.desc.opts[5] = {
            name: 'tooltip',
            desc: 'Tooltip configuration as specified in chart.js documentation (https://www.chartjs.org/docs/latest/configuration/tooltip.html), e.g. callbacks for own texts.',
            type: 'Object',
            example: {callbacks: {}}
        };
        this.desc.opts[6] = {
            name: 'zoom',
            desc: 'If true (default) the chart zooms with the mouse wheel or pinch and can be moved. If false it keeps its view and the page scrolls over it.'
        };
        if (typeof opts.zoom === 'undefined')
            this.options.zoom = true;
    }

    /**
     * Gets parsing and axes of the chart.js dataset for the attribute.
     *
     * @param {Object} comp Charts component
     * @param {String} curYAttr Name of the y attribute
     * @returns {Object} parsing and axis ids for the dataset
     */
    datasetAxes(comp, curYAttr) {
        // Horizontal bars: the rows are on the scale y, the values along x_ATTRNAME
        if (this.options.indexAxis === 'y')
            return {xAxisID: 'x_' + curYAttr, yAxisID: 'y', parsing: {xAxisKey: curYAttr, yAxisKey: comp.options.xAxisAttrName}};
        return {yAxisID: 'y_' + curYAttr, parsing: {xAxisKey: comp.options.xAxisAttrName, yAxisKey: curYAttr}};
    }

    init() {
        let thisRef = this;
        return new Promise((resolve, reject) => {
            // Check if content area is available
            if (!thisRef.contElements || thisRef.contElements.length === 0) {
                Msg.error('BarchartSPL', 'This plugin needs a contElement to insert the chart.', this.requestor);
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
            Msg.error('BarchartSPL', 'The attribute >' + comp.options.xAxisAttrName + '< does not exists in dataset >' + set.swac_fromName + '[' + set.id + ']<. Cannot add set to chart.', comp.requestor);
            return;
        }

        // Add x value
        if (!this.chart.config._config.data.labels.includes(set[comp.options.xAxisAttrName]))
            this.chart.config._config.data.labels.push(set[comp.options.xAxisAttrName]);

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
                if (rsName + '_' + curYAttr === curSets.label) {
                    curSets.data.push(set);
                    if (comp.datadescription)
                        curSets.backgroundColor.push(col);
                    sourceFound = true;
                    break;
                }
            }

            // Create new datasource in chart for data from new source
            if (!sourceFound) {
                let odesc = Object.assign({
                    label: rsName + '_' + curYAttr,
                    data: [set]
                }, this.datasetAxes(comp, curYAttr));
                // Calculate color for dataset (dot) useing datadescription component
                if (comp.datadescription) {
                    odesc.backgroundColor = [comp.datadescription.getValueColor(set)];
                    odesc.borderColor = comp.datadescription.getAttributeColor(curYAttr);
                } else if(comp.options.sourceColors && comp.options.sourceColors[set.swac_fromName + '_' + curYAttr]){
                    odesc.backgroundColor = comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];
                    odesc.borderColor = comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];
                } else {
                    Msg.warn('LinechartSPL','There is no color defined for >' + set.swac_fromName + '_' + curYAttr + '< dots will be default colored',comp.requestor);
                    odesc.backgroundColor = set.swac_fromName + '_' + curYAttr;
                    odesc.borderColor = set.swac_fromName + '_' + curYAttr;
                }
                this.chart.data.datasets.push(odesc);
            }
        }
        this.chart.update();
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

        // Scale of the xAxisAttrName values: x, with horizontal bars y
        let catScale = this.options.indexAxis === 'y' ? 'y' : 'x';
        // Scale of the y attributes values
        let valueScale = curYAttr => (this.options.indexAxis === 'y' ? 'x_' : 'y_') + curYAttr;

        // Auto configure xAxis
        if (!this.options.scales[catScale]) {
            this.options.scales[catScale] = {};
        }
        // Add title for xAxis if not configured
        if (!this.options.scales[catScale].title) {
            this.options.scales[catScale].title = {
                display: true,
                align: 'center',
                text: comp.options.xAxisAttrName
            };
        }

        // Check if xAxis attr exists
        if (!set[comp.options.xAxisAttrName]) {
            Msg.error('BarchartSPL', 'The attribute >' + comp.options.xAxisAttrName + '< does not exists in dataset >' + set.swac_fromName + '[' + set.id + ']<. Cannot add set to chart.', comp.requestor);
            return;
        }

        // Set type of xAxis
        if (!this.options.scales[catScale].type) {
            this.options.scales[catScale].type = comp.getScaleTypeForAttr(comp.options.xAxisAttrName);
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
            // Auto confgure yAxis1
            if (!this.options.scales[valueScale(curYAttr)]) {
                this.options.scales[valueScale(curYAttr)] = {};
            }
            // Add title for yAxis if not configured
            if (!this.options.scales[valueScale(curYAttr)].title) {
                this.options.scales[valueScale(curYAttr)].title = {
                    display: 'true',
                    align: 'center',
                    text: curYAttr
                }
            }
            // Set type of yAxis
            if (!this.options.scales[valueScale(curYAttr)].type) {
                let stype = comp.getScaleTypeForAttr(curYAttr);
                // Category type is only for x axis
                if (stype !== 'category')
                    this.options.scales[valueScale(curYAttr)].type = stype;
            }
            // Set assignmet of variable to axis
            parsing_inst[valueScale(curYAttr)] = curYAttr;

            // Create datasets description
            let ddesc = Object.assign({
                label: rsName + '_' + curYAttr,
                data: [set],
                borderWidth: 1
            }, this.datasetAxes(comp, curYAttr));
            // Calculate color for dataset useing datadescription component
            if (comp.datadescription) {
                ddesc.backgroundColor = [comp.datadescription.getValueColor(set)];
                ddesc.borderColor = comp.datadescription.getAttributeColor(curYAttr);
            } else if (comp.options.sourceColors && comp.options.sourceColors[set.swac_fromName + '_' + curYAttr]) {
                ddesc.backgroundColor = comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];
                ddesc.borderColor = comp.options.sourceColors[set.swac_fromName + '_' + curYAttr];
            } else {
                Msg.warn('LinechartSPL', 'There is no color defined for >' + set.swac_fromName + '_' + curYAttr + '< dots will be default colored', comp.requestor);
                ddesc.backgroundColor = set.swac_fromName + '_' + curYAttr;
                ddesc.borderColor = set.swac_fromName + '_' + curYAttr;
            }
            datasets_inst.push(ddesc);
        }

        let chartOptions = {
            indexAxis: this.options.indexAxis,
            parsing: parsing_inst,
            scales: this.options.scales,
            plugins: {
                legend: this.options.legend,
                tooltip: this.options.tooltip,
                // false switches the zoom plugin off for this chart
                zoom: this.options.zoom && {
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
        };
        if (this.options.aspectRatio)
            chartOptions.aspectRatio = this.options.aspectRatio;
        this.chart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: label_inst,
                datasets: datasets_inst
            },
            options: chartOptions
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
                if (rsName + '_' + curYAttr === curSets.label) {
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
        this.chart.update();
    }
}