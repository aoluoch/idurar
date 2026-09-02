export const KENYA_MONEY = {
  default_currency_code: 'KES',
  currency_code: 'KES',
  currency_name: 'Kenyan Shillings',
  currency_symbol: 'KSh',
  currency_position: 'before',
  decimal_sep: '.',
  thousand_sep: ',',
  cent_precision: 2,
  zero_format: false,
};

export const KENYA_APP = {
  idurar_app_date_format: 'DD/MM/YYYY',
  idurar_app_language: 'en_us',
  idurar_app_country: 'Kenya',
  idurar_app_timezone: 'Africa/Nairobi',
};

export const KENYA_COMPANY = {
  company_name: 'Amos Tech Solutions',
  company_state: 'Nairobi',
  company_country: 'Kenya',
  company_email: 'hello@amostechsolutions.com',
  company_phone: '+254 700 000 000',
};

export const KENYA_FINANCE = {
  last_invoice_number: 0,
  last_quote_number: 0,
  last_offer_number: 0,
  last_payment_number: 0,
  invoice_prefix: 'inv-',
  quote_prefix: 'qot-',
  offer_prefix: 'ofr-',
  payment_prefix: 'pym-',
};

export const KENYA_SETTINGS = {
  crm_settings: {},
  finance_settings: KENYA_FINANCE,
  company_settings: KENYA_COMPANY,
  app_settings: KENYA_APP,
  money_format_settings: KENYA_MONEY,
};

export const KENYA_TAX_RECORDS = [
  { taxName: 'VAT 16%', taxValue: 16, isDefault: true, enabled: true },
  { taxName: 'Zero-rated', taxValue: 0, isDefault: false, enabled: true },
  { taxName: 'Exempt', taxValue: 0, isDefault: false, enabled: true },
];

export const KENYA_PAYMENT_MODE_RECORDS = [
  { name: 'M-Pesa', description: 'Safaricom M-Pesa mobile money', isDefault: true, enabled: true },
  { name: 'Pesalink', description: 'Bank Pesalink transfer', isDefault: false, enabled: true },
  { name: 'Bank Transfer', description: 'RTGS / EFT / bank deposit', isDefault: false, enabled: true },
  { name: 'Cash', description: 'Cash payment', isDefault: false, enabled: true },
  { name: 'Cheque', description: 'Bank cheque', isDefault: false, enabled: true },
];

export const KENYA_TAX_OPTIONS = KENYA_TAX_RECORDS.map((tax) => ({
  value: tax.taxValue,
  label: tax.taxName,
}));

export const KENYA_PAYMENT_MODE_OPTIONS = KENYA_PAYMENT_MODE_RECORDS.map((mode) => ({
  value: mode.name,
  label: mode.name,
}));

export const DEFAULT_KENYA_TAX = 16;
export const DEFAULT_KENYA_CURRENCY = 'KES';
export const DEFAULT_KENYA_COUNTRY = 'KE';
