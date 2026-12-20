package app.rustyday.planner

import org.junit.Test
import org.junit.Assert.assertEquals

class SourceUsageTest {
    @Test fun ignoreDuplicateStartsAndStops(){
        val timer=ForegroundDuration()
        timer.inactive(10);timer.active(20);timer.active(30);timer.inactive(50);timer.inactive(55)
        assertEquals(30L,timer.elapsed(90))
    }
    @Test fun activeAndInterruptedIntervals(){
        val timer=ForegroundDuration()
        timer.active(20);timer.inactive(120);timer.active(160)
        assertEquals(140L,timer.elapsed(200))
    }
}
