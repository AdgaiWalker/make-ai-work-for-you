export const localeConfigs = {
  'zh-Hans': {label: '简体中文', htmlLang: 'zh-CN'},
  en: {label: 'English'},
};
export type Locale = keyof typeof localeConfigs;
export const languages = Object.keys(localeConfigs) as Locale[];
