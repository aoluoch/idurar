import currency from 'currency.js';

import { useSelector } from 'react-redux';

import { selectMoneyFormat } from '@/redux/settings/selectors';
import { KENYA_MONEY } from '@/settings/kenya';

const useMoney = () => {
  const money_format_settings = useSelector(selectMoneyFormat);

  const money_format_state = {
    ...KENYA_MONEY,
    ...(money_format_settings || {}),
    currency_code:
      money_format_settings?.currency_code ||
      money_format_settings?.default_currency_code ||
      KENYA_MONEY.currency_code,
    currency_symbol: money_format_settings?.currency_symbol || KENYA_MONEY.currency_symbol,
    currency_position: money_format_settings?.currency_position || KENYA_MONEY.currency_position,
    thousand_sep: money_format_settings?.thousand_sep || KENYA_MONEY.thousand_sep,
    decimal_sep: money_format_settings?.decimal_sep || KENYA_MONEY.decimal_sep,
    cent_precision: money_format_settings?.cent_precision ?? KENYA_MONEY.cent_precision,
  };

  function currencyFormat({ amount, currency_code = money_format_state?.currency_code }) {
    return currency(amount).dollars() > 0 || !money_format_state?.zero_format
      ? currency(amount, {
          separator: money_format_state?.thousand_sep,
          decimal: money_format_state?.decimal_sep,
          symbol: '',
          precision: money_format_state?.cent_precision,
        }).format()
      : 0 +
          currency(amount, {
            separator: money_format_state?.thousand_sep,
            decimal: money_format_state?.decimal_sep,
            symbol: '',
            precision: money_format_state?.cent_precision,
          }).format();
  }

  function moneyFormatter({ amount = 0, currency_code = money_format_state?.currency_code }) {
    return money_format_state?.currency_position === 'before'
      ? money_format_state?.currency_symbol + ' ' + currencyFormat({ amount, currency_code })
      : currencyFormat({ amount, currency_code }) + ' ' + money_format_state?.currency_symbol;
  }

  function amountFormatter({ amount = 0, currency_code = money_format_state?.currency_code }) {
    return currencyFormat({ amount: amount, currency_code });
  }

  function moneyRowFormatter({ amount = 0, currency_code = money_format_state?.currency_code }) {
    return {
      props: {
        style: {
          textAlign: 'right',
          whiteSpace: 'nowrap',
          direction: 'ltr',
        },
      },
      children: (
        <>
          {money_format_state?.currency_position === 'before'
            ? money_format_state?.currency_symbol + ' ' + currencyFormat({ amount, currency_code })
            : currencyFormat({ amount, currency_code }) + ' ' + money_format_state?.currency_symbol}
        </>
      ),
    };
  }

  return {
    moneyRowFormatter,
    moneyFormatter,
    amountFormatter,
    currency_symbol: money_format_state?.currency_symbol,
    currency_code: money_format_state?.currency_code,
    currency_position: money_format_state?.currency_position,
    decimal_sep: money_format_state?.decimal_sep,
    thousand_sep: money_format_state?.thousand_sep,
    cent_precision: money_format_state?.cent_precision,
    zero_format: money_format_state?.zero_format,
  };
};

export default useMoney;
