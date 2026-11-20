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
import java.net.URL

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
        private const val START_SCRIPT = "/data/data/com.termux/files/home/start_cbts.sh"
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
            statusText.text = "Starting CBTS server\u2026"
            retryButton.visibility = View.GONE
        }

        Thread {
            var ok = pingHealth()
            if (!ok) {
                startTermuxServer()
                val deadline = System.currentTimeMillis() + 25_000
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
                    statusText.text = "Server did not start. Open Termux once, make sure " +
                        "allow-external-apps = true is set, and allow the Termux permission for CBTS, " +
                        "then tap Retry."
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

    private fun startTermuxServer() {
        try {
            val i = Intent("com.termux.RUN_COMMAND").apply {
                setClassName(TERMUX_PKG, "com.termux.app.RunCommandService")
                putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf(START_SCRIPT))
                putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
                putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            }
            startService(i)
        } catch (_: Exception) {
            // Overlay will keep showing failure + Retry hint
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

    override fun onResume() {
        super.onResume()
        if (pageShown) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            Thread {
                if (!pingHealth()) startTermuxServer()
            }.start()
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    override fun onPause() {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        super.onPause()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else moveTaskToBack(true)
    }

    override fun onDestroy() {
        try { webView.destroy() } catch (_: Exception) {}
        super.onDestroy()
    }
}