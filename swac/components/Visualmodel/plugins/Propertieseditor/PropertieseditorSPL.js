import SWAC from '../../../../swac.js';
import Msg from '../../../../Msg.js';
import Plugin from '../../../../Plugin.js'

export default class PropertieseditorSPL extends Plugin {

    constructor(opts = {}) {
        super(opts);
        this.name = 'Visualmodel/plugins/Propertieseditor';
        this.desc.templates[0] = {
            name: 'propertieseditor',
            desc: 'Default template for show and edit properties'
        };

        this.desc.opts[0] = {
            name: 'analysisrequestor',
            desc: 'A datarequestor that specifies where the pictrue should be \n\
send to for analysis. All data from all form fields in the template will be \n\
added to that requestor as data payload. {media.id} can be used as placeholder\n\
for the id of the media. If id is send the picture itself will not be send.'
        };
        if (!this.options.analysisrequestor)
            this.options.analysisrequestor = null;

        // Internal attributes
        this.stage = null;
        this.layer = null;
    }

    init() {
        return new Promise((resolve, reject) => {
            // Get stage from  requestors component
            this.stage = this.requestor.parent.swac_comp.stage;
            this.layer = this.requestor.parent.swac_comp.layer;
            // Register event handling for on stage actions
            this.stage.on("click", this.onFocusElem.bind(this));
            // Register event handling for on scenegraph actions
            let sgElem = this.requestor.parent.querySelector('.swac_visualmodel_scenegraph');
            if (sgElem) {
                sgElem.addEventListener('click', evt => {
                    if (evt.target.closest('a[swac_id]'))
                        this.onClickScenegraphElem(evt);
                });
            }
            resolve();
        });
    }

    /**
     * Method to perform when a visuelement gets the focus
     * 
     * @param {KorvaEvent} evt Event that triggers the focus
     * @returns {undefined}
     */
    onFocusElem(evt) {
        if (evt.target.hasName('propertieseditor-handle'))
            return;
        for (const handle of this.stage.find('.propertieseditor-handle'))
            handle.destroy();
        let tMarks = this.stage.find("Transformer");
        if (tMarks.length > 0) {
            for (let tMark of tMarks) {
                tMark.destroy();
            }
        }
        if (evt.target.className === "Rect") {
            // Mark visuelem with fous
            this.visuelemFocus = evt.target;
            // Make visuelem transformable
            var tr = new Konva.Transformer();
            tr.rotateEnabled(false);
            this.layer.add(tr);
            tr.nodes([evt.target]);
            this.stage.draggable(false);
            this.layer.draw();
        } else if (evt.target.className === 'Arrow' || evt.target.className === 'Line') {
            const line = evt.target;
            this.visuelemFocus = line;
            this.stage.draggable(false);
            for (let i = 0; i < line.points().length; i += 2) {
                const handle = new Konva.Circle({
                    name: 'propertieseditor-handle',
                    x: line.points()[i] + line.x(),
                    y: line.points()[i + 1] + line.y(),
                    radius: 10,
                    fill: "blue",
                    stroke: "black",
                    strokeWidth: 4,
                    draggable: true
                });
                handle.on('dragmove', () => {
                    const points = line.points().slice();
                    points[i] = handle.x() - line.x();
                    points[i + 1] = handle.y() - line.y();
                    line.points(points);
                    line.attrs.tooltip?.attrs.updatePosition?.();
                    this.layer.batchDraw();
                });
                this.layer.add(handle);
            }
            this.layer.draw();
        } else {
            this.layer.draw();
            this.visuelemFocus = null;
            this.stage.draggable(true);
        }

        if (this.visuelemFocus) {
            // Show properties editor
            this.showPropertiesEditor(this.visuelemFocus);
        } else {
            this.hidePropertiesEditor();
        }
    }

    /**
     * Executed when the user clicks on an element in the scenegraph
     * 
     * @param {DOMEvent} evt Event that calls the method
     * @returns {undefined}
     */
    onClickScenegraphElem(evt) {
        const row = evt.target.closest('[swac_setid]');
        if (!row)
            return;
        const node = this.stage.findOne('#' + row.getAttribute('swac_fromname') + '_' + row.getAttribute('swac_setid'));
        if (node)
            this.onFocusElem({target: node});
    }

    /**
     * Shows the properties editor with data from the given visuelem
     * 
     * @param {Konva.Node} visuelem Visualisation that should be eitable
     * @returns {undefined}
     */
    showPropertiesEditor(visuelem) {
        // Get nothing to show elem
        let msgElem = this.requestor.parent.querySelector('.swac_visualmodel_nofocusmsg');
        msgElem.classList.add('swac_dontdisplay');
        // Get properties form
        let formElem = this.requestor.parent.querySelector('.swac_visualmodel_propertiesform');
        formElem.classList.remove('swac_dontdisplay');
        formElem.setAttribute('swac_visuid', visuelem.attrs.id);
        // Get menue and change to properties tab
        let switcherElem = this.requestor.parent.querySelector('.swac_visualmodel_menueswitcher');
        const panel = formElem.closest('.swac_repeatedForPluginCont');
        if (panel)
            UIkit.switcher(switcherElem).show(Array.from(panel.parentElement.children).indexOf(panel));

        let thisRef = this;

        // Fill properties
        let nameElem = formElem.querySelector('.swac_visualmodel_name');
        // Name of the element
        nameElem.value = visuelem.attrs.swac_labels[0].attrs.text;
        nameElem.oninput = function (evt) {
            let visu = thisRef.getVisuelemForForm();
            if (visu) {
                visu.attrs.swac_labels[0].setText(evt.target.value);
            }
        };

        formElem.querySelector('.swac_visualmodel_desc').value = visuelem.attrs.desc || '';

        let fillcolorElem = formElem.querySelector('.swac_visualmodel_fillcolor');
        // Canvas normalises CSS colour names such as 'grey' for the colour input.
        const context = document.createElement('canvas').getContext('2d');
        context.fillStyle = visuelem.attrs.fill || '#000000';
        fillcolorElem.value = context.fillStyle;
        fillcolorElem.onchange = function (evt) {
            let visu = thisRef.getVisuelemForForm();
            if (visu) {
                visu.fill(evt.target.value);
            }
        };

        let bordercolorElem = formElem.querySelector('.swac_visualmodel_bordercolor');
        context.strokeStyle = visuelem.attrs.stroke || '#000000';
        bordercolorElem.value = context.strokeStyle;
        bordercolorElem.onchange = function (evt) {
            let visu = thisRef.getVisuelemForForm();
            if (visu) {
                visu.stroke(evt.target.value);
            }
        };

        let posXElem = formElem.querySelector('.swac_visualmodel_posx');
        posXElem.value = visuelem.x();

        let posYElem = formElem.querySelector('.swac_visualmodel_posy');
        posYElem.value = visuelem.y();

        let widthElem = formElem.querySelector('.swac_visualmodel_width');
        widthElem.value = visuelem.width() * visuelem.scaleX();

        let heightElem = formElem.querySelector('.swac_visualmodel_height');
        heightElem.value = visuelem.height() * visuelem.scaleY();

        let showElem = formElem.querySelector('.swac_visualmodel_show');
        if (visuelem.isVisible()) {
            showElem.checked = true;
        } else {
            showElem.checked = false;
        }
        showElem.onclick = function (evt) {
            let visu = thisRef.getVisuelemForForm();
            if (visu) {
                if (evt.target.checked) {
                    visu.show();
                    for (let curLabel of visu.attrs.swac_labels) {
                        curLabel.show();
                    }
                } else {
                    visu.hide();
                    // also hide labels
                    for (let curLabel of visu.attrs.swac_labels) {
                        curLabel.hide();
                    }
                }
            }
        };

        // Add event handler to detect movements
        visuelem.off('dragmove.propertieseditor');
        visuelem.on('dragmove.propertieseditor', function () {
            posXElem.value = visuelem.x();
            posYElem.value = visuelem.y();
        });
    }

    /**
     * Gets the visuElem thats properties are shwon in the propertiesform
     * 
     * @returns {KanvaShape} visuelem
     */
    getVisuelemForForm() {
        let formElem = this.requestor.parent.querySelector('.swac_visualmodel_propertiesform');
        let visuId = formElem.getAttribute('swac_visuid');
        return this.stage.find('#' + visuId)[0];
    }

    /**
     * Hides the properties editor
     * 
     * @returns {undefined}
     */
    hidePropertiesEditor() {
        // Get nothing to show elem
        let msgElem = this.requestor.parent.querySelector('.swac_visualmodel_nofocusmsg');
        msgElem.classList.remove('swac_dontdisplay');
        // Get properties form
        let formElem = this.requestor.parent.querySelector('.swac_visualmodel_propertiesform');
        formElem.classList.add('swac_dontdisplay');
    }
}