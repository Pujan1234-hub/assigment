package io.github.pujan1234hub.floodsafe.app;

import org.junit.Test;
import static org.junit.Assert.*;
import static io.github.pujan1234hub.floodsafe.app.EmergencyDangerPolicy.*;

public class EmergencyDangerPolicyTest {
    private static final long NOW = 1_800_000_000_000L;
    private Decision observe(State state, Stage stage, long at, double level) {
        return evaluate(state, stage, true, true, at, NOW, level);
    }
    private State danger() { return observe(State.initial(), Stage.DANGER, NOW-3000, 5.0).state; }

    @Test public void newDangerAlarmsAndActivates() {
        Decision d = observe(State.initial(), Stage.DANGER, NOW-3000, 5.0);
        assertEquals(Action.ALARM, d.action); assertTrue(d.state.active);
        assertEquals(30_000L, MAX_ALARM_MS);
    }
    @Test public void duplicatesAndSmallChangesDoNotAlarm() {
        State s = danger();
        assertEquals(Action.NONE, observe(s, Stage.DANGER, NOW-3000, 5.5).action);
        Decision d = observe(s, Stage.DANGER, NOW-2000, 5.10);
        assertEquals(Action.NONE, d.action);
        assertEquals(Action.ALARM, observe(d.state, Stage.DANGER, NOW-1000, 5.20).action);
    }
    @Test public void staleOrUnverifiedNeverClears() {
        State s = danger();
        assertSame(s, observe(s, Stage.NORMAL, NOW-MAX_AGE_MS-1, 2.0).state);
        assertSame(s, evaluate(s, Stage.NORMAL, false, true, NOW, NOW, 2.0).state);
        assertSame(s, observe(s, Stage.UNKNOWN, NOW, Double.NaN).state);
        assertTrue(observe(s, Stage.NORMAL, NOW, Double.NaN).state.active);
    }
    @Test public void downgradeRetainsDangerUntilNormal() {
        Decision d = observe(danger(), Stage.WARNING, NOW-2000, 4.0);
        assertTrue(d.state.active); assertEquals(Action.NONE, d.action);
        d = observe(d.state, Stage.NORMAL, NOW-1000, 2.0);
        assertFalse(d.state.active); assertEquals(Action.ALL_CLEAR, d.action);
        assertEquals(Action.ALARM, observe(d.state, Stage.DANGER, NOW, 5.0).action);
    }
    @Test public void renewedDangerRearmsWithoutPrematureClear() {
        Decision d=observe(danger(),Stage.WARNING,NOW-2000,4.90);
        assertTrue(d.state.active);
        assertEquals(Action.NONE,d.action);
        State restored=new State(d.state.active,d.state.observedAt,d.state.lastAlarmLevel,d.state.lastStage);
        d=observe(restored,Stage.DANGER,NOW-1000,5.0);
        assertEquals(Action.ALARM,d.action);
        assertTrue(d.state.active);
        assertEquals(Action.NONE,observe(d.state,Stage.DANGER,NOW-1000,5.0).action);
    }
    @Test public void outsideRadiusAndMissingWaterDoNotStartAlarm() {
        State s = State.initial();
        assertEquals(Action.NONE, evaluate(s, Stage.DANGER, true, false, NOW, NOW, 5.0).action);
        assertEquals(Action.NONE, observe(s, Stage.DANGER, NOW, Double.NaN).action);
    }
    @Test public void futureOrReorderedObservationsDoNotOverrideState() {
        State s = danger();
        assertSame(s, observe(s, Stage.NORMAL, NOW+FUTURE_TOLERANCE_MS+1, 2.0).state);
        assertSame(s, observe(s, Stage.NORMAL, NOW-4000, 2.0).state);
    }
}
