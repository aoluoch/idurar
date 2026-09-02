import { account, applySession, restoreSessionSecret, clearSession } from '@/appwrite/client';
import { mapAccount, clearAccountCache } from '@/appwrite/authUser';
import { isAllowedEmail, normalizeEmail } from '@/auth/allowedEmail';
import { notifyError } from '@/utils/notify';

function fail(error) {
  const message = error?.message || 'Request failed';
  notifyError({
    message: 'Request error',
    description: message,
  });
  return { success: false, result: null, message };
}

function loginError(error) {
  const type = error?.type || '';
  const message = error?.message || '';
  if (type === 'user_invalid_credentials' || /invalid credentials/i.test(message)) {
    return { message: 'Email or password is incorrect.' };
  }
  if (type === 'user_blocked' || /disabled|blocked/i.test(message)) {
    return { message: 'This account is disabled.' };
  }
  if (type === 'user_session_already_exists' || /session is active/i.test(message)) {
    return { message: 'A session is already active. Refresh the page and try again.' };
  }
  return { message: message || 'Could not sign in. Check your connection and try again.' };
}

async function sessionFromUser(user, session) {
  clearAccountCache();
  return {
    success: true,
    result: mapAccount(user, session?.$id),
    message: 'Successfully login user',
  };
}

function isActiveSessionError(error) {
  return (
    error?.type === 'user_session_already_exists' ||
    /session is active/i.test(error?.message || '')
  );
}

async function dropActiveSession() {
  restoreSessionSecret();
  try {
    await account.deleteSession('current');
  } catch {
    try {
      await account.deleteSessions();
    } catch {
      // Guest, or no session to drop
    }
  }
  clearSession();
}

async function createEmailSession(email, password) {
  await dropActiveSession();
  try {
    return await account.createEmailPasswordSession(email, password);
  } catch (error) {
    if (!isActiveSessionError(error)) throw error;
    await dropActiveSession();
    return account.createEmailPasswordSession(email, password);
  }
}

async function currentUser() {
  restoreSessionSecret();
  return account.get();
}

export const login = async ({ loginData }) => {
  try {
    const { email, password, remember = true } = loginData;
    if (!isAllowedEmail(email)) {
      return fail({ message: 'Access denied. This CRM is limited to the owner account.' });
    }
    const session = await createEmailSession(normalizeEmail(email), String(password ?? ''));
    if (session?.secret) {
      applySession(session.secret, { persist: Boolean(remember) });
    }
    const user = await currentUser();
    if (!isAllowedEmail(user.email)) {
      await logout();
      return fail({ message: 'Access denied. This CRM is limited to the owner account.' });
    }
    return sessionFromUser(user, session);
  } catch (error) {
    clearSession();
    return fail(loginError(error));
  }
};

export const register = async () => {
  return fail({ message: 'Access denied' });
};

export const verify = async () => {
  return {
    success: false,
    result: null,
    message: 'Email verification is handled by Appwrite',
  };
};

export const resetPassword = async ({ resetPasswordData }) => {
  try {
    const { password, userId, resetToken, email } = resetPasswordData;
    if (email && !isAllowedEmail(email)) {
      return fail({ message: 'Access denied' });
    }
    await account.updateRecovery(userId, resetToken, password);
    if (email) {
      const session = await createEmailSession(email, password);
      if (session?.secret) {
        applySession(session.secret);
      }
      window.sessionStorage.removeItem('recoveryEmail');
      const user = await currentUser();
      return {
        success: true,
        result: mapAccount(user, session?.$id),
        message: 'Password updated',
      };
    }
    return {
      success: true,
      result: null,
      message: 'Password updated',
    };
  } catch (error) {
    return fail(error);
  }
};

export const getCurrent = async () => {
  try {
    const user = await currentUser();
    if (!isAllowedEmail(user.email)) {
      await logout();
      return { success: false, result: null, message: 'Access denied' };
    }
    const session = await account.getSession('current').catch(() => null);
    if (session?.secret) {
      applySession(session.secret);
    }
    clearAccountCache();
    return {
      success: true,
      result: mapAccount(user, session?.$id),
      message: 'Session restored',
    };
  } catch {
    clearSession();
    clearAccountCache();
    return { success: false, result: null, message: 'No session' };
  }
};

export const logout = async () => {
  try {
    restoreSessionSecret();
    await account.deleteSession('current');
  } catch {
    // Already signed out on Appwrite
  }
  clearSession();
  clearAccountCache();
  return { success: true, result: {}, message: 'Logged out' };
};
