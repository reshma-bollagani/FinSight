package com.finsight.web;

import com.finsight.config.AppProperties;
import com.finsight.dto.Dtos.*;
import com.finsight.service.AuthService;
import com.finsight.service.OtpService;
import jakarta.validation.Valid;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AuthController {
    private final AuthService auth;
    private final OtpService otp;
    private final AppProperties props;

    public AuthController(AuthService auth, OtpService otp, AppProperties props) {
        this.auth = auth;
        this.otp = otp;
        this.props = props;
    }

    @GetMapping("/config")
    public Map<String, Object> config() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("googleClientId", props.googleClientId() == null ? "" : props.googleClientId());
        m.put("demo", props.demoEnabled());
        m.put("sms", otp.mode("phone"));
        m.put("otp", Map.of("email", otp.mode("email"), "phone", otp.mode("phone")));
        return m;
    }

    @PostMapping("/auth/login")
    public Session login(@Valid @RequestBody LoginRequest body) { return auth.login(body); }

    @PostMapping("/auth/google")
    public Session google(@Valid @RequestBody GoogleRequest body) { return auth.loginWithGoogle(body.credential()); }

    @PostMapping("/auth/refresh")
    public Tokens refresh(@Valid @RequestBody RefreshRequest body) { return auth.refresh(body.refreshToken()); }

    @PostMapping("/auth/logout")
    public Map<String, Object> logout(@AuthenticationPrincipal Integer userId) {
        auth.logout(userId);
        return Map.of("ok", true);
    }

    @PostMapping("/auth/forgot")
    public Map<String, Object> forgot(@Valid @RequestBody ForgotRequest body) {
        auth.forgot(body.email());
        return Map.of("ok", true);
    }

    @PostMapping("/auth/reset")
    public Map<String, Object> reset(@Valid @RequestBody ResetRequest body) {
        auth.reset(body);
        return Map.of("ok", true);
    }

    @PostMapping("/auth/otp/send")
    public Map<String, Object> otpSend(@Valid @RequestBody OtpSendRequest body) { return auth.sendCode(body.channel(), body.target()); }

    @PostMapping("/auth/otp/verify")
    public Session otpVerify(@Valid @RequestBody OtpVerifyRequest body) {
        return auth.verifyCode(body.channel(), body.target(), body.code(), body.mode(), body.name());
    }

    // Older mobile-only endpoints, kept so existing clients keep working
    @PostMapping("/auth/phone/send")
    public Map<String, Object> phoneSend(@Valid @RequestBody PhoneSendRequest body) { return auth.sendCode("phone", body.phone()); }

    @PostMapping("/auth/phone/verify")
    public Session phoneVerify(@Valid @RequestBody PhoneVerifyRequest body) {
        return auth.verifyCode("phone", body.phone(), body.code(), null, body.name());
    }

    @GetMapping("/me")
    public Map<String, Object> me(@AuthenticationPrincipal Integer userId) { return auth.me(userId); }

    @PatchMapping("/me")
    public PublicUser updateMe(@AuthenticationPrincipal Integer userId, @RequestBody NameRequest body) {
        return auth.updateName(userId, body.name());
    }

    @PostMapping("/demo/login")
    public Session demo() { return auth.demoLogin(); }
}
