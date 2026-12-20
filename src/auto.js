import { initKeyboardFocusableScrollers } from './index.js';

const controller = initKeyboardFocusableScrollers();
globalThis.keyboardFocusableScrollers = controller;

export default controller;
