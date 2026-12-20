package app.rustyday.planner

import android.app.Activity
import android.content.pm.PackageManager
import android.health.connect.*
import android.health.connect.datatypes.DataOrigin
import android.health.connect.datatypes.SleepSessionRecord
import android.health.connect.datatypes.StepsRecord
import android.os.Build
import android.os.Bundle
import android.os.OutcomeReceiver
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/** No history queries, writes or background grants. Never place results in preferences. */
internal class HealthPreview(private val host:ComponentActivity,
                            private val allowed:()->Boolean,
                            private val reply:(JSONObject)->Unit) {
    private val permissions=mapOf("steps" to "android.permission.health.READ_STEPS","sleep" to "android.permission.health.READ_SLEEP")
    private var waiting:String?=null
    private var serial=0
    private var pendingToken=0
    private val launcher=host.registerForActivityResult(ActivityResultContracts.RequestPermission()){granted->
        val type=waiting
        waiting=null
        if(type!=null&&pendingToken==serial) {
            // The host may still be resuming. Never start a query after a permission dialog.
            reply(JSONObject().put("status",if(granted)"granted" else "denied"))
        }
    }
    fun invalidate(){serial++}
    fun preview(type:String){
        val permission=permissions[type]?:return
        val token=++serial
        fun error(code:String){if(serial==token)reply(JSONObject().put("status",code))}
        if(!allowed())return error("disabled")
        if(Build.VERSION.SDK_INT<34)return error("unsupported")
        if(waiting!=null)return error("busy")
        if(host.checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED){
            waiting=type
            pendingToken=token
            try{launcher.launch(permission)}catch(_:Exception){waiting=null;error("unsupported")}
            return
        }
        try{read(type){total,at->
            if(serial!=token||!allowed()||host.checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED)return@read
            if(total==null)error("empty")
            else reply(JSONObject().put("status","preview").put("type",type).put("at",at).put("total",total))
        }}catch(_:Exception){error("unavailable")}
    }
    @RequiresApi(34)
    private fun read(type:String,result:(Long?,Long)->Unit){
        val manager=requireNotNull(host.getSystemService(HealthConnectManager::class.java))
        val now=Instant.now()
        val start=if(type=="sleep")now.minusSeconds(86400) else now.atZone(ZoneId.systemDefault()).toLocalDate().atStartOfDay(ZoneId.systemDefault()).toInstant()
        val range=TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(now).build()
        val metric=if(type=="sleep")SleepSessionRecord.SLEEP_DURATION_TOTAL else StepsRecord.STEPS_COUNT_TOTAL
        val req=AggregateRecordsRequest.Builder<Long>(range)
            .addDataOriginsFilter(DataOrigin.Builder().setPackageName("com.sec.android.app.shealth").build())
            .addAggregationType(metric).build()
        manager.aggregate(req,host.mainExecutor,object:OutcomeReceiver<AggregateRecordsResponse<Long>,HealthConnectException>{
            override fun onResult(value:AggregateRecordsResponse<Long>){result(value.get(metric),now.toEpochMilli())}
            override fun onError(error:HealthConnectException){result(null,now.toEpochMilli())}
        })
    }
}

class HealthNotice:Activity(){
    override fun onCreate(b:Bundle?){
        super.onCreate(b)
        val ar=resources.configuration.locales[0].language=="ar"
        val list=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(24),dp(64),dp(24),dp(36))}
        list.addView(TextView(this).apply{
            textSize=18f
            text=if(ar)"RUSTYDAY\n\nلما تطلب معاينة، التطبيق بيقرأ إجمالي خطوات النهارده أو مدة النوم آخر ٢٤ ساعة من سامسونج هيلث بس. مفيش قراءة في الخلفية أو تعديل لبيانات صحتك. تقدر تحفظ الإجمالي محليًا أو تلغيه. تقدر تسحب الإذن من Health Connect."
            else "RUSTYDAY and Health Connect\n\nOnly at your request, the app previews Samsung Health’s steps today or sleep duration over the last 24 hours. Each needs its own read permission. Nothing runs in the background or changes your health records. Saved totals stay on this device. Discard a preview or revoke permissions in Health Connect at any time."
        })
        list.addView(Button(this).apply{text=if(ar)"إغلاق" else "Close";setOnClickListener{finish()}})
        setContentView(android.widget.ScrollView(this).apply{addView(list)})
    }
}
