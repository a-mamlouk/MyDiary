package com.anas.mydiary;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import android.app.Activity;
import java.io.FileInputStream;
import java.io.OutputStream;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Sends a recipe / backup file through Android's share sheet (Bluetooth, Nearby Share, WhatsApp, e-mail...).
 * The web side writes the file in chunks (so big files with pictures don't choke the bridge), then asks to share it.
 */
@CapacitorPlugin(name = "FileShare")
public class FileSharePlugin extends Plugin {

    private File fileFor(String filename) {
        File dir = new File(getContext().getCacheDir(), "shared"); // covered by <cache-path> in res/xml/file_paths.xml
        if (!dir.exists()) dir.mkdirs();
        // keep letters from any language (é, ü, Arabic...), digits, dots, spaces and dashes
        String safe = (filename == null ? "diary.json" : filename).replaceAll("[^\\p{L}\\p{M}\\p{N}._ -]", "_");
        return new File(dir, safe);
    }

    @PluginMethod
    public void writeChunk(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("No text");
            return;
        }
        boolean append = Boolean.TRUE.equals(call.getBoolean("append", false));
        try {
            File file = fileFor(call.getString("filename"));
            if (!append) { // starting a new file: drop what was shared before
                File[] old = file.getParentFile().listFiles();
                if (old != null) for (File f : old) f.delete();
            }
            try (FileOutputStream out = new FileOutputStream(file, append)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't write the file: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        try {
            File file = fileFor(call.getString("filename"));
            String title = call.getString("title", "Diary");
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("application/json");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, title);
            send.setClipData(ClipData.newRawUri(file.getName(), uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't open the share sheet: " + e.getMessage(), e);
        }
    }

    /** Lets the user pick where to keep the file (Downloads, Drive, SD card...) with Android's "save as" screen. */
    @PluginMethod
    public void save(PluginCall call) {
        try {
            File file = fileFor(call.getString("filename"));
            Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            create.addCategory(Intent.CATEGORY_OPENABLE);
            create.setType("application/json");
            create.putExtra(Intent.EXTRA_TITLE, file.getName());
            startActivityForResult(call, create, "saveResult");
        } catch (Exception e) {
            call.reject("Couldn't open the save screen: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void saveResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("cancelled");
            return;
        }
        try {
            File file = fileFor(call.getString("filename"));
            try (FileInputStream in = new FileInputStream(file);
                 OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
                if (out == null) throw new Exception("no output");
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't save the file: " + e.getMessage(), e);
        }
    }
}
