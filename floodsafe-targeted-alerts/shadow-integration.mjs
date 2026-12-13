import {evaluate,evaluateSavedHome} from './targeting.mjs';
import {combineSelections} from './home-location.mjs';
import {advance} from './lifecycle.mjs';
import {clearance} from './clearance.mjs';
export function simulateCycle(previous,{stop=false,notices=[],verifyOfficialNotice,home=null,...inputs}){const now=inputs.now??Date.now();const current=evaluate({...inputs,now});const selection=home?combineSelections(current,evaluateSavedHome({...inputs,home,now})):current;const cycle=advance(previous,{now,selection,stop});const clear=clearance(cycle.state,{health:inputs.health,rows:inputs.rows,notices,verifyOfficialNotice,now});return {selection,state:clear.state,actions:[...cycle.actions,...clear.actions]};}
