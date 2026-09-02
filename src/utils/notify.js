let notificationApi = null;

export function setNotificationApi(api) {
  notificationApi = api;
}

export function notifyError({ message, description, duration } = {}) {
  notificationApi?.error({
    message: message || 'Request error',
    description,
    duration,
  });
}

export function notifySuccess({ message, description, duration } = {}) {
  notificationApi?.success({
    message: message || 'Request success',
    description,
    duration,
  });
}
