package com.tushar.cbt

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var overlay: LinearLayout
    private lateinit var statusText: TextView
    private lateinit var retryButton: Button
    private val ui = Handler(Looper.getMainLooper())

    private var pageShown = false
    private var bootInProgress = false
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private val REQ_FILE = 1001
    private val REQ_RUN_CMD_PERM = 1002

    companion object {
        private const val HEALTH_URL = "http://127.0.0.1:8080/api/health"
        private const val APP_URL = "http://127.0.0.1:8080/"
        private const val TERMUX_PKG = "com.termux"
        private const val RUN_CMD_PERM = "com.termux.permission.RUN_COMMAND"
        private const val TERMUX_BASH = "/data/data/com.termux/files/usr/bin/bash"
        private const val TERMUX_HOME = "/data/data/com.termux/files/home"
        // Start script APK ke assets me bundled hai (assets/start_cbts.sh) -- Termux me file ki zarurat nahi.
        private const val START_ASSET = "start_cbts.sh"
        // Backend code bhi APK ke assets/backend me bundled hai. Termux ko wo is local
        // (sirf 127.0.0.1) code-server se zip ke roop me milta hai -- manual copy nahi.
        private const val BACKEND_ASSET_DIR = "backend"
        private const val BUNDLE_PORT = 8765
        private const val BUNDLE_SERVER_LIFETIME_MS = 180_000L
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)

        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowContentAccess = false
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.settings.setSupportZoom(false)
        webView.settings.builtInZoomControls = false
        webView.visibility = View.INVISIBLE
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)

        webView.addJavascriptInterface(Bridge(), "Android")

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!pageShown) {
                    pageShown = true
                    webView.visibility = View.VISIBLE
                    overlay.visibility = View.GONE
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                wv: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    val i = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                    startActivityForResult(Intent.createChooser(i, "Select file(s)"), REQ_FILE)
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        root.addView(webView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))

        overlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(0xFFFFFFFF.toInt())
            visibility = View.VISIBLE
        }
        val bar = ProgressBar(this).apply { isIndeterminate = true }
        overlay.addView(bar, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            bottomMargin = 40
        })
        statusText = TextView(this).apply {
            text = "Starting CBTS server\u2026"
            textSize = 16f
            setTextColor(0xFF222222.toInt())
            gravity = Gravity.CENTER
            setPadding(40, 0, 40, 0)
        }
        overlay.addView(statusText, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply {
            gravity = Gravity.CENTER_HORIZONTAL
        })
        retryButton = Button(this).apply {
            text = "Retry"
            visibility = View.GONE
            setOnClickListener { startBootFlow() }
        }
        overlay.addView(retryButton, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            topMargin = 30
        })
        root.addView(overlay, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))

        setContentView(root)

        if (Build.VERSION.SDK_INT >= 23 &&
            checkSelfPermission(RUN_CMD_PERM) != PackageManager.PERMISSION_GRANTED
        ) {
            try { requestPermissions(arrayOf(RUN_CMD_PERM), REQ_RUN_CMD_PERM) } catch (_: Exception) {}
        }

        startBootFlow()
    }

    inner class Bridge {
        @JavascriptInterface
        fun ensureServer() {
            startTermuxServer()
        }
    }

    private fun startBootFlow() {
        if (bootInProgress) return
        bootInProgress = true
        ui.post {
            pageShown = false
            webView.visibility = View.INVISIBLE
            overlay.visibility = View.VISIBLE
            statusText.text = "Starting CBTS server\u2026\n(pehli baar setup me 2-3 minute lag sakte hain)"
            retryButton.visibility = View.GONE
        }

        Thread {
            var ok = pingHealth()
            if (!ok) {
                startTermuxServer()
                val deadline = System.currentTimeMillis() + 240_000  // pehli baar python/flask install me time lagta hai
                while (System.currentTimeMillis() < deadline) {
                    Thread.sleep(500)
                    if (pingHealth()) { ok = true; break }
                }
            }
            bootInProgress = false
            if (ok) {
                ui.post { webView.loadUrl(APP_URL) }
            } else {
                ui.post {
                    statusText.text = startError ?: ("Server start nahi hua. Check karo:\n" +
                        "1) Termux install ho (F-Droid/GitHub version)\n" +
                        "2) ~/.termux/termux.properties me allow-external-apps=true ho (Termux restart ke baad)\n" +
                        "3) CBTS ko Termux ka 'Run commands' permission mila ho\n" +
                        "4) Termux ko Storage permission mili ho (personal data /sdcard/cbt/data me rehta hai)\n" +
                        "Log: ~/cbts_server.log\n\nPhir Retry dabao.")
                    retryButton.visibility = View.VISIBLE
                }
            }
        }.start()
    }

    private fun pingHealth(): Boolean {
        return try {
            val c = URL(HEALTH_URL).openConnection() as HttpURLConnection
            c.connectTimeout = 1000
            c.readTimeout = 1000
            c.requestMethod = "GET"
            val code = c.responseCode
            c.disconnect()
            code == 200
        } catch (_: Exception) { false }
    }

    private var startError: String? = null

    private fun readStartScript(): String? = try {
        assets.open(START_ASSET).bufferedReader().use { it.readText() }
    } catch (_: Exception) { null }

    private fun startTermuxServer() {
        startError = null
        val script = readStartScript()
        if (script == null) {
            startError = "App ke andar start script nahi mili (assets/$START_ASSET)."
            return
        }
        if (!startBundleServer()) {
            startError = "App ka code-server start nahi hua (port $BUNDLE_PORT busy?). Retry dabao."
            return
        }
        try {
            val i = Intent("com.termux.RUN_COMMAND").apply {
                setClassName(TERMUX_PKG, "com.termux.app.RunCommandService")
                putExtra("com.termux.RUN_COMMAND_PATH", TERMUX_BASH)
                // bash -c "<script>"  -> koi file Termux me honi zaruri nahi
                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-c", script, "start_cbts", BUNDLE_PORT.toString(), bundleVersion()))
                putExtra("com.termux.RUN_COMMAND_WORKDIR", TERMUX_HOME)
                putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            }
            if (startService(i) == null) {
                startError = "Termux nahi mila. Termux (F-Droid/GitHub version) install karo."
            }
        } catch (e: SecurityException) {
            startError = "Permission nahi mili. Termux me ~/.termux/termux.properties me " +
                "allow-external-apps=true likho, Termux restart karo, aur CBTS ko " +
                "'Run commands in Termux' permission do. Phir Retry."
        } catch (_: Exception) {
            // Overlay Retry hint dikhayega
        }
    }

    // ---- Bundled backend: assets/backend -> zip -> Termux (loopback only) ----
    private var bundleServer: ServerSocket? = null
    private val closeBundleServer = Runnable {
        try { bundleServer?.close() } catch (_: Exception) {}
        bundleServer = null
    }

    // APK install/update hone par badalta hai -> Termux wala code tabhi refresh hota hai.
    private fun bundleVersion(): String = try {
        packageManager.getPackageInfo(packageName, 0).lastUpdateTime.toString()
    } catch (_: Exception) { "0" }

    @Synchronized
    private fun startBundleServer(): Boolean {
        ui.removeCallbacks(closeBundleServer)
        ui.postDelayed(closeBundleServer, BUNDLE_SERVER_LIFETIME_MS)
        if (bundleServer?.isClosed == false) return true
        return try {
            val ss = ServerSocket()
            ss.reuseAddress = true
            ss.bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), BUNDLE_PORT))
            bundleServer = ss
            Thread {
                while (!ss.isClosed) {
                    val sock = try { ss.accept() } catch (_: Exception) { break }
                    Thread { serveBundle(sock) }.start()
                }
            }.start()
            true
        } catch (_: Exception) { false }
    }

    private fun serveBundle(sock: Socket) {
        try {
            sock.soTimeout = 10_000
            // Request line/headers padh ke ignore karo (sirf ek hi cheez serve hoti hai: /backend.zip)
            val rd = sock.getInputStream().bufferedReader()
            while (true) {
                val line = rd.readLine() ?: break
                if (line.isEmpty()) break
            }
            val out = sock.getOutputStream()
            out.write(("HTTP/1.1 200 OK\r\nContent-Type: application/zip\r\n" +
                "Connection: close\r\n\r\n").toByteArray())
            val zip = ZipOutputStream(out)
            addAssetsToZip(zip, BACKEND_ASSET_DIR, "")
            zip.finish()
            out.flush()
        } catch (_: Exception) {
            // Adhoora zip Termux side pe fail hoga aur script purana code use karegi
        } finally {
            try { sock.close() } catch (_: Exception) {}
        }
    }

    private fun addAssetsToZip(zip: ZipOutputStream, path: String, rel: String) {
        val children = assets.list(path) ?: return
        if (children.isEmpty()) {
            zip.putNextEntry(ZipEntry(rel))
            assets.open(path).use { it.copyTo(zip) }
            zip.closeEntry()
        } else {
            for (n in children) {
                addAssetsToZip(zip, "$path/$n", if (rel.isEmpty()) n else "$rel/$n")
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_FILE) {
            val cb = fileCallback
            fileCallback = null
            if (cb == null) return
            if (resultCode != RESULT_OK || data == null) { cb.onReceiveValue(null); return }
            try {
                val uris = mutableListOf<Uri>()
                val clip = data.clipData
                if (clip != null) {
                    for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
                } else {
                    data.data?.let { uris.add(it) }
                }
                cb.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
            } catch (_: Exception) {
                cb.onReceiveValue(null)
            }
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    // ---- Heartbeat: app foreground me hai to server ko zinda rakho ----
    // Har 20s me /api/health ping -> server ka idle timer (60s) reset hota rehta hai.
    // Server gir gaya ho to (page dikh raha ho tab) wapas chala deta hai.
    // App foreground se hatate hi pings band -> 60s baad server khud exit.
    private val HEARTBEAT_MS = 20_000L
    private var heartbeatOn = false
    private val heartbeat = object : Runnable {
        override fun run() {
            if (!heartbeatOn) return
            Thread {
                if (!pingHealth() && pageShown && !bootInProgress) startTermuxServer()
            }.start()
            ui.postDelayed(this, HEARTBEAT_MS)
        }
    }

    override fun onResume() {
        super.onResume()
        if (pageShown) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        heartbeatOn = true
        ui.removeCallbacks(heartbeat)
        ui.post(heartbeat)
    }

    override fun onPause() {
        heartbeatOn = false
        ui.removeCallbacks(heartbeat)
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        super.onPause()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else moveTaskToBack(true)
    }

    override fun onDestroy() {
        closeBundleServer.run()
        try { webView.destroy() } catch (_: Exception) {}
        super.onDestroy()
    }
}