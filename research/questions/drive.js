import { verify, fromDOM } from './probe.js'
window.testField = (goal) => verify(goal, fromDOM(document.querySelector('#surface .program')))
