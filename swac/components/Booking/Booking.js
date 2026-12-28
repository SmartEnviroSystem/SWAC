// SPDX-License-Identifier: LicenseRef-Proprietary

import SWAC from '../../swac.js';
import View from '../../View.js';
import Msg from '../../Msg.js';

export default class Booking extends View {

    constructor(options = {}) {
        super(options);
        this.name = 'Booking';
        this.desc.text = 'This component is a frontend for booking of events or places.';
        this.desc.developers = 'Florian Fehring';
        this.desc.license = '(c) by Florian Fehring';

        this.desc.text = 'Component that allows booking of rooms, seats or other things.';
        this.desc.templates[0] = {
            name: 'list',
            style: 'list',
            desc: 'Views the available items in a list and offers a booking form.'
        };
        this.desc.reqPerTpl[0] = {
            selc: '.swac_booking_bookopts',
            desc: 'Element where the options for booking are viewd.'
        };
        this.desc.reqPerTpl[1] = {
            selc: '.swac_booking_indicator',
            desc: 'SVG Element that indicates the status of the booking (e.g. available or not available)'
        };
        this.desc.reqPerTpl[2] = {
            selc: '.swac_booking_availability',
            desc: 'Element that holds the textual status of the booking (e.g. available or not available)'
        };
        this.desc.reqPerTpl[3] = {
            selc: '.swac_booking_openbooking',
            desc: 'Button with wich the booking process can be started.'
        };
        this.desc.reqPerTpl[4] = {
            selc: '.swac_booking_form',
            desc: 'Form that holds the booking process. It can be enhanced by \n\
only editing the form template. All entered data will be send automatically to the backend.'
        };
        this.desc.reqPerTpl[3] = {
            selc: '.swac_booking_submit',
            desc: 'Button that books te item.'
        };
        this.desc.optPerTpl[0] = {
            selc: 'swac_booking_img',
            desc: 'Element that contains the img element for a picture of the bookable item.'
        };


        this.desc.reqPerSet[0] = {
            name: 'id',
            desc: 'The attribute id is required for the component to work properly.'
        };
        this.desc.reqPerSet[1] = {
            name: 'title',
            desc: 'Title of the bookable item.'
        };
        this.desc.reqPerSet[2] = {
            name: 'desc',
            desc: 'Description of the bookable item.'
        };
        this.desc.optPerSet[0] = {
            name: 'img',
            desc: 'Picture of the bookable item.'
        };
        this.desc.optPerSet[0] = {
            name: 'places',
            desc: 'Places bookable in this item.'
        };

        this.desc.opts[0] = {
            name: "eventsRequestor",
            desc: "Requestor that defines where to get the actual events."
        };
        if (!options.eventsRequestor)
            this.options.eventsRequestor = null;
        this.desc.opts[1] = {
            name: "bookingsRequestor",
            desc: "Requestor that defines where to get the actual bookings."
        };
        if (!options.bookingsRequestor)
            this.options.bookingsRequestor = null;
        this.desc.opts[2] = {
            name: "bookRequestor",
            desc: "Requestor that defines where to send a new booking. This option exists because a simple crud interface may be not enough."
        };
        if (!options.bookRequestor)
            this.options.bookRequestor = null;
        this.desc.opts[4] = {
            name: 'previewOnly',
            desc: 'Show the booking form without submitting personal data to a backend.',
            example: true
        };
        this.options.previewOnly = options.previewOnly === true;
        this.desc.opts[3] = {
            name: "bookedRefAttr",
            desc: "Name of the attribute that references the booked item."
        };
        if (!options.bookedRefAttr)
            this.options.bookedRefAttr = "item";

        if (!options.showWhenNoData)
            this.options.showWhenNoData = true;

        // Internal attributes
        this.forDate = new Date();
        this.bookings = new Map();
    }

    // Load reservations before SWAC adds the bookable items to the view.
    async init() {
        // UIkit moves the modal out of the requestor when it opens.
        this.bookingModal = this.requestor.querySelector('.swac_booking_modal');
        const submit = this.bookingModal.querySelector('.swac_booking_submit');
        if (this.options.previewOnly) {
            submit.disabled = true;
            this.bookingModal.querySelector('.swac_booking_form')
                    .addEventListener('submit', event => event.preventDefault());
        } else {
            submit.addEventListener('click', this.onClickSubmitBooking.bind(this));
        }
        try {
            await this.includeBookings();
            this.bookingsReady = true;
        } catch (error) {
            Msg.warn('Booking', 'Could not load bookings: ' + error, this.requestor);
        }
    }

    afterAddSet(set, repeateds) {
        super.afterAddSet(set, repeateds);
        const bookings = this.bookings.get(String(set.id)) || [];
        const capacity = Number(set.places ?? 1);
        const remaining = capacity - bookings.length;
        const available = this.bookingsReady && remaining > 0;
        const labels = SWAC.lang.dict.Booking;

        for (const row of repeateds) {
            const image = row.querySelector('.swac_booking_img img');
            if (image) {
                if (set.img)
                    image.src = set.img;
                else
                    image.remove();
            }
            const button = row.querySelector('.swac_booking_openbooking');
            const status = row.querySelector('.swac_booking_availability');
            const indicator = row.querySelector('.swac_booking_indicator circle');
            if (!this.bookingsReady) {
                button.hidden = true;
                continue;
            }

            indicator.setAttribute('fill', available ? 'rgba(0,255,0,1)' : 'rgba(255,0,0,1)');
            indicator.classList.add(available ? 'swac_booking_available' : 'swac_booking_notavailable');
            if (available) {
                status.textContent = labels.available;
                if (set.places != null) {
                    const text = SWAC.lang.replacePlaceholders(labels.placesleft, 'avail', remaining);
                    status.textContent = SWAC.lang.replacePlaceholders(text, 'total', capacity);
                }
                button.addEventListener('click', this.onClickOpenBooking.bind(this));
            } else {
                button.hidden = true;
                status.textContent = labels.notavailable;
                const endDates = bookings.filter(booking => booking.until)
                        .map(booking => new Date(booking.until)).filter(date => !isNaN(date));
                if (endDates.length) {
                    const latest = new Date(Math.max(...endDates));
                    status.append(' ' + labels.availability_again_from + ' ' + this.formatDate(latest));
                }
            }
        }
    }

    /**
     * Builds the date selection. If there are events an event will be selectable 
     * if not a date is selectable from calendar.
     * 
     * @returns {undefined}
     */
    buildDateSelection() {
        if (this.options.eventsRequestor) {
            this.buildEventSelection();
        }
    }

    /**
     * Gets the available events and creates a selectbox for this.
     * 
     * @returns {undefined}
     */
    buildEventSelection() {

    }

    /**
     * Include booking informations into view
     * 
     * @returns {Promise} Promise that resolves when booking information was added
     */
    async includeBookings() {
        const source = this.options.bookingsRequestor;
        if (!source)
            throw new Error('Missing bookingsRequestor');
        const records = await SWAC.Model.load(source);
        this.bookings.clear();
        for (const booking of records) {
            const id = String(booking[this.options.bookedRefAttr]);
            if (!this.bookings.has(id))
                this.bookings.set(id, []);
            this.bookings.get(id).push(booking);
        }
    }

    formatDate(date) {
        let month = date.getMonth() + 1 < 10 ? '0' + (date.getMonth() + 1) : (date.getMonth() + 1);
        let day = date.getDate() < 10 ? '0' + date.getDate() : date.getDate();
        return day + '.' + month + '.' + date.getFullYear();
    }

    /**
     * Function to execute when the user clicks the book now button. Shows the
     * booking form.
     * 
     * @param {DOMEvent} evt Event that calls the function
     * @returns {undefined}
     */
    onClickOpenBooking(evt) {
        if (!this.options.bookRequestor && !this.options.previewOnly) {
            Msg.warn('Booking', 'bookRequestor is not set, booking over form is not available.', this.requestor);
            UIkit.modal.alert(SWAC.lang.dict.Booking.bookingpermail);
            return;
        }

        const row = this.findRepeatedForSet(evt.currentTarget);
        if (this.options.previewOnly)
            this.bookingModal.querySelector('.swac_booking_form').reset();
        this.bookingModal.querySelector('.swac_booking_devid').value = row.getAttribute('swac_setid');
        UIkit.modal(this.bookingModal).show();
    }

    /**
     * Function that collects the booking data from form and sends it to the 
     * bookings reqestor.
     * 
     * @param {DOMEvent} evt Event that calls the submit
     * @returns {undefined}
     */
    onClickSubmitBooking(evt) {
        if (this.options.previewOnly)
            return;

        // Create dataCapsle for comment
        let dataCapsle = {
            data: [{}],
            fromName: this.options.bookRequestor.fromName,
            fromWheres: this.options.bookRequestor.fromWheres
        };

        const bookingForm = this.bookingModal.querySelector('.swac_booking_form');

        for (let curInputElem of bookingForm.elements) {
            if (curInputElem.value) {
                dataCapsle.data[0][curInputElem.name] = curInputElem.value;
            }
        }

        UIkit.modal(this.bookingModal).hide();
        SWAC.Model.save(dataCapsle).then(function (dataCaps) {
            UIkit.modal.alert(SWAC.lang.dict.Booking.booksucseed);
        }).catch(function (error) {
            UIkit.modal.alert(SWAC.lang.dict.Booking.bookerror);
        });
    }
}


