package com.finsight.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Real SMS goes through Twilio Verify (Twilio generates and checks the code). The on-screen demo mode lives in OtpService. */
@Service
public class SmsService {
    private final String sid, token, verifySid;
    private final ObjectMapper om;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    public SmsService(ObjectMapper om, @Value("${TWILIO_ACCOUNT_SID:}") String sid, @Value("${TWILIO_AUTH_TOKEN:}") String token,
                      @Value("${TWILIO_VERIFY_SID:}") String verifySid) {
        this.om = om;
        this.sid = sid;
        this.token = token;
        this.verifySid = verifySid;
    }

    public boolean configured() { return !sid.isBlank() && !token.isBlank() && !verifySid.isBlank(); }

    private JsonNode call(String path, String... kv) {
        try {
            StringBuilder form = new StringBuilder();
            for (int i = 0; i < kv.length; i += 2) {
                if (i > 0) form.append('&');
                form.append(URLEncoder.encode(kv[i], StandardCharsets.UTF_8)).append('=').append(URLEncoder.encode(kv[i + 1], StandardCharsets.UTF_8));
            }
            String auth = Base64.getEncoder().encodeToString((sid + ":" + token).getBytes(StandardCharsets.UTF_8));
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://verify.twilio.com/v2/Services/" + verifySid + "/" + path)).timeout(Duration.ofSeconds(10))
                    .header("Authorization", "Basic " + auth).header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(form.toString())).build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            JsonNode data;
            try { data = om.readTree(res.body()); } catch (Exception e) { data = om.createObjectNode(); }
            if (res.statusCode() / 100 != 2) throw new IllegalStateException(data.path("message").asText("SMS provider error"));
            return data;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted");
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e.getMessage());
        }
    }

    public void start(String phone) { call("Verifications", "To", phone, "Channel", "sms"); }

    public boolean check(String phone, String code) {
        try { return "approved".equals(call("VerificationCheck", "To", phone, "Code", code).path("status").asText()); }
        catch (RuntimeException e) { return false; }
    }
}
