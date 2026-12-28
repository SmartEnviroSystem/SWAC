import SWAC from '../../swac.js';
import View from '../../View.js';
import Msg from '../../Msg.js';

export default class Coder extends View {

    constructor(options = {}) {
        super(options);
        this.name = 'Coder';
        this.desc.text = 'Display and copy HTML, JavaScript, JSON or CSS source code.';
        this.desc.developers = 'Florian Fehring (HSBI)';
        this.desc.license = 'GNU Lesser General Public License';
        this.options.showWhenNoData = true;
        this.options.showWhenNoDataMsg = false;

        this.desc.templates[0] = {
            name: 'default',
            style: 'default',
            desc: 'Default template.'
        };

        this.desc.depends[0] = {
            name: 'highlight.js',
            path: SWAC.config.swac_root + 'libs/highlight/highlight.min.js',
            desc: 'Syntax highlighting'
        };
        this.desc.depends[1] = {
            name: 'highlight.js style',
            path: SWAC.config.swac_root + 'libs/highlight/styles/default.min.css',
            desc: 'Syntax highlighting'
        };
    }

    init() {
        const copyBtn = this.requestor.querySelector('.swac_coder_copy');
        if (copyBtn) {
            copyBtn.onclick = async () => {
                const code = this.requestor.querySelector('.swac_coder_code');
                await navigator.clipboard.writeText(code.textContent);
                copyBtn.textContent = "✔️";
                setTimeout(() => copyBtn.textContent = "📋", 1200);
            };
            copyBtn.onmousedown = event => event.preventDefault();
        }
        return this.reload().catch(error => {
            this.requestor.querySelector('.swac_coder_code').textContent = error.message;
            Msg.error('Coder', error.message, this.requestor);
        });
    }

    async reload() {
        const source = this.requestor.fromName;
        const output = this.requestor.querySelector('.swac_coder_code');
        const file = !source.startsWith('#') && source.split(/[?#]/, 1)[0]
                .match(/\.(css|js|json|geojson|html(?:\.txt)?)$/i);
        let language = 'html';
        let code;
        if (file) {
            const extension = file[1].toLowerCase();
            const languages = {css: 'css', js: 'javascript', json: 'json', geojson: 'json'};
            language = languages[extension] || 'html';
            const response = await fetch(source, {cache: 'no-cache'});
            if (!response.ok)
                throw new Error('Cannot load ' + source + ' (HTTP ' + response.status + ')');
            code = await response.text();
        } else {
            const element = document.querySelector(source);
            if (!element)
                return;
            code = element.swac_originalHTML || element.outerHTML;
        }

        // Keep the original text for copying, even when it contains markup.
        output.textContent = code;
        output.removeAttribute('data-highlighted');
        output.classList.remove('language-undefined', 'language-css', 'language-html',
                'language-javascript', 'language-json', 'language-xml');
        output.classList.add('language-' + language);
        hljs.highlightElement(output);
    }

    afterAddSet(set, repeateds) {
        // You can do after adding actions here. At this timepoint the template
        // repeatForSet is also repeated and accessable.
        // e.g. generate a custom view for the data.

        // Call Components afterAddSet and plugins afterAddSet
        super.afterAddSet(set, repeateds);

        return;
    }

    /**
     * Escapes html code
     */
    escapeHtml(html) {
        return html
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");
    }
}


