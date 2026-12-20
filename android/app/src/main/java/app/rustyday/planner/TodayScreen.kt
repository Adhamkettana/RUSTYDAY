package app.rustyday.planner

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputFilter
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.WebView
import android.widget.*
import androidx.core.widget.doAfterTextChanged
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import kotlin.math.roundToInt

/** Shared chrome for the local planner and editor. Only the active page is populated. */
internal class TodayScreen(
    private val context:Context,
    private val translate:(String)->String,
    private val send:(String,String)->Unit
) {
    private val ink=Color.rgb(250,242,233)
    private val dim=Color.rgb(201,188,178)
    private val bg=Color.rgb(25,22,21)
    private val surface=Color.rgb(40,35,32)
    private val rust=Color.rgb(255,151,104)
    private val match=ViewGroup.LayoutParams.MATCH_PARENT
    private val wrap=ViewGroup.LayoutParams.WRAP_CONTENT
    private fun dp(n:Int)=(context.resources.displayMetrics.density*n).roundToInt()
    private fun box(color:Int)=GradientDrawable().apply{
        setColor(color)
        cornerRadius=dp(19).toFloat()
    }
    private fun vertical()=LinearLayout(context).apply{orientation=LinearLayout.VERTICAL}
    private fun horizontal()=LinearLayout(context).apply{gravity=Gravity.CENTER_VERTICAL}
    private fun View.pad(x:Int,y:Int)=setPadding(dp(x),dp(y),dp(x),dp(y))
    private fun LinearLayout.fill(v:View)=addView(v,LinearLayout.LayoutParams(0,wrap,1f))
    private fun text(label:String,size:Int=16,color:Int=ink,bold:Boolean=false)=TextView(context).apply{
        text=label;textSize=size.toFloat();setTextColor(color)
        if(bold)setTypeface(typeface,Typeface.BOLD)
        pad(0,5)
    }
    private fun button(label:String,primary:Boolean=false,tap:()->Unit)=Button(context).apply{
        isAllCaps=false
        text=label
        textSize=14f
        setTextColor(if(primary)bg else rust)
        if(primary)background=box(rust) else setBackgroundResource(android.R.drawable.list_selector_background)
        minimumWidth=0;minWidth=0;minHeight=dp(48);minimumHeight=dp(48)
        pad(10,6)
        setOnClickListener{tap()}
    }
    private val stack=vertical()
    private val top=horizontal()
    private val bottom=horizontal()
    private val content=FrameLayout(context)
    private val brand=ImageView(context).apply{
        setImageResource(R.drawable.brand_dark)
        contentDescription="RUSTYDAY"
        scaleType=ImageView.ScaleType.FIT_START
    }
    private val splash=vertical().apply{
        gravity=Gravity.CENTER
        setBackgroundColor(bg)
        addView(ImageView(context).apply{setImageResource(R.drawable.brand_dark);contentDescription="RUSTYDAY"},dp(198),dp(68))
    }
    private val unlock=button("Unlock planner",true){send("unlock","")}
    val root=FrameLayout(context).apply{
        setBackgroundColor(bg)
        addView(stack,match,match)
        splash.addView(unlock)
        addView(splash,match,match)
        ViewCompat.setOnApplyWindowInsetsListener(this){v,insets->
            val inset=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(inset.left,inset.top,inset.right,inset.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }
    private var scroller:ScrollView?=null
    private var entry:EditText?=null
    private var painted:JSONObject?=null
    private var menu:android.app.Dialog?=null
    private var navKey=""
    private var timer:TextView?=null
    private var toggle:Button?=null
    private var end=0L
    private var ar=false
    private fun ui(en:String,arabic:String)=if(ar)arabic else en
    private val tick=object:Runnable{
        override fun run(){
            if(end<=0||scroller?.visibility!=View.VISIBLE)return
            val left=((end-System.currentTimeMillis()+999)/1000).coerceAtLeast(0)
            timer?.text=clock(left)
            if(left>0)root.postDelayed(this,1000)
            else toggle?.apply{
                text=ui("Review","راجع")
                setCompoundDrawables(null,null,null,null)
            }
        }
    }
    private fun clock(sec:Long)=(sec/60).toString().padStart(2,'0')+":"+(sec%60).toString().padStart(2,'0')
    fun pause(){root.removeCallbacks(tick);menu?.dismiss()}
    fun overview(title:String,body:String,options:List<String>,tap:(Int)->Unit){
        menu?.dismiss()
        menu=phoneSheet(context,ar,title,body,options,tap)
    }
    fun resume(){root.removeCallbacks(tick);tick.run()}
    fun clearDraft(){entry?.setText("")}
    init {
        top.pad(18,4)
        bottom.pad(6,6)
        bottom.setBackgroundColor(0xff231f1d.toInt())
        stack.addView(top,match,wrap)
        stack.addView(content,LinearLayout.LayoutParams(match,0,1f))
        stack.addView(bottom,match,wrap)
    }
    fun render(ready:Boolean,locked:Boolean,page:String,sections:List<String>,arabic:Boolean,web:WebView?,data:JSONObject?,local:Boolean){
        if(web!=null&&web.parent==null)content.addView(web,match,match)
        splash.visibility=if(locked||!ready)View.VISIBLE else View.GONE
        unlock.visibility=if(locked)View.VISIBLE else View.GONE
        stack.visibility=if(locked)View.GONE else View.VISIBLE
        if(locked||!ready){pause();return}
        ar=arabic
        val key="$arabic|$page|$sections"
        if(key!=navKey){
            navKey=key
            root.layoutDirection=if(ar)View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
            top.removeAllViews()
            brand.scaleType=if(ar)ImageView.ScaleType.FIT_END else ImageView.ScaleType.FIT_START
            top.addView(brand,LinearLayout.LayoutParams(0,dp(23),1f))
            top.addView(button(translate("Now")){send("nowPanel","")}.apply{
                setCompoundDrawablesRelativeWithIntrinsicBounds(Glyph("Now",rust,dp(18)),null,null,null)
                compoundDrawablePadding=dp(6)
            })
            bottom.removeAllViews()
            val primary=listOf("Today","Schedule","Goals","Assistant").filter{it in sections}
            val secondary=sections.filter{it !in primary}
            for(name in primary+listOf("More")){
                val active=name==page||(name=="More"&&page in secondary)
                val tint=if(active)rust else dim
                bottom.fill(button(translate(name)){
                    if(name=="More"){
                        overview(translate("More"),"",secondary.map(translate)){i->send("route",secondary[i])}
                    }else send("route",name)
                }.apply{
                    textSize=12f
                    setTextColor(tint)
                    pad(1,6)
                    if(active)background=box(0xff422e25.toInt())
                    isSelected=active
                    setCompoundDrawablesRelativeWithIntrinsicBounds(null,Glyph(name,tint,dp(22)),null,null)
                    compoundDrawablePadding=dp(3)
                })
            }
        }
        web?.visibility=if(data==null)View.VISIBLE else View.INVISIBLE
        if(data==null){
            pause()
            scroller?.let{content.removeView(it)}
            painted=null;scroller=null;timer=null;toggle=null;entry=null;end=0
            return
        }
        if(painted!==data){
            val y=if(painted?.optInt("page")==data.optInt("page"))scroller?.scrollY?:0 else 0
            val draft=entry?.text?.toString().orEmpty()
            val editing=entry?.hasFocus()==true
            val position=entry?.selectionStart?:0
            scroller?.let{content.removeView(it)}
            painted=data
            timer=null;toggle=null;entry=null;end=0
            val scroll=ScrollView(context)
            scroller=scroll
            scroll.addView(buildDay(data,local,draft),match,wrap)
            content.addView(scroll,match,match)
            if(editing){entry?.requestFocus();entry?.setSelection(position.coerceIn(0,draft.length))}
            scroll.post{scroll.scrollTo(0,y)}
        }
        resume()
    }
    private fun buildDay(data:JSONObject,local:Boolean,draft:String):View {
        val list=vertical().apply{pad(18,6)}
        fun card(color:Int=surface):LinearLayout{
            val group=vertical().apply{pad(16,12);background=box(color)}
            list.addView(group,LinearLayout.LayoutParams(match,wrap).apply{bottomMargin=dp(12)})
            return group
        }
        fun row(parent:LinearLayout)=horizontal().also{parent.addView(it,match,wrap)}
        fun each(field:String,action:(JSONObject)->Unit){
            val array=data.optJSONArray(field)?:return
            for(i in 0 until array.length())action(array.getJSONObject(i))
        }
        val date=java.text.SimpleDateFormat("EEEE, d MMMM",if(ar)java.util.Locale.forLanguageTag("ar-EG")else java.util.Locale.ENGLISH)
        val meta=row(list)
        meta.fill(text(date.format(java.util.Date()),14,dim))
        if(data.has("cloud")){
            val status=when(data.optInt("cloud")){
                1->ui("Synced","متزامن")
                2->ui("Retrying","بنعيد المحاولة")
                else->ui("Syncing…","بنعمل مزامنة…")
            }
            meta.addView(text("●  "+status,12,if(data.optInt("cloud")==1)0xffa8d7b3.toInt() else rust))
        }
        val header=row(list)
        header.fill(text(ui("My day","يومي"),32,ink,true).apply{pad(0,0)})
        if(data.optBoolean("wake"))header.addView(button(if(data.optBoolean("awake"))ui("Review day","راجع يومك") else ui("I’m awake","صحيت")){send("day","")}.apply{background=box(0xff372b25.toInt());pad(14,4)})
        list.addView(text(data.optString("stats").replace("   "," "),15,dim).apply{setPadding(0,dp(4),0,dp(17))})
        if(data.optString("signal").isNotBlank())list.addView(text(data.getString("signal"),14,dim).apply{
            setOnClickListener{send("route","Settings")}
        })
        val brief=data.optString("brief")
        if(brief.isNotBlank() && !(data.optBoolean("focus") && brief.endsWith("· "+data.optString("name")))){
            list.addView(text(brief,15,ink).apply{
                textDirection=View.TEXT_DIRECTION_FIRST_STRONG
                maxLines=3;ellipsize=android.text.TextUtils.TruncateAt.END
                setPadding(0,0,0,dp(15))
                setOnClickListener{maxLines=if(maxLines==3)Int.MAX_VALUE else 3}
            })
        }
        if(data.optString("warning").isNotBlank())list.addView(button(data.getString("warning")){send("route","Schedule")})
        if(data.optBoolean("focus")){
            val focus=FocusSurface(context).apply{pad(18,15)}
            list.addView(focus,LinearLayout.LayoutParams(match,wrap).apply{bottomMargin=dp(14)})
            focus.addView(text(ui("FOCUS SESSION","جلسة التركيز"),12,rust,true).apply{if(!ar)letterSpacing=0.11f})
            focus.addView(text(data.optString("name"),19,ink,true).apply{pad(0,1);textDirection=View.TEXT_DIRECTION_FIRST_STRONG})
            end=data.optLong("end")
            val line=row(focus)
            timer=text(clock(data.optLong("left")),44,ink,true).apply{
                maxLines=1
                layoutDirection=View.LAYOUT_DIRECTION_LTR
                setAutoSizeTextTypeUniformWithConfiguration(21,44,1,android.util.TypedValue.COMPLEX_UNIT_SP)
                textDirection=View.TEXT_DIRECTION_LTR
                gravity=Gravity.CENTER_VERTICAL or (if(ar)Gravity.RIGHT else Gravity.LEFT)
                typeface=Typeface.create("sans-serif-medium",Typeface.BOLD)
                fontFeatureSettings="tnum"
                letterSpacing=-0.04f
            }.also{line.addView(it,LinearLayout.LayoutParams(0,dp(70),1f).apply{marginEnd=dp(10)})}
            val running=data.optBoolean("running")
            val label=when{
                end>0&&end<=System.currentTimeMillis()->ui("Review","راجع")
                end>0->ui("Pause","وقّف")
                running->ui("Resume","كمّل")
                else->ui("Start focus","ابدأ التركيز")
            }
            toggle=button(label,true){send("timer","")}.apply{
                maxWidth=dp(140)
                pad(14,8)
                setCompoundDrawablesRelativeWithIntrinsicBounds(Glyph(if(end>0)"Pause" else "Play",bg,dp(17)),null,null,null)
                compoundDrawablePadding=dp(6)
            }.also{line.addView(it)}
            if(running){
                val actions=row(focus)
                actions.fill(button(ui("Finish and review","إنهاء ومراجعة")){send("finish","")})
                if(data.optBoolean("extend"))actions.addView(button(ui("+ 5 min","+ ٥ د")){send("extend","")})
            }
        }
        if(data.optBoolean("capture")){
            val line=horizontal().apply{pad(12,4);background=box(surface)}
            list.addView(line,LinearLayout.LayoutParams(match,wrap).apply{bottomMargin=dp(16)})
            line.addView(ImageView(context).apply{setImageDrawable(Glyph("Add",rust,dp(21)))},dp(25),dp(25))
            val input=EditText(context).apply{
                contentDescription=ui("Add a task or time","ضيف مهمة أو معاد")
                background=null;pad(5,6)
                setHintTextColor(dim);setTextColor(ink)
                textSize=16f;setSingleLine()
                gravity=Gravity.CENTER_VERTICAL or (if(ar)Gravity.RIGHT else Gravity.LEFT)
                textDirection=if(ar)View.TEXT_DIRECTION_FIRST_STRONG_RTL else View.TEXT_DIRECTION_FIRST_STRONG_LTR
                imeOptions=EditorInfo.IME_ACTION_DONE
                filters=arrayOf(InputFilter.LengthFilter(180))
                setText(draft)
            }
            input.minHeight=dp(48)
            entry=input
            fun submit(){
                val value=input.text.toString().trim()
                if(value.isEmpty())return
                (context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(input.windowToken,0)
                input.clearFocus()
                send("capture",value)
                if(!local)input.setText("")
            }
            input.setOnEditorActionListener{_,action,_->if(action==EditorInfo.IME_ACTION_DONE){submit();true}else false}
            val placeholder=text(ui("Add a task or time","ضيف مهمة أو معاد"),15,dim).apply{
                gravity=Gravity.CENTER_VERTICAL or Gravity.START
                importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
                pad(5,0)
                visibility=if(draft.isBlank())View.VISIBLE else View.GONE
            }
            input.doAfterTextChanged{placeholder.visibility=if(it.isNullOrEmpty())View.VISIBLE else View.GONE}
            line.fill(FrameLayout(context).apply{
                addView(input,match,wrap)
                addView(placeholder,match,match)
            })
            line.addView(button(ui("Review","راجع")){submit()})
        }
        val undo=data.optString("undo")
        if(undo.isNotBlank())list.addView(button(ui("Undo entry · ","تراجع · ")+data.optString("undoTitle").take(36)){
            overview(ui("Undo this entry?","تتراجع عن الإضافة؟"),data.optString("undoTitle"),listOf(ui("Undo","تراجع"))){send("undo",undo)}
        })
        each("notices"){n->
            val line=row(list)
            line.fill(text(n.getString("title")))
            if(n.optBoolean("dismiss"))line.addView(button(ui("Dismiss","إخفاء")){send("dismiss",n.getString("id"))})
        }
        if(data.optBoolean("showTasks")){
            val group=card()
            val line=row(group)
            line.fill(text(ui("Checklist","المهام"),19,ink,true))
            line.addView(button(ui("View all","الكل")){send("route","Checklist")})
            val count=data.optJSONArray("tasks")?.length()?:0
            if(count==0)group.addView(text(ui("No tasks yet. Add one when you’re ready.","لسه مفيش مهام. ضيف أول مهمة لما تحب."),15,dim))
            else progress(group,data.optDouble("ratio",0.0))
            each("tasks"){t->
                val task=row(group)
                val id=t.getString("id")
                val done=t.optBoolean("done")
                task.fill(CheckBox(context).apply{
                    text=t.getString("title");setTextColor(if(done)dim else ink);textSize=16f
                    buttonTintList=android.content.res.ColorStateList.valueOf(rust)
                    minHeight=dp(54);isChecked=done
                    setPaddingRelative(dp(7),dp(6),dp(4),dp(6))
                    if(done)paintFlags=paintFlags or android.graphics.Paint.STRIKE_THRU_TEXT_FLAG
                    jumpDrawablesToCurrentState()
                    setOnClickListener{isChecked=done;send("check",id)}
                })
                if(!done&&!data.optBoolean("running")&&data.optBoolean("focus"))task.addView(button(ui("Focus","ركّز")){send("focusItem",id)})
            }
            val page=data.optInt("page")
            if(data.optInt("pages")>1){
                val nav=row(group)
                nav.fill(button(ui("Previous","السابق")){send("tasks",(page-1).toString())}.apply{isEnabled=page>0})
                nav.addView(text("${page+1} / ${data.optInt("pages")}",14,dim))
                nav.fill(button(ui("Next","التالي")){send("tasks",(page+1).toString())}.apply{isEnabled=page+1<data.optInt("pages")})
            }
        }
        if(data.optBoolean("schedule")){
            val group=card()
            val heading=row(group)
            heading.fill(text(ui("Coming up","الجدول"),19,ink,true))
            heading.addView(button(ui("Schedule","الجدول الكامل")){send("route","Schedule")})
            if((data.optJSONArray("plan")?.length()?:0)==0)group.addView(text(ui("No upcoming sessions","مفيش جلسات جاية"),15,dim))
            each("plan"){item->
                val slot=row(group)
                slot.addView(text(item.optString("time")+"   ",15,rust,true))
                slot.fill(text(item.optString("title")))
            }
        }
        each("goals"){g->
            val goal=card()
            goal.addView(text(g.getString("name"),18,ink,true))
            progress(goal,g.optDouble("fraction",0.0))
            if(g.optBoolean("blocked"))goal.addView(text(ui("Waiting for prerequisites","مستني المتطلبات"),14,dim))
            else goal.addView(button("+ 1 · "+g.optString("unit")){send("record",g.getString("id"))})
        }
        if(data.optBoolean("compare"))list.addView(button(ui("Compare workloads","قارن الخطط")){send("scenarios","")})
        if(data.optBoolean("week"))list.addView(button(ui("This week","الأسبوع")){send("week","")})
        return list
    }
    private fun progress(group:LinearLayout,portion:Double){
        group.addView(ProgressBar(context,null,android.R.attr.progressBarStyleHorizontal).apply{
            max=1000;progress=(portion.coerceIn(0.0,1.0)*1000).roundToInt()
            progressTintList=android.content.res.ColorStateList.valueOf(rust)
        },match,dp(8))
    }
}
