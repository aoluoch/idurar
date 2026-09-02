import { notifyError } from '@/utils/notify';
import codeMessage from './codeMessage';

const errorHandler = (error) => {
  if (!navigator.onLine) {
    notifyError({
      message: 'No internet connection',
      description: 'Cannot connect to the Internet, Check your internet network',
      duration: 15,
    });
    return {
      success: false,
      result: null,
      message: 'Cannot connect to the server, Check your internet network',
    };
  }

  const { response } = error;

  if (!response) {
    return {
      success: false,
      result: null,
      message: 'Cannot connect to the server, Contact your Account administrator',
    };
  }

  if (response && response.data && response.data.jwtExpired) {
    if (window.location.pathname !== '/login' && window.location.pathname !== '/logout') {
      window.location.href = '/logout';
    }
  }

  if (response && response.status) {
    const message = response.data && response.data.message;

    const errorText = message || codeMessage[response.status];
    const { status } = response;
    notifyError({
      message: `Request error ${status}`,
      description: errorText,
      duration: 20,
    });

    if (response?.data?.error?.name === 'JsonWebTokenError') {
      window.location.href = '/logout';
    } else return response.data;
  } else {
    if (navigator.onLine) {
      notifyError({
        message: 'Problem connecting to server',
        description: 'Cannot connect to the server, Try again later',
        duration: 15,
      });
      return {
        success: false,
        result: null,
        message: 'Cannot connect to the server, Contact your Account administrator',
      };
    } else {
      notifyError({
        message: 'No internet connection',
        description: 'Cannot connect to the Internet, Check your internet network',
        duration: 15,
      });
      return {
        success: false,
        result: null,
        message: 'Cannot connect to the server, Check your internet network',
      };
    }
  }
};

export default errorHandler;
