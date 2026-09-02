import { Space, Layout, Divider, Typography } from 'antd';
import logo from '@/style/images/amosT.jpg';
import useLanguage from '@/locale/useLanguage';
import { useSelector } from 'react-redux';

const { Content } = Layout;
const { Title, Text } = Typography;

export default function SideContent() {
  const translate = useLanguage();

  return (
    <Content
      style={{
        padding: '150px 30px 30px',
        width: '100%',
        maxWidth: '450px',
        margin: '0 auto',
      }}
      className="sideContent"
    >
      <div style={{ width: '100%' }}>
        <img
          src={logo}
          alt="Amos Tech Solutions CRM"
          style={{ margin: '0 0 24px', display: 'block', borderRadius: 8, objectFit: 'cover' }}
          height={72}
          width={72}
        />

        <Title level={1} style={{ fontSize: 28 }}>
          Amos Tech Solutions CRM
        </Title>
        <Text>
          Invoices, quotes, customers, and payments for Kenyan businesses — KES, VAT, and M-Pesa.
        </Text>

        <div className="space20"></div>
      </div>
    </Content>
  );
}
