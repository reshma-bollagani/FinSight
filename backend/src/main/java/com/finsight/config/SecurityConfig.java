package com.finsight.config;

import com.finsight.security.JwtAuthFilter;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    SecurityFilterChain chain(HttpSecurity http, JwtAuthFilter jwtFilter, @org.springframework.beans.factory.annotation.Value("${RATE_LIMIT_SCALE:1}") double rateScale) throws Exception {
        http.csrf(c -> c.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(a -> a
                .requestMatchers("/health", "/actuator/health", "/api/config", "/api/demo/login").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/google", "/api/auth/refresh",
                        "/api/auth/forgot", "/api/auth/reset", "/api/auth/otp/send", "/api/auth/otp/verify",
                        "/api/auth/phone/send", "/api/auth/phone/verify").permitAll()
                .requestMatchers("/api/cron/run").permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> {
                res.setStatus(401);
                res.setContentType("application/json");
                res.getWriter().write("{\"error\":\"Session expired\"}");
            }))
            .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterAfter(new com.finsight.security.RateLimitFilter(rateScale), JwtAuthFilter.class);
        return http.build();
    }

    /** bcrypt, so passwords created by the earlier version of the app still work. */
    @Bean
    PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(10); }

    @Bean
    Clock clock() { return Clock.systemUTC(); }
}
