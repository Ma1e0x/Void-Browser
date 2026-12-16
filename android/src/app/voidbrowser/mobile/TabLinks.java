package app.voidbrowser.mobile;

import java.net.URI;
import java.util.Locale;

final class TabLinks {
    static URI web(String value) {
        if (value == null || value.isEmpty()) return null;
        try {
            URI uri = URI.create(value);
            String scheme = uri.getScheme();
            if (uri.getHost() == null || uri.getRawUserInfo() != null ||
                !("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))) return null;
            return uri;
        } catch (IllegalArgumentException error) { return null; }
    }

    static String videoId(URI url) {
        if (url == null) return "";
        String host = url.getHost().toLowerCase(Locale.ROOT);
        String path = url.getPath();
        String id = "";
        if (host.equals("youtu.be")) {
            if (path.matches("/[A-Za-z0-9_-]{11}/?")) id = path.substring(1, 12);
        } else if (host.equals("youtube.com") || host.equals("www.youtube.com") || host.equals("m.youtube.com")) {
            if (path.equals("/watch") && url.getRawQuery() != null) {
                for (String part : url.getRawQuery().split("&")) if (part.startsWith("v=")) { id = part.substring(2); break; }
            } else if (path.matches("/(shorts|live)/[A-Za-z0-9_-]{11}/?")) id = path.split("/")[2];
        }
        return id.matches("[A-Za-z0-9_-]{11}") ? id : "";
    }

    static String resume(String address, int second) {
        String id = videoId(web(address));
        return id.isEmpty() || second < 0 || second > 604800 ? address : "https://www.youtube.com/watch?v=" + id + "&t=" + second + "s";
    }
}
