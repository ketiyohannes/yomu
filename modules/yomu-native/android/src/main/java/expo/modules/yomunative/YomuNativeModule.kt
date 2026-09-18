package expo.modules.yomunative

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import com.github.junrar.Archive
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.Locale
import java.util.zip.ZipInputStream

class YomuNativeModule : Module() {
  private val imageExtensions = setOf("jpg", "jpeg", "png", "webp", "gif", "avif")
  private val maxEntries = 4000
  private val maxExtractedBytes = 2L * 1024L * 1024L * 1024L

  override fun definition() = ModuleDefinition {
    Name("YomuNative")

    AsyncFunction("enqueueDownload") { url: String, fileName: String, wifiOnly: Boolean ->
      val context = requireContext()
      val directory = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
        ?: throw IllegalStateException("App download directory is unavailable")
      directory.mkdirs()
      val destination = File(directory, safeFileName(fileName))
      val request = DownloadManager.Request(Uri.parse(url))
        .setTitle(fileName)
        .setDescription("Downloading for Yomu")
        .addRequestHeader("User-Agent", "Yomu/0.1 (Android comic reader)")
        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        .setDestinationUri(Uri.fromFile(destination))
        .setAllowedOverMetered(!wifiOnly)
        .setAllowedOverRoaming(false)
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val id = manager.enqueue(request)
      mapOf("id" to id.toString(), "destinationUri" to Uri.fromFile(destination).toString())
    }

    AsyncFunction("queryDownload") { rawId: String ->
      val context = requireContext()
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      manager.query(DownloadManager.Query().setFilterById(rawId.toLong())).use { cursor ->
        if (!cursor.moveToFirst()) return@use mapOf(
          "id" to rawId, "state" to "cancelled", "bytesDownloaded" to 0L
        )
        val status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
        val downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
        val total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
        val localUri = cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI))
        val reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
        val state = when (status) {
          DownloadManager.STATUS_SUCCESSFUL -> "completed"
          DownloadManager.STATUS_FAILED -> "failed"
          DownloadManager.STATUS_RUNNING -> "running"
          else -> "queued"
        }
        buildMap<String, Any?> {
          put("id", rawId)
          put("state", state)
          put("bytesDownloaded", downloaded)
          if (total >= 0) put("totalBytes", total)
          if (localUri != null) put("destinationUri", localUri)
          if (state == "failed") put("error", "Android DownloadManager error $reason")
        }
      }
    }

    AsyncFunction("cancelDownload") { rawId: String ->
      val manager = requireContext().getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      manager.remove(rawId.toLong())
    }

    AsyncFunction("inspectArchive") { archiveUri: String ->
      val file = localFileFor(Uri.parse(archiveUri))
      val format = archiveFormat(file)
      val count = when (format) {
        "cbz" -> countZipImages(file)
        "cbr" -> countRarImages(file)
        else -> 0
      }
      mapOf("pageCount" to count, "format" to format, "valid" to (count > 0))
    }

    AsyncFunction("prepareArchive") { archiveUri: String, itemId: String ->
      val archive = localFileFor(Uri.parse(archiveUri))
      val destination = File(requireContext().cacheDir, "yomu-pages/${safeFileName(itemId)}")
      if (destination.exists()) destination.deleteRecursively()
      destination.mkdirs()
      val pages = when (archiveFormat(archive)) {
        "cbz" -> extractZip(archive, destination)
        "cbr" -> extractRar(archive, destination)
        else -> throw IllegalArgumentException("Yomu supports CBZ/ZIP and CBR/RAR files")
      }
      naturalSort(pages).map { Uri.fromFile(it).toString() }
    }

    AsyncFunction("clearArchiveCache") { itemId: String ->
      File(requireContext().cacheDir, "yomu-pages/${safeFileName(itemId)}").deleteRecursively()
    }
  }

  private fun requireContext(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is unavailable")

  private fun safeFileName(value: String): String = value.replace(Regex("[^A-Za-z0-9._-]"), "-").take(140)

  private fun localFileFor(uri: Uri): File {
    if (uri.scheme == "file" || uri.scheme == null) return File(uri.path ?: uri.toString())
    val temp = File.createTempFile("yomu-import-", ".archive", requireContext().cacheDir)
    requireContext().contentResolver.openInputStream(uri).use { input ->
      requireNotNull(input) { "Could not open archive" }
      FileOutputStream(temp).use { output -> input.copyTo(output) }
    }
    return temp
  }

  private fun archiveFormat(file: File): String {
    FileInputStream(file).use { input ->
      val signature = ByteArray(8)
      input.read(signature)
      if (signature[0] == 'P'.code.toByte() && signature[1] == 'K'.code.toByte()) return "cbz"
      if (signature.take(4).toByteArray().contentEquals(byteArrayOf(0x52, 0x61, 0x72, 0x21))) return "cbr"
    }
    val ext = file.extension.lowercase(Locale.US)
    return if (ext == "zip" || ext == "cbz") "cbz" else if (ext == "rar" || ext == "cbr") "cbr" else "unknown"
  }

  private fun isImage(name: String): Boolean = imageExtensions.contains(name.substringAfterLast('.', "").lowercase(Locale.US))

  private fun countZipImages(file: File): Int {
    var count = 0
    ZipInputStream(FileInputStream(file)).use { zip ->
      while (true) {
        val entry = zip.nextEntry ?: break
        if (!entry.isDirectory && isImage(entry.name)) count++
        if (count > maxEntries) throw IllegalArgumentException("Archive contains too many pages")
      }
    }
    return count
  }

  private fun countRarImages(file: File): Int = Archive(file).use { archive ->
    archive.fileHeaders.count { !it.isDirectory && isImage(it.fileNameString) }.also {
      if (it > maxEntries) throw IllegalArgumentException("Archive contains too many pages")
    }
  }

  private fun safeOutput(destination: File, entryName: String): File {
    val output = File(destination, entryName).canonicalFile
    if (!output.path.startsWith(destination.canonicalPath + File.separator)) {
      throw IllegalArgumentException("Archive contains an unsafe path")
    }
    return output
  }

  private fun extractZip(file: File, destination: File): List<File> {
    val pages = mutableListOf<File>()
    var total = 0L
    ZipInputStream(FileInputStream(file)).use { zip ->
      while (true) {
        val entry = zip.nextEntry ?: break
        if (entry.isDirectory || !isImage(entry.name)) continue
        if (pages.size >= maxEntries) throw IllegalArgumentException("Archive contains too many pages")
        val output = safeOutput(destination, entry.name)
        output.parentFile?.mkdirs()
        FileOutputStream(output).use { stream ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val read = zip.read(buffer)
            if (read <= 0) break
            total += read
            if (total > maxExtractedBytes) throw IllegalArgumentException("Archive is too large to extract safely")
            stream.write(buffer, 0, read)
          }
        }
        pages.add(output)
      }
    }
    return pages
  }

  private fun extractRar(file: File, destination: File): List<File> {
    val pages = mutableListOf<File>()
    var total = 0L
    Archive(file).use { archive ->
      for (header in archive.fileHeaders) {
        if (header.isDirectory || !isImage(header.fileNameString)) continue
        if (pages.size >= maxEntries) throw IllegalArgumentException("Archive contains too many pages")
        total += header.fullUnpackSize
        if (total > maxExtractedBytes) throw IllegalArgumentException("Archive is too large to extract safely")
        val output = safeOutput(destination, header.fileNameString)
        output.parentFile?.mkdirs()
        FileOutputStream(output).use { archive.extractFile(header, it) }
        pages.add(output)
      }
    }
    return pages
  }

  private fun naturalSort(files: List<File>): List<File> {
    val chunks = Regex("(\\d+|\\D+)")
    return files.sortedWith { left, right ->
      val a = chunks.findAll(left.name.lowercase(Locale.US)).map { it.value }.toList()
      val b = chunks.findAll(right.name.lowercase(Locale.US)).map { it.value }.toList()
      for (index in 0 until minOf(a.size, b.size)) {
        val ai = a[index]
        val bi = b[index]
        val result = if (ai.all(Char::isDigit) && bi.all(Char::isDigit)) {
          ai.toLong().compareTo(bi.toLong())
        } else ai.compareTo(bi)
        if (result != 0) return@sortedWith result
      }
      a.size.compareTo(b.size)
    }
  }
}
