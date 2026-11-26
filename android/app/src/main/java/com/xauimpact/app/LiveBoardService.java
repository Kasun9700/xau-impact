package com.xauimpact.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONObject;

public class LiveBoardService extends Service {
    public static final String ACTION_STOP = "com.xauimpact.app.STOP_LIVE";
    private static final String BOARD_URL = "https://xau-impact.vercel.app/api/state";
    private static final String CH_LIVE = "xau_live";
    private static final String CH_ALERT = "xau_prints";
    private static final int ID_LIVE = 41;
    private static final int ID_ALERT = 42;

    private HandlerThread worker;
    private Handler handler;
    private PowerManager.WakeLock wakeLock;
    private boolean imminent;
    private String lastEventId = "";
    private boolean lastActualMissing = true;
    private String lastSoonId = "";
    private String lastActualAlertId = "";

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            pollOnce();
            if (handler != null) {
                handler.postDelayed(this, imminent ? 4000L : 12000L);
            }
        }
    };

    public static void start(Context context) {
        Intent intent = new Intent(context, LiveBoardService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannels();
        Notification connecting = liveNotification("XAU Impact", "Connecting to live board…");
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(ID_LIVE, connecting, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(ID_LIVE, connecting);
        }
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "xauimpact:live");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        }
        worker = new HandlerThread("xau-live");
        worker.start();
        handler = new Handler(worker.getLooper());
        handler.post(tick);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (handler != null) handler.removeCallbacksAndMessages(null);
        if (worker != null) worker.quitSafely();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void pollOnce() {
        try {
            String body = fetch(BOARD_URL);
            JSONObject root = new JSONObject(body);
            applyBoard(root);
        } catch (Exception e) {
            imminent = false;
            notifyLive("XAU Impact", "Reconnecting…");
        }
    }

    private void applyBoard(JSONObject root) {
        double price = goldPrice(root);
        JSONObject xau = nested(root, "pairBias", "xauusd");
        String side = xau != null ? xau.optString("side", "").toUpperCase(Locale.US) : "";
        String strength = xau != null ? xau.optString("strength", "") : "";
        JSONObject trade = xau != null ? xau.optJSONObject("trade") : null;
        Double entry = num(trade, "entry");

        JSONObject next = root.optJSONObject("next");
        JSONObject nextMajor = root.optJSONObject("nextMajor");
        double hoursTo = next != null && next.has("hoursTo") && !next.isNull("hoursTo")
            ? next.optDouble("hoursTo")
            : 99;
        imminent = hoursTo >= 0 && hoursTo < 2;

        String eventName = "";
        String eventId = "";
        Double actual = null;
        Double forecast = null;
        Double previous = null;
        String unit = "";
        String printSide = "";
        if (nextMajor != null) {
            eventName = nextMajor.optString("short", nextMajor.optString("name", ""));
            eventId = nextMajor.optString("id", eventName);
            actual = num(nextMajor, "actual");
            forecast = num(nextMajor, "forecast");
            previous = num(nextMajor, "previous");
            unit = nextMajor.optString("unit", "");
            printSide = nextMajor.optString("pairSide", "").toUpperCase(Locale.US);
        }

        String title = Double.isNaN(price)
            ? "XAUUSD  " + side
            : "XAUUSD " + px(price) + "  " + side;
        StringBuilder line = new StringBuilder();
        if (!strength.isEmpty()) line.append(strength);
        if (!eventName.isEmpty()) {
            if (line.length() > 0) line.append(" · ");
            line.append(eventName);
            if (hoursTo >= 0 && hoursTo < 48) line.append(" ").append(eta(hoursTo));
        }
        if (actual != null) {
            line.append(" · act ").append(printVal(actual, unit));
            if (!printSide.isEmpty()) line.append(" ").append(printSide);
        } else if (forecast != null) {
            line.append(" · fc ").append(printVal(forecast, unit));
        }
        JSONObject move = nextMajor != null ? nextMajor.optJSONObject("newsMove") : null;
        if (move != null) {
            if (!move.isNull("realized") && move.has("realized")) {
                line.append(" · ").append(move.optInt("realized")).append(" pips");
            } else {
                int lo = move.optInt("expectedLow");
                int hi = move.optInt("expectedHigh");
                if (lo > 0 && hi > 0) line.append(" · ").append(lo).append("-").append(hi).append(" pips");
            }
        }
        if (entry != null) {
            if (line.length() > 0) line.append(" · ");
            line.append("Enter ").append(px(entry));
        }
        if ("demo".equalsIgnoreCase(root.optString("feed", ""))) {
            if (line.length() > 0) line.append(" · ");
            line.append("DEMO");
        }
        notifyLive(title, line.length() == 0 ? "Live board" : line.toString());

        boolean actualMissing = actual == null;
        if (!eventId.isEmpty() && !eventId.equals(lastEventId)) {
            lastEventId = eventId;
            lastActualMissing = actualMissing;
            lastSoonId = "";
            lastActualAlertId = "";
        }

        if (!eventId.isEmpty() && hoursTo >= 0 && hoursTo <= 5.0 / 60.0 && !eventId.equals(lastSoonId)) {
            lastSoonId = eventId;
            String body = eventName + " in " + eta(hoursTo);
            if (forecast != null) body += " · fc " + printVal(forecast, unit);
            if (previous != null) body += " · prev " + printVal(previous, unit);
            JSONObject soonMove = nextMajor != null ? nextMajor.optJSONObject("newsMove") : null;
            if (soonMove != null) {
                int lo = soonMove.optInt("expectedLow");
                int hi = soonMove.optInt("expectedHigh");
                if (lo > 0 && hi > 0) body += " · " + lo + "-" + hi + " pips";
            }
            alert("High-impact USD print", body);
        }

        if (!eventId.isEmpty() && lastActualMissing && actual != null && !eventId.equals(lastActualAlertId)) {
            lastActualAlertId = eventId;
            lastActualMissing = false;
            String body = eventName + " actual " + printVal(actual, unit);
            if (forecast != null) body += " · fc " + printVal(forecast, unit);
            if (!printSide.isEmpty()) body += " · XAU " + printSide;
            if (move != null) {
                int lo = move.optInt("expectedLow");
                int hi = move.optInt("expectedHigh");
                if (lo > 0 && hi > 0) body += " · " + lo + "-" + hi + " pips";
            }
            alert("Print is out", body);
        }
        lastActualMissing = actualMissing;
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel live = new NotificationChannel(
            CH_LIVE,
            "Live board",
            NotificationManager.IMPORTANCE_LOW
        );
        live.setDescription("XAUUSD price, path side, and next USD print");
        live.setShowBadge(false);
        NotificationChannel alerts = new NotificationChannel(
            CH_ALERT,
            "High-impact prints",
            NotificationManager.IMPORTANCE_HIGH
        );
        alerts.setDescription("Fires when a USD print is close or actual lands");
        alerts.enableVibration(true);
        nm.createNotificationChannel(live);
        nm.createNotificationChannel(alerts);
    }

    private Notification liveNotification(String title, String text) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 0, open, piFlags);

        Intent stop = new Intent(this, LiveBoardService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 1, stop, piFlags);

        return new NotificationCompat.Builder(this, CH_LIVE)
            .setSmallIcon(R.drawable.ic_stat_xau)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(content)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setColor(0xFFD4AF6A)
            .addAction(0, "Stop live", stopPi)
            .build();
    }

    private void notifyLive(String title, String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(ID_LIVE, liveNotification(title, text));
    }

    private void alert(String title, String text) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 2, open, piFlags);
        Notification n = new NotificationCompat.Builder(this, CH_ALERT)
            .setSmallIcon(R.drawable.ic_stat_xau)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(content)
            .setAutoCancel(true)
            .setColor(0xFFD4AF6A)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(ID_ALERT, n);
    }

    private static String fetch(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "XAU-Impact-Android/1.0");
            int code = conn.getResponseCode();
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(
                    code >= 400 ? conn.getErrorStream() : conn.getInputStream(),
                    StandardCharsets.UTF_8
                )
            );
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);
            reader.close();
            if (code >= 400) throw new IllegalStateException("HTTP " + code);
            return sb.toString();
        } finally {
            conn.disconnect();
        }
    }

    private static JSONObject nested(JSONObject root, String a, String b) {
        if (root == null) return null;
        JSONObject first = root.optJSONObject(a);
        return first == null ? null : first.optJSONObject(b);
    }

    private static Double num(JSONObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return null;
        double v = obj.optDouble(key, Double.NaN);
        return Double.isNaN(v) ? null : v;
    }

    private static double goldPrice(JSONObject root) {
        JSONObject markets = root.optJSONObject("markets");
        if (markets == null) return Double.NaN;
        JSONObject gold = markets.optJSONObject("gold");
        if (gold != null && gold.has("price") && !gold.isNull("price")) {
            double v = gold.optDouble("price", Double.NaN);
            if (!Double.isNaN(v) && v > 0) return v;
        }
        JSONObject quotes = markets.optJSONObject("quotes");
        JSONObject xau = quotes == null ? null : quotes.optJSONObject("xauusd");
        if (xau != null && xau.has("price") && !xau.isNull("price")) {
            return xau.optDouble("price", Double.NaN);
        }
        return Double.NaN;
    }

    private static String px(double v) {
        return String.format(Locale.US, "%.1f", v);
    }

    private static String printVal(double v, String unit) {
        String n = Math.abs(v) >= 20 ? String.format(Locale.US, "%.0f", v) : String.format(Locale.US, "%.1f", v);
        if (unit == null || unit.isEmpty() || "none".equalsIgnoreCase(unit) || "index".equalsIgnoreCase(unit)) {
            return n;
        }
        if ("%".equals(unit) || "pp".equalsIgnoreCase(unit) || "k".equalsIgnoreCase(unit) || "K".equals(unit)) {
            return n + unit;
        }
        return n;
    }

    private static String eta(double hours) {
        if (hours < 0) return "printed";
        if (hours < 1) return Math.max(1, Math.round(hours * 60)) + "m";
        if (hours < 24) return String.format(Locale.US, "%.1fh", hours);
        return String.format(Locale.US, "%.0fd", hours / 24.0);
    }
}
