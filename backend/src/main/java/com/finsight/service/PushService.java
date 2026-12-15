package com.finsight.service;

import com.finsight.domain.PushSubscription;
import com.finsight.repo.PushSubscriptionRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.Security;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import nl.martijndwars.webpush.Notification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Web Push (Chrome, Edge, Firefox, installed PWAs). Needs VAPID keys in the environment. */
@Service
public class PushService {
    private static final Logger log = LoggerFactory.getLogger(PushService.class);
    private final PushSubscriptionRepository subs;
    private final String publicKey, privateKey, subject;
    private final com.fasterxml.jackson.databind.ObjectMapper om;
    private volatile nl.martijndwars.webpush.PushService client;
    private volatile String lastFailure = "";

    public PushService(PushSubscriptionRepository subs, com.fasterxml.jackson.databind.ObjectMapper om,
                       @Value("${VAPID_PUBLIC_KEY:}") String publicKey, @Value("${VAPID_PRIVATE_KEY:}") String privateKey,
                       @Value("${VAPID_SUBJECT:mailto:admin@finsight.local}") String subject) {
        this.subs = subs;
        this.om = om;
        this.publicKey = publicKey;
        this.privateKey = privateKey;
        this.subject = subject;
    }

    private static String hashOf(String endpoint) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(endpoint.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    public boolean configured() { return !publicKey.isBlank() && !privateKey.isBlank(); }

    public String publicKey() { return configured() ? publicKey : ""; }

    public String lastFailure() { return lastFailure; }

    private synchronized nl.martijndwars.webpush.PushService init() {
        if (client != null || !configured()) return client;
        if (Security.getProvider("BC") == null) Security.addProvider(new org.bouncycastle.jce.provider.BouncyCastleProvider());
        for (String s : new String[]{subject, "mailto:admin@finsight.local"}) {
            try { client = new nl.martijndwars.webpush.PushService(publicKey, privateKey, s); break; }
            catch (Exception e) {
                lastFailure = "VAPID setup failed: " + e.getMessage();
                log.error("push.vapid_invalid reason={}", e.getMessage());
            }
        }
        return client;
    }

    @Transactional
    public void subscribe(Integer userId, String endpoint, String p256dh, String auth) {
        PushSubscription s = subs.findByEndpointHash(hashOf(endpoint)).orElseGet(PushSubscription::new);
        s.setUserId(userId);
        s.setEndpoint(endpoint);
        s.setEndpointHash(hashOf(endpoint));
        s.setP256dh(p256dh);
        s.setAuth(auth);
        subs.save(s);
    }

    @Transactional
    public void unsubscribe(Integer userId, String endpoint) { subs.deleteOwned(userId, hashOf(endpoint)); }

    public boolean hasSubscriptions(Integer userId) { return init() != null && subs.countByUserId(userId) > 0; }

    /** Returns how many devices were notified. Dead subscriptions (404/410) are removed. */
    public int sendToUser(Integer userId, String title, String body, String url) {
        nl.martijndwars.webpush.PushService c = init();
        if (c == null) return 0;
        List<PushSubscription> list = subs.findByUserId(userId);
        int sent = 0;
        lastFailure = "";
        String payload;
        try { payload = om.writeValueAsString(Map.of("title", title, "body", body, "url", url)); } catch (Exception e) { return 0; }
        for (PushSubscription s : list) {
            try {
                var res = c.send(new Notification(s.getEndpoint(), s.getP256dh(), s.getAuth(), payload));
                int code = res.getStatusLine().getStatusCode();
                if (code == 404 || code == 410) subs.deleteById(s.getId());
                else if (code / 100 == 2) sent++;
                else { lastFailure = ("Push service said " + code).substring(0, Math.min(200, ("Push service said " + code).length())); log.warn("push.failed status={}", code); }
            } catch (Exception e) {
                lastFailure = ("Push error: " + e.getMessage());
                lastFailure = lastFailure.substring(0, Math.min(200, lastFailure.length()));
                log.warn("push.failed reason={}", e.getMessage());
            }
        }
        return sent;
    }
}
