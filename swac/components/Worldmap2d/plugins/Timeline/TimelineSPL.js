import SWAC from '../../../../swac.js';
import Plugin from '../../../../Plugin.js';
import Msg from '../../../../Msg.js';
import Model from '../../../../Model.js';

export default class TimelineSPL extends Plugin {
    constructor(options = {}) {
        super(options);
        this.name = 'Worldmap2d/plugins/Timeline';
        this.desc.text = 'Plugin to navigate though data with a timeline.';

        this.desc.templates[0] = {
            name: 'timeline',
            style: 'timeline',
            desc: 'Default template for Timeline',
        };

        // Note what the administrator configured, all other values depend on the data
        this.configured = {
            startTS: !!options.startTS,
            endTS: !!options.endTS,
            animationStepSize: !!options.animationStepSize,
            animationTimeRange: !!options.animationTimeRange
        };

        this.desc.opts[0] = {
            name: "startTS",
            desc: "Date and time the timeline starts with. If not set, the first timepoint of the datasource is used."
        };
        if (!options.startTS) {
            this.options.startTS = new Date();
            this.options.startTS.setDate(this.options.startTS.getDate() - 30);
        }

        this.desc.opts[1] = {
            name: "endTS",
            desc: "Date and time the timeline ends with. If not set, the last timepoint of the datasource is used."
        };
        if (!options.endTS)
            this.options.endTS = new Date();

        this.desc.opts[2] = {
            name: "tsAttr",
            desc: "Name of the attribute containing time information"
        };
        if (!options.tsAttr)
            this.options.tsAttr = 'ts';

        this.desc.opts[3] = {
            name: "outOfTimeOpacity",
            desc: "Sets the opacity of markers that are out of the time range. For areas around locations the value is the opacity in relation to the areas that are in the time range."
        };
        if (!options.outOfTimeOpacity)
            this.options.outOfTimeOpacity = 0.0;

        this.desc.opts[4] = {
            name: "animationStepSize",
            desc: "Size of one step in seconds when playing the timeline animation. If not set, one day or, when the data covers only a short time, a hundredth of the timeline is used."
        };
        if (!options.animationStepSize)
            this.options.animationStepSize = 60 * 60 * 24;

        this.desc.opts[5] = {
            name: "animationSpeed",
            desc: "Milliseconds after that should the next animation step performed"
        };
        if (!options.animationSpeed)
            this.options.animationSpeed = 1000;

        this.desc.opts[6] = {
            name: "animationTimeRange",
            desc: "Timerange in seconds around the actual shown date from which sets should be shown. If not set, one day or, when the data covers only a short time, a hundredth of the timeline is used."
        };
        if (!options.animationTimeRange)
            this.options.animationTimeRange = 60 * 60 * 24;

        // Attributes for internal usage
        this.timedSets = new Map(); // key = set, value = information about the set
        this.map = null;
        this.comp = null;
        this.shownDate = null; // Date the sets are filtered for
        this.percentStep = 0;
        this.interval;
    }

    init() {
        return new Promise((resolve, reject) => {
            this.comp = this.requestor.parent.swac_comp;
            this.map = this.comp.viewer;

            // Move timeline control on top of map
            let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline');
            // disable map interactions
            L.DomEvent.disableClickPropagation(timelineElem, 'click', L.DomEvent.stopPropagation);
            L.DomEvent.disableClickPropagation(timelineElem, 'dblclick', L.DomEvent.stopPropagation);

            // Register button action
            let playBtn = this.requestor.parent.querySelector('.swac_worldmap2d_playBtn');
            playBtn.addEventListener('click', this.onTogglePlay.bind(this));
            timelineElem.addEventListener('click', this.onClickTimeline.bind(this));
            let downlBtn = this.requestor.parent.querySelector('.swac_worldmap2d_downloadBtn');
            downlBtn.addEventListener('click', this.onClickDownload.bind(this));

            // Set initial values of the timeline
            this.updateTimeline();

            // Calculate percentage for animation step
            this.percentStep = this.calculateStepSizePercentage();

            // Set change listener for datetime selector
            let timeInfoElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_viewdate');
            timeInfoElem.addEventListener('change', this.onDateTimeChanged.bind(this));

            // The plugin is loaded before the data of the map
            let mapId = this.requestor.parent.id;
            let onDataLoaded = this.onDataLoaded.bind(this);
            document.addEventListener('swac_' + mapId + '_complete', onDataLoaded);
            document.addEventListener('swac_' + mapId + '_datasource_switched', onDataLoaded);

            resolve();
        });
    }

    /**
     * Adapts the timeline to the available data, when the data of the map was loaded
     */
    async onDataLoaded() {
        // Nothing to do when the plugin was unloaded
        if (this.requestor.swac_comp !== this)
            return;
        let loaded = this.comp.getTimeBounds(this.options.tsAttr);
        if (this.configured.startTS && this.configured.endTS)
            return;
        let available = null;
        try {
            available = await this.comp.loadTimeBounds(this.options.tsAttr);
        } catch (err) {
            Msg.warn('TimelineSPL', 'Could not get first and last timepoint of the datasource: ' + err, this.requestor);
        }
        this.useTimeBounds([loaded, available]);
    }

    /**
     * Limits the timeline to the given timepoints. Values set by the administrator are kept.
     *
     * @param {Object[]} bounds List of {start: Date, end: Date}, entries may be null
     */
    useTimeBounds(bounds) {
        bounds = bounds.filter(curBounds => curBounds);
        if (bounds.length === 0)
            return;
        if (!this.configured.startTS)
            this.options.startTS = new Date(Math.min(...bounds.map(curBounds => curBounds.start.getTime())));
        if (!this.configured.endTS)
            this.options.endTS = new Date(Math.max(...bounds.map(curBounds => curBounds.end.getTime())));
        // The default of one day is too large, when the data covers only a short time
        let seconds = (this.options.endTS.getTime() - this.options.startTS.getTime()) / 1000;
        for (let curOption of ['animationStepSize', 'animationTimeRange']) {
            if (!this.configured[curOption] && seconds < this.options[curOption] * 10)
                this.options[curOption] = Math.max(1, seconds / 100);
        }
        this.updateTimeline();
        this.percentStep = this.calculateStepSizePercentage();
    }

    /**
     * Check if the added set lies in the actual displayed range.
     * Hides sets that are not in range
     *
     * @param {WatchableSet} set Dataset added
     */
    afterAddSet(set, repeateds) {
        let setDate = Model.getSetDate(set, this.options.tsAttr);

        if (setDate) {
            if (setDate < this.options.startTS) {
                this.options.startTS = setDate;
                this.updateTimeline();
            }

            if (setDate > this.options.endTS) {
                this.options.endTS = setDate;
                this.updateTimeline();
            }
        }

        // A set can have a marker, an area around its location or both
        let marker = this.comp.markers[set.swac_fromName]?.[set.id];
        marker?._icon?.setAttribute('uk-tooltip', set.id);

        // Remember for efficent access on timeline change
        let timedSet = {set: set, date: setDate, marker: marker, visible: true};
        this.timedSets.set(set, timedSet);
        if (this.shownDate)
            this.updateVisibility(timedSet);
    }

    /**
     * Forgets a removed set
     *
     * @param {WatchableSet} set Dataset removed
     */
    afterRemoveSet(set) {
        this.timedSets.delete(set);
    }

    /**
     * When timeline was clicked
     */
    onClickTimeline(evt) {
        this.showDataFrom(this.calcDateFromTimeline());
    }

    /**
     * Toggle the play function
     */
    onTogglePlay(evt) {
        evt.preventDefault();
        let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_progress');
        // Reset to start if animation was completed
        if (parseFloat(timelineElem.value) >= 100) {
            timelineElem.value = 0;
            clearInterval(this.interval);
            this.interval = false;
        }

        if (!this.interval) {
            this.interval = setInterval(this.playNextStep.bind(this), this.options.animationSpeed);
        } else {
            clearInterval(this.interval);
            this.interval = false;
        }
    }

    /**
     * Reaction to changes in the datetime input field. Executes a change of viewd data
     *
     */
    onDateTimeChanged(evt) {
        evt.preventDefault();
        let timeInfoElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_viewdate');
        let date = new Date(timeInfoElem.value);
        // Input is incomplete
        if (isNaN(date.getTime()))
            return;
        this.showDataFrom(date);
        this.updateTimepointer(date);
    }

    /**
     * Calculates the position on the timeline for the next animation step and calls
     * data show for this position
     */
    playNextStep() {
        let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_progress');
        let newval = parseFloat(timelineElem.value) + this.percentStep;
        // Stop at 100%
        if (newval >= 100) {
            clearInterval(this.interval);
            this.interval = false;
            newval = 100;
        }
        timelineElem.value = newval;
        this.showDataFrom(this.calcDateFromTimeline());
    }

    /**
     * Download currently shown data
     */
    onClickDownload(evt) {
        evt.preventDefault();
        let date = this.calcDateFromTimeline();

        let data = [];
        for (let curTimedSet of this.timedSets.values()) {
            if (this.isInTimeRange(curTimedSet, date))
                data.push(curTimedSet.set.toObject());
        }

        let link = document.createElement('a');
        let month = ('0' + (date.getMonth() + 1)).slice(-2);
        let day = ('0' + date.getDate()).slice(-2);
        let filename = date.getFullYear() + '_' + month + '_' + day;
        link.download = filename + '_timedata.json';
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], {type: 'application/json'}));
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
    }

    /**
     * Calculates the time corosponding to the current position of the timeline marker
     *
     * @returns {Date} Date object of the timeline timestamp
     */
    calcDateFromTimeline() {
        let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_progress');
        let startTS = this.options.startTS.getTime();
        let endTS = this.options.endTS.getTime();
        let diffTS = (endTS - startTS) / 100 * timelineElem.value;
        let curTS = startTS + diffTS;
        let timelineDate = new Date(curTS);
        return timelineDate;
    }

    /**
     * Calculates the percentage that corosponds with the stepsize given in the options
     *
     * @returns {Float} Percentage value of timeline
     */
    calculateStepSizePercentage() {
        let startTS = this.options.startTS.getTime();
        let endTS = this.options.endTS.getTime();
        let diff = endTS - startTS;
        // There is only one timepoint
        if (diff <= 0)
            return 100;
        // Calculate percentage from seconds stepSize and milliseconds diff
        return (this.options.animationStepSize * 1000) / diff * 100;
    }

    /**
     * Shows the available data from, or around the given date.
     *
     * @param {Date} date Date to show data from
     */
    showDataFrom(date) {
        this.shownDate = date;

        let sets = 0;
        for (let curTimedSet of this.timedSets.values()) {
            if (this.updateVisibility(curTimedSet))
                sets++;
        }
        this.updateModelFiles(date);

        // Set time and sets info
        this.showInfo(date, sets,
                new Date(date.getTime() - this.options.animationTimeRange * 1000),
                new Date(date.getTime() + this.options.animationTimeRange * 1000));
    }

    /**
     * Checks if a set is in the time range around a date
     *
     * @param {Object} timedSet Information about the set
     * @param {Date} date Date to check for
     * @returns {Boolean} true if the set is in time range
     */
    isInTimeRange(timedSet, date) {
        return timedSet.date !== null
                && Math.abs(timedSet.date.getTime() - date.getTime()) < this.options.animationTimeRange * 1000;
    }

    /**
     * Shows or hides marker and area of a set depending on the shown date
     *
     * @param {Object} timedSet Information about the set
     * @returns {Boolean} true if the set is visible
     */
    updateVisibility(timedSet) {
        let visible = this.isInTimeRange(timedSet, this.shownDate);
        if (timedSet.visible === visible)
            return visible;
        timedSet.visible = visible;
        if (timedSet.marker)
            this.setMarkerVisible(timedSet, visible);
        this.comp.setLocationAreaVisible(timedSet.set, visible, this.options.outOfTimeOpacity);
        return visible;
    }

    /**
     * Shows or hides the marker of a set. Using the opacity of the marker keeps
     * it hidden when its icon is changed (e.g. on recoloring).
     *
     * @param {Object} timedSet Information about the set
     * @param {Boolean} visible true to show the marker
     */
    setMarkerVisible(timedSet, visible) {
        let marker = timedSet.marker;
        // Remember original values
        if (!timedSet.markerStyle)
            timedSet.markerStyle = {opacity: marker.options.opacity, fillOpacity: marker.options.fillOpacity};
        if (marker.setOpacity) {
            marker.setOpacity(visible ? timedSet.markerStyle.opacity : this.options.outOfTimeOpacity);
        } else if (marker.setStyle) {
            // Circle markers
            marker.setStyle(visible ? timedSet.markerStyle : {
                opacity: this.options.outOfTimeOpacity,
                fillOpacity: this.options.outOfTimeOpacity
            });
        }
    }

    /**
     * Loads and removes model files with time information depending on the date
     *
     * @param {Date} date Date to show
     */
    updateModelFiles(date) {
        // Get modelFiles with time info
        for (let curModel of this.comp.options.modelFiles) {
            // Get start time object
            let msd = new Date(curModel.swac_from).getTime();
            let med = new Date(curModel.swac_until).getTime();
            if (msd <= date.getTime() && med >= date.getTime()) {
                // In range
                this.comp.loadModelFile(curModel);
            } else {
                // out of range
                this.comp.removeModelFile(curModel.name);
            }
        }
    }

    /**
     * Shows information about the shown time and sets
     *
     * @param {Date} date Shown date
     * @param {Number} sets Number of shown sets
     * @param {Date} from Start of the time range of the shown sets
     * @param {Date} until End of the time range of the shown sets
     */
    showInfo(date, sets, from, until) {
        // Set time info
        let timeInfoElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_viewdate');
        timeInfoElem.value = this.formatDate(date).slice(0, -3);

        // Set sets info
        let setscountElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_setscount');
        setscountElem.innerHTML = sets;
        let setsfromElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_setsfrom');
        setsfromElem.innerHTML = from.toLocaleString();
        let setsuntilElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_setsuntil');
        setsuntilElem.innerHTML = until.toLocaleString();
    }

    /**
     * Formats a date in local time, as used in input fields and filters
     *
     * @param {Date} date Date to format
     * @returns {String} Date formated as YYYY-MM-DDTHH:mm:ss
     */
    formatDate(date) {
        let diff = date.getTimezoneOffset() * -1;
        return new Date(date.getTime() + diff * 60000).toISOString().slice(0, 19);
    }

    /**
     * Updates the value of the timepointer with the corosponding value to the given date
     *
     * @param {Date} date Date to show on timeline
     */
    updateTimepointer(date) {
        let startTS = this.options.startTS.getTime();
        let endTS = this.options.endTS.getTime();
        let diffTS = (endTS - startTS);
        let curTS = date.getTime() - startTS;
        let percentage = diffTS > 0 ? curTS / diffTS * 100 : 100;
        let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_progress');
        timelineElem.value = percentage;
    }

    /**
     * Updates the value of the timeline with the corosponding values of the option startTS and endTS
     *
     */
    updateTimeline() {
        // Set information of start and endTS
        for (let curOption of ['startTS', 'endTS']) {
            let elem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_' + curOption);
            elem.innerHTML = this.options[curOption];
            // Replace the remembered value, otherwise the old date is shown again on translation
            elem.setAttribute('swac_lang_localeorig', this.options[curOption]);
            SWAC.lang.translateFormatLocale(elem.parentElement);
        }

        // Set max and min value for datetime selector
        let timeInfoElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_viewdate');
        timeInfoElem.min = this.formatDate(this.options.startTS).slice(0, -3);
        timeInfoElem.max = this.formatDate(this.options.endTS).slice(0, -3);
    }


}
