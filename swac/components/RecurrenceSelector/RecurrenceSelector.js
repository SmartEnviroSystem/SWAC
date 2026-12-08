import SWAC from '../../swac.js';
import View from '../../View.js';
import english from './langs/en.js';

export function describeSchedule({ interval, step, minute, time, days, monthDay, validFrom, validUntil }, texts) {
    if (validFrom && validUntil && validUntil < validFrom) {
        return { error: texts.invalidRange, invalidField: 'validUntil' };
    }
    if (interval === 'weekly' && !days.length) {
        return { error: texts.missingDay };
    }
    if (interval !== 'minutes' && interval !== 'hourly' && !time) {
        return { error: texts.missingTime, invalidField: 'time' };
    }

    const [hour, timeMinute] = time.split(':').map(Number);
    const daySchedule = `${timeMinute} ${hour}`;
    const schedules = {
        minutes: [step === '1' ? '* * * * *' : `*/${step} * * * *`,
            step === '1' ? texts.everyMinute : texts.everyMinutes(step)],
        hourly: [`${minute} * * * *`, texts.hourly(minute.padStart(2, '0'))],
        daily: [`${daySchedule} * * *`, texts.daily(time)],
        weekly: [`${daySchedule} * * ${days.join(',')}`,
            texts.weekly(days.map(day => texts.weekdays[day - 1]).join(', '), time)],
        monthly: [`${daySchedule} ${monthDay} * *`, texts.monthly(monthDay, time)]
    };

    const [cron, summary] = schedules[interval];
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
        value: { cron, validFrom: validFrom || null, validUntil: validUntil || null },
        summary,
        validity
    };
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
        this.desc.opts[0] = {
            name: 'showCron',
            desc: 'Show the expandable cron expression preview. Defaults to false.'
        };
        this.options.showCron ??= false;
        this.value = null;
    }

    async init() {
        this.controls = this.requestor.querySelector('.recurrence-selector');
        const numericOptions = {
            step: [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30],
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

        this.controls.addEventListener('change', () => this.updateSchedule());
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

    updateSchedule() {
        const fields = this.controls.querySelectorAll('select[name], input[name]:not([type="checkbox"])');
        const data = Object.fromEntries(Array.from(fields, field => [field.name, field.value]));
        data.days = Array.from(this.controls.querySelectorAll('input[name="day"]:checked'), day => day.value);

        for (const group of this.controls.querySelectorAll('[data-interval]')) {
            group.hidden = !group.dataset.interval.split(' ').includes(data.interval);
        }
        this.controls.querySelector('[data-short-month]').hidden = Number(data.monthDay) < 29;

        const result = describeSchedule(data, this.texts);
        for (const name of ['validUntil', 'time']) {
            const field = this.controls.querySelector(`[name="${name}"]`);
            const invalid = name === result.invalidField;
            field.classList.toggle('uk-form-danger', invalid);
            field.setAttribute('aria-invalid', String(invalid));
        }

        const summary = this.controls.querySelector('[data-summary]');
        summary.textContent = result.error || result.summary;
        summary.classList.toggle('uk-text-danger', Boolean(result.error));
        this.controls.querySelector('[data-validity]').textContent = result.validity || '';
        const showCron = this.options.showCron === true || this.options.showCron === 'true';
        this.controls.querySelector('[data-cron-preview]').hidden = !showCron || Boolean(result.error);
        this.controls.querySelector('[data-cron]').textContent = result.value?.cron || '';
        this.value = result.value || null;
    }
}
