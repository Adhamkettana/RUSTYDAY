package app.rustyday.planner

import android.app.AlertDialog
import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.View
import android.view.ViewGroup
import android.widget.*
import org.json.JSONObject

/** Both compact views share the same small platform layout. No resident renderer. */
internal class DaySheet(val ctx:Context,val ar:Boolean) {
    private val rust=0xffff9064.toInt()
    private val ink=0xfffaf2e9.toInt()
    private fun dp(n:Int)=(n*ctx.resources.displayMetrics.density).toInt()
    private val list=LinearLayout(ctx).apply{
        orientation=LinearLayout.VERTICAL
        setPadding(dp(20),dp(12),dp(20),dp(12))
    }
    val scroll=ScrollView(ctx).apply{
        layoutDirection=if(ar)View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        setBackgroundColor(0xff1e1b19.toInt())
        addView(list,ViewGroup.LayoutParams(-1,-2))
    }
    fun ui(en:String,eg:String)=if(ar)eg else en
    fun label(value:String,heading:Boolean=false)=TextView(ctx).apply{
        text=value
        textSize=if(heading)18f else 16f
        if(heading)setTypeface(typeface,Typeface.BOLD)
        setTextColor(if(heading)rust else ink)
        setPadding(0,dp(if(heading)16 else 6),0,dp(6))
        list.addView(this,-1,-2)
    }
    fun action(value:String,primary:Boolean=false,fn:()->Unit)=Button(ctx).apply{
        text=value
        isAllCaps=false
        textSize=15f
        setTextColor(if(primary)0xff1e1b19.toInt() else rust)
        background=GradientDrawable().apply{
            setColor(if(primary)rust else 0xff342d29.toInt())
            cornerRadius=dp(13).toFloat()
        }
        setOnClickListener{fn()}
        list.addView(this,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
    }
    fun field()=EditText(ctx).apply{
        setTextColor(ink)
        hint=ui("Add a task or time range","ضيف مهمة أو معاد")
        filters=arrayOf(android.text.InputFilter.LengthFilter(160))
        list.addView(this,-1,-2)
    }
    fun progress(fraction:Double){
        val bar=ProgressBar(ctx,null,android.R.attr.progressBarStyleHorizontal)
        bar.max=1000
        bar.progress=(fraction.coerceIn(0.0,1.0)*1000).toInt()
        bar.progressTintList=android.content.res.ColorStateList.valueOf(rust)
        list.addView(bar,-1,dp(12))
    }
    fun clock(end:Long,left:Long=0,changed:(Long)->Unit={}){
        val text=label("").apply{textSize=34f; typeface=Typeface.MONOSPACE}
        val tick=object:Runnable{
            override fun run(){
                val seconds=if(end>0)((end-System.currentTimeMillis()+999)/1000).coerceAtLeast(0) else left
                text.text=if(seconds==0L)ui("Session complete","الجلسة خلصت")else "%02d:%02d".format(seconds/60,seconds%60)
                changed(seconds)
                if(end>0&&seconds>0&&text.isAttachedToWindow)text.postDelayed(this,1000)
            }
        }
        text.addOnAttachStateChangeListener(object:View.OnAttachStateChangeListener{
            override fun onViewAttachedToWindow(v:View){tick.run()}
            override fun onViewDetachedFromWindow(v:View){v.removeCallbacks(tick)}
        })
    }
}

internal fun showNowPanel(ctx:Context,data:JSONObject,close:()->Unit,send:(String,String)->Unit):AlertDialog{
    val sheet=DaySheet(ctx,data.optBoolean("arabic"))
    val dialog=AlertDialog.Builder(ctx).setView(sheet.scroll).create()
    fun submit(action:String,value:String=""){dialog.dismiss();send(action,value)}
    with(sheet){
        label(ui("Right now","دلوقتي"),true)
        if(data.optBoolean("focus")){
            label(data.optString("name",ui("Open focus","تركيز مفتوح")))
            val end=data.optLong("end")
            lateinit var toggle:Button
            clock(end,data.optLong("left",3000)){
                toggle.text=when{
                    it==0L->ui("Review","مراجعة")
                    end>0->ui("Pause","إيقاف مؤقت")
                    data.optBoolean("running")->ui("Resume","متابعة")
                    else->ui("Start focus","ابدأ التركيز")
                }
            }
            toggle=action("",true){submit("timer")}
        }
        fun section(key:String,name:String,draw:(JSONObject)->Unit){
            val rows=data.optJSONArray(key)?:return
            if(rows.length()==0)return
            label(name,true)
            for(n in 0 until rows.length())draw(rows.getJSONObject(n))
        }
        section("tasks",ui("Checklist","قائمة المهام")){
            val mark=if(it.optBoolean("done"))"✓" else "○"
            action("$mark  "+it.getString("title")){submit("check",it.getString("id"))}
        }
        section("plan",ui("Coming up","الجدول")){label(it.getString("time")+"   "+it.getString("title"))}
        if((data.optJSONArray("plan")?.length()?:0)>0)action(ui("Full schedule","الجدول الكامل")){submit("route","Schedule")}
        section("goals",ui("Goals","الأهداف")){
            label(it.getString("name"))
            progress(it.optDouble("fraction",0.0))
            if(it.optBoolean("blocked"))label(ui("Waiting for prerequisites","مستني المتطلبات"))
            else action("+ 1 · "+it.getString("unit")){submit("record",it.getString("id"))}
        }
        if(data.optBoolean("capture",true)){
            val entry=field()
            action(ui("Review and add","راجع وضيف"),true){
                val text=entry.text.toString().trim()
                if(text.isNotEmpty())submit("capture",text)
            }
        }
        action(ui("Close","إغلاق")){dialog.dismiss()}
    }
    dialog.setOnDismissListener{close()}
    dialog.window?.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    dialog.show()
    return dialog
}
