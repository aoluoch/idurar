import { Button, Result } from 'antd';

import useLanguage from '@/locale/useLanguage';

const About = () => {
  const translate = useLanguage();
  return (
    <Result
      status="info"
      title={'Amos Tech Solutions CRM'}
      subTitle={translate('Do you need help on customize of this app')}
      extra={
        <>
          <p>
            Website :{' '}
            <a href="https://www.amostechsolutions.com">www.amostechsolutions.com</a>{' '}
          </p>
          <p>
            Email :{' '}
            <a href="mailto:hello@amostechsolutions.com">hello@amostechsolutions.com</a>
          </p>
          <Button
            type="primary"
            onClick={() => {
              window.open(`mailto:hello@amostechsolutions.com`);
            }}
          >
            {translate('Contact us')}
          </Button>
        </>
      }
    />
  );
};

export default About;
