package app.rustyday.planner

import android.app.Dialog
import android.content.Context
import android.graphics.*
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

internal fun Context.dp(value:Int)=(resources.displayMetrics.density*value).roundToInt()

/** Small resolution-independent strokes. No icon font or resident bitmaps. */
internal class Glyph(private val name:String,color:Int,private val px:Int) : Drawable(){
    private val pen=Paint(Paint.ANTI_ALIAS_FLAG).apply{
        this.color=color;style=Paint.Style.STROKE;strokeWidth=1.85f
        strokeCap=Paint.Cap.ROUND;strokeJoin=Paint.Join.ROUND
    }
    override fun getIntrinsicHeight()=px
    override fun getIntrinsicWidth()=px
    override fun setAlpha(alpha:Int){pen.alpha=alpha}
    override fun setColorFilter(filter:ColorFilter?){pen.colorFilter=filter}
    @Deprecated("Deprecated in Java") override fun getOpacity()=PixelFormat.TRANSLUCENT
    override fun draw(c:Canvas){
        c.save()
        c.translate(bounds.left.toFloat(),bounds.top.toFloat())
        c.scale(bounds.width()/24f,bounds.height()/24f)
        fun line(a:Int,b:Int,x:Int,y:Int)=c.drawLine(a.toFloat(),b.toFloat(),x.toFloat(),y.toFloat(),pen)
        fun dot(x:Int,y:Int,r:Float)=c.drawCircle(x.toFloat(),y.toFloat(),r,pen)
        when(name){
            "Today"->{
                c.drawArc(6f,8f,18f,20f,180f,180f,false,pen)
                line(2,15,22,15);line(6,19,18,19);line(12,3,12,5);line(4,6,6,8);line(20,6,18,8)
            }
            "Schedule"->{
                c.drawRoundRect(3f,5f,21f,21f,4f,4f,pen)
                line(3,10,21,10);line(8,3,8,7);line(16,3,16,7);line(8,15,12,15)
            }
            "Goals"->{dot(12,12,9f);dot(12,12,5f);dot(12,12,0.65f)}
            "Assistant"->{
                c.drawPath(Path().apply{
                    moveTo(10f,4f);quadTo(11f,12f,18f,13f);quadTo(11f,14f,10f,22f)
                    quadTo(9f,14f,2f,13f);quadTo(9f,12f,10f,4f)
                },pen)
                line(19,2,19,8);line(16,5,22,5)
            }
            "Now"->{dot(12,12,9f);line(12,7,12,12);line(12,12,16,14)}
            "More"->{for(x in listOf(5,12,19))dot(x,12,1.2f)}
            "Add"->{line(5,12,19,12);line(12,5,12,19)}
            "Pause"->{line(9,5,9,19);line(15,5,15,19)}
            "Play"->c.drawPath(Path().apply{moveTo(6f,4f);lineTo(19f,12f);lineTo(6f,20f);close()},pen)
        }
        c.restore()
    }
}

internal class FocusSurface(ctx:Context):LinearLayout(ctx){
    private val brush=Paint(Paint.ANTI_ALIAS_FLAG).apply{
        color=0x24FFA16C;style=Paint.Style.STROKE;strokeWidth=resources.displayMetrics.density*1.25f
    }
    init {
        orientation=VERTICAL
        background=GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xff4e3126.toInt(),0xff322521.toInt())).apply{
            cornerRadius=ctx.dp(24).toFloat()
            setStroke(ctx.dp(1),0xff674231.toInt())
        }
        setWillNotDraw(false)
    }
    override fun onDraw(c:Canvas){
        super.onDraw(c)
        c.save()
        c.clipRoundRectCompat(width,height,context.dp(24).toFloat())
        val x=if(layoutDirection==View.LAYOUT_DIRECTION_RTL)0f else width.toFloat()
        for(i in 0..5)c.drawCircle(x,0f,context.dp(30+i*15).toFloat(),brush)
        c.restore()
    }
    private fun Canvas.clipRoundRectCompat(w:Int,h:Int,r:Float)=clipPath(Path().apply{
        addRoundRect(0f,0f,w.toFloat(),h.toFloat(),r,r,Path.Direction.CW)
    })
}

/** Shared navigation and quick-view sheet. Window disappears on background or lock. */
internal fun phoneSheet(ctx:Context,ar:Boolean,title:String,description:String,options:List<String>,select:(Int)->Unit):Dialog{
    val dialog=Dialog(ctx,android.R.style.Theme_Material_NoActionBar)
    val window=checkNotNull(dialog.window)
    window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
    window.setGravity(Gravity.BOTTOM)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE or WindowManager.LayoutParams.FLAG_DIM_BEHIND)
    window.setDimAmount(0.6f)
    val list=LinearLayout(ctx).apply{
        orientation=LinearLayout.VERTICAL
        layoutDirection=if(ar)View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        setPadding(ctx.dp(20),ctx.dp(14),ctx.dp(20),ctx.dp(20))
    }
    fun add(text:String,size:Float,subtitle:Boolean=false){
        if(text.isBlank())return
        list.addView(TextView(ctx).apply{
            this.text=text;textSize=size;setTextColor(if(subtitle)0xffCEBEB2.toInt() else 0xffFFF7EC.toInt())
            if(!subtitle)setTypeface(typeface,Typeface.BOLD)
            setLineSpacing(ctx.dp(4).toFloat(),1f)
            setPadding(0,ctx.dp(5),0,ctx.dp(12))
        })
    }
    add(title,24f);add(description,15f,true)
    (options+if(ar)"إغلاق" else "Close").forEachIndexed{i,value->
        val close=i==options.size
        list.addView(Button(ctx).apply{
            isAllCaps=false;text=value;textSize=16f
            gravity=if(close)Gravity.CENTER else Gravity.CENTER_VERTICAL or Gravity.START
            setTextColor(if(close)0xffFF9D71.toInt() else 0xffFFF7EC.toInt())
            minHeight=ctx.dp(52)
            setPadding(ctx.dp(16),ctx.dp(12),ctx.dp(16),ctx.dp(12))
            background=GradientDrawable().apply{setColor(if(close)Color.TRANSPARENT else 0xff37302B.toInt());cornerRadius=ctx.dp(14).toFloat()}
            setOnClickListener{dialog.dismiss();if(!close)select(i)}
        },LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=ctx.dp(7)})
    }
    val scroll=ScrollView(ctx).apply{
        background=GradientDrawable().apply{setColor(0xff25211F.toInt());cornerRadius=ctx.dp(24).toFloat()}
        addView(list,-1,-2)
        ViewCompat.setOnApplyWindowInsetsListener(this){v,ins->
            val bars=ins.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left,0,bars.right,bars.bottom)
            ins
        }
    }
    dialog.setContentView(scroll)
    dialog.setCanceledOnTouchOutside(true)
    dialog.show()
    window.setLayout(-1,-2)
    return dialog
}
