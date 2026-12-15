package com.finsight.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Everything under "finsight:" in application.yml (values come from environment variables). */
@ConfigurationProperties(prefix = "finsight")
public record AppProperties(
        String jwtSecret,
        String jwtRefreshSecret,
        String otpSecret,
        boolean otpDevEcho,
        boolean demoEnabled,
        boolean production,
        String clientUrl,
        String googleClientId,
        String geminiApiKey) {

    /** The demo OTP (code shown on screen) must never run in production. */
    public boolean otpEchoAllowed() {
        return otpDevEcho && !production;
    }
}
