package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.config.AppProperties;
import com.finsight.domain.User;
import com.finsight.dto.Dtos.*;
import com.finsight.repo.UserRepository;
import com.finsight.security.JwtService;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private final UserRepository users;
    private final AccountService accounts;
    private final OtpService otp;
    private final MailService mail;
    private final JwtService jwt;
    private final PasswordEncoder encoder;
    private final AppProperties props;
    private final Clock clock;
    private final DemoService demo;
    private final GoogleService google;
    private final SecureRandom random = new SecureRandom();

    public AuthService(UserRepository users, AccountService accounts, OtpService otp, MailService mail, JwtService jwt,
                       PasswordEncoder encoder, AppProperties props, Clock clock, DemoService demo, GoogleService google) {
        this.users = users;
        this.accounts = accounts;
        this.otp = otp;
        this.mail = mail;
        this.jwt = jwt;
        this.encoder = encoder;
        this.props = props;
        this.clock = clock;
        this.demo = demo;
        this.google = google;
    }

    // ---------- password login ----------
    @Transactional
    public Session login(LoginRequest d) {
        String email = Validators.email(d.email());
        User user = email == null ? null : users.findByEmail(email).orElse(null);
        if (user == null || !encoder.matches(d.password(), user.getPassword())) {
            log.warn("auth.login_failed method=password");
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Wrong email or password");
        }
        log.info("auth.login userId={} method=password", user.getId());
        return accounts.issueSession(user);
    }

    @Transactional
    public Session loginWithGoogle(String credential) {
        if (props.googleClientId() == null || props.googleClientId().isBlank())
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Google sign-in is not configured");
        GoogleService.Profile p = google.verify(credential);
        String mailAddr = p.email().toLowerCase();
        User user = users.findByEmail(mailAddr).orElse(null);
        if (user == null) {
            user = new User();
            user.setName(p.name() != null && !p.name().isBlank() ? p.name() : mailAddr.substring(0, mailAddr.indexOf('@')));
            user.setEmail(mailAddr);
            user.setPassword(accounts.randomPasswordHash());
            user.setVerified(true);
            user = users.save(user);
        } else if (Boolean.FALSE.equals(user.getVerified())) {
            user.setVerified(true);
            user.setPassword(accounts.randomPasswordHash());
            user = users.save(user);
        }
        accounts.seedCategories(user.getId());
        log.info("auth.login userId={} method=google", user.getId());
        return accounts.issueSession(user);
    }

    @Transactional
    public Tokens refresh(String refreshToken) {
        try {
            int id = jwt.userIdFromRefresh(refreshToken);
            User user = users.findById(id).orElseThrow();
            if (user.getRefreshHash() == null || Boolean.FALSE.equals(user.getVerified())
                    || !user.getRefreshHash().equals(AccountService.tokenHash(refreshToken))) throw new IllegalStateException("revoked");
            String access = jwt.accessToken(id);
            String refresh = jwt.refreshToken(id);
            user.setRefreshHash(AccountService.tokenHash(refresh));
            users.save(user);
            return new Tokens(access, refresh);
        } catch (RuntimeException e) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Please log in again");
        }
    }

    /** Logging out revokes the refresh token on the server, so a copied token stops working. */
    @Transactional
    public void logout(Integer userId) {
        users.findById(userId).ifPresent(u -> { u.setRefreshHash(null); users.save(u); });
        log.info("auth.logout userId={}", userId);
    }

    // ---------- password reset ----------
    /** Same answer whether or not the email exists, so this cannot be used to discover who has an account. */
    @Transactional
    public void forgot(String rawEmail) {
        String email = Validators.email(rawEmail);
        Optional<User> found = email == null ? Optional.empty() : users.findByEmail(email);
        if (found.isEmpty()) return;
        User user = found.get();
        byte[] b = new byte[32];
        random.nextBytes(b);
        String token = HexFormat.of().formatHex(b);
        user.setResetHash(Hashing.sha256Hex(token));
        user.setResetExpires(clock.instant().plus(Duration.ofMinutes(30)));
        users.save(user);
        String link = props.clientUrl() + "/reset?token=" + token;
        try {
            mail.send(user.getEmail(), "Reset your FinSight password",
                    "Hi " + user.getName() + ",\n\nUse this link within 30 minutes to choose a new password:\n" + link
                            + "\n\nIf you did not ask for this, ignore this email.\n\n- FinSight");
        } catch (RuntimeException e) {
            log.error("auth.reset_mail_failed reason={}", e.getMessage());
        }
    }

    @Transactional
    public void reset(ResetRequest d) {
        User user = users.findByResetHashAndResetExpiresAfter(Hashing.sha256Hex(d.token()), clock.instant())
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "This reset link is invalid or has expired"));
        user.setPassword(encoder.encode(d.password()));
        user.setResetHash(null);
        user.setResetExpires(null);
        user.setRefreshHash(null);
        users.save(user);
    }

    // ---------- OTP sign-in (email or mobile) ----------
    private String normalizeTarget(String channel, String raw) {
        if (!"email".equals(channel) && !"phone".equals(channel)) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid request");
        String to = "email".equals(channel) ? Validators.email(raw) : Validators.phone(raw);
        if (to == null) throw new ApiException(HttpStatus.BAD_REQUEST, "email".equals(channel) ? "Enter a valid email address" : "Enter a valid mobile number");
        return to;
    }

    public Map<String, Object> sendCode(String channel, String rawTarget) {
        return otp.send(channel, normalizeTarget(channel, rawTarget));
    }

    private Optional<User> find(String channel, String to) {
        return "email".equals(channel) ? users.findByEmail(to) : users.findByPhone(to);
    }

    /** Checks the code, then logs in or creates the account. Whether the account exists is only revealed after the code is proven. */
    @Transactional
    public Session verifyCode(String channel, String rawTarget, String code, String mode, String name) {
        String to = normalizeTarget(channel, rawTarget);
        Optional<User> existing = find(channel, to);
        String intent = mode != null && !mode.isBlank() ? mode : existing.isPresent() ? "login" : "signup";
        if (!intent.equals("login") && !intent.equals("signup")) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid request");
        String cleanName = null;
        if (intent.equals("signup")) cleanName = Validators.name(name); // a name is mandatory, and is checked before the code is used up
        otp.check(channel, to, code);

        User user = existing.orElse(null);
        String label = "email".equals(channel) ? "email" : "mobile number";
        if (intent.equals("login")) {
            if (user == null) throw new ApiException(HttpStatus.NOT_FOUND, "No account found for this " + label + ". Create an account first.", Map.of("needsSignup", true));
        } else {
            if (user != null || find(channel, to).isPresent())
                throw new ApiException(HttpStatus.CONFLICT, "An account already exists for this. Please log in instead.", Map.of("exists", true));
            user = new User();
            user.setName(cleanName);
            if ("email".equals(channel)) user.setEmail(to); else user.setPhone(to);
            user.setPassword(accounts.randomPasswordHash());
            user.setVerified(true);
            user = users.save(user);
            accounts.seedCategories(user.getId());
            log.info("auth.signup userId={} method=otp_{}", user.getId(), channel);
        }
        if (Boolean.FALSE.equals(user.getVerified())) { user.setVerified(true); user = users.save(user); } // they just proved they own it
        log.info("auth.login userId={} method=otp_{}", user.getId(), channel);
        return accounts.issueSession(user);
    }

    // ---------- profile ----------
    public Map<String, Object> me(Integer userId) {
        User u = users.findById(userId).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Session expired"));
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("id", u.getId());
        m.put("name", u.getName());
        m.put("email", u.getEmail());
        m.put("phone", u.getPhone());
        m.put("verified", u.getVerified());
        m.put("createdAt", u.getCreatedAt());
        return m;
    }

    @Transactional
    public PublicUser updateName(Integer userId, String name) {
        User u = users.findById(userId).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Session expired"));
        u.setName(Validators.name(name));
        return AccountService.publicUser(users.save(u));
    }

    @Transactional
    public Session demoLogin() {
        if (!props.demoEnabled()) throw new ApiException(HttpStatus.NOT_FOUND, "Demo is not enabled");
        return accounts.issueSession(demo.reset());
    }
}
