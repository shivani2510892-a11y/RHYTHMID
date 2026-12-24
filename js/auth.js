// DEMO sign-in. Accounts exist only in this browser; this is not real security.
// A published product would use a server-side authentication service.
const USERS = 'rhythmid.users';
const SESSION = 'rhythmid.session';

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hash(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}

export const currentUser = () => read(SESSION, null);

function startSession({ id, name }) {
  localStorage.setItem(SESSION, JSON.stringify({ id, name }));
}

export async function signUp(name, email, password) {
  const users = read(USERS, []);
  const address = email.trim().toLowerCase();
  if (users.some((u) => u.email === address)) throw new Error('That email already has an account here. Sign in instead.');
  const salt = crypto.randomUUID();
  const user = { id: crypto.randomUUID(), name: name.trim(), email: address, salt, hash: await hash(password, salt) };
  localStorage.setItem(USERS, JSON.stringify([...users, user]));
  startSession(user);
}

export async function signIn(email, password) {
  const user = read(USERS, []).find((u) => u.email === email.trim().toLowerCase());
  if (!user || user.hash !== await hash(password, user.salt)) throw new Error('Email or password is not right.');
  startSession(user);
}

export const signInAsGuest = () => startSession({ id: 'guest', name: 'Guest' });
export const signOut = () => localStorage.removeItem(SESSION);
