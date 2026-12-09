import SWAC from '../../swac.js';
import View from '../../View.js';
import english from './langs/en.js';

const cronRanges = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
const monthNames = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const dayNames = 'SUN MON TUE WED THU FRI SAT'.split(' ');
const minuteSteps = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30];

function numericCronField(field, names, min) {
    return field.toUpperCase().replace(/[A-Z]+/g, name => {
        const position = names.indexOf(name);
        return position < 0 ? name : String(position + min);
    });
}

function isValidCron(fields) {
    return fields.length === cronRanges.length && fields.every((field, index) => {
        const [min, max] = cronRanges[index];
        const names = index === 3 ? monthNames : index === 4 ? dayNames : [];
        const numericField = numericCronField(field, names, min);

        return numericField.split(',').every(part => {
            const match = /^(\*|[0-9]{1,2})(?:-([0-9]{1,2}))?(?:\/([0-9]{1,2}))?$/.exec(part);
            if (!match) return false;

            const [, start, end, step] = match;
            if (step !== undefined && (Number(step) < 1 || Number(step) > max - min + 1)) return false;
            if (start === '*') return end === undefined;
            if (Number(start) < min || Number(start) > max) return false;
            if (end === undefined) return step === undefined;
            return Number(end) >= Number(start) && Number(end) <= max;
        });
    });
}

// Only map schedules the interval controls can reproduce.
function readCronSelection(fields) {
    const [minute, hour, monthDay, month, weekday] = fields;
    if (month !== '*' || (monthDay !== '*' && weekday !== '*')) return null;

    if (hour === '*' && monthDay === '*' && weekday === '*') {
        const step = minute === '*' ? 1 : Number(/^\*\/(\d+)$/.exec(minute)?.[1]);
        if (minuteSteps.includes(step)) return { interval: 'minutes', step };
        if (/^\d+$/.test(minute)) return { interval: 'hourly', minute: Number(minute) };
    }
    if (!/^\d+$/.test(minute) || !/^\d+$/.test(hour)) return null;

    const time = [hour, minute].map(value => value.padStart(2, '0')).join(':');
    if (monthDay !== '*') {
        return /^\d+$/.test(monthDay) ? { interval: 'monthly', time, monthDay: Number(monthDay) } : null;
    }
    if (weekday === '*') return { interval: 'daily', time };

    const days = new Set();
    for (const part of numericCronField(weekday, dayNames, 0).split(',')) {
        const [range, step = '1'] = part.split('/');
        const [start, end] = range === '*' ? [0, 7] : range.split('-').map(Number);
        for (let day = start; day <= (end ?? start); day += Number(step)) {
            days.add(String(day || 7));
        }
    }
    return { interval: 'weekly', time, days: [...days].sort() };
}

export function describeSchedule(data, texts) {
    const { customCron = '', validFrom, validUntil } = data;
    if (validFrom && validUntil && validUntil < validFrom) {
        return { error: texts.invalidRange, invalidField: 'validUntil' };
    }
    const fields = customCron.trim() ? customCron.trim().split(/\s+/) : [];
    if (fields.length && !isValidCron(fields)) {
        return { error: texts.invalidCron, invalidField: 'customCron' };
    }
    const selection = fields.length ? readCronSelection(fields) : null;
    const schedule = fields.length
        ? { cron: fields.join(' '), summary: selection ? describeInterval(selection, texts).summary : texts.customSchedule }
        : describeInterval(data, texts);
    if (schedule.error) return schedule;

    const dateFormat = new Intl.DateTimeFormat(texts.locale, { dateStyle: 'medium', timeZone: 'UTC' });
    const start = validFrom && dateFormat.format(new Date(validFrom));
    const end = validUntil && dateFormat.format(new Date(validUntil));
    let validity = texts.unlimited;
    if (start && end) {
        validity = texts.dateRange(start, end);
    } else if (start) {
        validity = texts.startsOn(start);
    } else if (end) {
        validity = texts.endsOn(end);
    }

    return {
        value: { cron: schedule.cron, validFrom: validFrom || null, validUntil: validUntil || null },
        summary: schedule.summary,
        validity
    };
}

function describeInterval({ interval, step, minute, time, days, monthDay }, texts) {
    if (interval === 'weekly' && !days.length) {
        return { error: texts.missingDay };
    }
    if (interval !== 'minutes' && interval !== 'hourly' && !time) {
        return { error: texts.missingTime, invalidField: 'time' };
    }

    const [hour, timeMinute] = (time ?? '').split(':').map(Number);
    const daySchedule = `${timeMinute} ${hour}`;
    const schedules = {
        minutes: [Number(step) === 1 ? '* * * * *' : `*/${step} * * * *`,
            Number(step) === 1 ? texts.everyMinute : texts.everyMinutes(step)],
        hourly: [`${minute} * * * *`, texts.hourly(String(minute).padStart(2, '0'))],
        daily: [`${daySchedule} * * *`, texts.daily(time)],
        weekly: [`${daySchedule} * * ${days?.join(',')}`,
            texts.weekly((days ?? []).map(day => texts.weekdays[day - 1]).join(', '), time)],
        monthly: [`${daySchedule} ${monthDay} * *`, texts.monthly(monthDay, time)]
    };

    const [cron, summary] = schedules[interval];
    return { cron, summary };
}

export default class RecurrenceSelector extends View {
    constructor(options = {}) {
        super(options);
        this.name = 'RecurrenceSelector';
        this.desc.text = 'Configures a recurring schedule and exposes a five-field cron expression and optional date limits.';
        this.desc.templates[0] = {
            name: 'recurrenceselector',
            style: 'recurrenceselector',
            desc: 'Interval, weekday and time controls with a schedule preview.'
        };
        this.value = null;
        this.cronDraft = '';
        this.lastInterval = 'weekly';
    }

    async init() {
        this.controls = this.requestor.querySelector('.recurrence-selector');
        const numericOptions = {
            step: minuteSteps,
            minute: Array.from({ length: 60 }, (_, minute) => minute),
            monthDay: Array.from({ length: 31 }, (_, index) => index + 1)
        };
        for (const [name, values] of Object.entries(numericOptions)) {
            const select = this.controls.querySelector(`[name="${name}"]`);
            for (const value of values) {
                const label = name === 'minute' ? String(value).padStart(2, '0') : String(value);
                select.add(new Option(label, value));
            }
        }

        this.cronInput = this.controls.querySelector('[name="customCron"]');
        this.intervalSelect = this.controls.querySelector('[name="interval"]');
        this.customInterval = this.intervalSelect.querySelector('[value="custom"]');
        this.cronInput.addEventListener('input', () => this.syncCronInput(false));
        this.controls.addEventListener('change', event => {
            if (event.target === this.cronInput) {
                this.syncCronInput(true);
                return;
            }
            if (event.target.closest('[data-generated-schedule]')) {
                this.cronDraft = '';
                this.lastInterval = this.intervalSelect.value;
            }
            this.updateSchedule();
        });
        document.addEventListener('swac_lang_loaded', this.onLanguageChange);
        this.onLanguageChange();
    }

    delete() {
        document.removeEventListener('swac_lang_loaded', this.onLanguageChange);
        super.delete();
    }

    onLanguageChange = () => {
        const texts = SWAC.lang.dict.RecurrenceSelector ?? english;
        this.texts = texts;
        this.controls.lang = texts.locale;

        for (const element of this.controls.querySelectorAll('[data-recurrence-text]')) {
            element.textContent = texts[element.dataset.recurrenceText];
        }
        this.controls.querySelectorAll('[data-interval-label]').forEach((option, index) => {
            option.textContent = texts.intervals[index];
        });
        this.controls.querySelectorAll('.recurrence-weekday').forEach((day, index) => {
            day.querySelector('input').setAttribute('aria-label', texts.weekdays[index]);
            day.querySelector('.recurrence-weekday-circle').textContent = texts.shortWeekdays[index];
            day.querySelector('.recurrence-weekday-tooltip').textContent = texts.weekdays[index];
        });
        this.updateSchedule();
    };

    syncCronInput(writeCron) {
        this.cronDraft = this.cronInput.value.trim();
        const fields = this.cronDraft.split(/\s+/);
        if (!this.cronDraft) {
            this.intervalSelect.value = this.lastInterval;
        } else if (isValidCron(fields)) {
            const selection = readCronSelection(fields);
            this.intervalSelect.value = selection?.interval ?? 'custom';
            if (selection) {
                this.lastInterval = selection.interval;
                for (const [name, value] of Object.entries(selection)) {
                    if (name !== 'days') this.controls.querySelector(`[name="${name}"]`).value = value;
                }
                if (selection.days) {
                    for (const day of this.controls.querySelectorAll('input[name="day"]')) {
                        day.checked = selection.days.includes(day.value);
                    }
                }
            }
        }
        this.updateSchedule(writeCron);
    }

    updateSchedule(writeCron = true) {
        const fields = this.controls.querySelectorAll('select[name], input[name]:not([type="checkbox"])');
        const data = Object.fromEntries(Array.from(fields, field => [field.name, field.value]));
        data.days = Array.from(this.controls.querySelectorAll('input[name="day"]:checked'), day => day.value);

        for (const group of this.controls.querySelectorAll('[data-interval]')) {
            group.hidden = !group.dataset.interval.split(' ').includes(data.interval);
        }
        this.controls.querySelector('[data-short-month]').hidden = Number(data.monthDay) < 29;

        this.customInterval.hidden = data.interval !== 'custom';
        const result = describeSchedule({ ...data, customCron: this.cronDraft }, this.texts);
        for (const name of ['validUntil', 'time', 'customCron']) {
            const field = this.controls.querySelector(`[name="${name}"]`);
            const invalid = name === result.invalidField;
            field.classList.toggle('uk-form-danger', invalid);
            field.setAttribute('aria-invalid', String(invalid));
        }

        const summary = this.controls.querySelector('[data-summary]');
        summary.textContent = result.error || result.summary;
        summary.classList.toggle('uk-text-danger', Boolean(result.error));
        this.controls.querySelector('[data-validity]').textContent = result.validity || '';
        if (writeCron && (result.value || !this.cronDraft)) {
            this.cronInput.value = result.value?.cron ?? '';
        }
        this.value = result.value || null;
    }
}
