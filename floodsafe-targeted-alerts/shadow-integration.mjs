import {evaluate} from './targeting.mjs';
import {advance} from './lifecycle.mjs';
import {clearance} from './clearance.mjs';
export function simulateCycle(previous,{stop=false,notices=[],verifyOfficialNotice,...inputs}){const now=inputs.now??Date.now();const selection=evaluate({...inputs,now});const cycle=advance(previous,{now,selection,stop});const clear=clearance(cycle.state,{health:inputs.health,rows:inputs.rows,notices,verifyOfficialNotice,now});return {selection,state:clear.state,actions:[...cycle.actions,...clear.actions]};}
