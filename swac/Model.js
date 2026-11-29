import SWAC from './swac.js';
import Msg from './Msg.js';
import Remote from './Remote.js';
import WatchableSet from './WatchableSet.js';
import WatchableSource from './WatchableSource.js';
import DataSourceAdapter from './DataSourceAdapter.js';

export default class Model {

    static requestor = {id: 'Model'};
    static requests = new Map();
    static store = new Map();
    static separateStores = 0; // Number of requests that used their own store

    /**
     * Loads data (single or multiple) from the resource.
     * 
     * @param {DataRequest} dataRequest Object containing the request data
     * @param {SWACComponent} comp Component requesting data
     * @returns {Promise}
     */
    static load(dataRequest, comp) {
        let thisRef = this;
        return new Promise((resolve, reject) => {
            if (!dataRequest.fromName) {
                reject('DataRequest is invalid. Attribute >fromName< is missing.');
                return;
            }

            // Support filter from URL
            const urlParams = new URLSearchParams(window.location.search);
            const filter = urlParams.getAll('filter');
            //TODO fix this workaround
            if(!dataRequest.fromWheres) {
                dataRequest.fromWheres = [];
            }

            for (let curFilter of filter) {
                // Check if filter is applicable for component
                let parts = curFilter.split(',');
                if (!parts[parts.length - 1].startsWith('comps:') || (comp && parts[parts.length - 1].includes(comp.requestor.id))) {
                    // Remove comps entry from filter
                    parts.pop();
                    let filteradd = parts.join(',');
                    if (dataRequest.fromWheres && dataRequest.fromWheres['filter'] && !dataRequest.fromWheres['filter'].includes(filteradd)) {
                        dataRequest.fromWheres['filter'] += '&filter=' + filteradd;
                    } else if (dataRequest.fromWheres && !dataRequest.fromWheres['filter']) {
                        dataRequest.fromWheres['filter'] = filteradd;
                    }
                }
            }

            // Calculate store and request id
            dataRequest.storeId = dataRequest.fromName;
            dataRequest.requestId = dataRequest.fromName;
            if (dataRequest.fromWheres) {
                for (let curWhere in dataRequest.fromWheres) {
                    // Size and page are not relevant for distinct datastore
                    if (curWhere !== 'size' && curWhere !== 'page') {
                        dataRequest.storeId += curWhere + '=' + dataRequest.fromWheres[curWhere];
                    }
                    dataRequest.requestId += curWhere + '=' + dataRequest.fromWheres[curWhere];
                }
            }
            if (dataRequest.autoAdaptJson) {
                dataRequest.storeId += 'autoAdaptJson=true';
                dataRequest.requestId += 'autoAdaptJson=true';
            }
            // Keep sets of requests without component away from the sets of components
            if (dataRequest.separateStore) {
                dataRequest.storeId += 'separateStore=' + dataRequest.separateStore;
                dataRequest.requestId += 'separateStore=' + dataRequest.separateStore;
            }

            // Calculate fromWheres for lazy loading
            if (comp?.options?.lazyLoading > 0) {
                dataRequest.fromWheres['size'] = comp.options.lazyLoading;
                dataRequest.fromWheres['page'] = comp.lazyLoadPage;
                comp.lastrequest = dataRequest;
            }
            // Calculate fromWheres for ecoMode
            if (comp?.options?.ecoMode?.ecoColumn) {
                let col = comp.options.ecoMode.ecoColumn;
                let ecoFilter = '';
                if (comp.ecoMode.active)
                    ecoFilter = col + ',eq,true';
                else
                    ecoFilter = col + ',eq,false';

                if (dataRequest.fromWheres['filter']) {
                    dataRequest.fromWheres['filter'] += '&' + ecoFilter;
                } else
                    dataRequest.fromWheres['filter'] = ecoFilter;
            }

            // Special handling for command router sources
            if (dataRequest.fromName.startsWith('cmd://')) {
                // Search CommandRouter
                let cmdRouterElem = window.parent.document.querySelector('[swa^="CommandRouter"]');
                if (cmdRouterElem) {
                    Msg.info('Model', 'Request >' + dataRequest.id + '< should be routed by ' + cmdRouterElem.id);

                    let uniformedDataRequest = {};
                    uniformedDataRequest.fromName = dataRequest.fromName.replace('cmd://', '');
                    uniformedDataRequest.fromWheres = dataRequest.fromWheres;
                    window.parent.swac.reactions.addReaction(function (requestors) {
                        let router = requestors[cmdRouterElem.id];
                        let result = router.swac_comp.executeRequest(uniformedDataRequest, false);
                        result.then(function (res) {
                            if (!res) {
                                reject('No data recived from command');
                                return;
                            }
                            let data = thisRef.convertData({data: res, fromName: dataRequest.fromName}, dataRequest, comp);
                            if (comp)
                                comp.addData(dataRequest.fromName, data);

                            resolve(data);
                        }).catch(function (err) {
                            Msg.error('Model', 'Error getting data from CommandRouter: ' + err);
                        });
                    }, cmdRouterElem.id);
                    return;
                } else {
                    Msg.error('Model', 'No CommandRouter found for request: ' + dataRequest.fromName);
                    reject('No CommandRouter found for request: ' + dataRequest.fromName);
                    return;
                }
            }

            // Create datasource if not exists
            if (comp && !comp.data[dataRequest.fromName]) {
                // Create WS for component and (inside WatchableSource) if needed for Model.store
                new WatchableSource(dataRequest.fromName, comp, dataRequest.storeId);
            } else if (!comp) {
                // Create WS if data is requested without component
                new WatchableSource(dataRequest.fromName, Model, dataRequest.storeId);
            }

            // Add fromHeaders from comp to request
            if (comp)
                dataRequest.fromHeaders = comp.options.fromHeaders;

            // Check if data is allready loading
            let loadProm = thisRef.requests.get(dataRequest.requestId);
            let timeout = dataRequest.reloadInterval ? dataRequest.reloadInterval : 10000;
            if (!loadProm || loadProm.fromDate < Date.now() - timeout) {
                loadProm = thisRef.getData(dataRequest, comp);
                thisRef.requests.set(dataRequest.requestId, loadProm);
            }
            loadProm.then(function (data) {
                resolve(data);
            }).catch(function (err) {
                if (typeof err !== 'object')
                    Msg.error('model', err, comp);
                reject(err);
            });

        });
    }

    /**
     * Loads sets without adding them to a component. The sets are not kept in
     * the central store, so this can be used for many different requests.
     *
     * @param {DataRequest} dataRequest Object containing the request data
     * @returns {Promise<WatchableSet[]>} Promise that resolves to the delivered sets
     */
    static async loadSets(dataRequest) {
        dataRequest.separateStore = ++Model.separateStores;
        try {
            let source = await Model.load(dataRequest);
            // Object.values skips the gaps between the ids
            return Object.values(source.getSets());
        } finally {
            delete Model.store[dataRequest.storeId];
            Model.requests.delete(dataRequest.requestId);
        }
    }

    /**
     * Loads the first and the last timepoint available at a datasource. Only one
     * set is requested for each of them. Sources that ignore order and size
     * (like static json files) are supported, because all delivered sets are checked.
     *
     * @param {DataRequest} dataRequest Request for the datasource, filters in fromWheres are respected
     * @param {String} tsAttr Name of the attribute with the time information
     * @returns {Promise<Object>} Promise that resolves to {start: Date, end: Date}
     * or null if the datasource contains no sets with time information
     */
    static async loadTimeBounds(dataRequest, tsAttr = 'ts') {
        let first = await Model.loadSets(Model.createTimeRequest(dataRequest, {order: tsAttr + ',ASC', size: 1}));
        // Sets without time information are last on ascending order
        let bounds = Model.getTimeBounds(first, tsAttr);
        // A source that delivers more than requested has delivered all its sets
        if (!bounds || first.length > 1)
            return bounds;
        // On descending order sets without time information would be first
        let last = await Model.loadSets(Model.createTimeRequest(dataRequest, {order: tsAttr + ',DESC', size: 1}, [tsAttr + ',nis']));
        return Model.getTimeBounds(first.concat(last), tsAttr);
    }

    /**
     * Creates a request for the same datasource, that keeps its filters but uses
     * other values for the order and number of the sets.
     *
     * @param {DataRequest} dataRequest Request to take the datasource from
     * @param {Object} wheres Values to use (e.g. order and size)
     * @param {String[]} filters Filters to add
     * @returns {DataRequest} New request
     */
    static createTimeRequest(dataRequest, wheres, filters = []) {
        let fromWheres = Object.assign({}, dataRequest.fromWheres);
        for (let curWhere of ['order', 'size', 'page', 'countonly', 'unique'])
            delete fromWheres[curWhere];
        if (filters.length > 0)
            fromWheres.filter = (fromWheres.filter ? [fromWheres.filter] : []).concat(filters).join('&filter=');
        return {
            fromName: dataRequest.fromName,
            fromHeaders: dataRequest.fromHeaders,
            fromWheres: Object.assign(fromWheres, wheres),
            idAttr: dataRequest.idAttr
        };
    }

    /**
     * Calculates the first and the last timepoint of the given sets.
     *
     * @param {Object[]} sets Sets to check
     * @param {String} tsAttr Name of the attribute with the time information
     * @returns {Object} {start: Date, end: Date} or null if no set has time information
     */
    static getTimeBounds(sets, tsAttr = 'ts') {
        let start = null;
        let end = null;
        for (let curSet of sets) {
            let date = Model.getSetDate(curSet, tsAttr);
            if (!date)
                continue;
            if (!start || date < start)
                start = date;
            if (!end || date > end)
                end = date;
        }
        return start ? {start: start, end: end} : null;
    }

    /**
     * Gets the timepoint of a set.
     *
     * @param {Object} set Set to get the timepoint from
     * @param {String} tsAttr Name of the attribute with the time information
     * @returns {Date} Timepoint or null if the set has no valid time information
     */
    static getSetDate(set, tsAttr = 'ts') {
        let ts = set ? set[tsAttr] : null;
        if (ts === null || typeof ts === 'undefined' || ts === '')
            return null;
        // Database style (2025-06-30 12:04:17) to ISO style
        if (typeof ts === 'string')
            ts = ts.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
        let date = new Date(ts);
        return isNaN(date.getTime()) ? null : date;
    }

    /**
     * Loads the data from best applicable storage.
     * This maybe a local variable, a file or a interface on a url
     * 
     * @param {DataRequest} dataRequest
     * @returns Promise<WatchableSet[]>
     */
    static getData(dataRequest, comp) {
        let thisRef = this;
        // Return promise for loading and initialising the view
        let prom = new Promise((resolve, reject) => {
            let dataCapsule;
            // Check if data is locally available
            let sourceParts = dataRequest.fromName.split('.');
            let gvar = window;
            for (let curPart of sourceParts) {
                if (!gvar[curPart])
                    break;
                gvar = gvar[curPart];
            }
            if (typeof gvar === 'object' && gvar !== window && !gvar.nodeName) {
                Msg.info('model', 'Useing data from global variable for >' + dataRequest.fromName + '<', comp);
                dataCapsule = thisRef.convertData({data: gvar, fromName: dataRequest.fromName}, dataRequest, comp);
                if (comp)
                    comp.lastloaded = dataCapsule.length - 1;
                resolve(dataCapsule);
            } else if (localStorage.getItem(dataRequest.fromName) != null) {
                Msg.info('model', 'Useing data from local storage for >' + dataRequest.fromName + '<', comp);
                let localStData = localStorage.getItem(dataRequest.fromName);

                dataCapsule = thisRef.convertData({data: localStData, fromName: dataRequest.fromName}, dataRequest, comp);
                if (comp)
                    comp.lastloaded = dataCapsule.length - 1;
                resolve(dataCapsule);

            } else {
                let fetchUrl = dataRequest.fromName;

                // Get data from remote (fetchGet uses data from first datasource that delivers data)
                Remote.fetchGet(fetchUrl, dataRequest.fromWheres, dataRequest.fromHeaders, true).then(
                        function (dataCapsule) {
                            Msg.info('model', 'Useing data from >' + dataCapsule.fromName + '< for >' + dataRequest.fromName + '<', comp);
                            dataCapsule = thisRef.convertData(dataCapsule, dataRequest, comp);
                            if (comp)
                                comp.lastloaded = dataCapsule.length - 1;
                            resolve(dataCapsule);
                        }
                ).catch(function (e) {
                    if (typeof e.status !== 'undefined') {
                        if (dataRequest.reportErrors !== false) {
                            let errmsg = "Could not get data for >" + dataRequest.fromName + "<  Statuscode: " + e.status;
                            Msg.error('model', errmsg, comp);
                        }
                        reject(e);
                    } else if (e.toString().indexOf('NetworkError') > 0) {
                        // Try download file
                        if (SWAC.config.proxy) {
                            let corsurl = SWAC.config.proxy.replace('%url%', dataRequest.fromName);
                            // Check if file is ziped and activate unzip
                            if (dataRequest.fromName.includes('.zip') || dataRequest.fromName.includes('.gz')) {
                                corsurl += '&unzip=true';
                            }
                            fetch(corsurl, {method: "post",
                                headers: {
                                    'Accept': 'application/json'
                                }
                            }).then(function (res) {
                                // Get path to new file from answer (even if file was not stored in filespace db file is downloaded)
                                res.json().then(function (data) {
                                    if (data.errors[0].startsWith('Error downloading file')) {
                                        reject(e);
                                    }
                                    dataRequest.fromName = '/' + data.path;
                                    thisRef.getData(dataRequest, comp).then(function (dataCapsule) {
                                        resolve(dataCapsule);
                                    }).catch(function (e) {
                                        reject(e);
                                    });
                                });
                            }).catch(function (e) {
                                Msg.error('Model', 'Could not use file download to avoid cors: ' + e, requestor);
                                reject(e);
                            });
                        } else {
                            reject(e);
                        }
                    } else {
                        let errmsg = "Could not get data for >" + dataRequest.fromName + "<  Error: " + e;
                        Msg.error('model', errmsg, comp);
                        reject(e);
                    }
                });
            }
        });
        prom.fromDate = new Date();
        return prom;
    }

    /**
     * Converts the recived data into an array of WatchableSets
     * 
     * @param {Object[]} dataCapsule recived data
     * @param {DataRequest} dataRequest Object with requestdata for the object
     * @param {SWACComponent} comp Component to load data for
     * @returns {WatchableSet[]} Array of WatchableSets
     */
    static convertData(dataCapsule, dataRequest, comp) {

        if (dataRequest.autoAdaptJson) {
            let adapted = DataSourceAdapter.adaptCapsule(dataCapsule, dataRequest);
            dataRequest.swac_dataAdapter = adapted;
            if (!adapted.usable) {
                Msg.warn('Model', adapted.reason || 'Json not suitable.', comp);
                return [];
            }
            dataCapsule = {
                data: adapted.sets,
                fromName: dataCapsule.fromName,
                fromWheres: dataCapsule.fromWheres
            };
        }

        // ------------------------------------------------------------
        // 1) INPUT NORMALISIEREN
        // ------------------------------------------------------------
        function normalizeInput(capsule) {
            if (capsule?.data?.list) {
                const list = capsule.data.list;
                list.metadata = {};
                for (const key of Object.keys(capsule.data)) {
                    if (key !== "list")
                        list.metadata[key] = capsule.data[key];
                }
                return list;
            }
            if (capsule?.data?.records)
                return capsule.data.records;
            if (Array.isArray(capsule?.data))
                return capsule.data;
            if (capsule?.data)
                return [capsule.data];
            if (Array.isArray(capsule))
                return capsule;
            return [capsule];
        }

        const idAttr = dataRequest.idAttr || "id";
        const data = normalizeInput(dataCapsule);

        // ------------------------------------------------------------
        // 2) HÖCHSTE ID ERMITTELN
        // ------------------------------------------------------------
        function findMaxId(arr, idAttr) {
            let max = 0;
            for (let i = 0; i < arr.length; i++) {
                const obj = arr[i];
                if (!obj || typeof obj !== "object")
                    continue;
                const id = obj[idAttr];
                if (typeof id === "number" && id > max)
                    max = id;
            }
            return max || 0;
        }

        dataRequest.highestId = findMaxId(data, idAttr);

        // ------------------------------------------------------------
        // 3) DEFAULTS VORBEREITEN
        // ------------------------------------------------------------
        function prepareDefaults(req) {
            if (!req.attributeDefaults)
                return null;
            const local = req.attributeDefaults.get(req.fromName);
            const global = req.attributeDefaults.get("*");

            if (local && global)
                return Object.assign({}, local, global);
            if (local)
                return Object.assign({}, local);
            if (global)
                return Object.assign({}, global);
            return null;
        }

        const defaults = prepareDefaults(dataRequest);
        const defaultKeys = defaults ? Object.keys(defaults) : null;

        // ------------------------------------------------------------
        // 4) DEFAULT-EXPRESSIONS KOMPILIEREN
        // ------------------------------------------------------------
        function compileExpression(expr) {
            const js = expr.replace(/%(\w+)%/g, (_, v) => `obj.${v}`);
            return new Function("obj", `return ${js};`);
        }

        function prepareCompiledDefaults(defaults) {
            if (!defaults)
                return null;
            const compiled = {};
            for (const key of Object.keys(defaults)) {
                const val = defaults[key];
                if (typeof val === "string" && /%\w+%/.test(val)) {
                    compiled[key] = compileExpression(val);
                }
            }
            return compiled;
        }

        const compiledDefaults = prepareCompiledDefaults(defaults);

        function applyDefaults(curSet) {
            if (!defaultKeys)
                return;

            for (let i = 0; i < defaultKeys.length; i++) {
                const attr = defaultKeys[i];
                if (typeof curSet[attr] !== "undefined")
                    continue;

                if (compiledDefaults && compiledDefaults[attr]) {
                    try {
                        curSet[attr] = compiledDefaults[attr](curSet);
                    } catch (e) {
                        Msg.error(
                                "Model",
                                `Error evaluating default for >${attr}< in >${dataRequest.fromName}[${curSet.id}]<: ${e}`
                                );
                        curSet[attr] = defaults[attr];
                    }
                } else {
                    curSet[attr] = defaults[attr];
                }
            }
        }

        // ------------------------------------------------------------
        // 5) ZEITFILTER
        // ------------------------------------------------------------
        const now = Date.now();

        function passesTimeFilter(curSet) {
            if (curSet.swac_from) {
                const ts = Date.parse(curSet.swac_from);
                if (!isNaN(ts) && now < ts)
                    return false;
            }
            if (curSet.swac_until) {
                const ts = Date.parse(curSet.swac_until);
                if (!isNaN(ts) && now > ts)
                    return false;
            }
            return true;
        }

        // ------------------------------------------------------------
        // 6) JOIN-INFOS
        // ------------------------------------------------------------
        const joinName = dataRequest?.fromWheres?.join || null;

        function applyJoinInfo(curSet) {
            if (!joinName || !curSet[joinName]) {
                curSet.swac_joinsetsCount = 0;
                return;
            }

            const arr = curSet[joinName];
            curSet.swac_joinsetsCount = arr.length;

            const ids = new Array(arr.length);
            for (let i = 0; i < arr.length; i++)
                ids[i] = arr[i].id;
            ids.sort((a, b) => a - b);

            curSet.joinsetsIds = ids.join(",");
        }

        // ------------------------------------------------------------
        // 7) ATTRIBUTE-RENAMING
        // ------------------------------------------------------------
//        const renames = dataRequest.attributeRenames || null;
//
//        function applyRenames(curSet) {
//            if (!renames)
//                return;
//
//            if (!curSet.swac_renamedAttrsByRequest)
//                curSet.swac_renamedAttrsByRequest = {};
//
//            for (const [oldAttr, newAttr] of renames) {
//                if (typeof curSet[oldAttr] !== "undefined") {
//                    curSet[newAttr] = curSet[oldAttr];
//                    curSet[oldAttr] = undefined; // statt delete
//                    curSet.swac_renamedAttrsByRequest[oldAttr] = newAttr;
//                }
//            }
//        }

        // ------------------------------------------------------------
        // 8) WATCHABLESET ERZEUGEN
        // ------------------------------------------------------------
        let genid = 0;

        function wrapWatchable(curSet) {
            if (curSet.constructor.name === "WatchableSet")
                return curSet;

            if (isNaN(curSet[idAttr])) {
                curSet[idAttr] = ++genid;
                dataRequest.highestId = curSet[idAttr];
            }

            curSet.swac_fromName = dataRequest.fromName;
            return new WatchableSet(curSet);
        }

        // ------------------------------------------------------------
        // 9) STORE SICHERSTELLEN
        // ------------------------------------------------------------
        if (!Model.store[dataRequest.storeId]) {
            Msg.warn("model", `Model.store for >${dataRequest.storeId}< missing. Creating automatically.`);
            Model.store[dataRequest.storeId] = new WatchableSource(dataRequest.fromName, Model);
        }

        const store = Model.store[dataRequest.storeId];

        // ------------------------------------------------------------
        // 10) HAUPTSCHLEIFE
        // ------------------------------------------------------------
        const lazyLimit = comp?.options?.lazyLoading || 0;
        const lastLoaded = comp?.lastloaded || 0;
        let loadedCount = 0;

        for (let i = 0; i < data.length; i++) {
            let curSet = data[i];
            if (!curSet || typeof curSet !== "object")
                continue;

            const curId = curSet[idAttr];

            // Lazy Loading
            if (lazyLimit > 0 && typeof curId === "number" && curId > lastLoaded) {
                if (loadedCount >= lazyLimit)
                    break;
                loadedCount++;
            }

            // Cache-Reuse
            if (store.hasSet(curId)) {
                const fresh = curSet;
                curSet = store.getSet(curId);

                for (const key of Object.keys(fresh)) {
                    if (typeof curSet[key] === "undefined")
                        curSet[key] = fresh[key];
                }
            }

            if (!passesTimeFilter(curSet))
                continue;

            applyDefaults(curSet);
            applyJoinInfo(curSet);
//            applyRenames(curSet);

            const wset = wrapWatchable(curSet);
            wset.swac_dataRequest = dataRequest;
            store.addSet(wset);
        }

        return store;
    }

    static convertDataOld(dataCapsule, dataRequest, comp) {
        // Get attribute that contains the id
        let idAttr = dataRequest.idAttr ? dataRequest.idAttr : 'id';

        let data;
        if (dataCapsule?.data?.list) {
            // Metadata support format
            data = dataCapsule.data.list;
            data.metadata = {};
            // Move other recived values to metadata
            for (let i in dataCapsule.data) {
                if (i !== 'list') {
                    data.metadata[i] = dataCapsule.data[i];
                }
            }
        } else if (dataCapsule?.data?.records) {
            // TreeQL format support
            data = dataCapsule.data.records;
        } else if (dataCapsule.data && Array.isArray(dataCapsule.data)) {
            // Raw data formats
            data = dataCapsule.data;
        } else if (dataCapsule.data) {
            data = [dataCapsule.data];
        } else if (Array.isArray(dataCapsule)) {
            data = dataCapsule;
        } else {
            data = [];
            data[0] = dataCapsule;
        }

        // Check if filter contains renamed attributes and rename attrs in filter
//        console.log('TEST comp',comp.options.attributeRenames);
//        for(let curRename of comp.options.attributeRenames) {
//            console.log('TEST rename',curRename);
////            dataRequest.fromWheres.filter = dataRequest.fromWheres.filter.replace(curRename+',',curRename+',');
//        }

        // Note highest new id
        let maxId = Math.max(...data.map(obj => obj[idAttr]));
        if (isNaN(maxId))
            maxId = 0;
        dataRequest.highestId = maxId;

        // Get default values
        let defaults = [];
        if (dataRequest.attributeDefaults) {
            defaults = dataRequest.attributeDefaults.get(dataRequest.fromName);
            let gdefaults = dataRequest.attributeDefaults.get('*');
            if (defaults && gdefaults)
                defaults = Object.assign(defaults, gdefaults);
            else if (gdefaults)
                defaults = gdefaults;
        }

        const now = Date.now();
        const lazyLimit = comp?.options?.lazyLoading || 0;
        const lastLoaded = comp?.lastloaded || 0;
        const joinName = dataRequest?.fromWheres?.join;
        const placeholderRegex = /%\w+%/g;

        let newLoaded = 0;
        let genid = 0;
        const transdata = {};

        for (let i = 0; i < data.length; i++) {
            let curSet = data[i];
            if (!curSet || typeof curSet !== 'object')
                continue;

            // Lazy loading
            const curId = curSet[idAttr];
            if (lazyLimit > 0 && curId > lastLoaded) {
                if (newLoaded >= lazyLimit)
                    break;
                newLoaded++;
            }

            // Cache reuse
            const store = this.store[dataRequest.storeId];
            if (store?.hasSet(curId)) {
                const newSet = curSet;
                curSet = store.getSet(curId);
                for (const attr of Object.keys(newSet)) {
                    if (curSet[attr] === undefined)
                        curSet[attr] = newSet[attr];
                }
            }

            // Time filtering
            if (curSet.swac_from && now < new Date(curSet.swac_from).getTime())
                continue;
            if (curSet.swac_until && now > new Date(curSet.swac_until).getTime())
                continue;

            // Defaults
            if (defaults) {
                for (const attr of Object.keys(defaults)) {
                    if (curSet[attr] === undefined) {
                        let val = defaults[attr];
                        if (typeof val === 'string' && placeholderRegex.test(val)) {
                            let expr = val.replace(placeholderRegex, m => {
                                const key = m.slice(1, -1);
                                return curSet[key] ?? '';
                            });
                            val = eval(expr);
                        }
                        curSet[attr] = val;
                    }
                }
            }

            // Join count
            if (joinName && curSet[joinName]) {
                const ids = curSet[joinName].map(s => s.id).sort((a, b) => a - b);
                curSet.swac_joinsetsCount = ids.length;
                curSet.joinsetsIds = ids.join(',');
            } else {
                curSet.swac_joinsetsCount = 0;
            }

            // Renaming
//            if (dataRequest.attributeRenames) {
//                curSet.swac_renamedAttrsByRequest = {};
//                for (const [oldAttr, newAttr] of dataRequest.attributeRenames) {
//                    if (curSet[oldAttr] !== undefined) {
//                        curSet[newAttr] = curSet[oldAttr];
//                        curSet[oldAttr] = undefined;
//                        curSet.swac_renamedAttrsByRequest[oldAttr] = newAttr;
//                    }
//                }
//            }

            // WatchableSet
            let wset = curSet;
            if (curSet.constructor.name !== 'WatchableSet') {
                if (isNaN(curId)) {
                    curSet[idAttr] = ++genid;
                    dataRequest.highestId = genid;
                }
                curSet.swac_fromName = dataRequest.fromName;
                wset = new WatchableSet(curSet);
            }

            wset.swac_dataRequest = dataRequest;
            transdata[curSet[idAttr]] = wset;

            // Add to store
            if (!store) {
                Model.store[dataRequest.storeId] = new WatchableSource(dataRequest.fromName, Model);
            }
            Model.store[dataRequest.storeId].addSet(wset);
        }

//        // Test and transform sets
//        let genid = 0;
//        let transdata = [];
//        let newLoaded = 0;
//        for (let i = 0; i < data.length; i++) {
//            let curSet = data[i];
//            if (!curSet || typeof curSet != 'object')
//                continue;
//            // Break for lazy loading on sources, that does not support lazy requesting
//            if (comp?.options?.lazyLoading > 0 && curSet[idAttr] > comp.lastloaded) {
//                if (newLoaded >= comp.options.lazyLoading) {
//                    break;
//                }
//                newLoaded++;
//            }
//            // If set is included in store, use old set instead, so that observers remain on the set
//            if (this.store[dataRequest.storeId]?.hasSet(curSet[idAttr])) {
//                let newSet = curSet;
//                curSet = this.store[dataRequest.storeId].getSet(curSet[idAttr]);
//                // Transfer added information to cached object
//                for (let curAttr in newSet) {
//                    if (!curSet[curAttr]) {
//                        curSet[curAttr] = newSet[curAttr];
//                    }
//                }
//            }
//            // Filter data that should not be shown by time
//            if (curSet['swac_from']) {
//                let fromDate = new Date(curSet['swac_from']);
//                if ((new Date().getTime() - fromDate.getTime()) < 0) {
//                    continue;
//                }
//            }
//
//            if (curSet['swac_until']) {
//                let untilDate = new Date(curSet['swac_until']);
//                if ((new Date().getTime() - untilDate.getTime()) > 0) {
//                    continue;
//                }
//            }
//            // Filter for fromWheres (no effect on data from sources that support filtering allready)
////            if (!this.matchFilter(curSet, dataRequest.fromWheres)) {
////                continue;
////            }
//            // Set default values
//            for (let curAttr in defaults) {
//                if (typeof curSet[curAttr] === 'undefined') {
//                    let curVal = defaults[curAttr];
//                    // Set default value
//                    curSet[curAttr] = curVal;
//                    if(!curVal || !curVal.match)
//                        continue;
//                    // Calculate default value
//                    let placeholders = curVal.match(/%\w+%/g);
//                    if (placeholders && placeholders.length > 0) {
//                        let eq = curVal;
//                        let repall = true;
//                        for (let curPlaceh of placeholders) {
//                            let curName = curPlaceh.split('%').join('');
//                            if (typeof curSet[curName] !== 'undefined')
//                                eq = eq.replace(curPlaceh, curSet[curName]);
//                            else {
//                                Msg.error('Model', 'Variable >' + curName + '< for calculation >' + eq + '< not found in set >' + dataRequest.fromName + '[' + curSet.id + ']<');
//                                repall = false;
//                                break;
//                            }
//                        }
//                        if (repall) {
//                            curSet[curAttr] = eval(eq);
//                        }
//                    }
//                }
//            }
//
//            // Count subsets
//            let joinName = dataRequest?.fromWheres?.join;
//            if (curSet[joinName]) {
//                curSet['swac_joinsetsCount'] = curSet[joinName].length;
//                let joinSetIds = [];
//                for (let joinSet of curSet[joinName]) {
//                    joinSetIds.push(joinSet.id);
//                }
//                joinSetIds.sort(function (a, b) {
//                    return a - b
//                });
//                curSet['joinsetsIds'] = joinSetIds.join(',');
//            } else
//                curSet['swac_joinsetsCount'] = 0;
//
//            // Set attribute renameing
//            if (dataRequest.attributeRenames) {
//                curSet['swac_renamedAttrsByRequest'] = {};
//                for (let [curAttr, curRename] of dataRequest.attributeRenames) {
//                    if (typeof curSet[curAttr] !== 'undefined') {
//                        curSet[curRename] = curSet[curAttr];
//                        delete curSet[curAttr];
//                        curSet['swac_renamedAttrsByRequest'][curAttr] = curRename;
//                    }
//                }
//            }
//
//            let wset;
//            if (curSet.constructor.name !== 'WatchableSet') {
//                // Auto generate id
//                if (isNaN(curSet[idAttr])) {
//                    curSet[idAttr] = ++genid;
//                    dataRequest.highestId = curSet[idAttr];
//                }
//                curSet.swac_fromName = dataRequest.fromName;
//                // Transform set
//                wset = new WatchableSet(curSet);
//            } else {
//                wset = curSet;
//            }
//            wset.swac_dataRequest = dataRequest;
//            transdata[curSet[idAttr]] = wset;
//
//            // Add Data to source
//            //Model.store[curSet.swac_fromName].addSet(wset);
//            if (!Model.store[dataRequest.storeId]) {
//                Msg.warn('model', 'Model.store for >' + dataRequest.storeId + '< is missing. Autofix by createing one.');
//                Model.store[dataRequest.storeId] = {};
//                Model.store[dataRequest.storeId] = new WatchableSource(dataRequest.fromName, Model);
//            }
//            Model.store[dataRequest.storeId].addSet(wset);
//        }
        return transdata;
    }

    /**
     * Gets the value definitions of the values that each dataset in the
     * datasource of this requestor can carry.
     * 
     * @param {DOMElement} defRequest Element requesting data
     * @returns {Promise<DataCapsule>} Promise that resolves to an data object with definition
     * information.
     */
    static getValueDefinitions(defRequest) {
        return new Promise((resolve, reject) => {
            if (defRequest.fromName.endsWith('.json')) {
                let lastSlashPos = defRequest.fromName.lastIndexOf('/');
                let filename = defRequest.fromName.substring(lastSlashPos + 1, defRequest.fromName.length);
                defRequest.fromName = defRequest.fromName.replace(filename, 'definition.json');
            }
            Remote.fetchDefs(defRequest.fromName, defRequest.fromWheres, defRequest.fromHeaders, true).then(function (rawCapsule) {
                resolve(rawCapsule.data.attributes);
            }).catch(function (err) {
                reject(err);
            });
        });
    }

    /**
     * Method for saveing data
     * 
     * @param {Object} dataRequest Casple with data
     * 
     * An data capsle is an object of form;
     * {
     *   data: [
     *      {name:value},
     *      {name:value},
     *      ...
     *   ],
     *   fromName: 'path where the data was recived from'
     * }
     * @param {boolean} supressMessages Supress errormessages generated by the model
     * 
     * @returns {Promise} Returns an promise that resolves with the information
     * deliverd by the save or update REST-interface
     */
    static save(dataRequest, supressMessages = false) {
// Return promise for loading and initialising the view
        return new Promise((resolve, reject) => {
            // Build "create" interface resource url
            if (typeof dataRequest.fromName === 'undefined') {
                Msg.error('model', 'fromName in datacapsle is missing. Check your dataCapsle metadata.');
            }

            // Special handling for command router sources
            if (dataRequest.fromName.startsWith('cmd://')) {
                let thisRef = this;
                // Search CommandRouter
                let cmdRouterElem = window.parent.document.querySelector('[swa^="CommandRouter"]');
                if (cmdRouterElem) {
                    Msg.info('Model', 'Request >' + dataRequest.id + '< should be routed by ' + cmdRouterElem.id);

                    let uniformedDataRequest = {};
                    uniformedDataRequest.fromName = dataRequest.fromName.replace('cmd://', '');
                    uniformedDataRequest.fromWheres = dataRequest.fromWheres;
                    uniformedDataRequest.data = dataRequest.data;
                    window.parent.swac.reactions.addReaction(function (requestors) {
                        let router = requestors[cmdRouterElem.id];
                        let result = router.swac_comp.executeRequest(uniformedDataRequest, false);
                        result.then(function (res) {
                            if (!res) {
                                reject('No data recived from command');
                                return;
                            }
                            resolve(res);
                        }).catch(function (err) {
                            Msg.error('Model', 'Error getting data from CommandRouter: ' + err);
                        });
                    }, cmdRouterElem.id);
                    return;
                } else {
                    Msg.error('Model', 'No CommandRouter found for request: ' + dataRequest.fromName);
                    reject('No CommandRouter found for request: ' + dataRequest.fromName);
                    return;
                }
            }

            Remote.clearDatasourceStates();
            let saveProms = [];
            // Save every dataset
            for (let j in dataRequest.data) {
                // Exclude non data attributes
                if (j === 'map') // || (j.startsWith('swac_') && j !== 'swac_from'))
                    continue;
                if (dataRequest.data[j].swac_isnew) {
                    delete dataRequest.data[j].id;
                }
                let saveObj = {};
                // Check data if it can be converted to number or booelan
                for (let attr in dataRequest.data[j]) {
                    let curValue = dataRequest.data[j][attr];
                    // TODO Send null values? Remove null check in component.js and edit.js
                    if (curValue === null) // || (attr.startsWith('swac_') && j !== 'swac_from'))
                        continue;
                    if (typeof curValue === 'string' && curValue !== '') {
                        let num = new Number(curValue);
                        if (!isNaN(num)) {
                            saveObj[attr] = num;
                            continue;
                        }
                    }
                    if (curValue === 'false') {
                        saveObj[attr] = false;
                    } else if (curValue === 'true') {
                        saveObj[attr] = true;
                    } else {
                        saveObj[attr] = curValue;
                    }
                }

                let remoteFunc;
                let remoteSuccMsg;
                let remoteFailMsg;
                // Check if create or update should be used
                if (typeof saveObj.id === 'undefined' || saveObj.id === '') {
                    // Create
                    remoteFunc = Remote.fetchCreate;
                    remoteSuccMsg = SWAC.lang.dict.core.savesuccsess;
                    remoteFailMsg = SWAC.lang.dict.core.saveerror;
                } else {
                    // Update
                    remoteFunc = Remote.fetchUpdate;
                    remoteSuccMsg = SWAC.lang.dict.core.updatesuccsess;
                    remoteFailMsg = SWAC.lang.dict.core.updateerror;
                }
                // Send request
                let curSaveProm = remoteFunc(dataRequest.fromName, dataRequest.fromWheres, dataRequest.fromHeaders, supressMessages, saveObj).then(
                        function (dataCap) {
                            if (!supressMessages) {
                                UIkit.notification({
                                    message: remoteSuccMsg,
                                    status: 'info',
                                    timeout: SWAC.config.notifyDuration,
                                    pos: 'top-center'
                                });
                            }
                            if (dataCap?.data?.records) {
                                // Deliver records as plain array
                                dataCap.data = dataCap.data.records;
                            } else if (dataCap.data && typeof dataCap.data === 'number') {
                                // Deliver id as set
                                dataCap.data = [{id: dataCap.data}];
                            }

                            // Give the response dataCapsle to Promise.all()
                            return dataCap;
                        }
                ).catch(function (err) {
                    if (!supressMessages) {
                        UIkit.notification({
                            message: remoteFailMsg,
                            status: 'info',
                            timeout: SWAC.config.notifyDuration,
                            pos: 'top-center'
                        });
                    }
                    // Show http error response
                    if (err.statusText) {
                        Msg.error('Model', 'Error in save / update request: Status: ' + err.status + ': ' + err.statusText);
                    } else {
                        Msg.error('Model', 'Error while processing save / update request: ' + err);
                    }
                    // Give err to Promise.all()
                    reject(err);
                }
                );
                saveProms.push(curSaveProm);
            }

            // Wait for all datasets to be saved
            Promise.all(saveProms).then(function (dataCaps) {
                // Return all response dataCapsle
                resolve(dataCaps);
            });
        });
    }

    /**
     * Method for deleteing data
     * 
     * @param {Object} dataCapsle Casple with data
     * @param {boolean} supressErrorMessages If true automatic generated error messages are supressed.
     * 
     * An data capsle is an object of form;
     * {
     *   data: [
     *      {id:value},
     *      {id:value},
     *      ...
     *   ],
     *   fromName: 'path where the data was recived from'
     * }
     * 
     * @returns {Promise} Returns an promise that resolves with the information
     * deliverd by the delete REST-interface
     */
    static delete(dataCapsle, supressErrorMessages = false) {
// Return promise for loading and initialising the view
        return new Promise((resolve, reject) => {
            if (!dataCapsle.fromName) {
                Msg.error('model', 'fromName in datacapsle is missing. Check your dataCapsle metadata.');
            }
            // Delete every dataset
            for (let j in dataCapsle.data) {
                if (dataCapsle.data[j].id) {
                    // Send request
                    Remote.fetchDelete(dataCapsle.fromName + "/" + dataCapsle.data[j].id, dataCapsle.data[j], dataCapsle.fromHeaders, supressErrorMessages).then(
                            function (response) {
                                UIkit.notification({
                                    message: SWAC.lang.dict.core.deletesuccsess,
                                    status: 'info',
                                    timeout: SWAC.config.notifyDuration,
                                    pos: 'top-center'
                                });
                                resolve(response);
                            }
                    ).catch(
                            function (errors) {
                                UIkit.notification({
                                    message: SWAC.lang.dict.core.deleteerror,
                                    status: 'info',
                                    timeout: SWAC.config.notifyDuration,
                                    pos: 'top-center'
                                });
                                reject(errors);
                            }
                    );

                } else {
                    Msg.error('model', 'Dataset given to delete has no id.');
                }
            }
        });
    }

    /**
     * Resolves an reference to the single element and returns that.
     * 
     * @param {String} reference Reference url (starting with ref://)
     * @param {String} idAttr Name of the attribute used as id
     * @param {Map} attributeDefaults Default values for attributes Map<Sourcename,Object<Attribute,Value>>
     * @param {Map} attributeRenames Renameings for attributes
     * @param {int} reloadInterval Time in milliseconds after which data should no loger be used from local
     * @param {DataObserver[]} observers Objects that implement the DataObserver
     * @return {Promise<WatchableSource>} Promise that resolves to a WatchableSource containing the data if succsessfull
     */
    static getFromReference(reference, idAttr, attributeDefaults, attributeRenames, reloadInterval, observers, comp) {
        Msg.flow('Model', 'getFromReference(' + reference + ')', this.requestor);
        let thisRef = this;
        return new Promise((resolve, reject) => {
            if (!reference) {
                Msg.error('Model', 'No reference given to get data from.');
                reject('No reference given to get data from.');
                return;
            }
            if (reference.indexOf('ref://') !== 0) {
                Msg.error('model', 'Given string >' + reference + '< is not a valid refernece.');
                reject('Given string >' + reference + '< is not a valid refernece.');
                return;
            }
            let dataRequest = {
                fromName: thisRef.getFromnameFromReference(reference),
                fromWheres: {},
                idAttr: idAttr,
                attributeDefaults: attributeDefaults,
                attributeRenames: attributeRenames,
                reloadInterval: reloadInterval,
                observers: observers
            };
            let setid = thisRef.getIdFromReference(reference);
            if (setid) {
                dataRequest.fromWheres['id'] = setid;
            }
            let params = thisRef.getParametersFromReference(reference);
            if (params) {
                for (let curParam of params) {
                    if (dataRequest.fromWheres[curParam.key])
                        dataRequest.fromWheres[curParam.key] = dataRequest.fromWheres[curParam.key] + '&' + curParam.key + '=' + curParam.value;
                    else
                        dataRequest.fromWheres[curParam.key] = curParam.value;
                }
            }

            thisRef.load(dataRequest, comp).then(function (data) {
                resolve(data);
            }).catch(function (error) {
                reject(error);
            });
        });
    }

    /**
     * Gets the id from the reference string
     * 
     * @param {String} reference Reference string
     * @returns {Long} Number of the referenced object
     */
    static getIdFromReference(reference) {
        let lastSlashPos = reference.lastIndexOf('/');
        let idrefpart = reference.substring(lastSlashPos);
        let matches = idrefpart.match(/\d+/);
        if (!matches) {
            Msg.warn("model", "Reference contains no number.");
            return null;
        }
        let numbers = matches.map(Number);
        let withoutId = idrefpart;
        for (let curNumber of numbers) {
            withoutId = withoutId.replace(curNumber, '');
        }
        if (withoutId.length > 0) {
            Msg.info('model', 'Reference >' + reference + '< contains a number at the end.');
            return null;
        }
        return numbers[0];
    }

    /**
     * Gets the fromname form the reference string
     * 
     * @param {String} reference Refernece string (ref://)
     * @returns {String} Name of the source the reference points to
     */
    static getFromnameFromReference(reference) {
        let setname = reference.replace('ref://', '');
        if (setname.includes('?')) {
            let lastaskpos = setname.lastIndexOf('?');
            setname = setname.substring(0, lastaskpos);
        } else if (setname.endsWith('.json')) {
            // Return filename
        } else if (setname.includes('.')) {
            // Leaf file as it is
            let lastSlashPos = setname.lastIndexOf('/');
            let idrefpart = reference.substring(lastSlashPos);
            let matches = idrefpart.match(/\d+/);
            if (matches)
                setname = setname.substring(0, lastSlashPos);
        } else if (setname.includes('/') && !setname.includes('?storage')) {
            let lastSlashPos = setname.lastIndexOf('/');
            let idrefpart = reference.substring(lastSlashPos);
            let matches = idrefpart.match(/\d+/);
            if (matches)
                setname = setname.substring(0, lastSlashPos);
        }
        return setname;
    }

    /**
     * Gets the params that are stored in the reference.
     * 
     * @param {String} reference String begining with ref://
     * @returns {Object[]} Objects with key and value attribute for each param
     */
    static getParametersFromReference(reference) {
        if (reference.includes('?')) {
            let firstaskpos = reference.indexOf('?');
            let paramsstr = reference.substring(firstaskpos + 1, reference.length);
            let paramsarr = paramsstr.split('&');
            let params = [];
            for (let curParam of paramsarr) {
                let param = curParam.split('=');
                params.push({
                    key: param[0],
                    value: param[1]
                });
            }
            return params;
        }
        return null;
    }

    /**
     * Copys a requestor. If given attributes from the second parameter are 
     * inserted into placeholders whithin the requestors fromWhere clauses.
     * 
     * @param {DataRequestor} dataRequestor DataRequestor source object
     * @param {DOMElement} attrElem DOM Element containing attributes that should be placed in the requestors where clauses
     * @returns {DataRequestor}
     */
    static copyDataRequestor(dataRequestor, attrElem) {
        // Copy requestor
        let newRequestor = {};
        newRequestor.fromName = dataRequestor.fromName;
        newRequestor.fromWheres = {};
        for (let attr in dataRequestor.fromWheres) {
            newRequestor.fromWheres[attr] = dataRequestor.fromWheres[attr];
        }

        // Replace palceholders in wheres
        for (let curWhereName in newRequestor.fromWheres) {
            let curWhereValue = newRequestor.fromWheres[curWhereName];
            // If its a placeholder
            if (curWhereValue.indexOf('{') === 0) {
                let attrName = curWhereValue.replace('{', '').replace('}', '');
                // Get attr value from element
                let attrValue = attrElem.getAttribute(attrName);
                // Replace placeholder
                newRequestor.fromWheres[curWhereName] = attrValue;
            }
        }

        return newRequestor;
    }

    /**
     * Add set to store bucket, when some observed WatchableSet informs about an added set
     * 
     * @param {WatchableSource} source Source where the set was added
     * @param {WatchableSet} set Added set
     */
    static notifyAddSet(source, set) {
        if (!this.store[set.swac_fromName].hasSet(set.id))
            this.store[set.swac_fromName].addSet(set);
    }

    /**
     * Delete set from store bucket when some observed WatcableSet informs about an deleted set
     * 
     * @param {WatchableSource} source Source where the set was added
     * @param {WatchableSet} set Added set
     */
    static notifyDelSet(set) {
        if (this.store[set.swac_fromName].hasSet(set.id))
            this.store[set.swac_fromName].delSet(set);
    }

    static createWatchableSource(fromName, comp) {
        return new WatchableSource(fromName, comp);
    }

    static createWatchableSet(set) {
        return new WatchableSet(set);
    }

    /**
     * Automatically detects the matching mode for data requests, useing Model.load() or Model.save()
     * depending on if data is delivered or not.
     */
    static request(dataRequestor, supressMsgs, comp) {
        if (!dataRequestor) {
            Msg.error('Model', 'No dataRequestor given for request.', comp);
            return;
        }
        if (dataRequestor.data) {
            return Model.save(dataRequestor, supressMsgs);
        } else {
            return Model.load(dataRequestor, comp);
        }
    }
}


