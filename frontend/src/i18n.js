// Language setup: English and Amharic (FR-I18N-01).
//
// Pages never contain visible text directly. They ask for it by key:
//     t('book.title')
// and the words come from locales/en.js or locales/am.js.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import am from './locales/am'
import en from './locales/en'

const LANGUAGE_KEY = 'clinic_language'

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, am: { translation: am } },
  lng: localStorage.getItem(LANGUAGE_KEY) || 'en',
  fallbackLng: 'en', // a key missing in Amharic shows in English, never blank
  interpolation: { escapeValue: false }, // React already protects against unsafe text
})

// Remember the choice, and tell the browser which language the page is in.
function apply(language) {
  localStorage.setItem(LANGUAGE_KEY, language)
  document.documentElement.lang = language
}
apply(i18n.language)
i18n.on('languageChanged', apply)

export default i18n
