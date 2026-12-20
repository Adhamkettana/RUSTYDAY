package app.rustyday.planner

import android.app.usage.UsageEvents.Event
import org.junit.Assert.assertEquals
import org.junit.Test

class UnlockTest {
    private val wake=8*3600000L
    private fun sequence()=UnlockWindow().apply {
        event(Event.SCREEN_NON_INTERACTIVE,3600000L)
        event(Event.KEYGUARD_HIDDEN,wake)
    }

    @Test fun noEarlyTrigger(){
        val w=sequence()
        w.event(Event.USER_INTERACTION,wake+9000)
        w.finish(wake+599999)
        assertEquals(0L,w.result)
        w.finish(wake+600000)
        assertEquals(wake+600000,w.result)
        assertEquals(7*3600000L,w.gap)
    }

    @Test fun unlockedAndIdleIsNotEnough(){
        val w=sequence()
        w.finish(wake+900000)
        assertEquals(0L,w.result)
    }

    @Test fun shortInterruptionResetsTimer(){
        val w=sequence()
        w.event(Event.ACTIVITY_RESUMED,wake+1100)
        w.event(Event.SCREEN_NON_INTERACTIVE,wake+330000)
        w.event(Event.KEYGUARD_HIDDEN,wake+350000)
        w.event(Event.USER_INTERACTION,wake+360000)
        w.finish(wake+700000)
        assertEquals(0L,w.result)
        w.finish(wake+950000)
        assertEquals(wake+950000,w.result)
    }

    @Test fun napIsReportedSeparately(){
        val w=sequence()
        w.event(Event.USER_INTERACTION,wake+30000)
        w.event(Event.SCREEN_NON_INTERACTIVE,wake+900000)
        w.event(Event.KEYGUARD_HIDDEN,wake+2700000)
        w.event(Event.ACTIVITY_RESUMED,wake+2700100)
        w.finish(wake+3300000)
        assertEquals(1800000L,w.gap)
        assertEquals(wake+3300000,w.result)
    }
}
