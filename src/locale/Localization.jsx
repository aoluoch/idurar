import { App as AntdApp, ConfigProvider } from 'antd';
import { useEffect } from 'react';
import { setNotificationApi } from '@/utils/notify';

function NotificationBridge({ children }) {
  const { notification } = AntdApp.useApp();

  useEffect(() => {
    setNotificationApi(notification);
    return () => setNotificationApi(null);
  }, [notification]);

  return children;
}

export default function Localization({ children }) {
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#339393',
          colorLink: '#1640D6',
          borderRadius: 0,
        },
      }}
    >
      <AntdApp>
        <NotificationBridge>{children}</NotificationBridge>
      </AntdApp>
    </ConfigProvider>
  );
}
