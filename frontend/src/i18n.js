// Language setup: English, Amharic and Afaan Oromo (FR-I18N-01).
//
// Pages never contain visible text directly. They ask for it by key:
//     t('book.title')
// and the words come from locales/en.js or locales/am.js.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import am from './locales/am'
import en from './locales/en'
import om from './locales/om'

// The languages offered in the language menu, each named in itself.
// `short` is what the menu button shows on a narrow phone screen.
export const LANGUAGES = [
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'am', name: 'አማርኛ', short: 'አማ' },
  { code: 'om', name: 'Afaan Oromoo', short: 'OM' },
]

const LANGUAGE_KEY = 'clinic_language'

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, am: { translation: am }, om: { translation: om } },
  lng: localStorage.getItem(LANGUAGE_KEY) || 'en',
  fallbackLng: 'en', // a key missing in another language shows in English, never blank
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
