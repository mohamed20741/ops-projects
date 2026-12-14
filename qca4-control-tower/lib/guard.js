import { readSession, SESSION_COOKIE } from './auth';
import { cookies } from 'next/headers';

export async function currentUser() {
  const c = cookies().get(SESSION_COOKIE);
  if (!c) return null;
  return readSession(c.value);
}
