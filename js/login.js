import { signUp, signIn, signInAsGuest } from './auth.js';

const $ = (id) => document.getElementById(id);
let creating = false;

$('switch').onclick = () => {
  creating = !creating;
  $('nameRow').hidden = !creating;
  $('name').required = creating;
  $('heading').textContent = $('submit').textContent = creating ? 'Create account' : 'Sign in';
  $('switch').textContent = creating ? 'Have an account? Sign in' : 'New here? Create an account';
  $('password').autocomplete = creating ? 'new-password' : 'current-password';
  $('error').textContent = '';
};

$('form').onsubmit = async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('submit').disabled = true;
  try {
    if (creating) await signUp($('name').value, $('email').value, $('password').value);
    else await signIn($('email').value, $('password').value);
    location.href = 'app.html';
  } catch (error) {
    $('error').textContent = error.message;
    $('submit').disabled = false;
  }
};

$('guest').onclick = () => {
  signInAsGuest();
  location.href = 'app.html';
};
