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
            desc: "Milliseconds after that should the next animation step performed. When loading timepoints, the minimum time a timepoint is shown while playing. The user can change the speed at the timeline."
        };
        if (!options.animationSpeed)
            this.options.animationSpeed = 1000;

        this.desc.opts[6] = {
            name: "animationTimeRange",
            desc: "Timerange in seconds around the actual shown date from which sets should be shown. If not set, one day or, when the data covers only a short time, a hundredth of the timeline is used."
        };
        if (!options.animationTimeRange)
            this.options.animationTimeRange = 60 * 60 * 24;

        this.desc.opts[7] = {
            name: "loadTimepoints",
            desc: "If true only the data of the chosen timepoint is loaded from the datasource of the map and replaces the data shown before. Use this for data with many datasets per timepoint (e.g. raster data). If there is no data for the chosen time, the nearest available timepoint is shown. Buttons for the previous and the next available timepoint are shown. Playing shows the available timepoints one after another, the next timepoint is loaded in advance (see cacheSize). At start the map should load the datasets of one timepoint (e.g. WHERE order=ts,DESC AND size=4489). The datasource must support the parameter unique (like SmartData) or deliver all datasets (like json files). Timepoints are distinguished by seconds.",
            example: true
        };
        if (!options.loadTimepoints)
            this.options.loadTimepoints = false;

        this.desc.opts[8] = {
            name: "rangeSelect",
            desc: "If true the user can limit the timeline to a time range (e.g. one day) with a button at the timeline. Start and end can only be chosen within the time range with data. A button restores the whole time range.",
            example: true
        };
        if (!options.rangeSelect)
            this.options.rangeSelect = false;

        this.desc.opts[9] = {
            name: "animationSpeeds",
            desc: "Speeds in milliseconds per animation step the user can choose from. The option animationSpeed is chosen at start."
        };
        if (!options.animationSpeeds)
            this.options.animationSpeeds = [250, 500, 1000, 2000, 5000];

        this.desc.opts[10] = {
            name: "cacheSize",
            desc: "Number of timepoints whose data is kept after loading, so that it is not loaded again (e.g. when going back). At least 2, because the next timepoints are loaded in advance while playing. Needs the option loadTimepoints."
        };
        if (!options.cacheSize)
            this.options.cacheSize = 10;

        this.desc.funcs[0] = {
            name: 'loadTimepoint',
            desc: 'Loads the data of the available timepoint next to the given date. Needs the option loadTimepoints.',
            params: [
                {
                    name: 'date',
                    desc: 'Date to show data from',
                    type: 'Date'
                }
            ]
        };
        this.desc.funcs[1] = {
            name: 'loadNeighbourTimepoint',
            desc: 'Loads the data of the previous or next available timepoint. Needs the option loadTimepoints.',
            params: [
                {
                    name: 'direction',
                    desc: '1 for the next, -1 for the previous timepoint',
                    type: 'Number'
                }
            ]
        };
        this.desc.funcs[2] = {
            name: 'setTimeRange',
            desc: 'Limits the timeline to the given time range. Start and end are limited to the time range with data.',
            params: [
                {
                    name: 'start',
                    desc: 'Start of the time range',
                    type: 'Date'
                },
                {
                    name: 'end',
                    desc: 'End of the time range',
                    type: 'Date'
                }
            ]
        };
        this.desc.funcs[3] = {
            name: 'resetTimeRange',
            desc: 'Shows the whole time range again'
        };
        this.desc.funcs[4] = {
            name: 'startPlaying',
            desc: 'Starts playing the timeline. When loading timepoints, the available timepoints are shown one after another until the end of the time range.'
        };
        this.desc.funcs[5] = {
            name: 'stopPlaying',
            desc: 'Pauses playing the timeline'
        };

        this.desc.events[0] = {
            name: 'swac_REQUESTOR_ID_timepoint_shown',
            desc: 'Fired when the data of a timepoint is shown on the map, at start and after every change of the timepoint. Needs the option loadTimepoints.',
            data: 'event.detail = {date: Date of the shown timepoint, sets: number of shown datasets}'
        };

        // Attributes for internal usage
        this.timedSets = new Map(); // key = set, value = information about the set
        this.map = null;
        this.comp = null;
        this.shownDate = null; // Date the sets are filtered for
        this.percentStep = 0;
        this.interval;
        // Attributes for option loadTimepoints, timepoints are given in seconds
        this.timepoints = []; // All available timepoints in ascending order
        this.shownTimepoint = null; // Timepoint of the data on the map
        this.chosenTimepoint = null; // Last chosen timepoint, its data may still be loading
        this.loadNo = 0; // Number of the last started loading
        this.timepointNotice = null; // Notice shown when another timepoint than the entered one is shown
        // Attributes for option rangeSelect
        this.fullBounds = {start: this.options.startTS, end: this.options.endTS}; // Whole time range of the timeline
        this.selectedRange = null; // Time range chosen by the user {start: Date, end: Date}
        // Attributes for playing
        this.playing = false;
        this.playNo = 0; // Number of the last started playback
        this.cache = new Map(); // key = timepoint, value = Promise with the sets, in the order of use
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
            this.initSpeedSelect(timelineElem);
            if (this.options.loadTimepoints) {
                for (let [btnClass, direction] of [['prevBtn', -1], ['nextBtn', 1]]) {
                    let btn = timelineElem.querySelector('.swac_worldmap2d_' + btnClass);
                    btn.classList.remove('swac_dontdisplay');
                    btn.addEventListener('click', (evt) => {
                        evt.preventDefault();
                        this.stopPlaying();
                        this.loadNeighbourTimepoint(direction);
                    });
                }
                // Load when the slider is released, not on every movement
                timelineElem.querySelector('.swac_worldmap2d_timeline_progress').addEventListener('change', this.onClickTimeline.bind(this));
                this.updateNavigation();
            } else {
                timelineElem.addEventListener('click', this.onClickTimeline.bind(this));
            }
            let downlBtn = this.requestor.parent.querySelector('.swac_worldmap2d_downloadBtn');
            downlBtn.addEventListener('click', this.onClickDownload.bind(this));
            if (this.options.rangeSelect)
                this.initRangeSelect(timelineElem);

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
        if (this.options.loadTimepoints) {
            await this.startLoadTimepoints(loaded);
            return;
        }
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
        this.fullBounds = {
            start: this.configured.startTS ? this.fullBounds.start
                    : new Date(Math.min(...bounds.map(curBounds => curBounds.start.getTime()))),
            end: this.configured.endTS ? this.fullBounds.end
                    : new Date(Math.max(...bounds.map(curBounds => curBounds.end.getTime())))
        };
        this.updateBounds();
    }

    /**
     * Shows the chosen time range or, if there is none, the whole time range on the timeline
     */
    updateBounds() {
        let bounds = this.selectedRange || this.fullBounds;
        this.options.startTS = bounds.start;
        this.options.endTS = bounds.end;
        // The default of one day is too large, when the data covers only a short time
        let seconds = (this.fullBounds.end.getTime() - this.fullBounds.start.getTime()) / 1000;
        for (let curOption of ['animationStepSize', 'animationTimeRange']) {
            if (!this.configured[curOption])
                this.options[curOption] = seconds < 60 * 60 * 24 * 10 ? Math.max(1, seconds / 100) : 60 * 60 * 24;
        }
        this.updateTimeline();
        this.percentStep = this.calculateStepSizePercentage();
        let rangeBtn = this.requestor.parent?.querySelector('.swac_worldmap2d_rangeBtn');
        rangeBtn?.classList.toggle('swac_worldmap2d_rangeactive', this.selectedRange !== null);
    }

    /**
     * Check if the added set lies in the actual displayed range.
     * Hides sets that are not in range
     *
     * @param {WatchableSet} set Dataset added
     */
    afterAddSet(set, repeateds) {
        let setDate = Model.getSetDate(set, this.options.tsAttr);

        // When loading single timepoints the timeline covers all available timepoints
        if (setDate && !this.options.loadTimepoints
                && (setDate < this.fullBounds.start || setDate > this.fullBounds.end)) {
            this.fullBounds = {
                start: setDate < this.fullBounds.start ? setDate : this.fullBounds.start,
                end: setDate > this.fullBounds.end ? setDate : this.fullBounds.end
            };
            this.updateBounds();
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
        if (this.options.loadTimepoints)
            this.stopPlaying();
        this.showDataFrom(this.calcDateFromTimeline());
    }

    /**
     * Toggle the play function
     */
    onTogglePlay(evt) {
        evt.preventDefault();
        if (this.playing) {
            this.stopPlaying();
            return;
        }
        let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline_progress');
        // Reset to start if animation was completed
        if (!this.options.loadTimepoints && parseFloat(timelineElem.value) >= 100)
            timelineElem.value = 0;
        this.startPlaying();
    }

    /**
     * Starts playing the timeline
     */
    startPlaying() {
        if (this.playing)
            return;
        if (this.options.loadTimepoints) {
            this.playTimepoints();
            return;
        }
        this.interval = setInterval(this.playNextStep.bind(this), this.options.animationSpeed);
        this.setPlaying(true);
    }

    /**
     * Pauses playing the timeline
     */
    stopPlaying() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = false;
        }
        // A running playback of timepoints ends at its next step
        this.playNo++;
        this.setPlaying(false);
    }

    /**
     * Shows the state of the playback at the play button
     *
     * @param {Boolean} playing true while playing
     */
    setPlaying(playing) {
        this.playing = playing;
        let playBtn = this.requestor.parent.querySelector('.swac_worldmap2d_playBtn');
        playBtn.querySelector('.swac_worldmap2d_playIcon').classList.toggle('swac_dontdisplay', playing);
        playBtn.querySelector('.swac_worldmap2d_pauseIcon').classList.toggle('swac_dontdisplay', !playing);
    }

    /**
     * Fills the selection of the speed for playing
     *
     * @param {DOMElement} timelineElem Element of the timeline
     */
    initSpeedSelect(timelineElem) {
        let speedElem = timelineElem.querySelector('.swac_worldmap2d_timeline_speed');
        let speeds = Array.from(new Set(this.options.animationSpeeds.concat(this.options.animationSpeed))).sort((a, b) => a - b);
        for (let curSpeed of speeds) {
            let optElem = document.createElement('option');
            optElem.value = curSpeed;
            optElem.textContent = (curSpeed / 1000).toLocaleString(SWAC.lang.activeLang || undefined) + ' s';
            optElem.selected = curSpeed === this.options.animationSpeed;
            speedElem.appendChild(optElem);
        }
        // Choosing the speed does not change the shown time
        speedElem.addEventListener('click', (evt) => evt.stopPropagation());
        speedElem.addEventListener('change', () => {
            this.options.animationSpeed = parseInt(speedElem.value);
            // Playing timepoints uses the new speed at the next step, the interval has to be restarted
            if (this.interval) {
                clearInterval(this.interval);
                this.interval = setInterval(this.playNextStep.bind(this), this.options.animationSpeed);
            }
        });
    }

    /**
     * Plays the available timepoints within the time range one after another.
     * Gaps in the data are skipped. The next timepoints are loaded in advance,
     * if the next one has not arrived in time, the playback waits for it.
     */
    async playTimepoints() {
        let playNo = ++this.playNo;
        this.setPlaying(true);
        // Start again at the beginning, when the end is reached
        let timepoints = this.getRangeTimepoints();
        if (this.findNeighbourTimepoint(1) === null && timepoints.length > 1)
            await this.loadTimepoint(new Date(timepoints[0] * 1000));
        while (this.playNo === playNo) {
            let next = this.findNeighbourTimepoint(1);
            // The playback stops at the end of the time range
            if (next === null)
                break;
            let nextData = this.fetchTimepoint(next).catch(() => null);
            let afterNext = this.findNeighbourTimepoint(1, next);
            if (afterNext !== null)
                this.fetchTimepoint(afterNext).catch(() => null);
            await Promise.all([nextData, new Promise(resolve => setTimeout(resolve, this.options.animationSpeed))]);
            if (this.playNo !== playNo)
                return;
            await this.loadTimepoint(new Date(next * 1000));
            // Loading failed or another timepoint was chosen
            if (this.shownTimepoint !== next)
                break;
        }
        if (this.playNo === playNo)
            this.setPlaying(false);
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
        if (this.options.loadTimepoints) {
            this.stopPlaying();
            this.notifyOtherTimepoint(date);
        }
        this.showDataFrom(date);
        if (!this.options.loadTimepoints)
            this.updateTimepointer(date);
    }

    /**
     * Tells the user, when there is no data at the entered date and the next
     * available timepoint is shown instead. The input field only has minutes,
     * so a timepoint within the entered minute counts as a match.
     *
     * @param {Date} date Date entered by the user
     */
    notifyOtherTimepoint(date) {
        let timepoint = this.findNearestTimepoint(date.getTime() / 1000);
        if (timepoint === null || Math.floor(timepoint / 60) === Math.floor(date.getTime() / 60000))
            return;
        let timepoints = this.getRangeTimepoints();
        let first = timepoints[0];
        let last = timepoints[timepoints.length - 1];
        let outside = date.getTime() / 1000 < first || date.getTime() / 1000 >= last + 60;
        let dict = SWAC.lang.dict.Worldmap2d_Timeline || {};
        let msg;
        if (outside && this.selectedRange)
            msg = dict.outofselection || 'There is no data for {requested} in the chosen time range from {first} to {last}. Showing the next timepoint with data: {shown}.';
        else if (outside)
            msg = dict.outofrange || 'There is no data for {requested}. Data is only available from {first} to {last}. Showing the next timepoint with data: {shown}.';
        else
            msg = dict.othertimepoint || 'There is no data for {requested}. Showing the next timepoint with data: {shown}.';
        msg = msg.replace('{requested}', this.formatLocalDate(date))
                .replace('{shown}', this.formatLocalDate(new Date(timepoint * 1000)))
                .replace('{first}', this.formatLocalDate(new Date(first * 1000)))
                .replace('{last}', this.formatLocalDate(new Date(last * 1000)));
        this.showNotice(msg);
    }

    /**
     * Shows a notice to the user. Only the newest notice is shown, also when the input changes quickly.
     *
     * @param {String} msg Text of the notice
     */
    showNotice(msg) {
        if (this.timepointNotice)
            this.timepointNotice.close(false);
        this.timepointNotice = UIkit.notification({
            message: '<span uk-icon="icon: info"></span> ' + msg,
            status: 'warning',
            pos: 'top-center',
            timeout: 8000
        });
    }

    /**
     * Prepares the button and the inputs for choosing a time range
     *
     * @param {DOMElement} timelineElem Element of the timeline
     */
    initRangeSelect(timelineElem) {
        let rangeBtn = timelineElem.querySelector('.swac_worldmap2d_rangeBtn');
        let rangeElem = timelineElem.querySelector('.swac_worldmap2d_timeline_range');
        rangeBtn.classList.remove('swac_dontdisplay');
        // Clicks in the range selection do not change the shown time
        rangeElem.addEventListener('click', (evt) => evt.stopPropagation());
        L.DomEvent.disableScrollPropagation(rangeElem);
        rangeBtn.addEventListener('click', (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            if (rangeElem.classList.toggle('swac_dontdisplay'))
                return;
            // Start and end can only be chosen within the time range with data
            for (let [inputClass, date] of [['rangestart', this.options.startTS], ['rangeend', this.options.endTS]]) {
                let input = rangeElem.querySelector('.swac_worldmap2d_timeline_' + inputClass);
                input.min = this.formatDate(this.fullBounds.start).slice(0, -3);
                input.max = this.formatDate(this.fullBounds.end).slice(0, -3);
                input.value = this.formatDate(date).slice(0, -3);
            }
        });
        rangeElem.querySelector('.swac_worldmap2d_timeline_rangeapply').addEventListener('click', (evt) => {
            evt.preventDefault();
            let start = new Date(rangeElem.querySelector('.swac_worldmap2d_timeline_rangestart').value);
            let end = new Date(rangeElem.querySelector('.swac_worldmap2d_timeline_rangeend').value);
            if (this.setTimeRange(start, end))
                rangeElem.classList.add('swac_dontdisplay');
        });
        rangeElem.querySelector('.swac_worldmap2d_timeline_rangeall').addEventListener('click', (evt) => {
            evt.preventDefault();
            this.resetTimeRange();
            rangeElem.classList.add('swac_dontdisplay');
        });
    }

    /**
     * Limits the timeline to the given time range. Start and end are limited
     * to the time range with data.
     *
     * @param {Date} start Start of the time range
     * @param {Date} end End of the time range
     * @returns {Boolean} true if the time range is used, false if it is not valid
     */
    setTimeRange(start, end) {
        let dict = SWAC.lang.dict.Worldmap2d_Timeline || {};
        if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
            this.showNotice((dict.rangeinvalid || 'Please choose a start before the end, between {first} and {last}.')
                    .replace('{first}', this.formatLocalDate(this.fullBounds.start))
                    .replace('{last}', this.formatLocalDate(this.fullBounds.end)));
            return false;
        }
        // The inputs have only minutes, so the whole end minute belongs to the time range
        let lastMs = end.getTime() + 59999;
        let range;
        if (this.options.loadTimepoints) {
            // The timeline goes from the first to the last timepoint within the time range
            let timepoints = this.timepoints.filter(curTimepoint =>
                curTimepoint * 1000 >= start.getTime() && curTimepoint * 1000 <= lastMs);
            if (timepoints.length > 0)
                range = {start: new Date(timepoints[0] * 1000), end: new Date(timepoints[timepoints.length - 1] * 1000)};
        } else {
            range = {
                start: new Date(Math.max(start.getTime(), this.fullBounds.start.getTime())),
                end: lastMs >= this.fullBounds.end.getTime() ? this.fullBounds.end : end
            };
            if (range.start >= range.end)
                range = null;
        }
        if (!range) {
            this.showNotice((dict.rangeempty || 'There is no data from {start} to {end}.')
                    .replace('{start}', this.formatLocalDate(start))
                    .replace('{end}', this.formatLocalDate(end)));
            return false;
        }
        this.selectedRange = range;
        this.showRange();
        return true;
    }

    /**
     * Shows the whole time range again
     */
    resetTimeRange() {
        this.selectedRange = null;
        this.showRange();
    }

    /**
     * Shows the chosen time range on the timeline. If the shown time is outside
     * the time range, the nearest time within is shown.
     */
    showRange() {
        this.stopPlaying();
        this.updateBounds();
        if (this.options.loadTimepoints) {
            if (this.chosenTimepoint === null)
                return;
            let timepoint = this.findNearestTimepoint(this.chosenTimepoint);
            if (timepoint !== null && timepoint !== this.chosenTimepoint)
                this.loadTimepoint(new Date(timepoint * 1000));
            else
                this.showTimepoint(this.chosenTimepoint);
            return;
        }
        if (!this.shownDate) {
            this.updateTimepointer(this.options.startTS);
            return;
        }
        let date = new Date(Math.min(Math.max(this.shownDate.getTime(), this.options.startTS.getTime()), this.options.endTS.getTime()));
        this.showDataFrom(date);
        this.updateTimepointer(date);
    }

    /**
     * Formats a date for messages to the user (date and time in minutes, in the active language)
     *
     * @param {Date} date Date to format
     * @returns {String} Formatted date
     */
    formatLocalDate(date) {
        return date.toLocaleString(SWAC.lang.activeLang || undefined, {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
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
            this.stopPlaying();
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
        let date = this.options.loadTimepoints && this.shownTimepoint !== null
                ? new Date(this.shownTimepoint * 1000) : this.calcDateFromTimeline();

        let data = [];
        for (let curTimedSet of this.timedSets.values()) {
            // When loading single timepoints, there are only sets of the shown timepoint
            if (this.options.loadTimepoints || this.isInTimeRange(curTimedSet, date))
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
        if (this.options.loadTimepoints) {
            this.loadTimepoint(date);
            return;
        }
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

    /**
     * Prepares loading of single timepoints: shows the timepoint of the sets loaded
     * at start and gets the available timepoints from the datasource.
     *
     * @param {Object} loaded {start: Date, end: Date} of the loaded sets or null
     */
    async startLoadTimepoints(loaded) {
        if (!loaded) {
            Msg.warn('TimelineSPL', 'There are no datasets with time information in attribute >'
                    + this.options.tsAttr + '<. The timeline can not be used.', this.requestor);
            return;
        }
        // Data of another datasource is not used any more
        this.stopPlaying();
        this.cache.clear();
        this.useTimeBounds([loaded]);
        this.chosenTimepoint = this.toTimepoint(loaded.end);
        // If more than one timepoint was loaded, only the newest should be shown
        this.shownTimepoint = this.toTimepoint(loaded.start) === this.chosenTimepoint ? this.chosenTimepoint : null;
        this.showTimepoint(this.chosenTimepoint);
        if (this.shownTimepoint !== null)
            this.notifyTimepointShown();

        this.setLoading(true);
        try {
            this.timepoints = await this.loadTimepointList();
            if (this.timepoints.length > 0) {
                this.useTimeBounds([{
                        start: new Date(this.timepoints[0] * 1000),
                        end: new Date(this.timepoints[this.timepoints.length - 1] * 1000)
                    }]);
            }
        } catch (err) {
            Msg.error('TimelineSPL', 'Could not get the available timepoints: ' + err, this.requestor);
        }
        this.setLoading(false);
        this.showTimepoint(this.chosenTimepoint);
        if (this.shownTimepoint === null)
            await this.loadTimepoint(new Date(this.chosenTimepoint * 1000));
    }

    /**
     * Loads the list of all timepoints that are available at the datasource
     *
     * @returns {Promise<Number[]>} Timepoints in seconds, in ascending order
     */
    async loadTimepointList() {
        let tsAttr = this.options.tsAttr;
        let sets = await Model.loadSets(this.createRequest({
            unique: tsAttr,
            includes: tsAttr,
            order: tsAttr + ',ASC'
        }));
        let timepoints = new Set();
        for (let curSet of sets) {
            let date = Model.getSetDate(curSet, tsAttr);
            if (!date || (this.configured.startTS && date < this.fullBounds.start)
                    || (this.configured.endTS && date > this.fullBounds.end))
                continue;
            timepoints.add(this.toTimepoint(date));
        }
        return Array.from(timepoints).sort((a, b) => a - b);
    }

    /**
     * Loads the data of the available timepoint next to the given date. The data
     * shown before is replaced when the new data has arrived.
     *
     * @param {Date} date Date to show data from
     */
    async loadTimepoint(date) {
        let timepoint = this.findNearestTimepoint(date.getTime() / 1000);
        if (timepoint === null)
            return;
        // Every choice makes loadings started before obsolete
        let loadNo = ++this.loadNo;
        this.chosenTimepoint = timepoint;
        this.showTimepoint(timepoint);
        if (timepoint === this.shownTimepoint) {
            this.setLoading(false);
            return;
        }

        this.setLoading(true);
        try {
            let sets = await this.fetchTimepoint(timepoint);
            // Another timepoint was chosen in the meantime
            if (loadNo !== this.loadNo)
                return;
            this.replaceSets(sets);
            this.shownTimepoint = timepoint;
            this.notifyTimepointShown();
        } catch (err) {
            if (loadNo !== this.loadNo)
                return;
            Msg.error('TimelineSPL', 'Could not load data for >' + this.formatDate(new Date(timepoint * 1000))
                    + '<: ' + err, this.requestor);
            // The old data is still shown
            if (this.shownTimepoint !== null)
                this.chosenTimepoint = this.shownTimepoint;
        }
        this.setLoading(false);
        this.showTimepoint(this.chosenTimepoint);
    }

    /**
     * Gets the data of a timepoint. The data of the last used timepoints is kept
     * (option cacheSize), so that it is not loaded again.
     *
     * @param {Number} timepoint Timepoint in seconds
     * @returns {Promise<Object[]>} Promise that resolves to the sets of the timepoint
     */
    fetchTimepoint(timepoint) {
        let promise = this.cache.get(timepoint);
        if (promise) {
            // Used most recently
            this.cache.delete(timepoint);
        } else {
            promise = this.requestTimepoint(timepoint);
            // Failed loadings are not kept
            promise.catch(() => {
                if (this.cache.get(timepoint) === promise)
                    this.cache.delete(timepoint);
            });
        }
        this.cache.set(timepoint, promise);
        // Forget the timepoints used longest ago
        while (this.cache.size > Math.max(2, this.options.cacheSize))
            this.cache.delete(this.cache.keys().next().value);
        return promise;
    }

    /**
     * Loads the data of a timepoint from the datasource
     *
     * @param {Number} timepoint Timepoint in seconds
     * @returns {Promise<Object[]>} Promise that resolves to the sets of the timepoint
     */
    async requestTimepoint(timepoint) {
        let tsAttr = this.options.tsAttr;
        let sets = await Model.loadSets(this.createRequest({}, [tsAttr + ',bt,'
                    + this.formatDate(new Date(timepoint * 1000)) + ','
                    + this.formatDate(new Date((timepoint + 1) * 1000))]));
        // Check again, because sources like static files ignore filters
        return sets.filter(curSet => {
            let setDate = Model.getSetDate(curSet, tsAttr);
            return setDate && this.toTimepoint(setDate) === timepoint;
        }).map(curSet => {
            // Keep only the values, the map creates new datasets from them every time they are shown
            let values = {};
            for (let curAttr in curSet) {
                if (!curAttr.startsWith('swac_'))
                    values[curAttr] = curSet[curAttr];
            }
            return values;
        });
    }

    /**
     * Informs other parts of the page that the data of a timepoint is shown
     * (event swac_REQUESTOR_ID_timepoint_shown)
     */
    notifyTimepointShown() {
        let source = this.comp.data[this.getFromName()];
        let count = source ? source.getSets().filter(curSet => curSet).length : 0;
        document.dispatchEvent(new CustomEvent('swac_' + this.requestor.parent.id + '_timepoint_shown', {
            detail: {
                date: new Date(this.shownTimepoint * 1000),
                sets: count
            }
        }));
    }

    /**
     * Loads the data of the previous or next available timepoint
     *
     * @param {Number} direction 1 for the next, -1 for the previous timepoint
     */
    async loadNeighbourTimepoint(direction) {
        let timepoint = this.findNeighbourTimepoint(direction);
        if (timepoint !== null)
            await this.loadTimepoint(new Date(timepoint * 1000));
    }

    /**
     * Creates a request for the datasource of the map
     *
     * @param {Object} wheres Values for the request
     * @param {String[]} filters Filters to add to the filters of the map
     * @returns {DataRequest} Request
     */
    createRequest(wheres, filters) {
        return Model.createTimeRequest({
            fromName: this.getFromName(),
            fromWheres: this.comp.options.fromWheres || this.comp.requestor.fromWheres,
            fromHeaders: this.comp.options.fromHeaders
        }, wheres, filters);
    }

    /**
     * Gets the name of the datasource the timepoints are loaded from
     *
     * @returns {String} Name of the maps main datasource
     */
    getFromName() {
        return this.comp.options.fromName || this.comp.requestor.fromName;
    }

    /**
     * Replaces the sets shown on the map. Map section, zoom and coloring remain unchanged.
     *
     * @param {WatchableSet[]} sets Sets to show
     */
    replaceSets(sets) {
        let source = this.comp.data[this.getFromName()];
        if (source) {
            for (let curSet of Object.values(source.getSets()))
                source.delSet(curSet);
        }
        this.comp.addData(this.getFromName(), sets);
    }

    /**
     * Gets the timepoint a date belongs to
     *
     * @param {Date} date Date
     * @returns {Number} Timepoint in seconds
     */
    toTimepoint(date) {
        return Math.floor(date.getTime() / 1000);
    }

    /**
     * Finds the available timepoint next to the given time, within the chosen time range
     *
     * @param {Number} seconds Time in seconds
     * @returns {Number} Timepoint in seconds or null if there is none
     */
    findNearestTimepoint(seconds) {
        let nearest = null;
        for (let curTimepoint of this.getRangeTimepoints()) {
            if (nearest === null || Math.abs(curTimepoint - seconds) < Math.abs(nearest - seconds))
                nearest = curTimepoint;
        }
        return nearest;
    }

    /**
     * Finds the timepoint before or after the last chosen timepoint, within the chosen time range
     *
     * @param {Number} direction 1 for the next, -1 for the previous timepoint
     * @param {Number} from Timepoint in seconds to start from, default is the last chosen timepoint
     * @returns {Number} Timepoint in seconds or null if there is none
     */
    findNeighbourTimepoint(direction, from = this.chosenTimepoint) {
        let candidates = this.getRangeTimepoints().filter(curTimepoint => (curTimepoint - from) * direction > 0);
        if (candidates.length === 0)
            return null;
        return direction > 0 ? candidates[0] : candidates[candidates.length - 1];
    }

    /**
     * Gets the available timepoints within the chosen time range
     *
     * @returns {Number[]} Timepoints in seconds, in ascending order
     */
    getRangeTimepoints() {
        if (!this.selectedRange)
            return this.timepoints;
        let start = this.selectedRange.start.getTime() / 1000;
        let end = this.selectedRange.end.getTime() / 1000;
        return this.timepoints.filter(curTimepoint => curTimepoint >= start && curTimepoint <= end);
    }

    /**
     * Shows the given timepoint in the controls of the timeline
     *
     * @param {Number} timepoint Timepoint in seconds
     */
    showTimepoint(timepoint) {
        let date = new Date(timepoint * 1000);
        this.updateTimepointer(date);
        this.showInfo(date, this.timedSets.size, date, date);
        this.updateNavigation();
        if (timepoint === this.shownTimepoint)
            this.updateModelFiles(date);
    }

    /**
     * Enables the controls that can be used for loading timepoints
     */
    updateNavigation() {
        let timelineElem = this.requestor.parent.querySelector('.swac_worldmap2d_timeline');
        for (let [btnClass, direction] of [['prevBtn', -1], ['nextBtn', 1]]) {
            timelineElem.querySelector('.swac_worldmap2d_' + btnClass).classList
                    .toggle('uk-disabled', this.findNeighbourTimepoint(direction) === null);
        }
        let disabled = this.timepoints.length === 0;
        timelineElem.querySelector('.swac_worldmap2d_timeline_progress').disabled = disabled;
        this.requestor.parent.querySelector('.swac_worldmap2d_timeline_viewdate').disabled = disabled;
    }

    /**
     * Shows or hides the loading indicator
     *
     * @param {Boolean} loading true while loading
     */
    setLoading(loading) {
        this.requestor.parent.querySelector('.swac_worldmap2d_timeline_loading').classList.toggle('swac_dontdisplay', !loading);
    }
}
