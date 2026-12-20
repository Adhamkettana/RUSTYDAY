package app.rustyday.planner
import org.junit.Test
import org.junit.Assert.*

class PlannerAlarmTest {
    @Test fun filtersExpiredDuplicateAndMalformedTimes(){
        assertEquals(listOf(900000L), ReminderTimes.parse("a,-3,0,4,900000,900000,999999999",10L))
    }
    @Test fun reschedulesAfterDeliveryAndCancellation(){
        val list=listOf(900000L,1900000L)
        assertEquals(900000L,ReminderTimes.next(list,1000L))
        assertEquals(1900000L,ReminderTimes.next(list,300000L))
        assertNull(ReminderTimes.next(emptyList(),300000L))
    }
    @Test fun queueBound(){
        assertEquals(64,ReminderTimes.parse((1..200).joinToString(","),0L).size)
    }
}
