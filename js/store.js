// Lessons and practice history live only in this browser.
import { isValidLesson } from './session.js';
import { isValidBeat } from './compose.js';
import { currentUser } from './auth.js';

/** Each account gets its own keys. Data saved before sign-in existed goes to the first one. */
function keyFor(name) {
  const old = `rhythmid.${name}`;
  const key = `${old}.${currentUser()?.id}`;
  const before = localStorage.getItem(old);
  if (before && !localStorage.getItem(key)) {
    localStorage.setItem(key, before);
    localStorage.removeItem(old);
  }
  return key;
}

function read(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** Returns false if the browser would not save (storage full or blocked). */
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadLessons = () => read(keyFor('lessons')).filter(isValidLesson);
export const saveLessons = (list) => write(keyFor('lessons'), list);
export const loadRuns = () => read(keyFor('runs'));
export const saveRuns = (list) => write(keyFor('runs'), list.slice(-200));
export const loadBeats = () => read(keyFor('beats')).filter(isValidBeat);
export const saveBeats = (list) => write(keyFor('beats'), list);

/** A lesson shipped with the site in lessons/starter.json, if there is one. */
export async function loadStarterLessons() {
  try {
    const response = await fetch('lessons/starter.json');
    if (!response.ok) return [];
    const data = await response.json();
    return data.lessons.filter(isValidLesson).map((l) => ({ ...l, builtIn: true }));
  } catch {
    return [];
  }
}
