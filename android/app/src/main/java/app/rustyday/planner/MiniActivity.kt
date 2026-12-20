package app.rustyday.planner

import android.os.Bundle
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.*
import org.json.JSONObject

class MiniActivity:ComponentActivity(){
    private lateinit var root:FrameLayout
    private var loading:Job?=null
    private fun open(where:String){startActivity(routeIntent(where));finish()}
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        root=FrameLayout(this).apply{
            setOnApplyWindowInsetsListener{v,w->
                @Suppress("DEPRECATION")
                v.setPadding(w.systemWindowInsetLeft,w.systemWindowInsetTop,w.systemWindowInsetRight,w.systemWindowInsetBottom)
                w
            }
        }
        setContentView(root)
    }
    override fun onStop(){
        loading?.cancel()
        root.removeAllViews()
        super.onStop()
    }
    override fun onResume(){
        super.onResume()
        loading?.cancel()
        loading=lifecycleScope.launch{
            val day=withContext(Dispatchers.IO){runCatching{JSONObject(LocalVault(this@MiniActivity).load("quick"))}.getOrNull()}
            if(state().getBoolean("lock",false)||!state().getBoolean("mini",false)||day==null||
                !day.optBoolean("enabled")||System.currentTimeMillis()-day.optLong("at") !in 0L..86400000L){
                open("Today")
                return@launch
            }
            root.removeAllViews()
            with(DaySheet(this@MiniActivity,state().getBoolean("arabic",false))){
                label("RUSTYDAY",true)
                label(day.optString("header"))
                if(day.optLong("end")>0)clock(day.optLong("end"))
                for((key,title) in listOf("lines" to ui("Schedule","الجدول"),"tasks" to ui("Checklist","المهام"),"goals" to ui("Goals","الأهداف"))){
                    val lines=day.optJSONArray(key)?:continue
                    label(title,true)
                    if(lines.length()==0)label(ui("No open items","مفيش عناصر"))
                    for(i in 0 until lines.length())label(lines.optString(i)).maxLines=2
                }
                label(ui("Last saved at ","آخر تحديث ")+day.optString("stamp"))
                action(ui("Open planner","افتح الخطة"),true){open("Today")}
                if(day.optBoolean("capture"))action(ui("Quick capture","إضافة سريعة")){open("Capture")}
                root.addView(scroll,-1,-1)
            }
        }
    }
}
