
/*
 * Solarview – Smartphone compass
 * HELIOS Team 2 (HSBI, Web Engineering)
 *
 * Smartphone compass for Solarview using the Device Orientation API.
 *
 */

(function (root) {
    'use strict';

    function normalizeAngle(angle) {
        return ((angle % 360) + 360) % 360;
    }

    // Calculate the viewing direction of an upright device.
    function calculateHeading(alpha, beta, gamma) {
        if (![alpha, beta, gamma].every(Number.isFinite)) {
            return null;
        }

        const rad = Math.PI / 180;

        const a = alpha * rad;
        const b = beta * rad;
        const g = gamma * rad;

        const east =
            -Math.cos(a) * Math.sin(g)
            - Math.sin(a) * Math.sin(b) * Math.cos(g);

        const north =
            -Math.sin(a) * Math.sin(g)
            + Math.cos(a) * Math.sin(b) * Math.cos(g);

        // Heading is undefined when pointing vertically.
        if (Math.hypot(east, north) < 0.001) {
            return null;
        }

        return normalizeAngle(
            Math.atan2(east, north) / rad
        );
    }

    function getHeading(event) {
        // Absolute orientation data.
        if (event.absolute === true) {
            return calculateHeading(
                event.alpha,
                event.beta,
                event.gamma
            );
        }

        // Safari / iOS compass fallback.
        if (Number.isFinite(event.webkitCompassHeading)
                && event.webkitCompassHeading >= 0
                && !(event.webkitCompassAccuracy < 0)) {
            return normalizeAngle(event.webkitCompassHeading);
        }

        return null;
    }

    function createCompass(onHeading, onStatus) {
        let active = false;
        let timer = null;

        function status(value) {
            if (typeof onStatus === 'function') {
                onStatus(value);
            }
        }

        function handleOrientation(event) {
            if (!active) {
                return;
            }

            const heading = getHeading(event);

            if (heading === null) {
                return;
            }

            root.clearTimeout(timer);
            timer = null;

            onHeading(heading);
            status('active');
        }

        async function start() {
            if (active) {
                return true;
            }

            if (!root.isSecureContext) {
                status('insecure');
                return false;
            }

            const Orientation = root.DeviceOrientationEvent;

            if (!Orientation) {
                status('unsupported');
                return false;
            }

            try {
                if (typeof Orientation.requestPermission
                        === 'function') {
                    const permission =
                        await Orientation.requestPermission(true);

                    if (permission !== 'granted') {
                        status('denied');
                        return false;
                    }
                }

                active = true;

                root.addEventListener(
                    'deviceorientationabsolute',
                    handleOrientation
                );

                root.addEventListener(
                    'deviceorientation',
                    handleOrientation
                );

                status('waiting');

                timer = root.setTimeout(function () {
                    stop();
                    status('nodata');
                }, 5000);

                return true;

            } catch (error) {
                stop();
                status('error');
                return false;
            }
        }

        function stop() {
            root.removeEventListener(
                'deviceorientationabsolute',
                handleOrientation
            );

            root.removeEventListener(
                'deviceorientation',
                handleOrientation
            );

            root.clearTimeout(timer);

            timer = null;
            active = false;

            status('inactive');
        }

        return {
            start: start,
            stop: stop,
            isActive: () => active
        };
    }

    const api = {
        normalizeAngle: normalizeAngle,
        calculateHeading: calculateHeading,
        getHeading: getHeading,
        createCompass: createCompass
    };

    root.HeliosSolarCompass = api;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }

})(typeof window !== 'undefined' ? window : globalThis);
