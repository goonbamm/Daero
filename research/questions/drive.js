import { verify, fromDOM } from './probe.js'
import { observeDOM } from './entry.js'
window.observeEntry = observeDOM
window.testField = (goal) => verify(goal, fromDOM(document.querySelector('#surface .program')))
