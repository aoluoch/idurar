import translation from '@/locale/translation/translation';

const dictionary = translation.en_us || {};

function humanize(key) {
  return String(key || '')
    .replace(/_/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.substring(1))
    .join(' ');
}

const getLabel = (key) => {
  const lookup = String(key || '')
    .toLowerCase()
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_');

  if (dictionary[lookup]) return dictionary[lookup];
  if (dictionary[key]) return dictionary[key];
  return humanize(key);
};

const useLanguage = () => {
  const translate = (value) => getLabel(value);
  return translate;
};

export default useLanguage;
