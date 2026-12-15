package com.finsight.security;

import com.finsight.config.AppProperties;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Service;

/** Signs and checks the two tokens: a 15 minute access token and a 7 day refresh token. */
@Service
public class JwtService {
    private final SecretKey accessKey;
    private final SecretKey refreshKey;

    public JwtService(AppProperties props) {
        this.accessKey = keyFrom(props.jwtSecret());
        this.refreshKey = keyFrom(props.jwtRefreshSecret());
    }

    /** Hashing the secret gives a 256-bit key whatever length the configured secret has. */
    private static SecretKey keyFrom(String secret) {
        try {
            return Keys.hmacShaKeyFor(MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public String accessToken(int userId) {
        Instant now = Instant.now();
        return Jwts.builder().subject(String.valueOf(userId)).issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(15, ChronoUnit.MINUTES))).signWith(accessKey).compact();
    }

    public String refreshToken(int userId) {
        Instant now = Instant.now();
        return Jwts.builder().subject(String.valueOf(userId)).id(UUID.randomUUID().toString()).issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(7, ChronoUnit.DAYS))).signWith(refreshKey).compact();
    }

    /** @throws JwtException if the token is invalid or expired */
    public int userIdFromAccess(String token) {
        return Integer.parseInt(Jwts.parser().verifyWith(accessKey).build().parseSignedClaims(token).getPayload().getSubject());
    }

    /** @throws JwtException if the token is invalid or expired */
    public int userIdFromRefresh(String token) {
        return Integer.parseInt(Jwts.parser().verifyWith(refreshKey).build().parseSignedClaims(token).getPayload().getSubject());
    }

    public static class Invalid extends JwtException {
        public Invalid(String m) { super(m); }
    }
}
