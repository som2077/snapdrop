package com.social_downloader.app

import android.content.ClipboardManager
import android.content.Context
import android.media.MediaExtractor
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** Android-only local media transfer. Partial files stay in app-private storage. */
class LocalMediaModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "LocalMedia"
  private val executor = Executors.newSingleThreadExecutor()
  private val cancelled = AtomicBoolean(false)
  private val connections = java.util.concurrent.CopyOnWriteArrayList<HttpURLConnection>()
  private val busy = AtomicBoolean(false)

  @ReactMethod fun addListener(eventName: String) {}
  @ReactMethod fun removeListeners(count: Double) {}

  @ReactMethod fun clipboardTimestamp(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        promise.resolve(null)
        return
      }
      val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      val timestamp = clipboard.primaryClipDescription?.timestamp ?: 0L
      promise.resolve(if (timestamp > 0L) timestamp.toDouble() else null)
    } catch (_: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod fun cancel() {
    cancelled.set(true)
    connections.forEach { it.disconnect() }
  }

  private fun checkCancelled() {
    if (cancelled.get()) throw java.io.IOException("DOWNLOAD_CANCELLED")
  }

  private fun localFile(uri: String): File {
    val file = File(requireNotNull(Uri.parse(uri).path)).canonicalFile
    val root = context.filesDir.canonicalFile
    require(file.path.startsWith(root.path + File.separator)) { "Invalid output path" }
    return file
  }

  private fun connect(raw: String, headers: Map<String, String>, range: String? = null, validator: String? = null): HttpURLConnection {
    var url = URL(raw)
    var safeHeaders = headers
    repeat(6) {
      checkCancelled()
      require(url.protocol == "https" || url.protocol == "http") { "Unsupported URL" }
      val addresses = InetAddress.getAllByName(url.host)
      require(addresses.isNotEmpty() && addresses.none { it.isAnyLocalAddress || it.isLoopbackAddress || it.isLinkLocalAddress || it.isSiteLocalAddress || it.isMulticastAddress }) { "Private address blocked" }
      val conn = url.openConnection() as HttpURLConnection
      conn.instanceFollowRedirects = false
      conn.connectTimeout = 20000
      conn.readTimeout = 30000
      conn.setRequestProperty("Accept-Encoding", "identity")
      safeHeaders.forEach { (k,v) -> if (!k.equals("Range", true) && !k.equals("Accept-Encoding", true) && !k.equals("Host", true)) conn.setRequestProperty(k,v) }
      if (range != null) conn.setRequestProperty("Range", range)
      if (validator != null) conn.setRequestProperty("If-Range", validator)
      connections.add(conn)
      val status = try { conn.responseCode } catch (e: Exception) { connections.remove(conn); conn.disconnect(); throw e }
      if (status in 300..399) {
        val next = conn.getHeaderField("Location") ?: throw java.io.IOException("Missing redirect")
        val redirected = URL(url, next)
        val oldPort = if (url.port >= 0) url.port else url.defaultPort
        val newPort = if (redirected.port >= 0) redirected.port else redirected.defaultPort
        val sameOrigin = url.protocol.equals(redirected.protocol, true) &&
          url.host.equals(redirected.host, true) && oldPort == newPort
        if (!sameOrigin) {
          safeHeaders = safeHeaders.filterKeys { !it.equals("Authorization", true) && !it.equals("Cookie", true) }
        }
        connections.remove(conn); conn.disconnect()
        url = redirected
      } else return conn
    }
    throw java.io.IOException("Too many redirects")
  }

  private fun release(c: HttpURLConnection) { connections.remove(c); c.disconnect() }

  private var lastProgressTime = 0L
  private var lastProgressUri = ""
  @Synchronized private fun progress(uri: String, written: Long, total: Long) {
    val now = android.os.SystemClock.elapsedRealtime()
    if (uri == lastProgressUri && now - lastProgressTime < 200 && (total <= 0 || written < total)) return
    lastProgressUri = uri
    lastProgressTime = now
    val map = Arguments.createMap()
    map.putString("uri", uri)
    map.putDouble("written", written.toDouble())
    map.putDouble("total", total.toDouble())
    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("LocalMediaProgress", map)
  }

  @ReactMethod fun download(url: String, uri: String, inputHeaders: ReadableMap, promise: Promise) {
    if (!busy.compareAndSet(false, true)) { promise.reject("BUSY", "A download is already running"); return }
    val headers = mutableMapOf<String,String>()
    val it = inputHeaders.keySetIterator()
    while (it.hasNextKey()) { val key = it.nextKey(); if (inputHeaders.getType(key) == ReadableType.String) inputHeaders.getString(key)?.let { value -> headers[key] = value } }
    cancelled.set(false)
    executor.execute {
      try {
        val file = localFile(uri)
        file.parentFile?.mkdirs()
        transfer(url, uri, file, headers)
      } catch (e: Exception) {
        connections.forEach { it.disconnect() }; connections.clear(); busy.set(false)
        promise.reject(if (cancelled.get()) "CANCELLED" else "DOWNLOAD_FAILED", if (cancelled.get()) "DOWNLOAD_CANCELLED" else e.message, e)
        return@execute
      }
      connections.forEach { it.disconnect() }; connections.clear(); busy.set(false)
      promise.resolve(uri)
    }
  }

  private fun transfer(url: String, uri: String, file: File, headers: Map<String,String>) {
    val probe = connect(url, headers, "bytes=0-0")
    val range = probe.getHeaderField("Content-Range")?.let { Regex("bytes 0-0/(\\d+)", RegexOption.IGNORE_CASE).matchEntire(it) }
    val total = range?.groupValues?.get(1)?.toLongOrNull() ?: -1L
    val validator = probe.getHeaderField("ETag")?.takeUnless { it.startsWith("W/") }
    val canRange = probe.responseCode == 206 && total >= 1024 * 1024 && validator != null
    release(probe)
    val limit = 2L * 1024 * 1024 * 1024
    require(total <= limit) { "File exceeds 2 GB" }
    val parts = 4
    val meta = File(file.path + ".parts")
    val identity = MessageDigest.getInstance("SHA-256").digest((url + headers.toSortedMap().toString() + validator + total).toByteArray()).joinToString("") { "%02x".format(it) }
    fun part(i: Int) = File(file.path + ".part" + i)
    fun clean() { meta.delete(); for (i in 0 until parts) part(i).delete() }
    if (canRange) {
      if (!meta.exists() || meta.readText() != identity) { clean(); meta.writeText(identity) }
      val count = AtomicLong(0)
      val pool = Executors.newFixedThreadPool(parts)
      try {
        val jobs = (0 until parts).map { i -> pool.submit {
          val start = total * i / parts
          val end = total * (i + 1) / parts - 1
          val dest = part(i)
          val expected = end - start + 1
          if (dest.length() > expected) dest.delete()
          var offset = if (dest.exists()) dest.length() else 0L
          count.addAndGet(offset)
          if (offset < expected) {
            val conn = connect(url, headers, "bytes=${start + offset}-$end", validator)
            try {
              require(conn.responseCode == 206 && conn.getHeaderField("Content-Range") == "bytes ${start + offset}-$end/$total" && conn.getHeaderField("ETag") == validator) { "Range response changed" }
              RandomAccessFile(dest, "rw").use { out ->
                out.seek(offset)
                conn.inputStream.use { input ->
                  val buf = ByteArray(64 * 1024)
                  while (offset < expected) {
                    checkCancelled()
                    val n = input.read(buf, 0, minOf(buf.size.toLong(), expected-offset).toInt())
                    if (n < 0) throw java.io.EOFException()
                    out.write(buf,0,n); offset += n; count.addAndGet(n.toLong())
                    progress(uri, count.get(), total)
                  }
                }
              }
            } finally { release(conn) }
          }
        } }
        jobs.forEach { it.get() }
        checkCancelled()
        file.outputStream().use { out -> for (i in 0 until parts) part(i).inputStream().use { it.copyTo(out) } }
        require(file.length() == total) { "Incomplete file" }
        clean()
        return
      } catch (e: Exception) {
        // Stop sibling requests promptly and retain verified partial ranges.
        connections.forEach { it.disconnect() }
        throw e
      } finally { pool.shutdownNow(); while (!pool.isTerminated) Thread.sleep(10) }
    }
    clean()
    val conn = connect(url, headers)
    try {
      require(conn.responseCode in 200..299) { "HTTP ${conn.responseCode}" }
      val length = conn.contentLengthLong
      require(length <= limit) { "File exceeds 2 GB" }
      var written = 0L
      conn.inputStream.use { input -> file.outputStream().use { out ->
        val buf = ByteArray(64 * 1024)
        while (true) {
          checkCancelled()
          val n = input.read(buf); if (n < 0) break
          written += n; require(written <= limit) { "File exceeds 2 GB" }
          out.write(buf,0,n); progress(uri,written,length)
        }
      } }
      require(length < 0 || written == length) { "Incomplete file" }
    } finally { release(conn) }
  }

  /** Finite, unencrypted HLS with muxed audio/video or video-only segments.
   * Unsupported playlists fail explicitly so the caller can use its fallback.
   */
  @ReactMethod fun downloadHls(url: String, uri: String, inputHeaders: ReadableMap, promise: Promise) {
    if (!busy.compareAndSet(false, true)) { promise.reject("BUSY", "A download is already running"); return }
    val headers = mutableMapOf<String,String>()
    val keys = inputHeaders.keySetIterator()
    while (keys.hasNextKey()) { val key = keys.nextKey(); if (inputHeaders.getType(key) == ReadableType.String) inputHeaders.getString(key)?.let { headers[key] = it } }
    cancelled.set(false)
    executor.execute {
      var work: File? = null
      try {
        val output = localFile(uri)
        work = File(context.cacheDir, "hls_" + java.util.UUID.randomUUID().toString()).apply { mkdirs() }
        fun readUrl(address: String, max: Int): ByteArray {
          val origin = URL(url)
          val target = URL(address)
          val requestHeaders = if (target.protocol == origin.protocol && target.host == origin.host && target.port == origin.port) headers
            else headers.filterKeys { !it.equals("Authorization", true) && !it.equals("Cookie", true) }
          val conn = connect(address, requestHeaders)
          try {
            require(conn.responseCode in 200..299) { "HTTP ${conn.responseCode}" }
            return conn.inputStream.use { input ->
              val bytes = java.io.ByteArrayOutputStream()
              val buf = ByteArray(64 * 1024)
              while (true) {
                checkCancelled()
                val n = input.read(buf); if (n < 0) break
                require(bytes.size().toLong() + n <= max) { "HLS item too large" }
                bytes.write(buf, 0, n)
              }
              bytes.toByteArray()
            }
          } finally { release(conn) }
        }
        var playlistUrl = URL(url)
        var lines = emptyList<String>()
        for (depth in 0 until 4) {
          lines = readUrl(playlistUrl.toString(), 2 * 1024 * 1024).toString(Charsets.UTF_8).lines().map { it.trim() }.filter { it.isNotEmpty() }
          require(lines.firstOrNull() == "#EXTM3U") { "Invalid HLS playlist" }
          val variants = lines.indices.filter { lines[it].startsWith("#EXT-X-STREAM-INF:") }
          if (variants.isEmpty()) break
          require(depth < 3 && lines.none { it.startsWith("#EXT-X-MEDIA:") && it.contains("TYPE=AUDIO") && it.contains("URI=") }) { "Separate HLS audio unsupported" }
          val selected = variants.maxByOrNull { idx ->
            Regex("(?:^|,)BANDWIDTH=(\\d+)").find(lines[idx].substringAfter(":"))?.groupValues?.get(1)?.toLongOrNull() ?: 0L
          } ?: error("No variant")
          require(selected + 1 < lines.size && !lines[selected+1].startsWith("#")) { "Invalid variant" }
          playlistUrl = URL(playlistUrl, lines[selected+1])
        }
        require(lines.contains("#EXT-X-ENDLIST") && lines.none { it.startsWith("#EXT-X-BYTERANGE") || it.startsWith("#EXT-X-DISCONTINUITY") }) { "Live or ranged HLS unsupported" }
        require(lines.none { it.startsWith("#EXT-X-KEY:") && !it.contains("METHOD=NONE") }) { "Encrypted HLS unsupported" }
        val mapLine = lines.firstOrNull { it.startsWith("#EXT-X-MAP:") }
        require(mapLine == null || !mapLine.contains("BYTERANGE")) { "Ranged HLS init unsupported" }
        val init = mapLine?.let { Regex("URI=\"([^\"]+)\"").find(it)?.groupValues?.get(1) }
          ?.let { readUrl(URL(playlistUrl, it).toString(), 8 * 1024 * 1024) }
        val segments = mutableListOf<Pair<String,Long>>()
        var duration = 0L
        for (line in lines) {
          if (line.startsWith("#EXTINF:")) duration = ((line.substringAfter(":").substringBefore(",").toDoubleOrNull() ?: 0.0) * 1_000_000).toLong()
          else if (!line.startsWith("#")) { require(duration > 0) { "Missing segment duration" }; segments.add(URL(playlistUrl,line).toString() to duration); duration = 0 }
        }
        require(segments.isNotEmpty() && segments.size <= 10000) { "Invalid segment count" }
        var muxer: MediaMuxer? = null
        val trackMap = mutableMapOf<String,Int>()
        var timeline = 0L
        var bytes = 0L
        try {
          for ((index, segment) in segments.withIndex()) {
            checkCancelled()
            val file = File(work, "segment")
            // Keep each in-memory segment bounded. Unsupported larger segments
            // fail into the existing proxy fallback instead of risking device OOM.
            val data = readUrl(segment.first, 16 * 1024 * 1024)
            bytes += data.size
            require(bytes <= 2L * 1024 * 1024 * 1024) { "File exceeds 2 GB" }
            file.outputStream().use { it.write(init ?: byteArrayOf()); it.write(data) }
            val ex = MediaExtractor()
            try {
              ex.setDataSource(file.path)
              if (muxer == null) {
                val out = MediaMuxer(output.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
                muxer = out
                for (i in 0 until ex.trackCount) {
                  val f = ex.getTrackFormat(i)
                  val mime = f.getString("mime") ?: continue
                  if (mime.startsWith("video/") || mime.startsWith("audio/")) trackMap[mime] = out.addTrack(f)
                }
                require(trackMap.isNotEmpty()) { "No media tracks" }
                out.start()
              }
              val out = requireNotNull(muxer)
              val buf = java.nio.ByteBuffer.allocate(8 * 1024 * 1024)
              val info = android.media.MediaCodec.BufferInfo()
              for (i in 0 until ex.trackCount) {
                val mime = ex.getTrackFormat(i).getString("mime") ?: continue
                val track = trackMap[mime] ?: continue
                ex.selectTrack(i)
                ex.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                var firstTime = -1L
                while (true) {
                  checkCancelled()
                  buf.clear()
                  val size = ex.readSampleData(buf, 0)
                  if (size < 0) break
                  require(ex.sampleFlags and MediaExtractor.SAMPLE_FLAG_ENCRYPTED == 0) { "Encrypted samples unsupported" }
                  val time = ex.sampleTime
                  if (firstTime < 0) firstTime = time
                  info.set(0, size, timeline + (time - firstTime), ex.sampleFlags)
                  out.writeSampleData(track, buf, info)
                  if (!ex.advance()) break
                }
                ex.unselectTrack(i)
              }
            } finally { ex.release(); file.delete() }
            timeline += segment.second
            progress(uri, (index + 1).toLong(), segments.size.toLong())
          }
          muxer?.stop()
        } finally { muxer?.release() }
        busy.set(false)
        promise.resolve(uri)
      } catch (e: Exception) {
        runCatching { localFile(uri).delete() }
        busy.set(false)
        promise.reject(if (cancelled.get()) "CANCELLED" else "HLS_FAILED", if (cancelled.get()) "DOWNLOAD_CANCELLED" else e.message, e)
      } finally {
        work?.deleteRecursively()
        connections.forEach { it.disconnect() }; connections.clear()
      }
    }
  }

  @ReactMethod fun mux(videoUri: String, audioUri: String, outputUri: String, promise: Promise) {
    executor.execute {
      val video = MediaExtractor()
      val audio = MediaExtractor()
      var muxer: MediaMuxer? = null
      try {
        video.setDataSource(localFile(videoUri).path)
        audio.setDataSource(localFile(audioUri).path)
        val out = MediaMuxer(localFile(outputUri).path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        muxer = out
        fun select(ex: MediaExtractor, prefix: String): Int {
          for (i in 0 until ex.trackCount) {
            val format = ex.getTrackFormat(i)
            if (format.getString("mime")?.startsWith(prefix) == true) {
              ex.selectTrack(i); return out.addTrack(format)
            }
          }
          throw IllegalArgumentException("Missing $prefix track")
        }
        val v = select(video, "video/")
        val a = select(audio, "audio/")
        out.start()
        fun copy(ex: MediaExtractor, track: Int) {
          val buf = java.nio.ByteBuffer.allocate(8 * 1024 * 1024)
          val info = android.media.MediaCodec.BufferInfo()
          while (true) {
            checkCancelled()
            buf.clear()
            val size = ex.readSampleData(buf,0)
            if (size < 0) break
            info.set(0,size,ex.sampleTime,ex.sampleFlags)
            out.writeSampleData(track,buf,info)
            ex.advance()
          }
        }
        copy(video,v); copy(audio,a)
        out.stop(); out.release(); muxer = null
        promise.resolve(outputUri)
      } catch (e: Exception) {
        runCatching { localFile(outputUri).delete() }
        promise.reject("MUX_FAILED", e.message, e)
      } finally { video.release(); audio.release(); muxer?.release() }
    }
  }
}
