package app.voidbrowser.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

final class Account {
    static final String BASE = "https://bened.pl/Void-Browser/";
    private static final String KEY = "void-account-aes";
    private final SharedPreferences storage;
    private volatile String token;

    Account(Context context) {
        storage = context.getSharedPreferences("void-account", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey) store.getKey(KEY, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private void save(String value) {
        token = value;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            storage.edit().putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                .putString("token", Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP)).apply();
        } catch (Exception error) { storage.edit().clear().apply(); }
    }

    String token() {
        if (token != null) return token;
        String iv = storage.getString("iv", "");
        String value = storage.getString("token", "");
        if (iv.isEmpty() || value.isEmpty()) return null;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            String decoded = new String(cipher.doFinal(Base64.decode(value, Base64.NO_WRAP)), StandardCharsets.UTF_8);
            if (decoded.matches("[a-f0-9]{64}")) token = decoded;
            return token;
        } catch (Exception error) { clear(); return null; }
    }

    void clear() { token = null; storage.edit().clear().apply(); }

    JSONObject auth(String action, String username, String password) throws Exception {
        JSONObject result = request(action, new JSONObject().put("username", username).put("password", password));
        String value = result.optString("token");
        if (value.matches("[a-f0-9]{64}")) save(value);
        return result;
    }

    JSONObject request(String action, JSONObject body) throws Exception {
        HttpsURLConnection connection = connect(BASE + "account-api.php?platform=android&action=" + action);
        try {
            String current = token();
            if (current != null) connection.setRequestProperty("Authorization", "Bearer " + current);
            if (body != null) {
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            }
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) throw new IllegalStateException("Redirect");
            if (status == 401 && (action.equals("me") || action.startsWith("tabs-"))) clear();
            try (InputStream input = status < 400 ? connection.getInputStream() : connection.getErrorStream()) {
                return new JSONObject(read(input, 48_000));
            }
        } finally { connection.disconnect(); }
    }

    static HttpsURLConnection connect(String address) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(address).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(15000);
        return connection;
    }

    static String read(InputStream input, int limit) throws Exception {
        if (input == null) throw new IllegalStateException("Empty response");
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[4096];
        int length;
        while ((length = input.read(chunk)) != -1) {
            if (buffer.size() + length > limit) throw new IllegalStateException("Response limit");
            buffer.write(chunk, 0, length);
        }
        return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
    }
}
