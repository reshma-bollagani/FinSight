package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.config.AppProperties;
import com.finsight.domain.OtpCode;
import com.finsight.repo.OtpCodeRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One-time codes that prove someone owns an email address or mobile number.
 * Codes are stored only as HMAC hashes, expire, work once, allow a few attempts, and can be re-sent only after a cooldown.
 */
@Service
public class OtpService {
    private static final Logger log = LoggerFactory.getLogger(OtpService.class);
    static final Duration TTL = Duration.ofMinutes(10);
    static final Duration COOLDOWN = Duration.ofSeconds(30);
    static final Duration WINDOW = Duration.ofHours(1);
    static final int MAX_TRIES = 5;
    static final int HOURLY_MAX = 5;

    private final OtpCodeRepository repo;
    private final MailService mail;
    private final SmsService sms;
    private final AppProperties props;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public OtpService(OtpCodeRepository repo, MailService mail, SmsService sms, AppProperties props, Clock clock) {
        this.sms = sms;
        this.repo = repo;
        this.mail = mail;
        this.props = props;
        this.clock = clock;
    }

    private String secret() { return props.otpSecret() != null && !props.otpSecret().isBlank() ? props.otpSecret() : props.jwtSecret(); }

    private String digest(String channel, String target, String code) { return Hashing.hmacHex(secret(), channel + "|" + target + "|" + code); }

    /** "twilio" or "smtp" = real delivery, "demo" = the code is returned to the browser (never in production), "off" = cannot send. */
    public String mode(String channel) {
        if ("phone".equals(channel) && sms.configured()) return "twilio";
        if ("email".equals(channel) && mail.configured()) return "smtp";
        return props.otpEchoAllowed() ? "demo" : "off";
    }

    @Transactional
    public Map<String, Object> send(String channel, String target) {
        Instant now = clock.instant();
        OtpCode row = repo.findByChannelAndTarget(channel, target).orElse(null);
        boolean sameWindow = row != null && Duration.between(row.getWindowStart(), now).compareTo(WINDOW) < 0;
        if (row != null) {
            long wait = (long) Math.ceil((row.getLastSentAt().plus(COOLDOWN).toEpochMilli() - now.toEpochMilli()) / 1000.0);
            if (wait > 0) throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Please wait " + wait + "s before asking for another code", Map.of("retryAfter", wait));
            if (sameWindow && row.getSends() >= HOURLY_MAX)
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Too many codes requested for this address. Try again in an hour.",
                        Map.of("retryAfter", Duration.between(now, row.getWindowStart().plus(WINDOW)).toSeconds()));
        }
        String mode = mode(channel);
        if ("off".equals(mode))
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "phone".equals(channel) ? "SMS is not configured on this server" : "Email sending is not configured on this server");

        String code = "twilio".equals(mode) ? null : String.valueOf(100000 + random.nextInt(900000));
        if ("twilio".equals(mode)) {
            try { sms.start(target); }
            catch (RuntimeException e) {
                log.error("otp.send_failed channel={} mode={} reason={}", channel, mode, e.getMessage());
                throw new ApiException(HttpStatus.BAD_GATEWAY, "Could not send the SMS. Check the number and try again.");
            }
        } else if ("smtp".equals(mode)) {
            try {
                mail.send(target, "Your FinSight verification code",
                        "Your FinSight verification code is " + code + ".\n\nIt expires in 10 minutes and works once. If you did not ask for it, you can ignore this email.\n\n- FinSight");
            } catch (RuntimeException e) {
                log.error("otp.send_failed channel={} mode={} reason={}", channel, mode, e.getMessage());
                throw new ApiException(HttpStatus.BAD_GATEWAY, "Could not send the email. Check the address and try again.");
            }
        }
        OtpCode r = row != null ? row : new OtpCode();
        r.setChannel(channel);
        r.setTarget(target);
        r.setCodeHash(code == null ? null : digest(channel, target, code));
        r.setExpires(now.plus(TTL));
        r.setTries(0);
        r.setSends(sameWindow ? row.getSends() + 1 : 1);
        r.setWindowStart(sameWindow ? row.getWindowStart() : now);
        r.setLastSentAt(now);
        repo.save(r);
        repo.deleteOlderThan(now.minus(WINDOW)); // tidy rows whose hourly window is over
        log.info("otp.sent channel={} mode={}", channel, mode);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("mode", mode);
        out.put("cooldown", COOLDOWN.toSeconds());
        out.put("expiresInMinutes", TTL.toMinutes());
        if ("demo".equals(mode)) out.put("devCode", code);
        return out;
    }

    /** Returns normally when the code is right (and uses it up). Throws an ApiException otherwise. */
    @Transactional(noRollbackFor = ApiException.class)
    public void check(String channel, String target, String code) {
        Instant now = clock.instant();
        OtpCode row = repo.findByChannelAndTarget(channel, target).orElse(null);
        if (row == null || row.getExpires().isBefore(now))
            throw fail(HttpStatus.BAD_REQUEST, "This code has expired or was never requested. Ask for a new one.", "expired_or_missing");
        if (row.getTries() >= MAX_TRIES) throw fail(HttpStatus.TOO_MANY_REQUESTS, "Too many wrong attempts. Ask for a new code.", "too_many_attempts");
        boolean ok = row.getCodeHash() != null ? Hashing.same(digest(channel, target, code), row.getCodeHash()) : sms.check(target, code);
        if (!ok) {
            repo.addTry(row.getId());
            int left = MAX_TRIES - row.getTries() - 1;
            throw fail(HttpStatus.BAD_REQUEST, left > 0 ? "Incorrect code. " + left + (left == 1 ? " attempt" : " attempts") + " left." : "Incorrect code. Ask for a new one.", "wrong_code");
        }
        // Atomic single use: only one request can flip a still-valid code to expired. The row stays so the cooldown keeps counting.
        if (repo.useUp(row.getId(), now, Instant.EPOCH) == 0)
            throw fail(HttpStatus.BAD_REQUEST, "This code has already been used. Ask for a new one.", "already_used");
        log.info("otp.verified channel={}", channel);
    }

    private ApiException fail(HttpStatus status, String message, String reason) {
        log.warn("otp.verify_failed reason={}", reason);
        return new ApiException(status, message);
    }
}
