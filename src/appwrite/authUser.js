import { account } from './client';

let cachedUser = null;

export async function getAccountUser() {
  if (cachedUser) return cachedUser;
  cachedUser = await account.get();
  return cachedUser;
}

export function clearAccountCache() {
  cachedUser = null;
}

export function mapAccount(user, sessionId = 'appwrite-session') {
  const prefs = user?.prefs || {};
  return {
    _id: user.$id,
    name: user.name,
    surname: prefs.surname || '',
    role: prefs.role || 'owner',
    email: user.email,
    photo: prefs.photo || '',
    token: sessionId,
  };
}
