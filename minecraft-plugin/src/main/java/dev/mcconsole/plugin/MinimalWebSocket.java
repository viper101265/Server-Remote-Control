package dev.mcconsole.plugin;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import java.io.*;
import java.net.Socket;
import java.net.URI;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Base64;

/**
 * Minimal RFC 6455 WebSocket client — pure Java 8, no external deps.
 * Supports ws:// and wss://.
 */
class MinimalWebSocket {

    private final URI uri;
    private final ConsoleWebSocketClient handler;
    private Socket socket;
    private InputStream in;
    private OutputStream out;
    private volatile boolean open = false;
    private Thread readThread;

    MinimalWebSocket(URI uri, ConsoleWebSocketClient handler) {
        this.uri = uri;
        this.handler = handler;
    }

    void connect() throws Exception {
        String scheme = uri.getScheme();
        String host = uri.getHost();
        int port = uri.getPort();
        String path = uri.getPath().isEmpty() ? "/" : uri.getPath();
        if (uri.getQuery() != null) path += "?" + uri.getQuery();

        boolean tls = "wss".equalsIgnoreCase(scheme);
        if (port == -1) port = tls ? 443 : 80;

        if (tls) {
            // Trust all certs (needed for self-signed / Replit certs)
            TrustManager[] trustAll = new TrustManager[]{new X509TrustManager() {
                public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                public void checkClientTrusted(X509Certificate[] c, String a) {}
                public void checkServerTrusted(X509Certificate[] c, String a) {}
            }};
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, trustAll, new SecureRandom());
            SSLSocketFactory sf = ctx.getSocketFactory();
            SSLSocket ssl = (SSLSocket) sf.createSocket(host, port);
            ssl.setEnabledProtocols(new String[]{"TLSv1.2", "TLSv1.3"});
            ssl.startHandshake();
            socket = ssl;
        } else {
            socket = new Socket(host, port);
        }
        socket.setTcpNoDelay(true);
        socket.setSoTimeout(0); // no read timeout — we stream

        in = socket.getInputStream();
        out = socket.getOutputStream();

        // Generate Sec-WebSocket-Key
        byte[] keyBytes = new byte[16];
        new SecureRandom().nextBytes(keyBytes);
        String wsKey = Base64.getEncoder().encodeToString(keyBytes);

        // Send HTTP upgrade request
        String handshake =
                "GET " + path + " HTTP/1.1\r\n" +
                "Host: " + host + ":" + port + "\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Key: " + wsKey + "\r\n" +
                "Sec-WebSocket-Version: 13\r\n" +
                "Origin: http://" + host + "\r\n" +
                "\r\n";
        out.write(handshake.getBytes("UTF-8"));
        out.flush();

        // Read HTTP response headers
        StringBuilder responseHeaders = new StringBuilder();
        int prev = -1, cur;
        int headerEnd = 0;
        while ((cur = in.read()) != -1) {
            responseHeaders.append((char) cur);
            if (prev == '\r' && cur == '\n') {
                String h = responseHeaders.toString();
                if (h.endsWith("\r\n\r\n")) break;
            }
            prev = cur;
        }
        String resp = responseHeaders.toString();
        if (!resp.startsWith("HTTP/1.1 101")) {
            throw new IOException("WebSocket handshake failed: " + resp.split("\r\n")[0]);
        }

        open = true;
        handler.onOpen();

        // Start reading frames in a daemon thread
        readThread = new Thread(this::readLoop, "mcconsole-ws-reader");
        readThread.setDaemon(true);
        readThread.start();
    }

    private void readLoop() {
        try {
            DataInputStream din = new DataInputStream(in);
            while (open) {
                // Read frame header
                int b0 = din.read();
                int b1 = din.read();
                if (b0 == -1 || b1 == -1) break;

                // boolean fin = (b0 & 0x80) != 0;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                long payloadLen = b1 & 0x7F;

                if (payloadLen == 126) {
                    payloadLen = ((din.read() & 0xFF) << 8) | (din.read() & 0xFF);
                } else if (payloadLen == 127) {
                    payloadLen = din.readLong();
                }

                byte[] mask = null;
                if (masked) {
                    mask = new byte[4];
                    din.readFully(mask);
                }

                byte[] payload = new byte[(int) payloadLen];
                din.readFully(payload);

                if (masked) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] ^= mask[i % 4];
                    }
                }

                switch (opcode) {
                    case 0x1: // Text frame
                        String text = new String(payload, "UTF-8");
                        handler.onMessage(text);
                        break;
                    case 0x8: // Close
                        open = false;
                        handler.onClose("server closed connection");
                        return;
                    case 0x9: // Ping — send pong
                        sendFrame(0xA, payload);
                        break;
                    case 0xA: // Pong — ignore
                        break;
                    default:
                        // ignore other opcodes
                }
            }
        } catch (IOException e) {
            if (open) {
                open = false;
                handler.onError(e);
            }
        }
    }

    synchronized void send(String text) throws IOException {
        if (!open) throw new IOException("WebSocket is closed");
        byte[] payload = text.getBytes("UTF-8");
        sendFrame(0x1, payload);
    }

    private synchronized void sendFrame(int opcode, byte[] payload) throws IOException {
        // Client frames must be masked (RFC 6455)
        byte[] mask = new byte[4];
        new SecureRandom().nextBytes(mask);

        ByteArrayOutputStream frame = new ByteArrayOutputStream();
        frame.write(0x80 | opcode); // FIN + opcode
        int len = payload.length;
        if (len < 126) {
            frame.write(0x80 | len); // MASK bit + length
        } else if (len < 65536) {
            frame.write(0x80 | 126);
            frame.write((len >> 8) & 0xFF);
            frame.write(len & 0xFF);
        } else {
            frame.write(0x80 | 127);
            for (int i = 7; i >= 0; i--) {
                frame.write((int) ((len >> (8 * i)) & 0xFF));
            }
        }
        frame.write(mask);
        byte[] masked = Arrays.copyOf(payload, payload.length);
        for (int i = 0; i < masked.length; i++) {
            masked[i] ^= mask[i % 4];
        }
        frame.write(masked);

        out.write(frame.toByteArray());
        out.flush();
    }

    void close() {
        open = false;
        try {
            if (socket != null && !socket.isClosed()) socket.close();
        } catch (IOException ignored) {}
    }
}
