import {evaluate} from './targeting.mjs';
import {advance} from './lifecycle.mjs';
// Registry and boundary validator must be trusted local inputs.
export function simulateCycle(previous,{stop=false,...inputs}){const now=inputs.now??Date.now();const selection=evaluate({...inputs,now});return {selection,...advance(previous,{now,selection,stop})};}
