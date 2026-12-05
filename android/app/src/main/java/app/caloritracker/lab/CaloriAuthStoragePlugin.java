package app.caloritracker.lab;

import android.util.AtomicFile;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Iterator;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "CaloriAuthStorage")
public class CaloriAuthStoragePlugin extends Plugin {
    private static final Pattern NAMESPACE = Pattern.compile("sb-[a-zA-Z0-9_:\\[\\]\\-]{1,64}-auth-token");
    private static final Pattern SUFFIX = Pattern.compile("-(?:user|code-verifier|flows-code-verifier|flow-[A-Za-z0-9_-]{8,64}-code-verifier)");
    private static final String FAILURE = "Could not access Android authentication storage";

    // AtomicFile requires serialized callers, including access during migration.
    @PluginMethod
    public synchronized void initialize(PluginCall call) {
        try {
            String namespace = namespace(call);
            AtomicFile file = store(namespace);
            if (read(file) == null) {
                JSObject legacy = call.getObject("legacy", new JSObject());
                Iterator<String> keys = legacy.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    if (!validKey(namespace, key) || !(legacy.opt(key) instanceof String)) {
                        throw new IllegalArgumentException();
                    }
                }
                write(file, legacy);
            }
            call.resolve();
        } catch (IOException | JSONException | IllegalArgumentException error) {
            call.reject(FAILURE);
        }
    }

    @PluginMethod
    public synchronized void get(PluginCall call) {
        try {
            String namespace = namespace(call);
            String key = key(call, namespace);
            JSONObject state = readInitialized(store(namespace));
            JSObject result = new JSObject();
            if (state.has(key)) result.put("value", state.getString(key));
            call.resolve(result);
        } catch (IOException | JSONException | IllegalArgumentException error) {
            call.reject(FAILURE);
        }
    }

    @PluginMethod
    public synchronized void set(PluginCall call) {
        try {
            String namespace = namespace(call);
            String key = key(call, namespace);
            String value = call.getString("value");
            if (value == null) throw new IllegalArgumentException();
            AtomicFile file = store(namespace);
            JSONObject state = readInitialized(file);
            state.put(key, value);
            write(file, state);
            call.resolve();
        } catch (IOException | JSONException | IllegalArgumentException error) {
            call.reject(FAILURE);
        }
    }

    @PluginMethod
    public synchronized void remove(PluginCall call) {
        try {
            String namespace = namespace(call);
            String key = key(call, namespace);
            AtomicFile file = store(namespace);
            JSONObject state = readInitialized(file);
            if (state.remove(key) != null) write(file, state);
            call.resolve();
        } catch (IOException | JSONException | IllegalArgumentException error) {
            call.reject(FAILURE);
        }
    }

    private static String namespace(PluginCall call) {
        String namespace = call.getString("namespace");
        if (namespace == null || !NAMESPACE.matcher(namespace).matches()) throw new IllegalArgumentException();
        return namespace;
    }

    private static String key(PluginCall call, String namespace) {
        String key = call.getString("key");
        if (!validKey(namespace, key)) throw new IllegalArgumentException();
        return key;
    }

    private static boolean validKey(String namespace, String key) {
        return key != null && key.startsWith(namespace) &&
            (key.equals(namespace) || SUFFIX.matcher(key.substring(namespace.length())).matches());
    }

    private AtomicFile store(String namespace) {
        String name = Base64.encodeToString(namespace.getBytes(StandardCharsets.UTF_8),
            Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "calori-auth-" + name + ".json"));
    }

    private static JSONObject read(AtomicFile file) throws IOException, JSONException {
        try {
            return new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8));
        } catch (FileNotFoundException error) {
            if (file.getBaseFile().exists()) throw error;
            return null;
        }
    }

    private static JSONObject readInitialized(AtomicFile file) throws IOException, JSONException {
        JSONObject state = read(file);
        if (state == null) throw new IOException();
        return state;
    }

    private static void write(AtomicFile file, JSONObject state) throws IOException {
        byte[] bytes = state.toString().getBytes(StandardCharsets.UTF_8);
        FileOutputStream stream = file.startWrite();
        try {
            stream.write(bytes);
            stream.getFD().sync();
        } catch (IOException error) {
            file.failWrite(stream);
            throw error;
        }
        file.finishWrite(stream);
        if (!Arrays.equals(bytes, file.readFully())) throw new IOException();
    }
}
