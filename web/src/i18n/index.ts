import i18n from 'i18next';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';
import { enUS } from './en-US.js';

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof enUS };
  }
}

export const LOCALE = 'en-US';

void i18n
  .use(ICU)
  .use(initReactI18next)
  .init({
    lng: LOCALE,
    fallbackLng: LOCALE,
    resources: { [LOCALE]: { translation: enUS } },
    interpolation: { escapeValue: false },
  });

const dateTime = new Intl.DateTimeFormat(LOCALE, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZoneName: 'short',
});
const time = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const formatDateTime = (at: number) => dateTime.format(at);
export const formatTime = (at: number) => time.format(at);

export default i18n;
