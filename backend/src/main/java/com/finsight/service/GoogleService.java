package com.finsight.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.finsight.common.ApiException;
import com.finsight.config.AppProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

/** Verifies a Google sign-in credential with Google's own token-info endpoint. */
@Service
public class GoogleService {
    public record Profile(String email, String name) {}

    private final AppProperties props;
    private final RestClient http = RestClient.create();

    public GoogleService(AppProperties props) { this.props = props; }

    public Profile verify(String credential) {
        JsonNode n;
        try {
            n = http.get().uri("https://oauth2.googleapis.com/tokeninfo?id_token={t}", credential).retrieve().body(JsonNode.class);
        } catch (RuntimeException e) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Google sign-in failed. Please try again.");
        }
        if (n == null || !props.googleClientId().equals(n.path("aud").asText()))
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Google sign-in failed. Please try again.");
        if (!"true".equals(n.path("email_verified").asText()) || n.path("email").asText("").isBlank())
            throw new ApiException(HttpStatus.BAD_REQUEST, "Your Google email is not verified");
        return new Profile(n.path("email").asText(), n.path("name").asText(null));
    }
}
