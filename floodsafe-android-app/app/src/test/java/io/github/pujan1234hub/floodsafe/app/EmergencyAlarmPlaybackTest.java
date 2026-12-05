package io.github.pujan1234hub.floodsafe.app;
import org.junit.Test;
import static org.junit.Assert.*;

public class EmergencyAlarmPlaybackTest {
    @Test public void finiteLocalToneCannotExceedThirtySeconds(){
        short[] clip=EmergencyAlarmService.makeFiniteClip();
        assertEquals(16000*29,clip.length);
        assertTrue(clip.length/16000.0 < EmergencyDangerPolicy.MAX_ALARM_MS/1000.0);
        int peak=0;
        for(short s:clip)peak=Math.max(peak,Math.abs((int)s));
        assertTrue("Tone must be audible, not all-zero",peak>1000);
        assertTrue("PCM must not clip",peak<32767);
        assertEquals(0,clip[0]);
        assertTrue(Math.abs((int)clip[clip.length-1])<200);
    }
}
