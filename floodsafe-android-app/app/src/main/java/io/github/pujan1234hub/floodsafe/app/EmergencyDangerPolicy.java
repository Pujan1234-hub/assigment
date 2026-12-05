package io.github.pujan1234hub.floodsafe.app;

/** Pure per-station emergency state machine. Call only with the canonical station ID.
 * The caller must persist state atomically and supply verified, fresh DHM/BIPAD data.
 * Muting playback is deliberately not a hydrological state transition.
 */
final class EmergencyDangerPolicy {
    static final long MAX_ALARM_MS = 30_000L;
    static final long MAX_AGE_MS = 10 * 60_000L;
    static final long FUTURE_TOLERANCE_MS = 5 * 60_000L;
    static final double MATERIAL_RISE_METRES = 0.20d;

    enum Stage { NORMAL, WATCH, WARNING, DANGER, UNKNOWN }
    enum Action { NONE, ALARM, ALL_CLEAR }

    static final class State {
        final boolean active;
        final long observedAt;
        final double lastAlarmLevel;
        final Stage lastStage;
        State(boolean active, long observedAt, double lastAlarmLevel) {
            this(active,observedAt,lastAlarmLevel,active?Stage.DANGER:Stage.UNKNOWN);
        }
        State(boolean active,long observedAt,double lastAlarmLevel,Stage lastStage){
            this.active=active;this.observedAt=observedAt;this.lastAlarmLevel=lastAlarmLevel;
            this.lastStage=lastStage;
        }
        static State initial() { return new State(false, 0L, Double.NaN); }
    }

    static final class Decision {
        final State state;
        final Action action;
        Decision(State state, Action action) { this.state = state; this.action = action; }
    }

    private EmergencyDangerPolicy() {}

    static Decision evaluate(State previous, Stage stage, boolean verified,
                             boolean withinRiverRadius, long observedAt, long now,
                             double level) {
        if (!verified || stage == null || stage == Stage.UNKNOWN || observedAt <= 0L
                || observedAt <= previous.observedAt
                || observedAt > now + FUTURE_TOLERANCE_MS
                || observedAt < now - MAX_AGE_MS) {
            return new Decision(previous, Action.NONE);
        }
        if (stage == Stage.DANGER) {
            if (!withinRiverRadius) return new Decision(previous, Action.NONE);
            if (!Double.isFinite(level)) return new Decision(previous, Action.NONE);
            boolean rise = Double.isFinite(previous.lastAlarmLevel)
                    && level - previous.lastAlarmLevel >= MATERIAL_RISE_METRES - 1e-9;
            boolean alarm = !previous.active || rise || previous.lastStage==Stage.WARNING || previous.lastStage==Stage.WATCH;
            return new Decision(new State(true, observedAt,
                    alarm ? level : previous.lastAlarmLevel, Stage.DANGER),
                    alarm ? Action.ALARM : Action.NONE);
        }
        // A downgrade to WATCH/WARNING is not an all-clear: retain the
        // incident until a newer, explicitly verified NORMAL reading arrives.
        if (stage == Stage.NORMAL && previous.active && Double.isFinite(level)) {
            return new Decision(new State(false, observedAt, Double.NaN,Stage.NORMAL), Action.ALL_CLEAR);
        }
        return new Decision(new State(previous.active, observedAt, previous.lastAlarmLevel,stage),
                Action.NONE);
    }
}
