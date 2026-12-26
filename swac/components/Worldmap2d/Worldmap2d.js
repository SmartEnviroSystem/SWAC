import SWAC from '../../swac.js';
import View from '../../View.js?ver=17.08.2026.9';
import Msg from '../../Msg.js';
import ModelFactory from './model/ModelFactory.js';

export default class Worldmap2d extends View {
    constructor(options = {}) {
        super(options);
        this.name = 'Worldmap2d';

        //component description
        this.desc.text = '2D Worldmap component for displaying data on a canvas. Useable for geojson data and plain datasets as well.';
        this.desc.developers = 'Florian Fehring (HSBI)';
        this.desc.license = 'GNU Lesser General Public License';
        this.setGuiFunctions(['filter', 'aggregation', 'tableExport']);

        //load dependencies
        this.desc.depends[0] = {
            name: 'leaflet.js',
            path: SWAC.config.swac_root + 'libs/leaflet/leaflet.js',
            desc: 'leaflet framework main js file.'
        };
        this.desc.depends[1] = {
            name: 'leaflet CSS',
            path: SWAC.config.swac_root + 'libs/leaflet/leaflet.css',
            desc: 'Style file for leaflet'
        };
        // load these dependencies only if clusterMarkers option is enabled

        this.desc.depends[2] = {
            name: 'MarkerCluster.css',
            path: SWAC.config.swac_root + 'libs/leaflet/markercluster/MarkerCluster.css',
            desc: 'Style file for leaflet markercluster plugin',
            loadon: this.options.clusterMarkers
        };
        this.desc.depends[3] = {
            name: 'MarkerCluster.Default.css',
            path: SWAC.config.swac_root + 'libs/leaflet/markercluster/MarkerCluster.Default.css',
            desc: 'Default style file for leaflet markercluster plugin',
            loadon: this.options.clusterMarkers
        };

        this.desc.depends[4] = {
            name: 'leaflet.markercluster.js',
            path: SWAC.config.swac_root + 'libs/leaflet/markercluster/leaflet.markercluster.js',
            desc: 'leaflet markercluster plugin main js file.',
            loadon: this.options.clusterMarkers
        };
        // Dependencies for shapefile support
        this.desc.depends[5] = {
            name: 'leaflet.shpfile.js',
            path: SWAC.config.swac_root + 'libs/leaflet/shapefile/leaflet.shpfile.js',
            desc: 'leaflet shpfile plugin, depends on shp.js file'
        }
        this.desc.depends[6] = {
            name: 'cataline.js',
            path: SWAC.config.swac_root + 'libs/leaflet/shapefile/cataline.js',
            desc: 'cataline is a dependency for leaflet shpfile plugin'
        }
        // Dependencies for geotiff support (EPSG:4326)
        this.desc.depends[7] = {
            name: 'georaster.browser.bundle.min.js',
            path: SWAC.config.swac_root + 'libs/leaflet/geotiff/georaster.browser.bundle.min.js',
            desc: 'georaster library'
        }
        this.desc.depends[8] = {
            name: 'georaster-layer-for-leaflet.min.js',
            path: SWAC.config.swac_root + 'libs/leaflet/geotiff/georaster-layer-for-leaflet.min.js',
            desc: 'leaflet georaster plugin'
        }
        this.desc.depends[9] = {
            name: 'leaflet-rotatedMarker.js',
            path: SWAC.config.swac_root + 'libs/leaflet/leaflet-rotatedMarker.js',
            desc: 'leaflet rotatedMarker plugin'
        }
        this.desc.depends[10] = {
            name: 'turf.js',
            path: SWAC.config.swac_root + 'libs/turf/turf.min.js',
            desc: 'turf geospatial algorithms'
        }
        this.desc.depends[11] = {
            name: 'draw',
            path: SWAC.config.swac_root + 'libs/leaflet/draw/leaflet.draw.js',
            desc: 'leaflet.draw extension'
        }
        this.desc.depends[12] = {
            name: 'draw-style',
            path: SWAC.config.swac_root + 'libs/leaflet/draw/leaflet.draw.css',
            desc: 'leaflet.draw style extension'
        }
        this.desc.depends[13] = {
            name: 'polyline',
            path: SWAC.config.swac_root + 'libs/leaflet/PolylineMeasure/Leaflet.PolylineMeasure.js',
            desc: 'leaflet.PolylineMeasure extension'
        }
        this.desc.depends[14] = {
            name: 'polyline-style',
            path: SWAC.config.swac_root + 'libs/leaflet/PolylineMeasure/Leaflet.PolylineMeasure.css',
            desc: 'leaflet.PolylineMeasure style extension'
        }
        this.desc.depends[15] = {
            name: 'contextmenue',
            path: SWAC.config.swac_root + 'libs/leaflet/contextmenue/leaflet.contextmenu.min.js',
            desc: 'leaflet.contextmenue extension'
        }
        this.desc.depends[16] = {
            name: 'contextmenue-style',
            path: SWAC.config.swac_root + 'libs/leaflet/contextmenue/leaflet.contextmenu.min.css',
            desc: 'leaflet.contextmenue style extension'
        }

        this.desc.templates[0] = {
            name: 'Worldmap2d',
            style: 'Worldmap2d',
            desc: 'Template with area for plugins'
        };

        this.desc.reqPerTpl[0] = {
            selc: '.swac_worldmap_map',
            desc: 'Container where the map is added.'
        };
        this.desc.optPerTpl[0] = {
            selc: '.worldmap2d',
            desc: 'Element to embed map.'
        };
        this.desc.optPerTpl[1] = {
            selc: '.swac_worldmap2d_addmodel',
            desc: 'Area with input elements for adding new models to the map.'
        };
        this.desc.optPerTpl[2] = {
            selc: '.swac_worldmap2d_plugins_area',
            desc: 'Area where plugins place their menue symbols.'
        };
        this.desc.optPerTpl[3] = {
            selc: '.swac_worldmap_tooltip',
            desc: 'Container used as tooltip for displaying data on the map.'
        };
        this.desc.optPerTpl[4] = {
            selc: '.swac_worldmap_tooltip_value',
            desc: 'Container inside the tooltip where data should be displayed.'
        };
        this.desc.optPerTpl[5] = {
            selc: '.swac_worldmap_valuename',
            desc: 'Place inside tooltip where to display the values name.'
        };
        this.desc.optPerTpl[6] = {
            selc: '.swac_worldmap_value',
            desc: 'Place inside tooltip where to display the values value.'
        };
        this.desc.optPerTpl[7] = {
            selc: '.swac_worldmap_ts',
            desc: 'Place inside tooltip where to display the values timestamp.'
        };
        this.desc.optPerTpl[8] = {
            selc: '.swac_worldmap_setid',
            desc: 'Place inside tooltip where to display the values dataset id.'
        };
        this.desc.optPerTpl[9] = {
            selc: '.swac_worldmap_tooltip_position',
            desc: 'Area inside tooltip where position information is placed.'
        };
        this.desc.optPerTpl[10] = {
            selc: '.swac_worldmap_latout',
            desc: 'Place inside the tooltip where to display the latitude.'
        };
        this.desc.optPerTpl[11] = {
            selc: '.swac_worldmap_lonout',
            desc: 'Place inside the tooltip where to display the longitude.'
        };
        this.desc.optPerTpl[12] = {
            selc: '.swac_worldmap_heightout',
            desc: 'Place inside the tooltip where to display the altitude.'
        };
        this.desc.optPerTpl[13] = {
            selc: '.swac_worldmap2d_addModelDialog',
            desc: 'Area to display for adding models.'
        };
        this.desc.optPerTpl[14] = {
            selc: '.swac_worldmap2d_typeselect',
            desc: 'Select element where type of model can be selected.'
        };
        this.desc.optPerTpl[15] = {
            selc: '.swac_worldmap2d_selectSubModel',
            desc: 'Area to display for choosing a submodel from found models when adding a new model.'
        };
        this.desc.optPerTpl[16] = {
            selc: '.swac_worldmap2d_subselect',
            desc: 'Select element where submodel can be selected.'
        };
        this.desc.optPerTpl[17] = {
            selc: '.swac_worldmap2d_repeatableForSubSelect',
            desc: 'Element to be repeated for every found submodel.'
        };
        this.desc.optPerTpl[18] = {
            selc: '.swac_worldmap2d_subselect_displayname',
            desc: 'Element where the submodles name is displayed.'
        };
        this.desc.optPerTpl[19] = {
            selc: '.swac_worldmap2d_subSelectSeparate',
            desc: 'Selectbox to choose submodel.'
        };


        this.desc.reqPerSet[0] = {
            name: "id",
            desc: "Id that identifies the dataset.",
            type: "long"
        };

        this.desc.optPerSet[0] = {
            name: "name",
            alt: "title",
            desc: "Name or title of the selection.",
            type: "String"
        };
        this.desc.optPerSet[1] = {
            name: 'geoJSON',
            desc: 'GeoJSON formatted JSON to display on the map',
            type: 'application/geojson'
        };
        this.desc.optPerSet[2] = {
            name: 'lat',
            desc: 'latitude for point. Attribute name is configurable over latAttr option.',
            type: 'String'
        };
        this.desc.optPerSet[3] = {
            name: 'lon',
            desc: 'longitude for point. Attribute name is configurable over lonAttr option.',
            type: 'String'
        };
        this.desc.optPerSet[4] = {
            name: 'map_icon',
            desc: 'URL of an image that is used as icon for the location of this dataset. Size and anchor are configurable over mapIconOptions option.',
            type: 'URL'
        };
        this.desc.optPerSet[5] = {
            name: 'map_areacolorattr',
            desc: 'Name of the attribute whose value determines the fill color of the area around the location of this dataset. Overwrites the areaColorAttr option of the ColorSelect plugin.',
            type: 'String'
        };

        this.options.showWhenNoData = true;

        //*********************
        // Start view options
        //*********************
        this.desc.opts[0] = {
            name: "startPointLon",
            example: 8.905,
            desc: "Positions longitude of the point to look at when page loads"
        };
        if (typeof options.startPointLon === 'undefined')
            this.options.startPointLon = 8.905;

        this.desc.opts[1] = {
            name: "startPointLat",
            example: 52.296,
            desc: "Positions latitude of the point to look at when page loads"
        };
        if (typeof options.startPointLat === 'undefined')
            this.options.startPointLat = 52.296;

        this.desc.opts[2] = {
            name: "zoom",
            example: 17,
            desc: "Initial map zoom level"
        };
        if (typeof options.zoom === 'undefined')
            this.options.zoom = 15;

        this.desc.opts[3] = {
            name: "maxZoom",
            example: 18,
            desc: "Map's max zoom level (needed for clustering feature). Value > 18 leads to issues loading/displaying the map."
        };
        if (typeof options.maxZoom === 'undefined')
            this.options.maxZoom = 18;

        this.desc.opts[4] = {
            name: "zoomControl",
            example: true,
            desc: "Whether a zoom control is added to the map by default."
        };
        if (typeof options.zoomControl === 'undefined')
            this.options.zoomControl = true;

        this.desc.opts[5] = {
            name: "zoomControlPosition",
            example: "topright",
            desc: "Position of the zoom control element. topleft / topright"
        };
        if (!options.zoomControlPosition)
            this.options.zoomControlPosition = "topleft";

        this.desc.opts[6] = {
            name: "attributionControl",
            example: true,
            desc: "Whether a attribution control is added to the map by default."
        };
        if (typeof options.attributionControl === 'undefined')
            this.options.attributionControl = true;

        this.desc.opts[7] = {
            name: "mapProviderURL",
            example: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
            desc: "URL of the map provider"
        };
        if (typeof options.mapProviderURL === 'undefined')
            this.options.mapProviderURL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'; // Defaults to OpenStreetMap

        this.desc.opts[8] = {
            name: "mapAttribution",
            example: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            desc: "Attribution of the map provider"
        };
        if (typeof options.mapAttribution === 'undefined')
            this.options.mapAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

        this.desc.opts[9] = {
            name: "latAttr",
            example: "lat",
            desc: "Name of datas attribute containing the latitude information"
        };
        if (!options.latAttr)
            this.options.latAttr = 'latitude';

        this.desc.opts[10] = {
            name: "lonAttr",
            example: "lon",
            desc: "Name of datas attribute containing the longitude information"
        };
        if (!options.lonAttr)
            this.options.lonAttr = 'longitude';

        this.desc.opts[11] = {
            name: "clusterMarkers",
            example: true,
            desc: "Whether or not the map should cluster markers"
        };
        if (typeof options.clusterMarkers === 'undefined' || options.clusterMarkers === "false")
            this.options.clusterMarkers = false;
        this.desc.opts[12] = {
            name: "modelFiles",
            desc: "List of files with geo informations. Each entry is an object with url, layername and filetype (shapefile / geojson)",
            example: [{
                    url: '../../data/worldmap2d/shapefiles/congress.zip',
                    name: 'CongressionalDistricts',
                    type: 'shapefile'
                }]
        };
        if (!options.modelFiles)
            this.options.modelFiles = [];

        this.desc.opts[15] = {
            name: "customIconOptions",
            example: {
                shadowUrl: '../../swac/libs/leaflet/images/marker-shadow.png',
                iconSize: [60, 60],
                shadowSize: [60, 60],
                shadowAnchor: [30, 56],
                iconAnchor: [30, 56]
            },
            desc: "Custom icon options for the markers"
        };
        if (typeof options.customIconOptions === 'undefined')
            this.options.customIconOptions = null;

        this.desc.opts[16] = {
            name: "userIcon",
            example: {
                iconUrl: '../../swac/libs/leaflet/images/marker_person.png',
                iconSize: [25, 50],
                iconAnchor: [12, 50]
            },
            desc: "places a marker with given icon on user location if geolocation is activated"
        };
        if (typeof options.userIcon === 'undefined')
            this.options.userIcon = null;

        this.desc.opts[17] = {
            name: "customIconVisited",
            example: {iconUrl: '../../swac/libs/leaflet/images/marker_icon_custom_visited.svg'},
            desc: "Custom icon for visited positions, only used if 'customCircleMarkerOptions' is not set"
        };
        if (typeof options.customIconVisited === 'undefined')
            this.options.customIconVisited = null;

        this.desc.opts[18] = {
            name: "customIconUnvisited",
            example: {iconUrl: '../../swac/libs/leaflet/images/marker_icon_custom_unvisited.svg'},
            desc: "Custom icon for unvisited positions, only used if 'customCircleMarkerOptions' is not set"
        };
        if (typeof options.customIconUnvisited === 'undefined')
            this.options.customIconUnvisited = null;

        this.desc.opts[19] = {
            name: "customCircleMarkerOptions",
            example: {
                radius: 8, fillColor: "#ff7800", color: "#000",
                weight: 1, opacity: 1, fillOpacity: 0.8
            },
            desc: "options for the circle markers"
        };
        if (typeof options.customCircleMarkerOptions === 'undefined')
            this.options.customCircleMarkerOptions = null;

        this.desc.opts[20] = {
            name: 'datadescription',
            desc: 'Selector of the datadescription component that should be used.',
            example: '#my_datadesc'
        };
        if (!options.datadescription)
            this.options.datadescription = null;

        this.desc.opts[22] = {
            name: 'baseLayers',
            desc: 'Map to add different base layers to the map.'
        };
        if (!options.baseLayers) {
            this.options.baseLayers = new Map();
            this.options.baseLayers.set("OpenStreetMaps", {
                mapProviderURL: 'http://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
                mapProviderAttribution: 'Map data © <a href="http://openstreetmap.org">OpenStreetMap</a> contributors',
                active: true});
        }

        this.desc.opts[23] = {
            name: 'baseLayerInit',
            desc: 'Name of the base layer used on inital loading.',
            example: 'baselayer'
        };
        if (!options.baseLayerInit)
            this.options.baseLayerInit = null;

        this.desc.opts[24] = {
            name: 'geoJSONAttr',
            desc: 'Name of the attribute that contains a geoJSON object.',
            example: 'point'
        }
        if (!options.geoJSONAttr)
            this.options.geoJSONAttr = null;

        this.desc.opts[25] = {
            name: 'allowAddModels',
            desc: 'If true shows the add model dialog.'
        }
        if (!options.allowAddModels)
            this.options.allowAddModels = false;

        this.desc.opts[27] = {
            name: 'customMarkerTooltip',
            desc: 'HTML code to show in tooltips of Markers. Can use placeholders like {name} for replacement with sets data. Is a map with default entry and entries for datasources (fromName). Each entry is an object with >content< and >options< attribute. Content is HTML code, options is an object containing options that are availabel for leaflet popups. (See leaflet docu)'
        }
        if (!options.customMarkerTooltip) {
            this.options.customMarkerTooltip = new Map();
            this.options.customMarkerTooltip.set("default", {
                content: '<b>{name}{title}</b><br><span class="displayval_name"></span><span class="displayval_value"></span><br><img swac_hideOnEmpty="{icon}" src="{icon}" widht="200" height="100">',
                options: {direction: 'top', sticky: false, opacity: 0.8, offset: [0, -22]}});
        }

        this.desc.opts[28] = {
            name: 'showMeasureingTool',
            desc: 'Shows a measureing tool that allows the user to measure distances.'
        }
        if (typeof options.showMeasureingTool === 'undefined')
            this.options.showMeasureingTool = true;

        this.desc.opts[29] = {
            name: 'warnOnMissingCoordinates',
            desc: 'If true a warning is shown when a dataset has no usable coordinates.'
        };
        if (typeof options.warnOnMissingCoordinates === 'undefined')
            this.options.warnOnMissingCoordinates = true;

        this.desc.opts[30] = {
    name: 'markerCondition',
    type: 'Function',
    desc: 'Function that decides whether a dataset is rendered as a marker.'
};
if (typeof options.markerCondition === 'undefined')
    this.options.markerCondition = null;

        this.desc.opts[31] = {
            name: 'dataShowModalAllowDelete',
            desc: 'If true the data modal provides a button to delete the displayed dataset.'
        };
        if (typeof options.dataShowModalAllowDelete === 'undefined')
            this.options.dataShowModalAllowDelete = false;

        this.desc.opts[32] = {
            name: 'areaShape',
            desc: 'Shape of the area that is drawn around the location of each dataset. \n\
Use this when the data of a location is ment for an area around it (e.g. raster data). \n\
Possible values: rect (raster display), circle. If not set no areas are drawn.',
            example: 'rect'
        };
        if (typeof options.areaShape === 'undefined')
            this.options.areaShape = null;

        this.desc.opts[33] = {
            name: 'areaSize',
            desc: 'Size of the area around a location in meters. Number: edge length for rect, diameter for circle. Array [width, height]: separate size for rect in east-west direction (longitude) and north-south direction (latitude), e.g. [3000, 2000] for a raster of 3 km x 2 km. The location is in the middle of the area. For circle the width is used.',
            example: [3000, 2000]
        };
        if (typeof options.areaSize === 'undefined')
            this.options.areaSize = 1000;

        this.desc.opts[34] = {
            name: 'areaStyle',
            desc: 'Style of the areas (leaflet path options, see leaflet docu). If color is given, it is used for the lines while the fill color depends on the data.',
            example: {weight: 1, opacity: 0.8, fillOpacity: 0.4}
        };
        if (typeof options.areaStyle === 'undefined')
            this.options.areaStyle = {weight: 1, opacity: 0.8, fillOpacity: 0.4};

        this.desc.opts[35] = {
            name: 'mapIconOptions',
            desc: 'Options for icons given per dataset with the attribute map_icon (leaflet icon options, see leaflet docu).',
            example: {iconSize: [32, 32], iconAnchor: [16, 32], popupAnchor: [0, -32]}
        };
        if (typeof options.mapIconOptions === 'undefined')
            this.options.mapIconOptions = {iconSize: [32, 32], iconAnchor: [16, 32], popupAnchor: [0, -32]};

        this.desc.opts[36] = {
            name: 'areaOnly',
            desc: 'If true and areaShape is set, only the areas are drawn and no markers. Use this for raster data with many locations (e.g. satellite data). The areas are clickable then and fire the same event as a marker click.',
            example: true
        };
        if (typeof options.areaOnly === 'undefined')
            this.options.areaOnly = false;

        this.desc.opts[37] = {
            name: 'areaSizeDeg',
            desc: 'Size of rect areas in degrees [longitude, latitude]. Use this instead of areaSize for raster data with a grid in degrees (e.g. satellite data), so the cells fit together without gaps.',
            example: [0.04, 0.0268]
        };
        if (typeof options.areaSizeDeg === 'undefined')
            this.options.areaSizeDeg = null;

        // document plugins
        if (!options.plugins) {
            this.options.plugins = new Map();
            this.options.plugins.set('AreaMarker', {id: 'AreaMarker', active: false});
            this.options.plugins.set('ColorSelect', {id: 'ColorSelect', active: false});
            this.options.plugins.set('CreateObjectModal', {id: 'CreateObjectModal', active: false});
            this.options.plugins.set('DataAPIShowModal', {id: 'DataAPIShowModal', active: false});
            this.options.plugins.set('DataAndMediaShowModal', {id: 'DataAndMediaShowModal', active: false});
            this.options.plugins.set('DataShowModal', {id: 'DataShowModal', active: false});
            this.options.plugins.set('FilterMeasurementPoints', {id: 'FilterMeasurementPoints', active: false});
            this.options.plugins.set('Help', {id: 'Help', active: false});
            this.options.plugins.set('Interpolator', {id: 'Interpolator', active: false});
            this.options.plugins.set('Labels', {id: 'Labels', active: false});
            this.options.plugins.set('Navigation', {id: 'Navigation', active: false});
            this.options.plugins.set('RouteAnalytics', {id: 'RouteAnalytics', active: false});
            this.options.plugins.set('SearchPlaces', {id: 'SearchPlaces', active: false});
            this.options.plugins.set('Timeline', {id: 'Timeline', active: false});
        }
        this.enableGuiFunctions('RouteAnalytics');

        this.desc.funcs[0] = {
            name: 'loadModelFile',
            desc: 'Adds a model file to the map.',
            params: [
                {
                    name: 'modelfile',
                    desc: 'Object with at least url parameter containing the url to the model file. Can have name and type [gejson,json,shapefile]',
                    type: 'URL'
                }
            ]
        };

        this.desc.funcs[1] = {
            name: 'removeModelFile',
            desc: 'Removes a model file to the map.',
            params: [
                {
                    name: 'modelfile',
                    desc: 'Object with at least url parameter containing the url to the model file. Can have name and type [gejson,json,shapefile]',
                    type: 'URL'
                }
            ]
        };

        this.desc.funcs[2] = {
            name: 'getColorForSet',
            desc: 'Gets the color for a dataset from the datadescription. Which attribute is used is set by the ColorSelect plugin (user selection, colorAttr, areaColorAttr) or the dataset (map_areacolorattr). Without plugin the visuAttribute of the datadescription is used.',
            params: [
                {
                    name: 'set',
                    desc: 'Dataset to get the color for',
                    type: 'WatchableSet'
                },
                {
                    name: 'forArea',
                    desc: 'true to get the color for the area around the location',
                    type: 'Boolean'
                }
            ]
        };

        this.desc.events[0] = {
            name: 'swac_REQUESTOR_ID_map_click',
            desc: 'Event is fired, when a user clicks somewhere on the map (not on markers).',
            data: 'Delivers the Leaflet onClickMap data in parameter e. Coordinates could be found in: e.detail.latlng.lat and e.detail.latlng.lon.'
        };
        this.desc.events[1] = {
            name: 'swac_REQUESTOR_ID_marker_click',
            desc: 'Event is fired, when a user clicks somewhere on a marker.',
            data: 'Delivers the Leaflet onClickMarker data in parameter e. Dataset could be found in: e.detail.target.feature.set'
        };
        this.desc.events[2] = {
            name: 'swac_REQUESTOR_ID_map_moved',
            desc: 'Event when the user moved on map.',
            data: 'Delivers the Leaflet movend data. See leflet documentation for details.'
        };


        // Attributes for internal usage
        this.viewer = null;      // Leaflet base layer
        this.layerControl = null;
        this.baseLayers = {};
        this.overlayLayers = {};
        this.markers = {}; // this is a sparse array
        this.markersArray = []; // this is a normal array
        this.areas = {}; // Areas per datasource, used by addArea()
        this.locationAreas = {}; // Areas around locations per datasource, used by addLocationArea()
        this.areaLayers = {}; // Layers for areas around locations per datasource
        this.pendingAreas = new Map(); // Areas not drawn yet and the layers they belong to
        this.colorSelect = null; // ColorSelect plugin, registers itself when loaded
        // Colors where marker icons exist in Icon/imgs/map
        this.markerIconColors = ['2A81CB', '2AAD27', '3D3D3D', '7B7B7B', '9C2BCB', 'CAC428', 'CB2B3E', 'CB8427', 'FFD326'];

        this.view = {};
        this.tile = null;
        this.lastReceivedPosition = null;  // Last received position from external source (e.g. GeoLocationComponent)
        this.userLocationMarker = null;

        // Array containing all models loaded at least from json (must not visible in sczene)
        this.models = [];
        this.loadingModels = new Set();
        this.failedmodels = [];

        this.state = {
            mapInteractions: true,
            mapClickInteraction: true,
        };
    }

    init() {
        return new Promise((resolve, reject) => {
            // Activate addModel
            if (this.options.allowAddModels) {
                let addModelElem = this.requestor.querySelector('.swac_worldmap2d_addmodel');
                if (addModelElem) {
                    addModelElem.classList.remove('swac_dontdisplay');
                    let addBtn = addModelElem.querySelector('button');
                    addBtn.addEventListener('click', this.onAddModel.bind(this));
                } else {
                    Msg.error('Worldmap2d', 'Option >allowAddModels< is set but there is no area >swac_worldmap2d_addmodel< in template for adding models.', this.requestor);
                }
            }

            // For fitting on page, relative position
            document.getElementById(this.requestor.id).classList.add('swac_worldmap2d');

            this.initMap();
            this.initEventListeners();
            this.prepareIcons();
            this.detectComponents();
            this.preparePluginMenuBar();
            this.loadModelFiles();
            this.loadModelFileFromParameter();

            if (this.options.datasources) {
                document.addEventListener('swac_' + this.requestor.id + '_complete', () => {
                    this.loadDatasourcesFromOptions();
                })
            }
            
            // Calculate height
            let vh = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0)
            let startHeight = vh / 100 * 80;
            this.requestor.style.height = startHeight + 'px';
            
            resolve();
        });
    }

    /**
     * Initialize the map
     * - setup map
     * - adding control layers
     * - setup zoom
     */
    initMap() {
        // Create new map
        this.viewer = L.map(this.requestor.firstChild.querySelector('.swac_worldmap_map').id, {
            // Set latitude and longitude of the map center (required)
            center: [this.options.startPointLat, this.options.startPointLon],
            zoom: this.options.zoom,
            attributionControl: this.options.attributionControl,
            zoomControl: false,
            contextmenu: true,
            contextmenuWidth: 140,
            contextmenuItems: [{
                    text: SWAC.lang.dict.Worldmap2d.context_copycoords,
                    callback: this.showCoordinates.bind(this)
                }, {
                    text: SWAC.lang.dict.Worldmap2d.context_centermap,
                    callback: this.centerMap.bind(this)
                }, '-', {
                    text: SWAC.lang.dict.Worldmap2d.context_zoomin,
//                    icon: 'images/zoom-in.png',
                    callback: this.zoomIn.bind(this)
                }, {
                    text: SWAC.lang.dict.Worldmap2d.context_zoomout,
//                    icon: 'images/zoom-out.png',
                    callback: this.zoomOut.bind(this)
                }]
        });

        // Add base layers
        for (let [key, value] of this.options.baseLayers) {
            this.baseLayers[key] = new L.tileLayer(value.mapProviderURL, {
                attribution: value.mapProviderAttribution,
                maxZoom: this.options.maxZoom,
                maxNativeZoom: 19,
            });
            if (value.active)
                this.baseLayers[key].addTo(this.viewer);
        }
        // Add base layers to layer control
        this.layerControl = L.control.layers(this.baseLayers).addTo(this.viewer);

        // Set position of zoom control
        if (this.options.zoomControl === true) {
            L.control.zoom({
                position: this.options.zoomControlPosition
            }).addTo(this.viewer);
        }

        // Register on bounds change listener
        let thisRef = this;
        this.viewer.on('moveend', function (e) {
            document.dispatchEvent(new CustomEvent(thisRef.requestor.id + '_map_moved', {detail: e}));
            thisRef.onViewportChange(e);
        });

        // Activate measureing tools
        if (this.options.showMeasureingTool) {
            L.control.polylineMeasure({
                position: 'topleft', // Position to show the control. Values: 'topright', 'topleft', 'bottomright', 'bottomleft'
                unit: 'kilometres', // Default unit the distances are displayed in. Values: 'kilometres', 'landmiles', 'nauticalmiles'
                useSubunits: true, // Use subunits (metres/feet) in tooltips if distances are less than 1 kilometre/landmile
                clearMeasurementsOnStop: true, // Clear all measurements when Measure Control is switched off
                showBearings: false, // Whether bearings are displayed within the tooltips
                bearingTextIn: 'In', // language dependend label for inbound bearings
                bearingTextOut: 'Out', // language dependend label for outbound bearings
                tooltipTextFinish: 'Click to <b>finish line</b><br>',
                tooltipTextDelete: 'Press SHIFT-key and click to <b>delete point</b>',
                tooltipTextMove: 'Click and drag to <b>move point</b><br>',
                tooltipTextResume: '<br>Press CTRL-key and click to <b>resume line</b>',
                tooltipTextAdd: 'Press CTRL-key and click to <b>add point</b>',
                // language dependend labels for point's tooltips
                measureControlTitleOn: 'Turn on PolylineMeasure', // Title for the Measure Control going to be switched on
                measureControlTitleOff: 'Turn off PolylineMeasure', // Title for the Measure Control going to be switched off
                measureControlLabel: '&#8614;', // Label of the Measure Control (Unicode symbols are possible)
                measureControlClasses: [], // Classes to apply to the Measure Control
                showClearControl: false, // Show a control to clear all the measurements
                clearControlTitle: 'Clear Measurements', // Title text to show on the Clear Control
                clearControlLabel: '&times', // Label of the Clear Control (Unicode symbols are possible)
                clearControlClasses: [], // Classes to apply to Clear Control
                showUnitControl: false, // Show a control to change the units of measurements
                unitControlUnits: ["kilometres", "landmiles", "nauticalmiles"],
                // measurement units being cycled through by using the Unit Control
                unitControlTitle: {// Title texts to show on the Unit Control
                    text: 'Change Units',
                    kilometres: 'kilometres',
                    landmiles: 'land miles',
                    nauticalmiles: 'nautical miles'
                },
                unitControlLabel: {// Unit symbols to show in the Unit Control and measurement labels
                    metres: 'm',
                    kilometres: 'km',
                    feet: 'ft',
                    landmiles: 'mi',
                    nauticalmiles: 'nm'
                },
                unitControlClasses: [], // Classes to apply to the Unit Control
                tempLine: {// Styling settings for the temporary dashed line
                    color: '#00f', // Dashed line color
                    weight: 2                   // Dashed line weight
                },
                fixedLine: {// Styling for the solid line
                    color: '#006', // Solid line color
                    weight: 2                   // Solid line weight
                },
                arrow: {// Styling of the midway arrow 
                    color: '#000', // Color of the arrow
                },
                startCircle: {// Style settings for circle marker indicating the starting point of the polyline
                    color: '#000', // Color of the border of the circle
                    weight: 1, // Weight of the circle
                    fillColor: '#0f0', // Fill color of the circle
                    fillOpacity: 1, // Fill opacity of the circle
                    radius: 3                   // Radius of the circle
                },
                intermedCircle: {// Style settings for all circle markers between startCircle and endCircle
                    color: '#000', // Color of the border of the circle
                    weight: 1, // Weight of the circle
                    fillColor: '#ff0', // Fill color of the circle
                    fillOpacity: 1, // Fill opacity of the circle
                    radius: 3                   // Radius of the circle
                },
                currentCircle: {// Style settings for circle marker indicating the latest point of the polyline during drawing a line
                    color: '#000', // Color of the border of the circle
                    weight: 1, // Weight of the circle
                    fillColor: '#f0f', // Fill color of the circle
                    fillOpacity: 1, // Fill opacity of the circle
                    radius: 6                   // Radius of the circle
                },
                endCircle: {// Style settings for circle marker indicating the last point of the polyline
                    color: '#000', // Color of the border of the circle
                    weight: 1, // Weight of the circle
                    fillColor: '#f00', // Fill color of the circle
                    fillOpacity: 1, // Fill opacity of the circle
                    radius: 3                   // Radius of the circle
                },
            }).addTo(this.viewer);
        }

        // Activate context menu
//        let popup = L.popup().setContent(this.requestor.querySelector('.swac_worldmap2d_contextMenue'));
//        this.viewer.on('contextmenu', function (e) {
//            popup.setLatLng(e.latlng).openOn(thisRef.viewer);
//        });
        this.refreshMapSize();
    }

    // Refresh Leaflet after the map container was rendered.
    refreshMapSize() {
        if (!this.viewer || typeof this.viewer.invalidateSize !== 'function')
            return;

        this.viewer.invalidateSize();
        window.setTimeout(() => {
            this.viewer.invalidateSize();
        }, 100);
    }

    /**
     * Prepares the plugin menu bar on the map
     */
    preparePluginMenuBar() {
        L.DomEvent.on(this.requestor.querySelector('.swac_worldmap2d_plugins_area > div'), 'click', L.DomEvent.stopPropagation);
    }

    /**
     * Gets point coordinates from configured dataset attributes.
     *
     * @param {WatchableSet} set Dataset to read
     * @returns {Array|null} Coordinates as longitude, latitude and optional altitude
     */
    getPointCoordinates(set) {
        let coordinates = null;
        let datasource = this.options.datasources?.get(set.swac_fromName);
        if (datasource && datasource.latitudeAttr && datasource.longitudeAttr) {
            let latitude = this.getSetValue(set, datasource.latitudeAttr);
            let longitude = this.getSetValue(set, datasource.longitudeAttr);
            if (typeof latitude === 'undefined' || typeof longitude === 'undefined') {
                Msg.error('Worldmap2d', 'Configured latitude attribute >' + datasource.latitudeAttr
                        + '< or longitude attribute >' + datasource.longitudeAttr + '< were not found in set >' + set.swac_fromName + '[' + set.id + ']<.', this.requestor);
                return null;
            }
            coordinates = [longitude, latitude];
        }

        if (!coordinates && this.options.geoJSONAttr && set[this.options.geoJSONAttr]) {
            coordinates = this.getCoordinatesFromGeoValue(set[this.options.geoJSONAttr]);
        }

        if (!coordinates
                && typeof set[this.options.lonAttr] !== 'undefined' && set[this.options.lonAttr] !== null
                && typeof set[this.options.latAttr] !== 'undefined' && set[this.options.latAttr] !== null) {
            coordinates = [set[this.options.lonAttr], set[this.options.latAttr]];
        }

        return this.normalizeCoordinates(coordinates);
    }

    /**
     * Gets a direct or nested value from a dataset.
     *
     * @param {WatchableSet} set Dataset to read
     * @param {String} attribute Attribute path
     * @returns {Mixed} Attribute value
     */
    getSetValue(set, attribute) {
        if (Object.prototype.hasOwnProperty.call(set, attribute))
            return set[attribute];

        return attribute.split('.').reduce((value, key) => value?.[key], set);
    }

    /**
     * Gets coordinates from GeoJSON like values and WKT points.
     *
     * @param {Object|String|Array} value Geometry value
     * @returns {Array|null} Coordinates or null
     */
    getCoordinatesFromGeoValue(value) {
        if (Array.isArray(value))
            return value;
        if (typeof value === 'string') {
            try {
                return this.getCoordinatesFromGeoValue(JSON.parse(value));
            } catch (e) {
                return this.getCoordinatesFromWktPoint(value);
            }
        }
        if (value?.type === 'Feature')
            return value.geometry?.coordinates;
        return value?.coordinates;
    }

    /**
     * Gets coordinates from WKT POINT values.
     *
     * @param {String} value WKT point value
     * @returns {Array|null} Coordinates or null
     */
    getCoordinatesFromWktPoint(value) {
        let numberPattern = '[-+]?\\d*\\.?\\d+(?:[eE][-+]?\\d+)?';
        let pointRegex = new RegExp('^POINT\\s*(?:ZM|Z|M)?\\s*\\(\\s*(' + numberPattern + ')\\s+(' + numberPattern + ')(?:\\s+(' + numberPattern + '))?\\s*\\)$', 'i');
        let match = value.match(pointRegex);
        if (!match)
            return null;
        let coordinates = [match[1], match[2]];
        if (typeof match[3] !== 'undefined')
            coordinates.push(match[3]);
        return coordinates;
    }

    /**
     * Normalizes coordinate values to numbers.
     *
     * @param {Array} coordinates Raw coordinates
     * @returns {Array|null} Numeric coordinates or null
     */
    normalizeCoordinates(coordinates) {
        if (!Array.isArray(coordinates) || coordinates.length < 2)
            return null;

        let lon = Number(coordinates[0]);
        let lat = Number(coordinates[1]);
        if (!Number.isFinite(lon) || !Number.isFinite(lat)
                || lon < -180 || lon > 180 || lat < -90 || lat > 90)
            return null;
        let normalized = [lon, lat];
        if (coordinates.length > 2 && Number.isFinite(Number(coordinates[2])))
            normalized.push(Number(coordinates[2]));
        return normalized;
    }

    afterAddSet(set, repeateds) {
        Msg.flow('Worldmap2d', 'afterAddSet(' + set.swac_fromName + '[' + set.id + '])', this.requestor);
        if (this.options.markerCondition && !this.options.markerCondition(set))
            return;

        const geoJSON = {type: "Feature", geometry: {type: 'Point'}};
        geoJSON.geometry.coordinates = this.getPointCoordinates(set);
        if (!geoJSON.geometry.coordinates) {
            if (this.options.warnOnMissingCoordinates)
                Msg.warn('Worldmap2d', 'Could not create marker for set >' + set.swac_fromName + '[' + set.id + ']<: Geocoordinates are missing or invalid.', this.requestor);
            return;
        }

        // Add complete dataset, important to keep data at marker up to date at external changes!
        geoJSON.set = set;
        // Zoom to a certain point
        let zoomToSource = SWAC.getParameterFromURL('zoomSource');
        let zoomToSet = SWAC.getParameterFromURL('zoomSet');
        if (zoomToSource && zoomToSource === set.swac_fromName && zoomToSet && parseInt(zoomToSet) === set.id) {
            this.zoomToSet(set);
        }
        // Raster data with many locations: only areas, no markers
        if (!this.options.areaShape || !this.options.areaOnly)
            this.addMarker(geoJSON);
        // Draw area around the location
        if (this.options.areaShape)
            this.addLocationArea(geoJSON);
        super.afterAddSet(set);
    }

    afterRemoveSet(set) {
        // Search marker and remove
        let marker = this.markers[set.swac_fromName]?.[set.id];
        if (marker)
            this.removeMarker(marker);
        this.removeLocationArea(set);
        super.afterRemoveSet(set);
    }

    /**
     * Creates a marker from the given geoJSON feature.
     * 
     * @param {geoJSON} geoJSON Object in geoJSON style
     * @param {String} icon Path to the icon that should be used
     * 
     * @returns {Object} The marker that was added to the map.
     */
    addMarker(geoJSON, icon) {
        if (!geoJSON.geometry) {
            Msg.error('Worldmap2d', 'Feature does not contain a geometry can not create marker.', this.requestor);
            return;
        }
        let marker;
        const latlng = L.latLng(geoJSON.geometry.coordinates[1], geoJSON.geometry.coordinates[0])
        if (!latlng) {
            Msg.warn('Worldmap2d', 'Could not create marker for set >' + geoJSON.set.swac_fromName + '[' + geoJSON.set.id + ']<: Geocoordinates are missing or invalid.', this.requestor);
            return;
        }
        if (this.options.customCircleMarkerOptions && !geoJSON.set?.map_icon) {
            //TODO unify with marker creation below, create option for circle marker
            let circleopts = Object.assign({}, this.options.geojsonCircleMarkerOptions);
            // Use fill color from datadescription
            if (this.datadescription && geoJSON.set)
                circleopts.fillColor = this.getColorForSet(geoJSON.set);
            marker = L.circleMarker(latlng, circleopts);
        } else {
            // Create markeropts
            let markeropts = {};
            if (this.options.customMarkerOptions)
                markeropts = this.options.customMarkerOptions;

            // Create icon
            //TODO unify with property depedendend icons
            if (geoJSON.properties && geoJSON.properties.completed == true) {
                icon = this.visitedIcon;
            } else if (geoJSON.properties) {
                icon = this.unvisitedIcon;
            }
            // Use icon from datadescription
            if (this.options.datadescription && this.datadescription && geoJSON.set) {
                icon = this.getColoredMarkerIcon(this.getColorForSet(geoJSON.set), geoJSON.set.name);
            }
            // Use icon given by the dataset
            if (geoJSON.set?.map_icon) {
                icon = L.icon(Object.assign({}, this.options.mapIconOptions, {iconUrl: geoJSON.set.map_icon}));
            }
            if (icon)
                markeropts.icon = icon;

            // Create marker
            marker = L.marker(latlng, markeropts);
            // Create tooltip when there is data to show
            if (geoJSON.set.name || geoJSON.set.title || geoJSON.set.icon) {
                let popopts = this.options.customMarkerTooltip.get(geoJSON.set.swac_fromName);
                if (!popopts) {
                    popopts = this.options.customMarkerTooltip.get('default');
                }

                let regex = /\{(.*?)\}/g
                let content = popopts.content.replace(regex, (match, p1) => this.getDataValue(geoJSON.set, p1) !== null ? this.getDataValue(geoJSON.set, p1) : '');
                marker.bindTooltip(content, popopts.options);
            }
        }
        // Add eventhandler and feature to marker and marker to map
        marker.on('click', this.map_click_evts.markerclick);
        marker.feature = geoJSON;

        // Save in markers storage
        if (!this.markers[geoJSON.set.swac_fromName])
            this.markers[geoJSON.set.swac_fromName] = [];
        this.markers[geoJSON.set.swac_fromName][geoJSON.set.id] = marker;
        this.markersArray.push(marker);
        // check if overlay layer already exists
        if (!this.overlayLayers[geoJSON.set.swac_fromName]) {
            // check if datasource should be displayed
            if (this.options.datasources?.get(geoJSON.set.swac_fromName) && this.options.datasources?.get(geoJSON.set.swac_fromName).displayed == false)
                this.overlayLayers[geoJSON.set.swac_fromName] = this.options.clusterMarkers ? new L.markerClusterGroup({animateAddingMarkers: true}) : new L.layerGroup();
            else
                this.overlayLayers[geoJSON.set.swac_fromName] = this.options.clusterMarkers ? new L.markerClusterGroup({animateAddingMarkers: true}).addTo(this.viewer) : new L.layerGroup().addTo(this.viewer);
            // Add overlay layer to layer control
            this.layerControl.addOverlay(this.overlayLayers[geoJSON.set.swac_fromName], geoJSON.set.swac_fromName);
        }
        // add marker to layer
        this.overlayLayers[geoJSON.set.swac_fromName].addLayer(marker);

        return marker;
    }
    /**
     * Creates a Area from the given geoJSON feature.
     * 
     * @param {geoJSON} geoJSON Object in geoJSON style
     * @param {String} color String for the color of the displayed area. If not
     * given the color is calculated from the datadescription (red without datadescription).
     *
     * @returns {Object} The Area that was added to the map.
     */
    addArea(geoJSON, color = null) {
        // Color is calculated, so it can be updated when coloring changes
        let autoColor = false;
        if (!color && this.datadescription && geoJSON.set) {
            color = this.getColorForSet(geoJSON.set);
            autoColor = true;
        } else if (!color) {
            color = "red";
        }
        if (!geoJSON.geometry) {
            Msg.error(
                    'Worldmap2d',
                    'Feature does not contain a geometry can not create Area.',
                    this.requestor
                    )
            return;
        }
        let lines_arr = []
        geoJSON.geometry.coordinates.forEach((coordinate) => {
            const latlng = L.latLng(coordinate[1], coordinate[0])
            if (!latlng) {
                Msg.warn(
                        'Worldmap2d',
                        'Could not create area for set >' +
                        geoJSON.set.swac_fromName +
                        '[' +
                        geoJSON.set.id +
                        ']<: Geocoordinates are missing or invalid.',
                        this.requestor
                        )
                return;
            }
            lines_arr.push([latlng.lng, latlng.lat])
        })
        let lines = L.polygon(lines_arr, {color: color})
        lines.feature = geoJSON
        lines.swac_autoColor = autoColor
        if (!this.areas[geoJSON.set.swac_fromName])
            this.areas[geoJSON.set.swac_fromName] = []
        this.areas[geoJSON.set.swac_fromName][geoJSON.set.id] = lines
        if (!this.overlayLayers[geoJSON.set.swac_fromName]) {
            this.overlayLayers[geoJSON.set.swac_fromName] = new L.layerGroup().addTo(
                    this.viewer
                    )
            this.layerControl.addOverlay(
                    this.overlayLayers[geoJSON.set.swac_fromName],
                    geoJSON.set.swac_fromName
                    )
        } else {
            this.overlayLayers[geoJSON.set.swac_fromName].clearLayers()
        }
        this.overlayLayers[geoJSON.set.swac_fromName].addLayer(lines)
        return lines
    }

    /**
     * Draws an area around the location of a dataset. Used when the data of a
     * location is ment for an area around it (e.g. raster data). Shape and size
     * are given by the options areaShape and areaSize.
     *
     * @param {geoJSON} geoJSON Point feature with the dataset in geoJSON.set
     * @returns {Object} The area that was added to the map or null
     */
    addLocationArea(geoJSON) {
        const set = geoJSON.set;
        const latlng = L.latLng(geoJSON.geometry.coordinates[1], geoJSON.geometry.coordinates[0]);
        const color = this.getColorForSet(set, true);
        // Areas are only clickable when they replace the markers (option areaOnly)
        // Like markers, clicks on areas are not passed on to the map
        let style = Object.assign({interactive: this.options.areaOnly === true, bubblingMouseEvents: false}, this.options.areaStyle);
        // Without datadescription the colors of areaStyle (or leaflets defaults) are used
        if (color) {
            style.fillColor = color;
            if (!style.color)
                style.color = color;
        }

        let area;
        if (this.options.areaShape === 'circle') {
            const diameter = Array.isArray(this.options.areaSize) ? this.options.areaSize[0] : this.options.areaSize;
            style.radius = diameter / 2;
            area = L.circle(latlng, style);
        } else if (this.options.areaShape === 'rect') {
            let bounds;
            if (Array.isArray(this.options.areaSizeDeg)) {
                // Grid in degrees: cells fit together without gaps
                const halfLon = this.options.areaSizeDeg[0] / 2;
                const halfLat = this.options.areaSizeDeg[1] / 2;
                bounds = L.latLngBounds([latlng.lat - halfLat, latlng.lng - halfLon], [latlng.lat + halfLat, latlng.lng + halfLon]);
            } else if (Array.isArray(this.options.areaSize)) {
                // Raster with separate size in meters for width (longitude) and height (latitude),
                // the location is in the middle of the area
                const widthBounds = latlng.toBounds(this.options.areaSize[0]);
                const heightBounds = latlng.toBounds(this.options.areaSize[1]);
                bounds = L.latLngBounds([heightBounds.getSouth(), widthBounds.getWest()], [heightBounds.getNorth(), widthBounds.getEast()]);
            } else {
                bounds = latlng.toBounds(this.options.areaSize);
            }
            area = L.rectangle(bounds, style);
        } else {
            Msg.error('Worldmap2d', 'Area shape >' + this.options.areaShape + '< is not supported. Use rect or circle.', this.requestor);
            return null;
        }
        area.feature = geoJSON;
        // Click on the area works like a click on a marker (e.g. DataShowModal plugin)
        if (this.options.areaOnly)
            area.on('click', (e) => this.map_click_evts?.markerclick(e));
        // Lines with own color are not changed when recoloring
        area.swac_ownLineColor = !!this.options.areaStyle?.color;

        // Replace existing area of the dataset
        this.removeLocationArea(set);
        if (!this.locationAreas[set.swac_fromName])
            this.locationAreas[set.swac_fromName] = {};
        this.locationAreas[set.swac_fromName][set.id] = area;

        // Areas get an own layer, so they can be switched separately from the markers
        if (!this.areaLayers[set.swac_fromName]) {
            this.areaLayers[set.swac_fromName] = new L.layerGroup();
            let datasource = this.options.datasources?.get(set.swac_fromName);
            if (!datasource || datasource.displayed !== false)
                this.areaLayers[set.swac_fromName].addTo(this.viewer);
            let areasTxt = SWAC.lang.dict.Worldmap2d?.areas ? SWAC.lang.dict.Worldmap2d.areas : 'areas';
            this.layerControl.addOverlay(this.areaLayers[set.swac_fromName], set.swac_fromName + ' (' + areasTxt + ')');
        }
        // Draw when all sets added at once are processed. The view searches all its
        // elements for every added set, which takes long with thousands of drawn areas.
        if (this.pendingAreas.size === 0)
            Promise.resolve().then(() => this.drawPendingAreas());
        this.pendingAreas.set(area, this.areaLayers[set.swac_fromName]);
        return area;
    }

    /**
     * Draws the areas around locations that were added since the last drawing.
     */
    drawPendingAreas() {
        for (let [area, layer] of this.pendingAreas)
            layer.addLayer(area);
        this.pendingAreas.clear();
    }

    /**
     * Removes the area around the location of a dataset.
     *
     * @param {WatchableSet} set Dataset whose area should be removed
     */
    removeLocationArea(set) {
        let area = this.locationAreas[set.swac_fromName]?.[set.id];
        if (!area)
            return;
        this.pendingAreas.delete(area);
        this.areaLayers[set.swac_fromName]?.removeLayer(area);
        delete this.locationAreas[set.swac_fromName][set.id];
    }

    /**
     * Shows or hides the area around the location of a dataset. The area remains
     * known to the map, so a hidden area is recolored too.
     *
     * @param {WatchableSet} set Dataset whose area should be shown or hidden
     * @param {Boolean} visible true to show the area, false to hide it
     * @param {Float} hiddenOpacity Opacity of hidden areas in relation to shown areas. With 0 the area is taken from the map.
     */
    setLocationAreaVisible(set, visible, hiddenOpacity = 0) {
        let area = this.locationAreas[set.swac_fromName]?.[set.id];
        let layer = this.areaLayers[set.swac_fromName];
        if (!area || !layer)
            return;
        if (!visible && !(hiddenOpacity > 0)) {
            // Removed areas can not cover the areas of other datasets at the same place
            this.pendingAreas.delete(area);
            layer.removeLayer(area);
            return;
        }
        this.pendingAreas.delete(area);
        layer.addLayer(area);
        if (hiddenOpacity > 0) {
            if (!area.swac_opacities)
                area.swac_opacities = {opacity: area.options.opacity, fillOpacity: area.options.fillOpacity};
            let factor = visible ? 1 : hiddenOpacity;
            area.setStyle({
                opacity: area.swac_opacities.opacity * factor,
                fillOpacity: area.swac_opacities.fillOpacity * factor
            });
            if (visible)
                area.bringToFront();
        }
    }

    /**
     * Draws line between passed points
     * @param {Object} points List of points with Lat-Lon to be connected
     */
    drawPolyline(points) {
        var polyline = L.polyline(points, {color: 'red'}).addTo(this.viewer);
    }

    /**
     * Removes given marker from the map.
     * @param {Object} marker The marker that will be removed
     */
    removeMarker(marker) {
        this.overlayLayers[marker.feature.set.swac_fromName].removeLayer(marker);
        delete this.markers[marker.feature.set.swac_fromName][marker.feature.set.id];
        // Remove marker from sequential list
        let idx = this.markersArray.indexOf(marker);
        if (idx !== -1)
            this.markersArray.splice(idx, 1);
    }
    /**
     * Removes given markers and Area from the map.
     * @param {Object} marker The markers that will be removed
     * @param {Object} area The Area that will be removed
     */
    removeArea(markers, area) {
        for (let marker of markers) {
            this.overlayLayers[marker.feature.set.swac_fromName].removeLayer(marker)
            delete this.markers[marker.feature.set.swac_fromName][marker.feature.set.id]
        }
        this.overlayLayers[area.feature.set.swac_fromName].removeLayer(area)
    }

    /**
     * Load the data from the datasources option.
     * 
     * @param {float} southWest_lon longitude of the southwest corner
     * @param {float} southWest_lat latitude of the southwest corner
     * @param {float} northEast_lon longitude of the northeast corner
     * @param {float} nothEast_lat latitude of the northeast corner
     * @returns {undefined}
     */
    loadModelFiles(southWest_lon, southWest_lat, northEast_lon, northEast_lat) {
        Msg.flow('Worldmap2d', 'loadModelFiles()', this.requestor);
        for (let curModel of this.options.modelFiles) {
            this.loadModelFile(curModel, southWest_lon, southWest_lat, northEast_lon, northEast_lat);
        }
    }

    // public function
    loadModelFile(modelFile, southWest_lon, southWest_lat, northEast_lon, northEast_lat) {
        Msg.flow('Worldmap2d', 'loadModelFile()', this.requestor);
        let thisRef = this;

        let uModelFile = modelFile;
        // If modelfile is viewport based
        if (modelFile.url.includes('{lon-left}') || modelFile.url.includes('{lon-right}')) {
            // Remove old model file
            this.removeModelFile(modelFile.name);
            // Clone model for request
            uModelFile = structuredClone(modelFile);
            let bounds = this.viewer.getBounds();
            // Build apiurl
            uModelFile.url = uModelFile.url
                    .replace('{lon-left}', (southWest_lon) ? southWest_lon : bounds._southWest.lng)
                    .replace('{lat-bottom}', (southWest_lat) ? southWest_lat : bounds._southWest.lat)
                    .replace('{lon-right}', (northEast_lon) ? northEast_lon : bounds._northEast.lng)
                    .replace('{lat-top}', (northEast_lat) ? northEast_lat : bounds._northEast.lat)
                    .replace('{zoom}', this.viewer.getZoom());
        } else if (modelFile.loaded || this.loadingModels.has(modelFile)) {
            // No need to reload
            return;
        }

        // A zoom or pan may fire moveend before the first download finishes.
        this.loadingModels.add(modelFile);
        ModelFactory.loadModel(uModelFile.url, this.requestor, uModelFile).then(
                function (model) {
                    thisRef.models.push(model);
                    // Note state
                    modelFile.loaded = true;
                    modelFile.type = uModelFile.type;
                    // Draw model
                    model.draw(thisRef.viewer).then(function (entityref) {
                        // Zoom done in Model because it depends on type
                    }).catch(function (error) {
                        Msg.error('Worldmap2d', 'Error drawing model >'
                                + modelFile.url + '<: ' + error);
                    });
                }
        ).catch(function (error) {
            Msg.error('Worldmap2d', 'Error loading model >'
                    + modelFile.url + '<: ' + error);
        }).finally(() => this.loadingModels.delete(modelFile));
    }

    // public function
    removeModelFile(modelName) {
        Msg.flow('Worldmap2d', 'removeModelFile(' + modelName + ')', this.requestor);
        for (let i in this.models) {
            let curModel = this.models[i];
            if (curModel) {
                if (curModel && curModel.name === modelName) {
                    curModel.erase(this.viewer);
                    this.models.splice(i, 1);
                    curModel.options.loaded = false;
                    break;
                }
            }
        }
    }

    onAddModel(evt) {
        evt.preventDefault();
        let inputElem = this.requestor.querySelector('.swac_worldmap2d_addmodel input');
        // Get model URL
        let url = inputElem.value.trim();
        if (!url || this.options.modelFiles.some(file => file.url === url && (file.loaded || this.loadingModels.has(file))))
            return;
        let modelFile = {
            url: url,
            name: url,
            zoomTo: true
        };
        this.options.modelFiles.push(modelFile);
        this.loadModelFile(modelFile);
        inputElem.value = '';
    }

    /**
     * Loads a modelfile from a url parameter
     */
    loadModelFileFromParameter() {
        const params = new URLSearchParams(window.location.search);
        const url = params.get('modelurl');
        if (url) {
            const modelFile = {
                url,
                name: params.get('name') || url,
                type: params.get('type'),
                zoomTo: true
            };
            this.options.modelFiles.push(modelFile);
            this.loadModelFile(modelFile);
        }
    }

    /**
     * Load the data from datasources option.
     * 
     * @returns {undefined}
     */
    async loadDatasourcesFromOptions() {
        for (let [key, value] of this.options.datasources) {
            if (!value)
                continue;
            await window.swac.Model.load(value.datacapsule, this)
        }
    }

    /**
     * Executed when the user moves the map
     * 
     * @param {LeafletEvent} evt fired by leaflet
     */
    onViewportChange(evt) {
        Msg.flow('Worldmap2d', 'onViewportChange()', this.requestor);
        // Only viewport-dependent models need another request after a pan or zoom.
        for (const file of this.options.modelFiles) {
            if (file.url.includes('{lon-left}') || file.url.includes('{lon-right}'))
                this.loadModelFile(file);
        }
    }

    /**
     * Load icons from options.
     * 
     * @returns {undefined}
     */
    prepareIcons() {
        // Custom icon logic

        if (this.options.customMarkerOptions && this.options.customIconOptions) {
            if (this.options.customIconOptions.iconUrl) {
                this.options.customMarkerOptions.icon = L.icon(this.options.customIconOptions);
            } else if (this.options.customIconVisited && this.options.customIconUnvisited) {
                let LeafIcon = L.Icon.extend({
                    options: this.options.customIconOptions
                });
                this.visitedIcon = new LeafIcon({iconUrl: this.options.customIconVisited.iconUrl})
                this.unvisitedIcon = new LeafIcon({iconUrl: this.options.customIconUnvisited.iconUrl})
            }
        }
        if (this.options.userIcon) {
            if (this.options.customIconOptions) {
                let LeafIcon = L.Icon.extend({
                    options: this.options.customIconOptions
                });
                this.userIcon = new LeafIcon(this.options.userIcon)
            } else {
                this.userIcon = L.icon(this.options.userIcon);
            }
        }
    }

    /**
     * Filters the markers with the given typeID. 
     * @param {int} typeID The ID of teh observedObjectType that the marker will be filtered with.
     * @returns {undefined} 
     */
    filterMarker(typeId) {
        Object.keys(this.overlayLayers).forEach(key => this.overlayLayers[key].clearLayers());
        if (typeId == null) {
            Object.keys(this.markers).forEach(key =>
                this.markers[key].forEach(marker => this.overlayLayers[marker.feature.set.swac_fromName].addLayer(marker))
            )
            return;
        }
        const filteredMarkers = [];
        // TODO add worldmap option for type_id attribute so can use different attributes to filter
        Object.keys(this.markers).forEach(key =>
            this.markers[key].forEach(marker => marker.feature.set.type_id == typeId && filteredMarkers.push(marker))
        )
        filteredMarkers.forEach(fm => this.overlayLayers[fm.feature.set.swac_fromName].addLayer(fm))
    }

    /**
     * SECTION for map interactions
     */

    /**
     * Creates and registeres custom this.map_click_evts. 
     */
    initEventListeners() {
        // Build custom events
        this.map_click_evts = {
            // extend the event with this https://leafletjs.com/reference.html#map-event
            // interaction events
            'click': (e) => {
                let evtname = 'swac_' + this.requestor.id + '_map_click';
                document.dispatchEvent(new CustomEvent(evtname, {detail: e}));
                Msg.flow('Worldmap2d', 'Event >' + evtname + '<', this.requestor);
            },
            'markerclick': (e) => {
                let evtname = 'swac_' + this.requestor.id + '_marker_click';
                document.dispatchEvent(new CustomEvent(evtname, {detail: e}));
                Msg.flow('Worldmap2d', 'Event >' + evtname + '<', this.requestor);
            },
        };

        // leaflet events
        this.viewer.on(this.map_click_evts);
    }

    /**
     * Toggles whether a click into the map is registered. Controls evaluation of custom this.map_click_evts.
     */
    toggleMapClickInteraction() {
        this.state.mapClickInteraction ? this.disableMapClickInteraction() : this.enableMapClickInteraction();
    }

    /**
     * Disables the registration of clicks into the map.
     */
    disableMapClickInteraction() {
        this.viewer.off('click');
        this.state.mapClickInteraction = false;
        document.dispatchEvent(new CustomEvent('mapClickInteractionDisabled'))
    }

    /**
     * Enables the registration of clicks into the map.
     */
    enableMapClickInteraction() {
        this.viewer.on('click', this.map_click_evts.click);
        this.state.mapClickInteraction = true;
        document.dispatchEvent(new CustomEvent('mapClickInteractionEnabled'))
    }

    /**
     * Disables all map interactions (dragging, zooming, etc.).
     */
    disableMapInteractions() {
        this.disableMapClickInteraction();
        this.viewer.dragging.disable();
        this.viewer.touchZoom.disable();
        this.viewer.doubleClickZoom.disable();
        this.viewer.scrollWheelZoom.disable();
        this.viewer.boxZoom.disable();
        this.viewer.keyboard.disable();
        if (this.viewer.tap) {
            this.viewer.tap.disable();
        }
        this.state.mapInteractions = false;
        document.dispatchEvent(new CustomEvent('mapInteractionDisabled'))
        document.getElementById(this.requestor.id).style.cursor = 'default';
    }

    /**
     * Enables all map interactions (dragging, zooming, etc.)
     */
    enableMapInteractions() {
        this.enableMapClickInteraction();
        this.viewer.dragging.enable();
        this.viewer.touchZoom.enable();
        this.viewer.doubleClickZoom.enable();
        this.viewer.scrollWheelZoom.enable();
        this.viewer.boxZoom.enable();
        this.viewer.keyboard.enable();
        if (this.viewer.tap) {
            this.viewer.tap.enable();
        }
        this.state.mapInteractions = true;
        document.dispatchEvent(new CustomEvent('mapInteractionEnabled'))
        document.getElementById(this.requestor.id).style.cursor = 'grab';
    }

    /**
     * Zooms the map to the given set
     * 
     * @param {WatchableSet} set Set to show in the center of the map 
     */
    zoomToSet(set) {
        let coordinates = this.getPointCoordinates(set);
        if (!coordinates)
            return;
        this.viewer.panTo(L.latLng(coordinates[1], coordinates[0]));
    }

    /**
     * SECTION for geolocation functions
     */

    /**
     * Saves the users location in the worldmap2d and places a marker at their position. 
     * If the option latchOnLocaton is turned on, the viewer pans to the users location on a location update.
     * @param {Object} position Contains the coordinates and the timestamp
     */
    onUserLocation(position) {
        this.lastReceivedPosition = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            timestamp: position.timestamp
        };
        // Zoom map to users location
        this.viewer.panTo({lat: position.coords.latitude, lng: position.coords.longitude});

        if (!this.options.userIcon) {
            const degree = position.coords.heading ? position.coords.heading : 0;
            this.userIcon = L.divIcon({
                html: `
                ${position.coords.heading ?
                        `
                    <div class="user-location-outer-circle">
                        <div class="user-location-inner-circle"></div>
                        <div class="user-location-direction" style="transform: rotate(${degree}deg);"></div>
                    </div>
                    `
                        :
                        `
                    <div class="user-location-outer-circle">
                        <div class="user-location-inner-circle"></div>
                    </div>

                    `}
                `,
                className: '',
                iconSize: [22, 22],
                iconAnchor: [25, 25]
            });

        }
        if (this.userLocationMarker) {
            this.userLocationMarker.remove();
        }
        let feature = {
            type: 'Feature',
            geometry: {
                type: 'Point',
                coordinates: [this.lastReceivedPosition.longitude, this.lastReceivedPosition.latitude],
            },
        }
        const latlng = L.latLng(this.lastReceivedPosition.latitude, this.lastReceivedPosition.longitude)
        this.userLocationMarker = L.marker(latlng, {icon: this.userIcon, zIndexOffset: 1000}).addTo(this.viewer)
        this.userLocationMarker.feature = feature;
    }

    /*
     * Detects other components of the requestor parent
     * - geolocation component
     * - datadescription component
     */
    detectComponents() {
        // Get geolocation component
        const location = document.querySelector('[swa^="Geolocation"]');
        if (location) {
            window.swac.reactions.addReaction(() => {
                const geo = location.swac_comp;
                geo.options.onLocateFunctions.push(this.onUserLocation.bind(this));
                if (geo.lastLocation)
                    this.onUserLocation(geo.lastLocation);
            }, location.id);
        }

        // Get datadescription component
        if (this.options.datadescription) {
            let dd = document.querySelector(this.options.datadescription);
            if (!dd)
                Msg.error('Worldmap2d', 'Datadescription component >' + this.options.datadescription + '< not found.', this.requestor);
            else
                // Arrow function needed: Reactions calls the function as method of the reaction object
                window.swac.reactions.addReaction((requestors) => {
                    this.datadescription = dd.swac_comp;

                    // register event listener for datadescription
                    document.addEventListener('swac_Datadescription_' + this.datadescription.requestor.id + '_changed', () => {
                        this.rerenderColors();
                    });
                    // Color markers that were added before the datadescription was available
                    this.rerenderColors();
                }, dd.getAttribute("id"));
        }
    }

    /**
     * Gets the color for a dataset. The color always comes from the datadescription.
     * The attribute that determines the color is taken in this order:
     * 1. Attribute choosen by the user (ColorSelect plugin)
     * 2. Only for areas: attribute map_areacolorattr of the dataset
     * 3. Attribute configured in the ColorSelect plugin (areaColorAttr for areas, colorAttr)
     * 4. visuAttribute of the datadescription component
     * Combined colors are described in the datadescription (ATTRIBUTENAME.combine).
     *
     * @param {WatchableSet} set Dataset to get the color for
     * @param {Boolean} forArea true to get the color for the area around the location
     * @returns {String} Color for the dataset or null if there is no datadescription
     */
    getColorForSet(set, forArea = false) {
        if (!this.datadescription || !set)
            return null;
        let attr = this.colorSelect?.getUserAttr()
                || (forArea && set.map_areacolorattr)
                || this.colorSelect?.getConfiguredAttr(forArea)
                || null;
        return this.datadescription.getColor(set, attr);
    }

    /**
     * Creates a marker icon in the given color. Uses the png icons if available
     * for the color, otherwise a svg icon.
     *
     * @param {String} col Color (hex, rgb or colorname)
     * @param {String} title Title of the marker
     * @returns {L.Icon} Icon for the marker
     */
    getColoredMarkerIcon(col, title) {
        let hex = col;
        if (typeof Colorcalculations !== 'undefined') {
            try {
                hex = Colorcalculations.stringToHex(col);
            } catch (e) {
                hex = '#808080';
            }
        }
        // If color is hex value remove sharp because its not allowed in file URL
        hex = hex.replace('#', '').replace('GREY', '7B7B7B').toUpperCase();
        if (hex === '808080')
            hex = '7B7B7B'; // replace grey hex with existing grey icon

        if (this.markerIconColors.includes(hex)) {
            return new L.Icon({
                iconUrl: '/SWAC/swac/components/Icon/imgs/map/marker-icon-' + hex + '.png',
                shadowUrl: '/SWAC/swac/components/Icon/imgs/map/marker-shadow.png',
                iconSize: [25, 41],
                iconAnchor: [12, 41],
                popupAnchor: [1, -34],
                shadowSize: [41, 41],
                color: hex,
                title: title
            });
        }
        // No png available for that color (e.g. gradient colors)
        let svg = '<svg xmlns="http://www.w3.org/2000/svg" width="25" height="41" viewBox="0 0 25 41">'
                + '<path d="M12.5 0.5C5.9 0.5 0.5 5.9 0.5 12.5c0 9.1 12 27.8 12 27.8s12-18.7 12-27.8C24.5 5.9 19.1 0.5 12.5 0.5z" fill="#' + hex + '" stroke="rgba(0,0,0,0.35)"/>'
                + '<circle cx="12.5" cy="12.5" r="4.5" fill="#ffffff"/></svg>';
        return L.divIcon({
            html: svg,
            className: 'swac_worldmap2d_colormarker',
            iconSize: [25, 41],
            iconAnchor: [12, 41],
            popupAnchor: [1, -34],
            color: hex
        });
    }

    /**
     * Recolors markers and areas based on the datadescription.
     */
    rerenderColors() {
        this.rerenderIcons();
        this.rerenderAreas();
    }

    /**
     * Rerenders Icon on the map based on the datadescription.
     */
    rerenderIcons() {
        if (!this.datadescription)
            return;
        for (let key in this.markers) {
            for (let marker of this.markers[key]) {
                // Markers with own icon are not colored
                if (typeof marker === 'undefined' || marker.feature.set?.map_icon)
                    continue;
                let col = this.getColorForSet(marker.feature.set);
                // Circle markers are colored by style
                if (marker instanceof L.CircleMarker) {
                    marker.setStyle({fillColor: col});
                    continue;
                }
                const icon = this.getColoredMarkerIcon(col, marker.feature.set?.name);
                if (marker.options.icon?.options?.color === icon.options.color) {
                    // do not rerender if color is the same
                    continue;
                }
                marker.setIcon(icon);
            }
        }
    }

    /**
     * Recolors the areas that were colored by the datadescription.
     */
    rerenderAreas() {
        // Areas around locations
        for (let key in this.locationAreas) {
            for (let area of Object.values(this.locationAreas[key])) {
                const col = this.getColorForSet(area.feature.set, true);
                if (!col)
                    continue;
                area.setStyle(area.swac_ownLineColor ? {fillColor: col} : {color: col, fillColor: col});
            }
        }
        if (!this.datadescription)
            return;
        for (let key in this.areas) {
            // Object.values because area ids may be negative
            for (let area of Object.values(this.areas[key])) {
                if (typeof area === 'undefined' || !area.swac_autoColor)
                    continue;
                area.setStyle({color: this.getColorForSet(area.feature.set)});
            }
        }
    }

    /**
     * ContextMenue items
     */
    showCoordinates(e) {
        let coords = e.latlng.lng + ' ' + e.latlng.lat;
        navigator.clipboard.writeText(coords).then(() => {

        }).catch(err => {
            console.error('Failed to copy: ', err);
        });
    }

    centerMap(e) {
        this.viewer.panTo(e.latlng);
    }

    zoomIn(e) {
        this.viewer.zoomIn();
    }

    zoomOut(e) {
        this.viewer.zoomOut();
    }
}
