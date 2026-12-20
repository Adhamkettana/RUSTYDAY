package app.rustyday.planner

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.ContextThemeWrapper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Test
import java.io.File

class DashboardLayoutTest {
    @Test fun phoneWidths() {
        val inst=InstrumentationRegistry.getInstrumentation()
        val data=JSONObject("""{"stats":"2 of 5 complete · 2h 30m planned","cloud":1,"focus":true,"wake":true,"awake":true,"name":"JavaScript · Functions","left":3000,"capture":true,"showTasks":true,"ratio":0.4,"tasks":[{"title":"Review lecture notes","id":"a","done":true},{"title":"Finish JavaScript exercises","id":"b"},{"title":"Study databases","id":"c"}],"schedule":true,"plan":[{"time":"18:00","title":"Study group"}]}""")
        inst.runOnMainSync {
            val ctx=ContextThemeWrapper(inst.targetContext,android.R.style.Theme_Material_NoActionBar)
            for(width in listOf(320,384)) for(ar in listOf(false,true)){
                val density=ctx.resources.displayMetrics.density
                val shell=TodayScreen(ctx,{if(ar) mapOf("Today" to "النهارده","Goals" to "الأهداف","Checklist" to "المهام","Assistant" to "المساعد","Now" to "دلوقتي","More" to "المزيد","Schedule" to "الجدول")[it]?:it else it}){_,_->}
                shell.render(true,false,"Today",listOf("Today","Checklist","Schedule","Goals","Assistant","Settings"),ar,null,data,true)
                val w=(width*density).toInt()
                val h=(790*density).toInt()
                val v=shell.root
                v.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY))
                v.layout(0,0,w,h)
                val labels=mutableListOf<String>()
                fun visit(view:View) {
                    if(view.visibility!=View.VISIBLE)return
                    if(view is TextView) labels.add(view.text.toString())
                    if(view is ViewGroup) for(i in 0 until view.childCount)visit(view.getChildAt(i))
                }
                visit(v)
                check(labels.contains("50:00") && labels.contains("Study databases"))
                if(InstrumentationRegistry.getArguments().getString("renderFixture")=="yes"){
                    val b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888)
                    v.draw(Canvas(b))
                    File(ctx.cacheDir,"fixture-$width-$ar.png").outputStream().use{b.compress(Bitmap.CompressFormat.PNG,100,it)}
                    b.recycle()
                }
                shell.pause()
            }
        }
    }
}
